/**
 * The lines of the ranked word list (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md). The list in the real App is in
 * src/__tests__/App.rankedWords.test.jsx.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RankedWords, { rankedWordsMessage, themeNote } from '../RankedWords';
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

describe('a word of the theme set', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('is marked as theme, and shows no score when no list holds it', async () => {
    vi.spyOn(api, 'rankWords').mockResolvedValue({
      success: true, refuted: false, dead_entry: null, total: 2, next: null, left_out: 0, timed_out: false,
      words: [{ word: 'FOG', score: null, room: 4, theme: true }, { word: 'CAT', score: 50, room: 3 }],
    });
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={{ row: 0, col: 0, direction: 'across' }}
        themeSet={{ entries: [{ text: 'Fog' }] }} onSelectWord={vi.fn()}
      />
    );
    const fog = await screen.findByRole('button', { name: /FOG/ });
    expect(fog.querySelector('.xw-ranked-theme')).toHaveTextContent('theme');
    expect(fog.querySelector('.xw-ranked-score')).toHaveTextContent('');
    const cat = screen.getByRole('button', { name: /CAT/ });
    expect(cat.querySelector('.xw-ranked-theme')).toBeNull();
    expect(cat.querySelector('.xw-ranked-score')).toHaveTextContent('50');
  });
});

describe('themeNote', () => {
  it.each([
    [{ themeRefused: '', themeTimedOut: false }, ''],
    [
      { themeRefused: 'Invalid theme: more than one entry is marked "centre"', themeTimedOut: false },
      'The theme set was left out: Invalid theme: more than one entry is marked "centre"',
    ],
    [{ themeRefused: '', themeTimedOut: true }, 'Not every theme word was tried in time: those not tried are not put first.'],
  ])('%j', (state, text) => {
    expect(themeNote(state)).toBe(text);
  });
});

describe('a theme set the command left out', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('is said on its own line, beside the line that says the words are being checked', async () => {
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking
        ? new Promise(() => {})
        : Promise.resolve({
          success: true, refuted: false, dead_entry: null, total: 1, next: null,
          words: [{ word: 'CAT', score: 50, room: 3 }], theme_refused: 'Invalid theme: x',
        }));
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={{ row: 0, col: 0, direction: 'across' }}
        themeSet={{ entries: [] }} onSelectWord={vi.fn()}
      />
    );
    expect(await screen.findByText('The theme set was left out: Invalid theme: x')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Checking which words would block the grid…');
  });
});
