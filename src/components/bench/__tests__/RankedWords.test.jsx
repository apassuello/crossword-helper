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
    [{ status: 'waiting' }, 'Trying the words…'],
    [{ status: 'failed', message: 'Unknown wordlist(s): x' }, 'The words could not be checked.'],
    [{ status: 'dead', deadEntry: { row: 1, col: 0, direction: 'across' } }, 'Free 4 Across first.'],
    [
      { status: 'dead', entry: { row: 1, col: 0, direction: 'across' }, deadEntry: { row: 1, col: 0, direction: 'across' } },
      "This grid can't be filled as it stands: the words run out at 4 Across.",
    ],
    [
      { status: 'dead', entry: { row: 1, col: 0, direction: 'down' }, deadEntry: { row: 1, col: 0, direction: 'across' } },
      'Free 4 Across first.',
    ],
    [{}, ''],
    [{ leftOut: 1 }, '1 word left out: it would block the grid.'],
    [{ leftOut: 6 }, '6 words left out: they would block the grid.'],
    [{ words: [], leftOut: 3 }, 'Every word that fits would block the grid.'],
  ])('%j', (state, text) => {
    expect(line(state)).toBe(text);
  });

  it('names the minimum score in the dead-end sentence of the selected entry, and nowhere else', () => {
    const across4 = { row: 1, col: 0, direction: 'across' };
    const dead = (entry) => rankedWordsMessage({ status: 'dead', entry, deadEntry: across4 }, grid, 50);
    expect(dead(across4)).toBe("This grid can't be filled with words of 50 or more: the words run out at 4 Across.");
    expect(dead({ ...across4, direction: 'down' })).toBe('Free 4 Across first.');
    expect(rankedWordsMessage({ status: 'dead', entry: across4, deadEntry: across4 }, grid, null)).toBe(
      "This grid can't be filled as it stands: the words run out at 4 Across."
    );
    expect(rankedWordsMessage({ status: 'list', words: [], leftOut: 3 }, grid, 50)).toBe(
      'Every word that fits would block the grid.'
    );
  });
});

describe('rankedWordsMessage with a short-entry cut-off', () => {
  const across4 = { row: 1, col: 0, direction: 'across' };
  it('says which entries count every word in the dead-end sentence of the selected entry', () => {
    expect(rankedWordsMessage({ status: 'dead', entry: across4, deadEntry: across4 }, grid, 50, 4)).toBe(
      "This grid can't be filled with words of 50 or more (any score in entries of up to 4 letters): the words run out at 4 Across."
    );
    expect(rankedWordsMessage({ status: 'dead', entry: across4, deadEntry: across4 }, grid, 50, 0)).toBe(
      "This grid can't be filled with words of 50 or more: the words run out at 4 Across."
    );
    expect(
      rankedWordsMessage({ status: 'dead', entry: { ...across4, direction: 'down' }, deadEntry: across4 }, grid, 50, 4)
    ).toBe('Free 4 Across first.');
  });
});

