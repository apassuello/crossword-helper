/**
 * useReview — the review of the grid as it stands (fill design, package 4, section 6.3): its finished
 * entries, worst first, and the words it repeats, from POST /api/grid/review.
 *
 * As in useRankedWords, an answer belongs to the question it was asked for: it is stored with the
 * signature of the grid, the ticked lists and the theme set, shown only while that is still the
 * question, and dropped when a newer question has been asked. While an autofill runs (`paused`) the
 * question is held as it was.
 *
 * `status` is one of 'none' (no grid yet), 'waiting' (`answer` is the last answer, about the grid as it
 * was, or null), 'ready' (`answer` holds the command's answer) and 'failed' (`message` says why).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { themeSetOf } from '../lib/gridEdits';

export const REVIEW_WAIT_MS = 250;

function questionOf(grid, gridSize, wordlists, theme) {
  if (!grid) return null;
  const payload = { grid: toCliStrings(grid), size: gridSize, wordlists };
  const set = themeSetOf(theme);
  if (set !== null) payload.theme = set;
  return { payload, sig: JSON.stringify(payload) };
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], theme: object|null, paused?: boolean}} params
 * @returns {{status: string, answer: object|null, message: string}}
 */
export function useReview({ grid, gridSize, wordlists, theme, paused = false }) {
  const [shown, setShown] = useState(null); // { sig, answer } or { sig, message }
  const tokenRef = useRef(0);

  const live = useMemo(
    () => questionOf(grid, gridSize, wordlists, theme),
    // `wordlists` is compared by value, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, gridSize, wordlists.join('\n'), theme]
  );
  const held = useRef(live);
  if (!paused) held.current = live;
  const question = held.current;
  const sig = question ? question.sig : null;

  const questionRef = useRef(question);
  questionRef.current = question;

  useEffect(() => {
    tokenRef.current += 1; // outdates every answer still on its way
    if (sig === null) return undefined;
    const token = tokenRef.current;
    const wait = setTimeout(() => {
      const asked = questionRef.current;
      api.reviewGrid(asked.payload).then(
        (answer) => {
          if (token === tokenRef.current) setShown({ sig: asked.sig, answer });
        },
        (error) => {
          if (token === tokenRef.current) setShown({ sig: asked.sig, message: error?.message || '' });
        }
      );
    }, REVIEW_WAIT_MS);
    return () => clearTimeout(wait);
  }, [sig]);

  if (sig === null) return { status: 'none', answer: null, message: '' };
  // While the next answer is asked for, the last one stays, so that the list does not blank at each edit.
  if (!shown || shown.sig !== sig) return { status: 'waiting', answer: (shown && shown.answer) || null, message: '' };
  if (shown.answer) return { status: 'ready', answer: shown.answer, message: '' };
  return { status: 'failed', answer: null, message: shown.message };
}

export default useReview;
