/**
 * useSquareLetters — the letters the selected empty square can hold
 * (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 6).
 *
 * `checked` is the question the fill check has just answered with no dead end, null at any other time
 * (useFillCheck), so nothing is asked while he types or while a dead end stands. The same question is sent
 * once more with the square. An answer belongs to one question and one square: it is stored with their
 * signature, shown only while that is still the current one, and dropped when its token is no longer the newest.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

export const SQUARE_LETTERS_WAIT_MS = 250;

/**
 * @param {{checked: object|null, square: {row: number, col: number}|null}} params
 * @returns {{letters: string, timedOut: boolean}|null} null while there is nothing to say: no empty square is
 *   selected, no answer is in, the request failed, or the square is in no entry. `timedOut`: letters can be missing.
 */
export function useSquareLetters({ checked, square }) {
  const [answer, setAnswer] = useState(null); // { sig, letters, timedOut } | null
  const tokenRef = useRef(0);

  const empty = checked !== null && square !== null && checked.grid[square.row]?.[square.col] === '.';
  const sig = empty ? JSON.stringify({ ...checked, lettersAt: [square.row, square.col] }) : null;

  useEffect(() => {
    const token = ++tokenRef.current;
    // The same question asked again can answer differently: the verdicts may have changed in between.
    setAnswer(null);
    if (sig === null) return undefined;
    const wait = setTimeout(() => {
      api.checkFill(JSON.parse(sig)).then(
        (resp) => {
          if (token !== tokenRef.current || typeof resp?.letters !== 'string') return;
          setAnswer({ sig, letters: resp.letters, timedOut: resp.letters_timed_out === true });
        },
        () => {} // no letters are shown, and the check's own line stands
      );
    }, SQUARE_LETTERS_WAIT_MS);
    return () => clearTimeout(wait);
  }, [sig]);

  if (sig === null || answer?.sig !== sig) return null;
  return { letters: answer.letters, timedOut: answer.timedOut };
}

export default useSquareLetters;