describe('a click on a word whose check is done', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each([
    ['writes it', false, 1],
    ['writes nothing while an autofill runs', true, 0],
  ])('%s', async (_name, editingPaused, calls) => {
    vi.spyOn(api, 'rankWords').mockResolvedValue({
      success: true, refuted: false, dead_entry: null, total: 2, next: null, left_out: 1, timed_out: false, not_tried: 0,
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
    fireEvent.click(screen.getByRole('button', { name: /^CAT/ }));
    expect(onSelectWord).toHaveBeenCalledTimes(calls);
  });
});

describe('a word of the theme set', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('is marked as theme, and shows no score when no list holds it', async () => {
    vi.spyOn(api, 'rankWords').mockResolvedValue({
      success: true, refuted: false, dead_entry: null, total: 2, next: null, left_out: 0, timed_out: false, not_tried: 0,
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
    const cat = screen.getByRole('button', { name: /^CAT/ });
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

  it('is said on its own line, beside the line about the words', async () => {
    vi.spyOn(api, 'rankWords').mockResolvedValue({
      success: true, refuted: false, dead_entry: null, total: 2, next: null, left_out: 1, timed_out: false, not_tried: 0,
      words: [{ word: 'CAT', score: 50, room: 3 }], theme_refused: 'Invalid theme: x',
    });
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={{ row: 0, col: 0, direction: 'across' }}
        themeSet={{ entries: [] }} onSelectWord={vi.fn()}
      />
    );
    expect(await screen.findByText('The theme set was left out: Invalid theme: x')).toBeInTheDocument();
    expect(await screen.findByText('1 word left out: it would block the grid.')).toBe(screen.getByRole('status'));
  });
});

describe('a minimum score', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const cell = { row: 0, col: 0, direction: 'across' };
  const answer = (words, extra = {}) => ({
    success: true, refuted: false, dead_entry: null, total: words.length, next: null, left_out: 0, timed_out: false,
    not_tried: 0, words, ...extra,
  });
  const show = (minScore, words, extra) => {
    const spy = vi.spyOn(api, 'rankWords').mockResolvedValue(answer(words, extra));
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={cell} minScore={minScore} onSelectWord={vi.fn()}
      />
    );
    return spy;
  };

  it('is sent with every question, and the list says that words under it are not shown', async () => {
    const spy = show(50, [{ word: 'CAT', score: 60, room: 3 }]);
    expect(await screen.findByText('Words under 50 are not shown.')).toBeInTheDocument();
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(spy.mock.calls.every((c) => c[0].minScore === 50)).toBe(true);
  });

  it('the line sits under the list', async () => {
    show(50, [{ word: 'CAT', score: 60, room: 3 }]);
    const note = await screen.findByText('Words under 50 are not shown.');
    const list = document.querySelector('.xw-ranked-list');
    expect(list.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('also says that theme words are shown whatever their score, when one is under it or has none', async () => {
    show(50, [{ word: 'FOG', score: null, room: 4, theme: true }, { word: 'CAT', score: 60, room: 3 }]);
    expect(
      await screen.findByText('Words under 50 are not shown. Theme words are shown whatever their score.')
    ).toBeInTheDocument();
  });

  it('does not mention theme words when none of them is under the minimum', async () => {
    show(50, [{ word: 'FOG', score: 70, room: 4, theme: true }, { word: 'CAT', score: 60, room: 3 }]);
    expect(await screen.findByText('Words under 50 are not shown.')).toBeInTheDocument();
  });

  it('says nothing about it with no minimum, or with no words', async () => {
    show(null, [{ word: 'CAT', score: 60, room: 3 }]);
    await screen.findByRole('button', { name: /^CAT/ });
    expect(screen.queryByText(/are not shown/)).toBeNull();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    show(50, [], { total: 3, left_out: 3 });
    await screen.findByText('Every word that fits would block the grid.');
    expect(screen.queryByText(/are not shown/)).toBeNull();
  });
});

describe('a short-entry cut-off', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const cell = { row: 0, col: 0, direction: 'across' }; // an entry of three letters
  const answer = (words, extra = {}) => ({
    success: true, refuted: false, dead_entry: null, total: words.length, next: null, left_out: 0, timed_out: false,
    not_tried: 0, words, ...extra,
  });
  const show = (anyScoreUpTo) => {
    const spy = vi.spyOn(api, 'rankWords').mockResolvedValue(answer([{ word: 'CAT', score: 20, room: 3 }]));
    render(
      <RankedWords
        grid={grid} gridSize={3} wordlists={['comprehensive']} selectedCell={cell} minScore={50} anyScoreUpTo={anyScoreUpTo}
        onSelectWord={vi.fn()}
      />
    );
    return spy;
  };

  it('is sent with every question', async () => {
    const spy = show(4);
    await screen.findByRole('button', { name: /^CAT/ });
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(spy.mock.calls.every((c) => c[0].anyScoreUpTo === 4)).toBe(true);
  });

  it('removes the line about words under the minimum when the entry is as short as the cut-off or shorter', async () => {
    show(3);
    await screen.findByRole('button', { name: /^CAT/ });
    expect(screen.queryByText(/are not shown/)).toBeNull();
  });

  it('keeps the line for an entry longer than the cut-off', async () => {
    show(2);
    expect(await screen.findByText('Words under 50 are not shown.')).toBeInTheDocument();
  });

  it('keeps the line with no cut-off', async () => {
    show(null);
    expect(await screen.findByText('Words under 50 are not shown.')).toBeInTheDocument();
  });
});
