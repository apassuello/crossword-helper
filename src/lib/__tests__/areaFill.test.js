/**
 * Tests for src/lib/areaFill.js (plan of 2026-12-18, item B,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): which cells the Fill button
 * asks about, and what Accept writes.
 */
import { describe, it, expect } from 'vitest';
import { areaCellsOf, lettersToWrite, writeAreaLetters } from '../areaFill';
import { gridFromRows } from '../../hooks/__tests__/gridFixtures';

// Two columns on the left, two on the right, joined by row 2.
const ROWS = ['..#..', '..#..', '.....', '..#..', '..#..'];

describe('areaCellsOf', () => {
  it('is the empty cells inside the rectangle, its edges included, in reading order', () => {
    const cells = areaCellsOf(gridFromRows(ROWS), { top: 1, left: 1, bottom: 2, right: 3 });

    expect(cells).toEqual([[1, 1], [1, 3], [2, 1], [2, 2], [2, 3]]);
  });

  it('leaves out the cells that hold a letter', () => {
    const cells = areaCellsOf(gridFromRows(['A.#..', '..#..', '.....', '..#..', '..#..']), { top: 0, left: 0, bottom: 1, right: 1 });

    expect(cells).toEqual([[0, 1], [1, 0], [1, 1]]);
  });

  it('is empty with no rectangle and without a grid', () => {
    expect(areaCellsOf(gridFromRows(ROWS), null)).toEqual([]);
    expect(areaCellsOf(null, { top: 0, left: 0, bottom: 0, right: 0 })).toEqual([]);
  });
});

describe('lettersToWrite', () => {
  // Rows and columns of a word count from 1, as the assistant's tools give them.
  const word = (row, col, direction, letters) => ({ row, col, direction, word: letters });

  it('is each letter of the words whose square is empty, once, counted from zero', () => {
    const grid = gridFromRows(['A.#..', '..#..', '.....', '..#..', '..#..']);

    expect(lettersToWrite(grid, [word(1, 1, 'across', 'AB'), word(1, 1, 'down', 'ACD'), word(1, 2, 'down', 'BE')])).toEqual([
      { row: 0, col: 1, letter: 'B' },
      { row: 1, col: 0, letter: 'C' },
      { row: 2, col: 0, letter: 'D' },
      { row: 1, col: 1, letter: 'E' },
    ]);
  });

  it('is nothing once the words are in the grid, and null when one of them no longer fits it', () => {
    expect(lettersToWrite(gridFromRows(['AB#..', '..#..', '.....', '..#..', '..#..']), [word(1, 1, 'across', 'AB')])).toEqual([]);
    expect(lettersToWrite(gridFromRows(['AX#..', '..#..', '.....', '..#..', '..#..']), [word(1, 1, 'across', 'AB')])).toBeNull();
    expect(lettersToWrite(gridFromRows(ROWS), [word(1, 2, 'across', 'AB')])).toBeNull();
    expect(lettersToWrite(gridFromRows(ROWS), [word(3, 5, 'across', 'AB')])).toBeNull();
    expect(lettersToWrite(null, [word(1, 1, 'across', 'AB')])).toBeNull();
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
