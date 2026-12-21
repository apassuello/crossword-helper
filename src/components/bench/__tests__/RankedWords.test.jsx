/**
 * The lines of the ranked word list (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md). The list in the real App is in
 * src/__tests__/App.rankedWords.test.jsx.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RankedWords, { rankedWordsMessage } from '../RankedWords';
import { api } from '../../../api/client';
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
      "This grid can't be filled as it stands: the words run out at 4 Across.",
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

describe('a click on a word whose check is done', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    ['writes it', false, 1],
    ['writes nothing while an autofill runs', true, 0],
  ])('%s', async (_name, editingPaused, calls) => {
    vi.spyOn(api, 'rankWords').mockResolvedValue({
      success: true, refuted: false, dead_entry: null, total: 1, next: null, left_out: 1, timed_out: false,
      words: [{ word: 'CAT', score: 50, room: 3 }],
    });
    const onSelectWord = vi.fn();
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={{ row: 0, col: 0, direction: 'across' }}
        editingPaused={editingPaused} onSelectWord={onSelectWord}
      />
    );
    await screen.findByText('1 word left out: it would block the grid.');
    fireEvent.click(screen.getByRole('button', { name: /CAT/ }));
    expect(onSelectWord).toHaveBeenCalledTimes(calls);
  });
});
