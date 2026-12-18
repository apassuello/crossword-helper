/**
 * areaFill — the pure parts of "Fill an area" (plan of 2026-12-18, item B,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): which cells are asked about,
 * and what Accept writes.
 */

/**
 * The area the Fill button asks about (the plan's option 3A): the empty cells inside the rectangle
 * dragged on the grid, in reading order, as [row, col] pairs. `area` is
 * `{top, left, bottom, right}`, its edges included. Empty with no grid or no rectangle.
 */
export function areaCellsOf(grid, area) {
  if (!grid || !area) return [];
  const cells = [];
  for (let r = area.top; r <= area.bottom; r++) {
    for (let c = area.left; c <= area.right; c++) {
      if (!grid[r][c].isBlack && !grid[r][c].letter) cells.push([r, c]);
    }
  }
  return cells;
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
