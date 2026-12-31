/**
 * useSaveMachine — the Bench "save machine" (Task 7, Step 2).
 * Spec 06 §3 (reconciled — see Task 7).
 *
 * A five-state machine that debounces edits into autosaves and surfaces a
 * single derived status label for the TopBar:
 *
 *   pristine → dirty → saving → saved
 *              saving --fail--> error   (dirty-variant; auto-retries)
 *
 * It reaches persistence ONLY through `storage.save(doc, opts)` (never
 * localStorage directly) so M2 can swap the transport to `POST /api/grid/save`
 * without touching this file. `opts` is `{ name?, expectedSavedAt?,
 * replaceEntryId? }`: autosave sends only `expectedSavedAt` (the machine's
 * `knownSavedAt`), `saveNamed` adds `name`/`replaceEntryId`.
 * novice-readiness spec 0.2.7 §3.4 (G3, G4, S4, PD-6-G6): a fork result calls
 * `onForked`, a failed explicit save shows the quota message and re-arms autosave.
 * novice-readiness spec 0.2.7 §3.4 (S2): `onSaved(written)` receives the exact doc
 * object handed to `storage.save`, in the same success handler that sets `saved`, so
 * the parent can record the signature of what was WRITTEN (not of whatever the live
 * grid is by the time `saved` renders) and both updates land in one render. When an
 * `onSaved` is supplied, the parent contract is enforced: if `isDirty` is still true
 * on the render where status is `saved`, the document moved on after the write and
 * the machine goes back to `dirty` with a fresh autosave timer. Both callbacks are
 * guarded: a throw in either never rejects the save or strands status at `saving`.
 * It is driven by two controlled props:
 *   - `doc`     : the serializable grid document, carrying a stable `id`.
 *   - `isDirty` : parent-owned "there are unsaved changes" flag.
 * plus `hasContent`, whether `doc` holds something: a document that does and that no saved grid holds (an import, or
 * one whose save was deleted) reads `unsaved changes` and is saved when the page is left, edited or not
 * (novice-readiness spec 0.2.40 §3.4, Leaving the page),
 * and `contentSig`, the signature of the document as the parent defines it (App passes the grid-and-clues
 * signature joined with the theme set's): after `forget()` only a change of it (an edit, to the grid, to a
 * clue or to the theme set) re-arms the autosave. Locked saves hand `storage.save` functions for their
 * document and opts, which the Web Lock resolves when it grants the save (see `runSave`).
 *
 * Key invariants (mirroring useHealth's timer/cleanup discipline):
 *   - Entering `dirty` arms exactly ONE 30s autosave timer. Further edits
 *     while already dirty (same doc.id, isDirty stays true) keep the SAME
 *     timer — no per-keystroke reset, so a fast typist can't starve autosave.
 *   - `doc.id` changing (F10 "new grid") clears the pending timer and re-derives
 *     state from the new doc's `isDirty`; the previous doc is NEVER saved.
 *   - Labels are derived every render from state, never stored as a string.
 *
 * Parent contract: after a successful save the parent should flip `isDirty`
 * back to false (the doc is now clean); the next edit then flips it true again,
 * which this machine reads as the `saved → dirty` transition.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import storage from '../lib/storage';
import { useToasts } from '../components/bench/Toast';

const AUTOSAVE_MS = 30000;
const SAVED_TICK_MS = 60000;

/** Derive the "saved locally · …" freshness label from a savedAt timestamp. */
function savedFreshnessLabel(savedAt, now) {
  if (!savedAt) return 'saved locally · just now';
  const ageMs = now - new Date(savedAt).getTime();
  if (ageMs < SAVED_TICK_MS) return 'saved locally · just now';
  return `saved locally · ${Math.floor(ageMs / SAVED_TICK_MS)}m ago`;
}

const QUOTA_MESSAGE =
  'Could not save: browser storage is full. Delete a saved grid or export this one.';

