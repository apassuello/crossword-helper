/**
 * gridMoves against tests/fixtures/swap_cases.json, the table that `crossword grid-report --swap` is tested
 * with as well (cli/tests/unit/test_grid_report_swap.py), so that the two sets of rules cannot drift apart.
 *
 * Rows and columns are counted from 0, and the table names each entry by its first square.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { swapChoices, swapThemeWords } from '../gridMoves';

const FIXTURE = path.resolve(__dirname, '../../..', 'tests/fixtures/swap_cases.json');
const cases = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).cases;

const gridOf = (rows, locks) =>
  rows.map((row, r) =>
    [...row].map((ch, c) => ({
      letter: ch === '#' || ch === '.' ? '' : ch,
      isBlack: ch === '#',
      isThemeLocked: locks[r][c] === '*',
      number: null,
      isError: false,
      isAutofilled: false,
      isBlocked: false,
    }))
  );

const rowsOf = (grid) =>
  grid.map((row) => row.map((cell) => (cell.isBlack ? '#' : cell.letter || '.')).join(''));
const locksOf = (grid) => grid.map((row) => row.map((cell) => (cell.isThemeLocked ? '*' : '.')).join(''));
const placeOf = ({ row, col, direction }) => [row, col, direction];
const asPlace = ([row, col, direction]) => ({ row, col, direction });

const offers = (grid, first, second) =>
  swapChoices(grid, ...first).some((entry) => placeOf(entry).join() === second.join());

describe('the shared table of swaps', () => {
  it('holds 22 cases, each with one kind of answer', () => {
    expect(cases.length).toBe(22);
    for (const c of cases) {
      expect(['after', 'blocked', 'offered'].filter((key) => key in c), c.name).toHaveLength(1);
      if ('offered' in c) expect(c.offered, c.name).toBe(false);
    }
  });

  it.each(cases.filter((c) => c.offered === false))('$name: not offered', (c) => {
    expect(offers(gridOf(c.rows, c.locks), c.first, c.second)).toBe(false);
  });

  it.each(cases.filter((c) => c.after))('$name: done', (c) => {
    const grid = gridOf(c.rows, c.locks);
    expect(offers(grid, c.first, c.second)).toBe(true);
    const out = swapThemeWords(grid, {}, asPlace(c.first), asPlace(c.second));
    expect(out.blocked).toEqual([]);
    expect(rowsOf(out.grid)).toEqual(c.after);
    expect(locksOf(out.grid)).toEqual(c.locks);
  });

  it.each(cases.filter((c) => c.blocked))('$name: refused', (c) => {
    const grid = gridOf(c.rows, c.locks);
    expect(offers(grid, c.first, c.second)).toBe(true);
    const out = swapThemeWords(grid, {}, asPlace(c.first), asPlace(c.second));
    expect(out.blocked.map(placeOf)).toEqual(c.blocked);
    expect(rowsOf(out.grid)).toEqual(c.rows);
  });
});
