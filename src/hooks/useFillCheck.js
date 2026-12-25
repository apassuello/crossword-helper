/**
 * useFillCheck — the live fill check (milestone 2 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-2-core.md).
 *
 * Half a second after the last edit, a letter or a black square alike, the grid is sent to
 * `/api/grid/check-fill`. The answer says whether the grid, as it stands, can no longer be
 * filled, and names the entry that became impossible.
 *
 * An answer belongs to the grid it was asked for, and to nothing else:
 *   - What the check reads is the SIGNATURE: size, black squares, letters, the ticked lists, the
 *     minimum score (`null` counts every word), the short-entry cut-off (`null`: none) and the
 *     number of changes made to `My verdicts`, which the question does not carry: the backend
 *     reads the file itself. A rewrite of the grid that changes none of them (renumbering, a red
 *     mark, a lock) asks nothing and keeps the answer.
 *   - The answer is stored with its signature and shown only while that is still the current
 *     one, so an edit takes it off the screen in the same render, before any effect runs.
 *   - Each question holds a token; an answer whose token is no longer the newest is dropped
 *     (the scheme useNumbering uses). The token moves with every question, so the answer to
 *     a grid the user has since left and come back to is dropped as well, and so is one
 *     asked before the check was switched off and on again.
 *
 * A dead end is shown at once, and then asked about a second time, for the words to take back:
 * the placed words whose removal alone would free the grid (`takeBack`, three at most). That
 * search takes one more check per placed word, so it must not hold the amber back. The second
 * question keeps the first one's token, so its answer is dropped by the same rule. If it fails,
 * or never comes, the dead end stays as it is, with no word named.
 *
 * With them it asks for the squares of the dead entry that would free the grid if they were black, each with
 * its mirror (`freeSquares`, three at most; section 5 of the red-square design, below).
 *
 * That second question also carries the squares written since the grid last had no dead end, and its
 * answer names the one whose letter made it: the red square
 * (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 4). The page tells each
 * write of letters through `noteLetters`; every other edit leaves a grid the chain does not know
 * (lib/writtenSquares). Unlike the rest of an answer, the red square stays on screen while the next
 * letters wait for theirs, which moves it or takes it off. A grid the chain does not know forgets both
 * at once, the check switched off or not: a redo, or the next letter, must not bring them back. So does another
 * document (`docEpoch`), whose grid can be the same to the letter; it is asked about again.
 *
 * An answer with no dead end is asked about again too, with `corners`: each corner is searched for a fill of its
 * own, which the check does not do (docs/superpowers/plans/2026-12-25-corner-check.md). That takes up to two
 * seconds a corner, and goes by the rules of the second question at a dead end. A corner without a fill proves that
 * the grid has none, yet the status stays 'clear': the counts and the letters are those of the check.
 *
 * `status` is one of:
 *   'off'        not asked: switched off, an autofill is running, or there is no grid
 *   'waiting'    the grid changed and no answer for it is in yet
 *   'clear'      no dead end found; this never means the grid can be filled. `counts` then
 *                holds, for each open entry, the words it has left after its crossings, and
 *                `tightest` the entry with the fewest (plan of 2026-12-18, item A,
 *                docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md). Both come
 *                in the same answer and leave the screen with it. In every other status
 *                `counts` is empty and `tightest` is null. `corners` is the command's list, empty until
 *                it is in, and `deadCells` the empty squares of the corners that have no fill
 *   'dead'       no fill exists; `entry` is the entry to show, `deadCells` its cells and
 *                `takeBack` the words to take back and `freeSquares` the squares, empty until they are in
 *   'unchecked'  an error, or no answer within five seconds
 *
 * The backend lets the command run far longer than five seconds (the first check of a set of
 * lists prepares them), so an answer can still arrive after 'unchecked'. It counts if it is
 * for the grid on screen.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { NOTHING_WRITTEN, afterLetters, noDeadEndAt, writtenFor } from '../lib/writtenSquares';

export const FILL_CHECK_WAIT_MS = 500;
export const FILL_CHECK_LIMIT_MS = 5000;

const NO_CELLS = new Set();
const NO_WORDS = [];
const NO_COUNTS = [];
const NO_SQUARES = [];
const NO_CORNERS = [];

function emptySquaresOf({ row, col, size }, grid) {
  const keys = [];
  for (let r = row; r < row + size; r++) {
    for (let c = col; c < col + size; c++) {
      if (!grid[r][c].isBlack && !grid[r][c].letter) keys.push(`${r}-${c}`);
    }
  }
  return keys;
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], minScore?: number|null,
 *   anyScoreUpTo?: number|null, enabled?: boolean, docEpoch?: number, verdictsEpoch?: number}} params
 *   `docEpoch` counts document replacements, `verdictsEpoch` changes of the verdicts.
 * @returns {{status: string, entry: object|null, deadCells: Set<string>, takeBack: object[],
 *   freeSquares: {row: number, col: number}[],
 *   corners: {corner: string, row: number, col: number, size: number, state: string}[],
 *   counts: {row: number, col: number, direction: string, count: number}[], tightest: object|null,
 *   redSquare: {row: number, col: number}|null, checked: object|null,
 *   noteLetters: (before: object[][], after: object[][]) => void}}
 *   `deadCells` holds "row-col" keys, the form CrosswordGrid uses; `takeBack` holds entries of
 *   the same form as `entry`; `tightest` is one item of `counts`. `checked` is the question a
 *   'clear' answer was given to, null in every other status. `noteLetters` takes the grid before and after
 *   a write of letters, and is stable.
 */
