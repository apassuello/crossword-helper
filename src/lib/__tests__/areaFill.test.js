/**
 * Tests for src/lib/areaFill.js (plan of 2026-12-18, item B, step 2,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): which cells the Fill button
 * asks about, and what Accept writes.
 */
import { describe, it, expect } from 'vitest';
import { areaCellsOf, writeAreaLetters } from '../areaFill';
import { gridFromRows } from '../../hooks/__tests__/gridFixtures';

// Two columns on the left, two on the right, joined by row 2.
const ROWS = ['..#..', '..#..', '.....', '..#..', '..#..'];
const LEFT_10 = [0, 1, 2, 3, 4].flatMap((r) => [[r, 0], [r, 1]]);

describe('areaCellsOf', () => {
  it('is the empty cells of the selected entry and of the entries crossing it, once each, in reading order', () => {
    const cells = areaCellsOf(gridFromRows(ROWS), { row: 0, col: 1, direction: 'across' });

    expect(cells).toEqual(LEFT_10);
  });

  it('follows the selected direction', () => {
    // 1 Down (column 0) is crossed by rows 0, 1, 3 and 4 (two cells each) and by row 2 (five).
    const cells = areaCellsOf(gridFromRows(ROWS), { row: 0, col: 0, direction: 'down' });

    expect(cells).toEqual([[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [3, 0], [3, 1], [4, 0], [4, 1]]);
  });

  it('leaves out the cells that hold a letter', () => {
    const rows = ['A.#..', '..#..', '.....', '..#..', '.Z#..'];

    const cells = areaCellsOf(gridFromRows(rows), { row: 0, col: 1, direction: 'across' });

    expect(cells).toEqual(LEFT_10.filter(([r, c]) => !(r === 0 && c === 0) && !(r === 4 && c === 1)));
  });

  it('is empty with no selection, on a black square and without a grid', () => {
    const grid = gridFromRows(ROWS);

    expect(areaCellsOf(grid, null)).toEqual([]);
    expect(areaCellsOf(grid, { row: 0, col: 2, direction: 'across' })).toEqual([]);
    expect(areaCellsOf(null, { row: 0, col: 0, direction: 'across' })).toEqual([]);
  });
});

describe('writeAreaLetters', () => {
  const LETTERS = [
    { row: 0, col: 0, letter: 'A' },
    { row: 0, col: 1, letter: 'B' },
  ];

  it('writes each letter into its empty cell as an autofilled letter', () => {
    const grid = gridFromRows(ROWS);

    const next = writeAreaLetters(grid, LETTERS);

    expect([next[0][0].letter, next[0][1].letter]).toEqual(['A', 'B']);
    expect([next[0][0].isAutofilled, next[0][1].isAutofilled]).toEqual([true, true]);
  });

  it('touches no other cell and never the grid it was given', () => {
    const grid = gridFromRows(ROWS);

    const next = writeAreaLetters(grid, LETTERS);

    expect(grid[0][0].letter).toBe('');
    expect(next[1]).toBe(grid[1]);
    expect(next[0][3]).toBe(grid[0][3]);
  });

  it('leaves a cell that is no longer empty, and a black one, as they are', () => {
    const grid = gridFromRows(['Q.#..', '..#..', '.....', '..#..', '..#..']);

    const next = writeAreaLetters(grid, [...LETTERS, { row: 0, col: 2, letter: 'C' }]);

    expect(next[0][0]).toBe(grid[0][0]);
    expect(next[0][1].letter).toBe('B');
    expect(next[0][2]).toBe(grid[0][2]);
  });

  it('gives the same grid back when nothing is written', () => {
    const grid = gridFromRows(['QR#..', '..#..', '.....', '..#..', '..#..']);

    expect(writeAreaLetters(grid, LETTERS)).toBe(grid);
    expect(writeAreaLetters(grid, [])).toBe(grid);
  });
});
