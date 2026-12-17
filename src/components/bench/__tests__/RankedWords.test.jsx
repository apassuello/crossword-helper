/**
 * The lines of the ranked word list (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md). The list in the real App is in
 * src/__tests__/App.rankedWords.test.jsx.
 */
import { describe, it, expect } from 'vitest';
import { rankedWordsMessage } from '../RankedWords';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const grid = gridFromRows(['...', '...', '...']);
grid[1][0].number = 4;
const line = (state) =>
  rankedWordsMessage({ status: 'list', words: [{ word: 'CAT' }], leftOut: 0, timedOut: false, checking: false, ...state }, grid);

describe('rankedWordsMessage', () => {
  it.each([
    [{ status: 'none' }, 'Select an entry to see the words that fit it.'],
    [{ status: 'short' }, 'The lists hold no words this short.'],
    [{ status: 'full' }, 'This entry is full. Clear it to see words.'],
    [{ status: 'waiting' }, 'Looking for words…'],
    [{ status: 'failed', message: 'Unknown wordlist(s): x' }, 'No list: Unknown wordlist(s): x'],
    [{ status: 'dead', deadEntry: { row: 1, col: 0, direction: 'across' } }, 'Free 4 Across first.'],
    [
      { status: 'dead', entry: { row: 1, col: 0, direction: 'across' }, deadEntry: { row: 1, col: 0, direction: 'across' } },
      'No word can fit 4 Across any more.',
    ],
    [
      { status: 'dead', entry: { row: 1, col: 0, direction: 'down' }, deadEntry: { row: 1, col: 0, direction: 'across' } },
      'Free 4 Across first.',
    ],
    [{ checking: true, leftOut: 2 }, 'Checking which words would block the grid…'],
    [{}, ''],
    [{ leftOut: 1 }, '1 word left out: it would block the grid.'],
    [{ leftOut: 6 }, '6 words left out: they would block the grid.'],
    [{ leftOut: 6, timedOut: true }, '6 words left out: they would block the grid. Not every word below was checked.'],
    [{ words: [], leftOut: 3 }, 'Every word that fits would block the grid.'],
  ])('%j', (state, text) => {
    expect(line(state)).toBe(text);
  });
});
