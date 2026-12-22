/**
 * useClueReconcile (clue-authoring spec 0.1.4, section 5.6 "Status display and reconciliation";
 * plan 2026-12-22-clue-checks, points 8 to 11 and "Names").
 *
 * Implements Decision 6 (clue-authoring spec 0.1.4, section 1): the CLI owns the authoritative
 * clue status; the browser's `clueStatuses` is for display only until a reply arrives.
 *
 * While `active` (panel open, no autofill run live) and there is a grid, a request goes out when
 * `active` becomes true and 300 ms after the document signature (`docSigOf`: size, cells, and each
 * clue's key, text and answer) last changed. A reply or a failure counts only if it is that of the
 * newest request sent, the signature the request was built from is the current one and the hook is
 * still active. Going inactive or losing the grid drops what had counted.
 *
 * `statuses`: the reply's, while the signature is still the reply's; a clue missing from the reply
 * shows the browser's status. A failure, a moved-on signature, or an inactive hook shows the
 * browser's statuses for every clue.
 *
 * `checks`: null while inactive, with no grid, before the first reply or failure, and for a reply
 * without `unclued`; `{ failed: true }` after a failure; else the last reply's `unclued`, `containsAnswer`
 * and `notCompared`, whole, with `marks`: the part of `containsAnswer` whose clue text and entry
 * letters are now those of the request. Both a failure and a reply's lists stay through edits until
 * the next reply or failure that counts.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { clueStatuses, parseClueKey } from '../lib/clues';
import { docSigOf } from '../lib/contentSig';
import { slotAt } from './useGridGeometry';

export const RECONCILE_DELAY_MS = 300;

/** Each flagged row as it was asked: its clue text, and its entry's letters as `answer`. */
function rowsAsked(keys, grid, clues) {
  return Object.fromEntries(
    keys.map((key) => {
      const { row, col, dir } = parseClueKey(key);
      return [key, { text: clues[key].text, answer: slotAt(grid, row, col, dir).pattern }];
    })
  );
}

export function useClueReconcile({ grid, gridSize, clues, active }) {
  const sig = grid ? docSigOf(gridSize, grid, clues) : null;
  // The last thing that counted: { failed: true }, or a reply's { sig, statuses, checks }.
  const [last, setLast] = useState(null);

  // Latest inputs, read by timers and replies (never through a stale closure).
  const latest = useRef({});
  latest.current = { grid, gridSize, clues, sig, active };
  const wasActive = useRef(false);
  const sent = useRef(0); // requests sent so far; only the newest one may count

  useEffect(() => {
    const opening = active && !wasActive.current;
    wasActive.current = active;
    if (!active || !grid) {
      setLast(null);
      return undefined;
    }
    let timer = null;
    const send = () => {
      timer = null;
      const cur = latest.current;
      if (!cur.grid) return;
      const requestSig = cur.sig;
      const request = ++sent.current;
      const stillCurrent = () =>
        sent.current === request && latest.current.active && latest.current.sig === requestSig;
      api
        .checkClues({ size: cur.gridSize, grid: toCliStrings(cur.grid), clues: cur.clues })
        .then(
          (res) => {
            if (!stillCurrent()) return;
            const checks = res && res.unclued && {
              unclued: res.unclued,
              containsAnswer: res.contains_answer,
              notCompared: res.not_compared,
              asked: rowsAsked(Object.keys(res.contains_answer), cur.grid, cur.clues),
            };
            setLast({ sig: requestSig, statuses: (res && res.statuses) || {}, checks });
          },
          () => {
            if (stillCurrent()) setLast({ failed: true });
          }
        );
    };
    if (opening) send();
    else timer = setTimeout(send, RECONCILE_DELAY_MS);
    return () => {
      if (timer !== null) clearTimeout(timer);
    };
  }, [active, sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const statuses = useMemo(() => {
    if (!grid) return {};
    const browser = clueStatuses(grid, clues);
    if (!active || !last || last.sig !== sig) return browser;
    const out = {};
    for (const key of Object.keys(browser)) {
      out[key] = Object.prototype.hasOwnProperty.call(last.statuses, key)
        ? last.statuses[key]
        : browser[key];
    }
    return out;
  }, [grid, clues, active, last, sig]);

  const checks = useMemo(() => {
    if (!active || !grid || !last) return null;
    if (last.failed) return { failed: true };
    if (!last.checks) return null;
    const { asked, ...whole } = last.checks;
    // 'ok' here says the entry at the key still holds the letters the check was asked with.
    const letters = clueStatuses(grid, asked);
    const marks = Object.fromEntries(
      Object.entries(whole.containsAnswer).filter(
        ([key]) => letters[key] === 'ok' && clues[key]?.text === asked[key].text
      )
    );
    return { ...whole, marks };
  }, [grid, clues, active, last]);

  return { statuses, checks };
}
