/**
 * useAreaWords — the words of the selected entry that have a fill of the marked area behind them
 * (section 7 (b) of docs/superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md).
 *
 * There is a question only while the entry has an empty square inside the rectangle. An answer belongs to one
 * question by useRankedWords' rules: it is stored with the question's signature and shown only while that is still
 * the question, and while an autofill runs (`paused`) the question is held as it was. A search can take ten seconds and
 * the browser has few connections, so the request of a question that has changed is dropped.
 *
 * `verdictsEpoch` counts the changes of the verdicts: the signature carries it, so that a change asks again, and the
 * request does not.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { areaCellsOf } from '../lib/areaFill';
import { slotAt } from './useGridGeometry';
import { RANK_WAIT_MS } from './useRankedWords';

const MIN_ENTRY = 3;
// The line under the grid already says why nothing was searched.
const NOT_SEARCHED = ['no_word', 'dead_end'];

function signatureOf(grid, gridSize, wordlists, selectedCell, area, minScore, anyScoreUpTo, verdictsEpoch) {
  const cells = areaCellsOf(grid, area);
  if (cells.length === 0 || !selectedCell) return null;
  const direction = selectedCell.direction || 'across';
  const slot = slotAt(grid, selectedCell.row, selectedCell.col, direction);
  const inside = new Set(cells.map(String));
  if (slot.length < MIN_ENTRY || !slot.cells.some((cell) => inside.has(String(cell)))) return null;
  const question = {
    grid: toCliStrings(grid),
    size: gridSize,
    wordlists,
    cells,
    differIn: [...slot.cells[0], direction],
    ...(minScore !== null ? { minScore } : {}),
    ...(anyScoreUpTo !== null ? { anyScoreUpTo } : {}),
  };
  return JSON.stringify([question, verdictsEpoch]);
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], selectedCell: object|null, area: object|null,
 *   minScore?: number|null, anyScoreUpTo?: number|null, paused?: boolean, verdictsEpoch?: number}} params `area` is
 *   the rectangle, null when none is marked or nothing should be asked.
 * @returns {{sig: string, status: 'searching'|'failed'|'done', words: object[], complete: boolean, ended?: string,
 *   fills: object[], shared: Map<string, string>|null}|null} null when there is no block to show. `words` are the
 *   command's `differ_in_words`, each with its place in `fills`; `shared` has the letters they all have, by "row-col".
 */
export function useAreaWords({ grid, gridSize, wordlists, selectedCell, area, minScore = null, anyScoreUpTo = null, paused = false, verdictsEpoch = 0 }) {
  const [answer, setAnswer] = useState(null); // { sig, resp } | { sig, failed: true } | null

  const live = useMemo(
    () => signatureOf(grid, gridSize, wordlists, selectedCell, area, minScore, anyScoreUpTo, verdictsEpoch),
    // `wordlists` is compared by value, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, gridSize, wordlists.join('\n'), selectedCell?.row, selectedCell?.col, selectedCell?.direction, area, minScore, anyScoreUpTo, verdictsEpoch]
  );
  const held = useRef(live);
  if (!paused) held.current = live;
  const sig = held.current;

  useEffect(() => {
    setAnswer(null);
    if (sig === null) return undefined;
    const request = new AbortController();
    const { signal } = request;
    const [question] = JSON.parse(sig);
    const wait = setTimeout(() => {
      api.searchArea(question, { signal }).then(
        (resp) => signal.aborted || setAnswer({ sig, resp }),
        () => signal.aborted || setAnswer({ sig, failed: true })
      );
    }, RANK_WAIT_MS);
    return () => {
      clearTimeout(wait);
      request.abort();
    };
  }, [sig]);

  return useMemo(() => {
    if (sig === null) return null;
    const nothing = { sig, words: [], complete: false, fills: [], shared: null };
    if (answer?.sig !== sig) return { ...nothing, status: 'searching' };
    if (answer.failed) return { ...nothing, status: 'failed' };
    const { ended, fills, differ_in_words: words, differ_in_complete: complete, shared_letters: shared } = answer.resp;
    if (NOT_SEARCHED.includes(ended)) return null;
    return {
      sig,
      status: 'done',
      ended,
      fills,
      words,
      complete,
      shared: shared.length > 0 ? new Map(shared.map(([row, col, letter]) => [`${row}-${col}`, letter])) : null,
    };
  }, [sig, answer]);
}

export default useAreaWords;
