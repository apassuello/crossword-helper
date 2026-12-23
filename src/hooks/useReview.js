/**
 * useReview — the review of the grid (`crossword review`, docs/specs/CLI_SPEC.md): its finished entries,
 * worst first, the words it repeats and the squares where two obscure entries cross, from
 * POST /api/grid/review.
 *
 * The review is asked for when the panel opens, and again only when `again` is called or `verdictsEpoch`, the
 * count of changes of the verdicts, moves. An edit does not ask: a list worked through entry by entry must not
 * move while the constructor edits, the rule of his "2. b)" of 2026-12-14
 * (docs/out-of-scope/theme-suggestions-fetched-while-typing.md). A change of the grid, the ticked lists or the
 * theme set leaves the last answer in place, `outdated`. An answer to a question that is no longer the newest
 * one asked is dropped.
 *
 * `status` is one of 'none' (no grid yet), 'waiting' (asked; `answer` is the last answer, or null),
 * 'ready', 'outdated' (`answer` is about the grid as it was) and 'failed' (`message` says why).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { themeSetOf } from '../lib/gridEdits';

function questionOf(grid, gridSize, wordlists, theme) {
  if (!grid) return null;
  const payload = { grid: toCliStrings(grid), size: gridSize, wordlists };
  const set = themeSetOf(theme);
  if (set !== null) payload.theme = set;
  return { payload, sig: JSON.stringify(payload) };
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], theme: object|null,
 *   verdictsEpoch?: number}} params
 * @returns {{status: string, answer: object|null, message: string, again: () => void}}
 */
export function useReview({ grid, gridSize, wordlists, theme, verdictsEpoch = 0 }) {
  const [shown, setShown] = useState(null); // { sig, answer } or { sig, message }
  const [asking, setAsking] = useState(false);
  const tokenRef = useRef(0);

  const live = useMemo(
    () => questionOf(grid, gridSize, wordlists, theme),
    // `wordlists` is compared by value, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, gridSize, wordlists.join('\n'), theme]
  );
  const liveRef = useRef(live);
  liveRef.current = live;

  const again = useCallback(() => {
    const asked = liveRef.current;
    if (!asked) return;
    tokenRef.current += 1;
    const token = tokenRef.current;
    const settle = (next) => {
      if (token !== tokenRef.current) return;
      setShown({ sig: asked.sig, ...next });
      setAsking(false);
    };
    setAsking(true);
    api.reviewGrid(asked.payload).then(
      (answer) => settle({ answer }),
      (error) => settle({ message: error?.message || '' })
    );
  }, []);

  const hasGrid = live !== null;
  useEffect(() => {
    if (hasGrid) again();
    return () => {
      tokenRef.current += 1; // an answer arriving after the panel closed is dropped
    };
  }, [hasGrid, again, verdictsEpoch]);

  const answer = (shown && shown.answer) || null;
  if (!hasGrid) return { status: 'none', answer: null, message: '', again };
  if (asking || !shown) return { status: 'waiting', answer, message: '', again };
  if (!shown.answer) return { status: 'failed', answer: null, message: shown.message, again };
  return { status: shown.sig === live.sig ? 'ready' : 'outdated', answer, message: '', again };
}

export default useReview;