export function useFillCheck({ grid, gridSize, wordlists, minScore = null, anyScoreUpTo = null, enabled = true, docEpoch = 0, verdictsEpoch = 0 }) {
  const [answer, setAnswer] = useState(null); // { sig, status, entry, takeBack?, freeSquares?, corners? } | null
  const [redSquare, setRedSquare] = useState(null);
  const tokenRef = useRef(0);
  const chainRef = useRef(NOTHING_WRITTEN);
  const epochRef = useRef(docEpoch);
  const noteLetters = useCallback((before, after) => {
    chainRef.current = afterLetters(chainRef.current, toCliStrings(before), toCliStrings(after));
  }, []);

  const gridSig = useMemo(() => (grid ? JSON.stringify(toCliStrings(grid)) : null), [grid]);
  // A layout effect: it runs before another key can add to the chain, and before the old red is painted.
  useLayoutEffect(() => {
    const sameDocument = epochRef.current === docEpoch;
    epochRef.current = docEpoch;
    if (sameDocument && gridSig !== null && writtenFor(chainRef.current, JSON.parse(gridSig)) !== null) return;
    chainRef.current = NOTHING_WRITTEN;
    setRedSquare(null);
  }, [gridSig, docEpoch]);

  const question = useMemo(() => {
    if (!enabled || !grid) return null;
    const payload = { grid: toCliStrings(grid), size: gridSize, wordlists };
    if (minScore !== null) payload.minScore = minScore;
    if (anyScoreUpTo !== null) payload.anyScoreUpTo = anyScoreUpTo;
    return { payload, sig: JSON.stringify([payload, verdictsEpoch]) };
    // `wordlists` is compared by value through the signature below, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, grid, gridSize, wordlists.join('\n'), minScore, anyScoreUpTo, verdictsEpoch]);
  const sig = question ? question.sig : null;

  // The payload of the current signature, read when the wait ends. Two grids with one
  // signature have equal payloads, so the newest is as good as the first.
  const questionRef = useRef(question);
  questionRef.current = question;

  useEffect(() => {
    // Each change of the question outdates the answers still on their way, switching off
    // included: the token moves before the early return, so an answer that lands while the
    // check is off is dropped and cannot show when it is switched on again.
    const token = ++tokenRef.current;
    if (sig === null) return undefined;

    let limit = null;
    const wait = setTimeout(() => {
      limit = setTimeout(() => {
        if (token !== tokenRef.current) return;
        setAnswer({ sig, status: 'unchecked', entry: null });
      }, FILL_CHECK_LIMIT_MS);

      const payload = questionRef.current.payload;
      api.checkFill(payload).then(
        (resp) => {
          if (token !== tokenRef.current) return;
          clearTimeout(limit);
          if (typeof resp?.refuted !== 'boolean') {
            setAnswer({ sig, status: 'unchecked', entry: null });
          } else if (resp.refuted) {
            const dead = { sig, status: 'dead', entry: resp.entry || null };
            setAnswer(dead);
            const written = writtenFor(chainRef.current, payload.grid);
            const second = { ...payload, takeBack: true, freeSquares: true };
            if (written?.length) second.written = written;
            api.checkFill(second).then(
              (again) => {
                if (token !== tokenRef.current) return;
                setRedSquare(again?.went_dead_at || null);
                if (again?.refuted !== true || !Array.isArray(again.take_back)) return;
                setAnswer({ ...dead, takeBack: again.take_back, freeSquares: again.free_squares });
              },
              () => {
                // The dead end stays as shown, with no word named and no square red.
                if (token === tokenRef.current) setRedSquare(null);
              }
            );
          } else {
            chainRef.current = noDeadEndAt(payload.grid);
            setRedSquare(null);
            const clear = {
              sig,
              status: 'clear',
              entry: null,
              counts: Array.isArray(resp.counts) ? resp.counts : NO_COUNTS,
              tightest: resp.tightest || null,
            };
            // The same question asked again keeps what was said of the corners until their new answer.
            setAnswer((before) => (before?.sig === sig && before.corners ? { ...clear, corners: before.corners } : clear));
            api.checkFill({ ...payload, corners: true }).then(
              (again) => {
                if (token === tokenRef.current && Array.isArray(again?.corners)) setAnswer({ ...clear, corners: again.corners });
              },
              () => {
                // The line stays as shown: nothing is said of the corners.
              }
            );
          }
        },
        () => {
          if (token !== tokenRef.current) return;
          clearTimeout(limit);
          setAnswer({ sig, status: 'unchecked', entry: null });
        }
      );
    }, FILL_CHECK_WAIT_MS);

    return () => {
      clearTimeout(wait);
      clearTimeout(limit);
    };
  }, [sig, docEpoch]);

  const current = sig !== null && answer && answer.sig === sig ? answer : null;
  const entry = current ? current.entry : null;
  const corners = (current && current.corners) || NO_CORNERS;
  const deadCells = useMemo(() => {
    if (entry) return new Set(entry.cells.map(([r, c]) => `${r}-${c}`));
    const dead = corners.filter(({ state }) => state === 'no_fill');
    return dead.length > 0 ? new Set(dead.flatMap((corner) => emptySquaresOf(corner, grid))) : NO_CELLS;
  }, [entry, corners, grid]);

  let status = 'off';
  if (sig !== null) status = current ? current.status : 'waiting';
  return {
    status,
    entry,
    deadCells,
    takeBack: (current && current.takeBack) || NO_WORDS,
    freeSquares: (current && current.freeSquares) || NO_SQUARES,
    corners,
    counts: (current && current.counts) || NO_COUNTS,
    tightest: (current && current.tightest) || null,
    redSquare: status === 'waiting' || status === 'dead' ? redSquare : null,
    checked: status === 'clear' ? question.payload : null,
    noteLetters,
  };
}

export default useFillCheck;
