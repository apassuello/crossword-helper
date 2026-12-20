/**
 * What the grid draws for a theme placement suggestion that is not applied: `letters` maps each
 * square of the word ("row-col", the form CrosswordGrid uses) to its letter, and `blacks` holds the
 * squares applying it would make black, as the backend worked them out. Null without a suggestion.
 */
export function placementPreviewOf(suggestion) {
  if (!suggestion) return null;
  const { word, row, col, direction, added_black_squares: added = [] } = suggestion;
  const down = direction === 'down';
  return {
    letters: new Map([...word].map((letter, i) => [down ? `${row + i}-${col}` : `${row}-${col + i}`, letter])),
    blacks: new Set(added.map(([r, c]) => `${r}-${c}`)),
  };
}
