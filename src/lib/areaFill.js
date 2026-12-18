/**
 * areaFill — the pure parts of "Fill an area" (plan of 2026-12-18, item B,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): which cells are asked about,
 * and what Accept writes.
 */
import { slotAt } from '../hooks/useGridGeometry';

/**
 * The area the Fill button asks about (the plan's option 3B, until the drag of step 3): the empty
 * cells of the selected entry and of the entries crossing it, once each, in reading order, as
 * [row, col] pairs. Empty with no grid, no selection or a selection on a black square.
 */
export function areaCellsOf(grid, selectedCell) {
  if (!grid || !selectedCell) return [];
  const { row, col, direction } = selectedCell;
  const crossing = direction === 'across' ? 'down' : 'across';
  const keys = new Set();
  for (const [r, c] of slotAt(grid, row, col, direction).cells) {
    keys.add(r * grid.length + c);
    for (const [cr, cc] of slotAt(grid, r, c, crossing).cells) keys.add(cr * grid.length + cc);
  }
  return [...keys]
    .sort((a, b) => a - b)
    .map((key) => [Math.floor(key / grid.length), key % grid.length])
    .filter(([r, c]) => !grid[r][c].letter);
}

/**
 * Accept: each of `letters` ({row, col, letter}) written into its cell as an autofilled letter
 * (`isAutofilled: true`: a later whole-grid autofill may change it). A cell that is black or no
 * longer empty is left as it is, and so is every other cell; nothing written gives the input grid
 * back. Unlike the writers of gridEdits.js, whose letters are the user's own.
 */
export function writeAreaLetters(grid, letters) {
  let next = null;
  for (const { row, col, letter } of letters) {
    const cell = grid[row] && grid[row][col];
    if (!cell || cell.isBlack || cell.letter) continue;
    if (!next) next = grid.slice();
    if (next[row] === grid[row]) next[row] = grid[row].slice();
    next[row][col] = { ...cell, letter, isAutofilled: true, isBlocked: false };
  }
  return next || grid;
}
