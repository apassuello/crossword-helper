/**
 * storage — async persistence transport for the save machine.
 * novice-readiness spec 0.2.8 §3.4 (M1, M2, S4, G3).
 *
 * The save machine (useSaveMachine) must reach persistence ONLY through these
 * functions — never `localStorage` directly — so that M2 can swap the
 * transport to `POST /api/grid/save` WITHOUT touching the machine. All are
 * genuinely async (they return real Promises) for exactly that reason.
 *
 * Saved grids are a JSON array under SAVE_KEY, newest first; an entry is the
 * save document plus `name` and `savedAt`, keyed by `doc.id`.
 *
 * Failure contract (the machine depends on it):
 *   - save() REJECTS if a write throws (quota / serialize) → drives the
 *     machine's error path (toast + retry).
 *   - list() and load() NEVER reject: a missing or corrupt array blob, or a
 *     throwing getItem, resolves `[]` / `null` so a bad save can't crash boot.
 *   - remove() rewrites the array; an unknown id resolves and changes nothing.
 *
 * Legacy migration (novice-readiness spec 0.2.7 §3.4, PD-6-G1): a blob under
 * LEGACY_SAVE_KEY is merged into the array as the entry `Saved grid`, and the
 * legacy key is removed only AFTER the array write succeeded. Its id is
 * `legacy-<savedAt>`, so a migration interrupted before the removal upserts the
 * same entry next time instead of duplicating it.
 */

import { mintDocId } from './docId';

/** Saved grids: a JSON array, newest first. */
export const SAVE_KEY = 'crossword_saved_grids';

/** LEGACY single-blob key (pre-6.5 saves). Keep this literal in exactly one place. */
export const LEGACY_SAVE_KEY = 'crossword_saved_grid';

