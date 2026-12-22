/**
 * usePartnerSlot — the place that faces the theme word just put on the grid, with the entries of the set that
 * fit there (`crossword theme partner`; owner's ruling of 2026-12-22).
 *
 * `wordIn` is asked about once. The answer shows until the grid, the set or the document changes, a fill
 * starts, or `hide` is called, and it does not come back when the change is undone.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { squaresSigOf, themeForCommands } from '../lib/gridEdits';

/**
 * @returns {{slot: {word, place, entries}|null, squares: Set<string>|null, wordIn: Function, hide: Function}}
 *   `squares` holds the "row-col" keys of the place; `wordIn({ row, col, direction })` says where a theme word
 *   has just gone in, and is called with the state updates that put it there.
 */
export function usePartnerSlot({ grid, gridSize, themeSet, docEpoch, enabled }) {
  const [asked, setAsked] = useState(null); // { row, col, direction }, a new object per word
  const [slot, setSlot] = useState(null);
  const tokenRef = useRef(0);

  const theme = themeForCommands(themeSet);
  const signature = JSON.stringify([docEpoch, theme, squaresSigOf(grid)]);

  // Before the request's effect: the change that puts the word in runs both, in this order.
  useEffect(() => {
    tokenRef.current += 1;
    setSlot(null);
  }, [signature, enabled]);

  useEffect(() => {
    if (!asked || !enabled || !theme) return;
    const token = tokenRef.current;
    api.themePartner({ grid: toCliStrings(grid), size: gridSize, theme, ...asked }).then(
      (found) => {
        if (token === tokenRef.current && found?.place && found.entries?.length > 0) setSlot(found);
      },
      () => {} // the word is in, and nothing was asked for
    );
    // The grid and the set are those of the render that `asked` came with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  const wordIn = useCallback(({ row, col, direction }) => setAsked({ row, col, direction }), []);
  const hide = useCallback(() => {
    tokenRef.current += 1;
    setSlot(null);
  }, []);

  const squares = useMemo(() => {
    if (!slot) return null;
    const { row, col, direction, length } = slot.place;
    const down = direction === 'down';
    return new Set(Array.from({ length }, (_, i) => (down ? `${row + i}-${col}` : `${row}-${col + i}`)));
  }, [slot]);

  return { slot, squares, wordIn, hide };
}

export default usePartnerSlot;
