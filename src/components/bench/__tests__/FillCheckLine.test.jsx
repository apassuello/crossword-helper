/**
 * The line under the grid that reports the live fill check (milestone 2 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-2-core.md, "What he sees" and "When it cannot tell").
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import FillCheckLine, { entryLabel, fillCheckMessage } from '../FillCheckLine';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const numbered = () => {
  const grid = gridFromRows(['...#.', '...#.', '.....', '#....', '.#...']);
  grid[2][0] = { ...grid[2][0], number: 23 };
  grid[0][4] = { ...grid[0][4], number: 14 };
  grid[3][1] = { ...grid[3][1], number: 20 };
  grid[0][2] = { ...grid[0][2], number: 3 };
  return grid;
};

const across23 = { row: 2, col: 0, direction: 'across', length: 5, pattern: '?????', cells: [] };
const down14 = { row: 0, col: 4, direction: 'down', length: 5, word: 'ARISE', cells: [] };
const across20 = { row: 3, col: 1, direction: 'across', length: 4, word: 'EARN', cells: [] };
const down3 = { row: 0, col: 2, direction: 'down', length: 5, word: 'TRIES', cells: [] };

describe('entryLabel', () => {
  it('is the number on the entry\'s first cell and its direction', () => {
    expect(entryLabel(across23, numbered())).toBe('23 Across');
    expect(entryLabel(down14, numbered())).toBe('14 Down');
  });

  it('falls back to the place of the first cell, counted from 1, when that cell has no number', () => {
    const grid = gridFromRows(['...#.', '...#.', '.....', '#....', '.#...']);
    expect(entryLabel(across23, grid)).toBe('the across entry at row 3, column 1');
    expect(entryLabel(across23, null)).toBe('the across entry at row 3, column 1');
  });
});

describe('fillCheckMessage', () => {
  const grid = numbered();

  it('names the entry that became impossible', () => {
    expect(fillCheckMessage({ status: 'dead', entry: across23 }, grid)).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
  });

  it('adds the words to take back: one, two, three', () => {
    const say = (takeBack) => fillCheckMessage({ status: 'dead', entry: across23, takeBack }, grid);
    expect(say([down14])).toBe("This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down would free it.");
    expect(say([down14, across20])).toBe(
      "This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down or 20 Across would free it."
    );
    expect(say([down14, across20, down3])).toBe(
      "This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down, 20 Across or 3 Down would free it."
    );
    expect(say([])).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
  });

  it('never says the grid can be filled', () => {
    expect(fillCheckMessage({ status: 'clear', entry: null }, grid)).toBe('No dead end found.');
  });

  it('says so when the grid was not checked', () => {
    expect(fillCheckMessage({ status: 'unchecked', entry: null }, grid)).toBe('Not checked.');
  });

  it('says nothing while waiting or switched off', () => {
    expect(fillCheckMessage({ status: 'waiting', entry: null }, grid)).toBe('');
    expect(fillCheckMessage({ status: 'off', entry: null }, grid)).toBe('');
  });
});

describe('FillCheckLine', () => {
  it('renders the message in a status line that carries the check\'s state', () => {
    const { container } = render(<FillCheckLine check={{ status: 'dead', entry: across23 }} grid={numbered()} />);
    const p = container.querySelector('p.xw-fill-check');
    expect(p.textContent).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
    expect(p.getAttribute('role')).toBe('status');
    expect(p.getAttribute('data-status')).toBe('dead');
  });

  it('keeps its place under the grid when it has nothing to say', () => {
    const { container } = render(<FillCheckLine check={{ status: 'waiting', entry: null }} grid={numbered()} />);
    const p = container.querySelector('p.xw-fill-check');
    expect(p).not.toBeNull();
    expect(p.textContent).toBe('');
  });

  it('is not rendered when the check is switched off', () => {
    const { container } = render(<FillCheckLine check={{ status: 'off', entry: null }} grid={numbered()} />);
    expect(container.querySelector('p.xw-fill-check')).toBeNull();
  });
});