const LEGACY_NAME = 'Saved grid';
const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD HH:MM' in local time (spec §3.4, PD-6-G2). */
export function formatStamp(date) {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    ` ${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** `<size>×<size> <YYYY-MM-DD HH:MM>`; the multiplication sign is U+00D7. */
export function defaultName(size, date) {
  return `${size}×${size} ${formatStamp(date)}`;
}

// Nothing stored marks a name as automatic: it is recognised by the shape `defaultName` gives it.
const AUTOMATIC_NAME = /^\S+×\S+ \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** No white square without a letter, and at least one letter. Anything but rows of cells is not full. */
function isFull(grid) {
  if (!Array.isArray(grid) || !grid.every(Array.isArray)) return false;
  const cells = grid.flat();
  return cells.every((cell) => cell?.isBlack || cell?.letter) && cells.some((cell) => cell.letter);
}

/**
 * `First version` and `First version (2)` both go on as the first free `First version (N)`. Only 2 to 99 is
 * read as such a number, so the year of `Birthday (2027)` stays.
 */
function numberedName(name, entries) {
  const base = name.replace(/ \(([2-9]|[1-9]\d)\)$/, '');
  const taken = new Set(entries.map((e) => e.name));
  let n = 2;
  while (taken.has(`${base} (${n})`)) n += 1;
  return `${base} (${n})`;
}

/** A usable stored entry: a non-null object with a string `id`. The one home for this rule. */
function isEntry(e) {
  return e !== null && typeof e === 'object' && typeof e.id === 'string';
}

function readArray() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw == null) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/** The legacy blob as an entry, or null if absent / corrupt / not an object. */
function readLegacyEntry() {
  const raw = localStorage.getItem(LEGACY_SAVE_KEY);
  if (raw == null) return null;
  let blob;
  try {
    blob = JSON.parse(raw);
  } catch {
    return null;
  }
  if (blob === null || typeof blob !== 'object' || Array.isArray(blob)) return null;
  let savedAt = EPOCH_ISO;
  if (typeof blob.savedAt === 'string') savedAt = blob.savedAt;
  else if (typeof blob.timestamp === 'string') savedAt = blob.timestamp;
  return { ...blob, id: `legacy-${savedAt}`, name: LEGACY_NAME, savedAt };
}

/**
 * The stored array for a WRITE, which replaces the whole value: unlike
 * readArray, nothing is dropped silently (audit S5-1). A value that does not
 * parse, or is not an array, is first copied to its own backup key, so the
 * write cannot erase grids that only this code failed to read; if that copy
 * throws, the save rejects and the value is untouched. Elements of a readable
 * array that are not entries are still dropped, as before.
 */
/** 32-bit FNV-1a of a string, as 8 hex digits: names a backup by its content. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function readArrayForWrite() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw == null) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed)) {
    // Keyed by the value's hash, not the time: a save that fails after the copy is retried
    // every 30s, and each retry must find its backup rather than add another (PR 150 review).
    const backupKey = `${SAVE_KEY}.unreadable-${fnv1a(raw)}`;
    if (localStorage.getItem(backupKey) !== raw) localStorage.setItem(backupKey, raw);
    return [];
  }
  return parsed.filter(isEntry);
}

/**
 * Current entries plus any legacy entry merged in. `pending` is true while the
 * legacy key still has to be removed after an array write. `forWrite` reads
 * through readArrayForWrite.
 */
function readState({ forWrite = false } = {}) {
  const entries = forWrite ? readArrayForWrite() : readArray();
  const legacy = readLegacyEntry();
  if (!legacy) return { entries, pending: false, needsWrite: false };
  if (entries.some((e) => e.id === legacy.id)) {
    // Interrupted earlier: the entry is already in the array; only the removal is left.
    return { entries, pending: true, needsWrite: false };
  }
  const at = entries.findIndex((e) => typeof e.savedAt !== 'string' || e.savedAt < legacy.savedAt);
  const merged = at === -1 ? [...entries, legacy] : [...entries.slice(0, at), legacy, ...entries.slice(at)];
  return { entries: merged, pending: true, needsWrite: true };
}

function dropLegacyKey() {
  try {
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch {
    // The entry is in the array already; the id makes the next pass a no-op upsert.
  }
}

/**
 * Run `fn` (a whole synchronous read-and-write) inside the cross-tab lock
 * `SAVE_KEY` when `navigator.locks` exists, so two tabs' read-modify-writes
 * serialise (novice-readiness spec 0.2.8 §3.4; Greptile #77 storage.js:171).
 * Without it (older browsers, jsdom) the call runs as before and two tabs can
 * still lose each other's entry — a known residual, not closed here.
 */
function withLock(fn) {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks && typeof locks.request === 'function') return locks.request(SAVE_KEY, fn);
  return Promise.resolve().then(fn);
}

/**
 * The whole read of `list`, run INSIDE the lock: re-read (another tab may have migrated
 * meanwhile) and finish any pending legacy migration.
 */
function readEntriesInLock() {
  const { entries, pending } = readState();
  if (!pending) return entries;
  try {
    // The migration write replaces the array too, so it backs up what a read drops (S5-1).
    const write = readState({ forWrite: true });
    if (write.needsWrite) localStorage.setItem(SAVE_KEY, JSON.stringify(write.entries));
    dropLegacyKey();
  } catch {
    // Near the quota: keep the legacy key; the merged entries are still readable.
  }
  return entries;
}

/**
 * All saved grids, newest first. Never rejects: any read failure resolves `[]`
 * (novice-readiness spec 0.2.8 §3.4, M1). A legacy migration whose write fails
 * still returns the merged readable entries and keeps the legacy key, so a later
 * read retries it (Greptile #77 storage.js:126).
 * `{ ordered: true }` always reads inside the lock, so the read queues behind this tab's
 * pending saves and sees what they wrote (Open saved of the open document's own entry,
 * Phase 6R re-review N1). Without it a clean read skips the lock.
 * @param {{ordered?: boolean}} [opts]
 * @returns {Promise<object[]>}
 */
export function list({ ordered = false } = {}) {
  return Promise.resolve()
    .then(() => {
      if (ordered) return withLock(readEntriesInLock);
      const first = readState();
      if (!first.pending) return first.entries;
      return withLock(readEntriesInLock);
    })
    .catch(() => []);
}

/**
 * The newest saved grid, or `null` if there is none. Never rejects.
 *
 * With a function `pred`, the newest entry for which `pred(entry)` is truthy
 * instead, else `null` (#84: restore falls back past an entry it cannot adopt
 * to an older one). An entry for which `pred` throws counts as not matching and
 * the search continues, so one bad entry cannot hide older good ones. Without
 * `pred` the newest entry is returned as before.
 * @param {(entry: object) => boolean} [pred]
 * @returns {Promise<object|null>}
 */
export function load(pred) {
  return list().then((entries) => {
    if (typeof pred !== 'function') return entries[0] ?? null;
    return (
      entries.find((entry) => {
        try {
          return Boolean(pred(entry));
        } catch {
          return false;
        }
      }) ?? null
    );
  });
}

/**
 * Upsert `doc` by `doc.id` (stamped with a fresh ISO `savedAt`) at the front.
 * Name: `opts.name`, else the stored entry's, else the default name. An `opts.name` that differs
 * from a stored entry's own name writes a new entry under a fresh id and leaves that entry as it
 * was, unless its name is still the automatic one, which is renamed (Arthur, 2026-12-22, replacing
 * the rename of novice-readiness spec 0.2.7 §3.4 G3); `forked` is then true too. When
 * `opts.expectedSavedAt` is a string and the stored entry's `savedAt` differs,
 * a new entry `<name> (copy)` (the chosen name) is written under a fresh id
 * instead (S4, P16) and `opts.replaceEntryId` is NOT applied, so the other entry
 * survives (novice-readiness spec 0.2.8 §3.4, M2). A stored entry whose grid is full is never
 * written over by a grid that is not (novice-readiness spec 0.2.38 §3.4, P12): `doc` goes under a
 * fresh id, and `kept` is the name of the entry left as it was. A save whose entry no longer
 * exists writes it under its own id; it does not fork (Q1). The whole
 * read-and-write runs inside the cross-tab lock when available.
 *
 * `doc` and `opts` may each be a function: it is called INSIDE the lock, immediately before
 * the write, so a caller that waits for the lock reads its `expectedSavedAt` and snapshots
 * its document when the save executes, not when it was requested (spec 0.2.9 §3.4 (S4);
 * Phase 6R review I1).
 * @param {object|(() => object)} doc  serializable grid document carrying a stable `id`
 * @param {{name?: string, expectedSavedAt?: string|null, replaceEntryId?: string}
 *   |(() => object)} [opts]
 * @returns {Promise<{savedAt: string, id: string, name: string, forked: boolean, kept: string|null}>}
 *   rejects if a write throws
 */
export function save(doc, opts = {}) {
  return withLock(() => {
    const resolvedDoc = typeof doc === 'function' ? doc() : doc;
    const resolvedOpts = typeof opts === 'function' ? opts() : opts;
    return writeEntry(resolvedDoc, resolvedOpts);
  });
}

/**
 * The synchronous variant for leaving the page ONLY (`beforeunload` and `pagehide`): the same read, S4 fork rule and
 * write as `save`, but outside `navigator.locks` and completed before it returns (a lock
 * grant needs a round trip a closing page may not survive; the two-tab race on this one
 * path is accepted). novice-readiness spec 0.2.9 §3.4 (Leaving the page). Throws if a
 * write throws.
 * @returns {{savedAt: string, id: string, name: string, forked: boolean, kept: string|null}}
 */
export function saveSync(doc, opts = {}) {
  return writeEntry(doc, opts);
}

/**
 * Whether a saved grid holds the document `id`: read at once and outside the lock, as `saveSync` writes, since a page
 * being left cannot wait (novice-readiness spec 0.2.40 §3.4, Leaving the page). A storage that cannot be read holds none.
 * @returns {boolean}
 */
export function holds(id) {
  try {
    return readState().entries.some((e) => e.id === id);
  } catch {
    return false;
  }
}

function writeEntry(doc, opts) {
  const now = new Date();
  const savedAt = now.toISOString();
  const { entries, pending } = readState({ forWrite: true });
  const stored = entries.find((e) => e.id === doc.id);

  let id = doc.id;
  const name = opts.name ?? stored?.name ?? defaultName(doc.size, now);
  let finalName = name;
  let conflict = false;
  let copy = false;
  let kept = null;
  const newName = stored !== undefined && opts.name !== undefined && opts.name !== stored.name;
  if (typeof opts.expectedSavedAt === 'string' && stored && stored.savedAt !== opts.expectedSavedAt) {
    conflict = true;
    id = mintDocId();
    finalName = `${name} (copy)`;
  } else if (newName && !AUTOMATIC_NAME.test(stored.name)) {
    // A new name keeps the version it was saved from; the open grid goes on as the new entry.
    copy = true;
    id = mintDocId();
  } else if (stored && isFull(stored.grid) && !isFull(doc.grid)) {
    kept = stored.name;
    id = mintDocId();
    if (!newName) {
      const fresh = defaultName(doc.size, now);
      const freshIsFree = !entries.some((e) => e.name === fresh);
      finalName = AUTOMATIC_NAME.test(kept) && freshIsFree ? fresh : numberedName(kept, entries);
    }
  }

  const rest = entries.filter((e) => e.id !== id && (conflict || e.id !== opts.replaceEntryId));
  // A throw here (quota exceeded, unserializable value) rejects the returned
  // promise — intentional; the machine's error path relies on it. The legacy
  // key is then left in place.
  localStorage.setItem(SAVE_KEY, JSON.stringify([{ ...doc, id, name: finalName, savedAt }, ...rest]));
  if (pending) dropLegacyKey();
  return { savedAt, id, name: finalName, forked: conflict || copy || kept !== null, kept };
}

/**
 * Delete the entry with `id`. An unknown id resolves and changes nothing.
 * Runs inside the cross-tab lock when available.
 * @returns {Promise<void>}
 */
export function remove(id) {
  return withLock(() => {
    const { entries, pending } = readState({ forWrite: true });
    const rest = entries.filter((e) => e.id !== id);
    if (rest.length === entries.length && !pending) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify(rest));
    if (pending) dropLegacyKey();
  });
}

export default { list, load, save, saveSync, holds, remove, defaultName, formatStamp, SAVE_KEY, LEGACY_SAVE_KEY };