/**
 * @param {{doc: {id: string}, isDirty: boolean, hasContent?: boolean, contentSig?: string, onForked?: (info: {id: string, name: string}) => void,
 *   onSaved?: (written: object) => void, beforeLeave?: () => void}} params
 *   `beforeLeave` puts what is still being typed into the document; it runs when the page is left, before
 *   that moment's save looks at the document.
 * @returns {{status: 'pristine'|'dirty'|'saving'|'saved'|'error', savedLabel: string,
 *   save: () => Promise<void>,
 *   saveNamed: (name: string, opts?: {replaceEntryId?: string}) => Promise<boolean>,
 *   adoptSavedAt: (savedAt: string|null) => void, forget: () => void}}
 */
export function useSaveMachine({ doc, isDirty, hasContent = false, contentSig, onForked, onSaved, beforeLeave }) {
  const { pushToast } = useToasts();

  const [status, setStatus] = useState('pristine');
  const [savedAt, setSavedAt] = useState(null);
  const [tick, setTick] = useState(0); // forces the saved-label to re-derive

  const timerRef = useRef(null); // pending autosave timeout id
  const docRef = useRef(doc); // always the latest doc, read at fire time
  const mountedRef = useRef(true);
  const prevIdRef = useRef(undefined); // previous doc.id (F10 detection)
  const prevDirtyRef = useRef(false); // previous isDirty (edge detection)
  const runSaveRef = useRef(() => {}); // latest runSave, called by timer + button
  const onForkedRef = useRef(onForked); // latest fork callback, read at resolve time
  const onSavedRef = useRef(onSaved); // latest saved callback, read at resolve time
  const beforeLeaveRef = useRef(beforeLeave);
  // The savedAt this tab loaded or last wrote (S4). Deliberately NOT reset on a
  // doc.id change: Open saved / restore call setDocId and adoptSavedAt in one
  // handler, and an effect-time reset would overwrite the adopted value. A stale
  // value for a brand-new id is harmless only because every save reads it when it EXECUTES
  // (buildOpts in runSave) and the Web Lock grants in request order: the first save of a new id
  // creates the entry and updates this value before the second reads it (Phase 6R review I1).
  const knownSavedAtRef = useRef(null);
  const adoptionRef = useRef(0); // bumped synchronously by adoptSavedAt (a document was replaced)
  // Set by forget(): the stored entry is gone and the pending timer with it. A document that
  // was already dirty has no clean->dirty edge to arm on, so the next edit, to the grid, to a clue or to the theme set (a
  // change of `contentSig`) does: novice-readiness spec 0.2.9 §3.4 (Q1), "the delete itself arms no
  // autosave. The next grid edit autosaves it". A Symmetry toggle or a numbering reply changes
  // `doc` but is not an edit to the grid or a clue.
  const forgottenRef = useRef(false);
  // The id a save just forked to, set before onForked. The parent adopting it changes `doc.id`,
  // but that is the same document under a new id, not a replacement, so the transition driver
  // keeps the `saved` status the save set instead of re-deriving `pristine` (audit S5-3).
  const forkedToRef = useRef(null);
  const isDirtyRef = useRef(isDirty); // latest dirtiness, read when the page is left
  const hasContentRef = useRef(hasContent);
  const leftWithRef = useRef(null); // { doc, id }: what the last save on leaving wrote, and the entry it went to
  // The status the document had when it last turned dirty, shown again when it returns to that content
  // (novice-readiness spec 0.2.18 §3.9, "What a step holds"): `pristine`, `saved`, or `dirty` for a document
  // that no saved grid holds.
  const preDirtyStatusRef = useRef('pristine');

  docRef.current = doc;
  isDirtyRef.current = isDirty;
  hasContentRef.current = hasContent;
  onForkedRef.current = onForked;
  onSavedRef.current = onSaved;
  beforeLeaveRef.current = beforeLeave;

  function clearAutosave() {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function armAutosave() {
    clearAutosave();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      runSaveRef.current({}, false);
    }, AUTOSAVE_MS);
  }

  /**
   * The one write path. `explicit` (saveNamed) differs only in the opts sent,
   * the failure toast, and resolving a boolean; the write, the knownSavedAt
   * update, the fork callback and the status transitions are shared.
   */
  function runSave(extra, explicit, silent = false) {
    clearAutosave(); // this attempt consumes any pending timer
    setStatus('saving');
    const requested = docRef.current;
    // Open saved and import call `adoptSavedAt` in the same handler as the setter for the
    // new docId, but React commits that docId a render later, so `docRef` can still name
    // this document after it has been replaced. `adoptSavedAt` bumps `adoptionRef`
    // synchronously: this save is for the current document only while neither moved.
    const adoption = adoptionRef.current;
    const isCurrent = () => adoptionRef.current === adoption && docRef.current?.id === requested.id;
    // `written` is the document this save writes. Locked saves resolve it when they EXECUTE
    // (inside the Web Lock, via storage.save's function form): the same document's latest
    // content, or the requested one if it has been replaced since (that save still writes
    // it; the guard below keeps its resolution off the new document).
    let written = requested;
    let builtDoc = null;
    const buildDoc = () => {
      if (builtDoc) return builtDoc; // resolved once: the lock calls it once, a test double may read it again
      const current = docRef.current;
      written = isCurrent() ? current : requested;
      builtDoc = written;
      return written;
    };
    // `expectedSavedAt` is read at execution time too, so a write that landed first (an
    // earlier save, or a saveSync on leaving) is never mistaken for a second tab's.
    // If the document was replaced meanwhile, `knownSavedAtRef` now belongs to the new one,
    // so the replaced document's save keeps the value it was requested with.
    const requestedKnown = knownSavedAtRef.current;
    let builtOpts = null;
    const buildOpts = () => {
      if (!builtOpts) {
        builtOpts = {
          expectedSavedAt: isCurrent() ? knownSavedAtRef.current : requestedKnown,
          ...extra,
        };
      }
      return builtOpts;
    };
    let write;
    if (silent) {
      // Leaving the page writes through the synchronous entry point, outside the Web Lock
      // and cannot wait on a queued save: the Promise executor runs it before runSave returns,
      // and a throw becomes the rejection (novice-readiness spec 0.2.9 §3.4 (Q3), Leaving the page).
      write = new Promise((resolve) => {
        const res = storage.saveSync(buildDoc(), buildOpts());
        leftWithRef.current = { doc: written, id: res.id };
        resolve(res);
      });
    } else {
      // The Web Lock grants requests in order, and a grant follows the previous callback's
      // settlement by at least a task, so the earlier save's `.then` below (which updates
      // `knownSavedAtRef`) has run before the next one reads it.
      write = storage.save(buildDoc, buildOpts);
    }
    return write.then(
      (res) => {
        // The entry is written. Only the in-memory bookkeeping for the CURRENT document is
        // guarded: a save of a document that New grid, Open saved or an import has since
        // replaced must not set the new document's clean signature, its known savedAt, its
        // docId (fork) or its status label (novice-readiness spec 0.2.9 §3.4 (S4), §2.3 (M1)).
        // Reachable since Task 6.19: a Web Lock grant is asynchronous.
        if (!isCurrent()) return true;
        knownSavedAtRef.current = res.savedAt;
        // A throwing callback must not reject the save (the write already happened)
        // nor skip the `saved` transition below.
        if (res.forked) {
          if (onForkedRef.current) forkedToRef.current = res.id;
          try {
            onForkedRef.current?.({ id: res.id, name: res.name });
          } catch {
            /* guarded: see above */
          }
          if (res.kept && !silent) {
            pushToast({
              kind: 'info',
              message: `"${res.kept}" stays full. Your changes are now saved as "${res.name}".`,
            });
          }
        }
        try {
          onSavedRef.current?.(written);
        } catch {
          /* guarded: see above */
        }
        if (!mountedRef.current) return true;
        setSavedAt(res.savedAt);
        setStatus('saved');
        return true;
      },
      () => {
        if (!mountedRef.current) return false;
        // A failed save of a replaced document says nothing about the current one: no
        // `offline` label and no retry timer for it (the toast below still reports the loss).
        const current = isCurrent();
        if (current) setStatus('error');
        // novice-readiness spec 0.2.8 §3.4 (Q3): a save on leaving fails without a toast.
        if (!silent) {
          pushToast({
            kind: 'error',
            message: explicit ? QUOTA_MESSAGE : 'Couldn’t save — will retry.',
          });
        }
        if (current) armAutosave(); // error is a dirty-variant: re-arm the 30s retry
        return false;
      }
    );
  }

  runSaveRef.current = runSave;

  // Stable identity for the TopBar Save button; always runs the latest save.
  // (Autosave path: resolves void, as before.)
  const save = useCallback(() => runSaveRef.current({}, false).then(() => undefined), []);

  // Explicit named save (§3.4 G3/G4): never rejects; true saved, false failed.
  // A submit while one is pending gets the pending one's result: a second save requested with
  // the old id would make a second copy under the new name, since the fork lands after it is queued.
  const namedPendingRef = useRef(null);
  const saveNamed = useCallback((name, opts = {}) => {
    if (namedPendingRef.current) return namedPendingRef.current;
    const extra = { name };
    if (opts.replaceEntryId !== undefined) extra.replaceEntryId = opts.replaceEntryId;
    const pending = runSaveRef.current(extra, true).finally(() => {
      namedPendingRef.current = null;
    });
    namedPendingRef.current = pending;
    return pending;
  }, []);

  const adoptSavedAt = useCallback((at) => {
    adoptionRef.current += 1;
    knownSavedAtRef.current = at;
  }, []);

  /**
   * novice-readiness spec 0.2.8 §3.4 (Q1): the open document's stored entry was deleted.
   * Clear any pending autosave and read `unsaved changes`, WITHOUT arming and without
   * touching `isDirty`/`savedSig`/the known `savedAt`: the next real edit arms as usual (a clean
   * document flips `isDirty`; a dirty one arms on its next edit, to the grid, to a clue or to the theme set, spec 0.2.9 §3.4 (Q1)),
   * and its save recreates the entry under the same id (storage.save).
   */
  const forget = useCallback(() => {
    clearAutosave();
    forgottenRef.current = true;
    setStatus('dirty');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // novice-readiness spec 0.2.40 §3.4 (Q3): leaving the page saves a dirty document, and one that no saved
  // grid holds, at once through the same path as the autosave timer (so a live run writes the Start snapshot,
  // S2). A failure shows no toast. Two events (0.2.41): Firefox ends the script during `pagehide` when the site's last
  // tab closes, before the write, and `beforeunload` comes earlier; `pagehide` is for a page left without it.
  useEffect(() => {
    const onLeave = () => {
      // Called from here, not from a listener of its own: Chrome runs pagehide listeners in the order
      // they were added, even with `capture`. `flushSync` renders, so the refs below are up to date.
      if (beforeLeaveRef.current) flushSync(beforeLeaveRef.current);
      // The second event may come before the first one's save is rendered: the refs would still say `dirty`, under
      // the old id, and a full grid would be set aside twice.
      const left = leftWithRef.current;
      if (left !== null && left.doc === docRef.current && storage.holds(left.id)) return;
      const heldByNoSave = hasContentRef.current && !storage.holds(docRef.current.id);
      if (!isDirtyRef.current && !heldByNoSave) return;
      clearAutosave();
      runSaveRef.current({}, false, true);
    };
    window.addEventListener('beforeunload', onLeave);
    window.addEventListener('pagehide', onLeave);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      window.removeEventListener('pagehide', onLeave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Transition driver: keyed on doc identity + dirtiness. Content-only edits
  // (same id, isDirty already true) do NOT re-run this effect, which is exactly
  // what keeps the single autosave timer from being reset per keystroke.
  useEffect(() => {
    const prevId = prevIdRef.current;
    const prevDirty = prevDirtyRef.current;
    prevIdRef.current = doc?.id;
    prevDirtyRef.current = isDirty;
    if (prevId !== doc?.id) forgottenRef.current = false;

    // F10 — the document identity changed (or first mount). Drop the old doc's
    // pending autosave and re-derive from the new doc's dirtiness.
    if (prevId !== doc?.id) {
      const adoptedFork = forkedToRef.current !== null && doc?.id === forkedToRef.current;
      forkedToRef.current = null;
      // The status is the fork's save's; a later edit re-dirties through the S2 effect below.
      if (adoptedFork) return;
      clearAutosave();
      if (isDirty) {
        setStatus('dirty');
        armAutosave();
      } else {
        // An import adopts no `savedAt`, so no saved grid holds it: `dirty` with no timer, as after forget().
        setStatus(hasContent && knownSavedAtRef.current === null ? 'dirty' : 'pristine');
      }
      return;
    }

    // Same document: a clean→dirty edge enters `dirty` and arms ONE timer.
    if (!prevDirty && isDirty) {
      forgottenRef.current = false;
      preDirtyStatusRef.current = status === 'saved' || status === 'dirty' ? status : 'pristine';
      setStatus('dirty');
      armAutosave();
    }
    // dirty→clean while the machine still reads `dirty` (or `error`) is a return to the saved
    // content (an undo, or any edit that restores it, spec 0.2.18 §3.9): show the state the
    // document had before the edit and cancel the armed autosave, as there is nothing new to
    // write. A document whose stored entry was deleted (forget) stays `dirty`.
    // dirty→clean after the machine's OWN save arrives with status `saved` (the parent marks the
    // written document clean in the same batch as `saved`): a no-op, it must not clobber the
    // `saved` state/label.
    if (prevDirty && !isDirty && !forgottenRef.current && (status === 'dirty' || status === 'error')) {
      clearAutosave();
      setStatus(preDirtyStatusRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.id, isDirty]);

  // After forget(), an edit, to the grid, to a clue or to the theme set (the parent's content signature changing) while already dirty
  // arms the autosave (no clean->dirty edge to do it).
  useEffect(() => {
    if (forgottenRef.current && isDirty && timerRef.current === null) {
      forgottenRef.current = false;
      setStatus('dirty');
      armAutosave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentSig]);

  // S2: with an onSaved supplied the parent marks the written doc clean in the same
  // batch as `saved`; `isDirty` still true here means an edit landed after the write.
  const hasOnSaved = onSaved !== undefined;
  useEffect(() => {
    if (hasOnSaved && status === 'saved' && isDirty) {
      preDirtyStatusRef.current = 'saved'; // what was written is the last saved content
      setStatus('dirty');
      armAutosave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isDirty, hasOnSaved]);

  // While `saved`, tick a 60s heartbeat so "just now" ages into "1m ago"
  // without a new save. Cleaned up on leaving `saved` and on unmount.
  useEffect(() => {
    if (status !== 'saved') return undefined;
    const id = setInterval(() => {
      if (!mountedRef.current) return;
      setTick((t) => t + 1);
    }, SAVED_TICK_MS);
    return () => clearInterval(id);
  }, [status]);

  // Unmount: stop the world — clear the autosave timer, block late saves.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearAutosave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savedLabel = useMemo(() => {
    switch (status) {
      case 'dirty':
        return 'unsaved changes';
      case 'saving':
        return 'saving…';
      case 'error':
        return 'offline — will retry';
      case 'saved':
        return savedFreshnessLabel(savedAt, Date.now());
      case 'pristine':
      default:
        return '';
    }
    // `tick` is intentionally a dep: it re-derives the aging saved-label.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, savedAt, tick]);

  return { status, savedLabel, save, saveNamed, adoptSavedAt, forget };
}

export default useSaveMachine;
