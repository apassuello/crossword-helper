/**
 * `Where does a word fit?` in the real App (plan page
 * docs/superpowers/plans/2026-12-25-places-for-a-word.md, items 7, 10 and 11): it stands in the Search
 * tool, is asked with what the checks are asked with, and its Place writes into the grid. The Theme panel
 * is a probe, so that a test can give App a theme set and read it back.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { reportFor } from './themeWorkbench';
import { mockVerdictApi } from './verdictsApi';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const probe = vi.hoisted(() => ({ props: null }));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    if (props) probe.props = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

const HEADING = 'Where does a word fit?';
const FILL = ['top left', 'top right', 'bottom left', 'bottom right'].map((corner) => ({
  corner,
  row: 0,
  col: 0,
  size: 4,
  state: 'fill',
}));
const PLACE = {
  row: 1,
  col: 0,
  direction: 'across',
  dead_end: false,
  dead_end_any: false,
  room: 41,
  crossings: [],
  corners: FILL,
};
const ANSWER = {
  success: true,
  refuted: false,
  refuted_any: false,
  dead_entry: null,
  on_grid: [],
  counts: { words: 0, of: 1, squares: 0 },
  entries: [{ index: 0, text: 'sunrise', normalized: 'SUNRISE', length: 7, places: [PLACE] }],
  timed_out: false,
  pattern_in: true,
  corners: FILL,
  corners_timed_out: false,
};

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const locks = (c) => c.querySelectorAll('path[fill="var(--accent)"]').length;
// The grid's own letters, row by row; a letter only shown over the grid is not one of them.
const letters = (c) => Array.from(c.querySelectorAll('.xw-cell-letter:not(.xw-cell-preview)')).map((el) => el.textContent);
const undo = () => screen.getByRole('button', { name: /^undo/i });
const box = () => screen.getByLabelText('A word to place');
const findButton = () => screen.getByRole('button', { name: 'Find places' });
const placeRow = () => screen.getByText('16 Across', { selector: '.theme-fit-where' }).closest('.theme-fit-place');

beforeEach(() => {
  vi.clearAllMocks();
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  global.localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
  probe.props = null;
  vi.spyOn(storage, 'load').mockResolvedValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(storage, 'save').mockResolvedValue({ savedAt: 'x', id: 'x', name: 'n', forked: false });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core' }],
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1, '(1,0)': 16 } });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true,
    refuted: false,
    dead_entry: null,
    total: 0,
    next: null,
    left_out: 0,
    timed_out: false,
    not_tried: 0,
    words: [],
  });
  vi.spyOn(api, 'themeReport').mockImplementation(async (body) => reportFor(body));
  vi.spyOn(api, 'themeFit').mockResolvedValue(ANSWER);
});
afterEach(() => vi.restoreAllMocks());

async function boot() {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  return { user, ...view };
}

const openSearch = async (user) => {
  await user.click(screen.getByRole('button', { name: /^search$/i }));
  return screen.findByRole('region', { name: 'Words for the selected entry' });
};

/** Gives App the set of `text` through the Theme panel's own prop. */
async function addToSet(user, text) {
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await waitFor(() => expect(probe.props).not.toBeNull());
  act(() => probe.props.onAddLines(text));
}

/** A letter of the user's own, far from the place: one Undo must leave it. */
function typeQ(container) {
  fireEvent.click(cells(container)[5 * 15 + 5]);
  fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'Q' });
}

async function findSunrise(user) {
  await user.type(box(), 'sunrise');
  await user.click(findButton());
  // The label comes with the grid's numbering, which arrives by itself.
  await screen.findByText('16 Across', { selector: '.theme-fit-where' });
}

describe('where a word fits, in the App', () => {
  it('stands in the Search tool after the words for the entry and before Pattern Search', async () => {
    const { user } = await boot();
    const ranked = await openSearch(user);
    const heading = screen.getByRole('heading', { name: HEADING });
    const pattern = screen.getByRole('heading', { name: 'Pattern Search' });
    expect(ranked.contains(heading)).toBe(false);
    expect(ranked.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(pattern) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('asks with the lists and the score the checks are asked with, and a new score or cut-off drops the list', async () => {
    const { user } = await boot();
    await openSearch(user);
    await findSunrise(user);
    const first = api.themeFit.mock.calls[0][0];
    expect(first).toMatchObject({ size: 15, word: 'sunrise', wordlists: ['comprehensive'] });
    expect(first.minScore).toBeUndefined();
    expect('theme' in first).toBe(false);

    await user.click(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }));
    expect(document.querySelector('.theme-fit-place')).toBeNull();
    expect(box()).toHaveValue('sunrise');
    await user.click(findButton());
    await waitFor(() => expect(api.themeFit).toHaveBeenCalledTimes(2));
    expect(api.themeFit.mock.calls[1][0].minScore).toBe(30);
    await waitFor(() => expect(document.querySelector('.theme-fit-place')).not.toBeNull());

    await user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');
    expect(document.querySelector('.theme-fit-place')).toBeNull();
    await user.click(findButton());
    await waitFor(() => expect(api.themeFit).toHaveBeenCalledTimes(3));
    expect(api.themeFit.mock.calls[2][0]).toMatchObject({ minScore: 30, anyScoreUpTo: 4 });
  });

  it('Place writes a word that is not of the set, locks nothing, and one Undo takes it back', async () => {
    vi.spyOn(api, 'themeApplyPlacement');
    const { user, container } = await boot();
    await addToSet(user, 'Rain');
    typeQ(container);
    await openSearch(user);
    await findSunrise(user);

    await user.click(within(placeRow()).getByRole('button', { name: 'Place' }));
    await waitFor(() => expect(letters(container)).toEqual([...'SUNRISE', 'Q']));
    expect(locks(container)).toBe(0);
    expect(api.themeApplyPlacement).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Placed SUNRISE at 16 Across');
    // The grid changed, so the list is gone and the word stays; asked again, the grid holds it from 16 Across.
    expect(document.querySelector('.theme-fit-place')).toBeNull();
    expect(box()).toHaveValue('sunrise');
    await user.click(findButton());
    await waitFor(() => expect(api.themeFit).toHaveBeenCalledTimes(2));
    expect(api.themeFit.mock.calls[1][0].grid[1].slice(0, 8).join('')).toBe('SUNRISE.');

    await user.click(undo());
    expect(letters(container)).toEqual(['Q']);
    await user.click(screen.getByRole('button', { name: /^Theme$/ }));
    expect(probe.props.themeSet.entries).toEqual([{ text: 'Rain' }]);
  });

  it('Place writes, marks and locks a word of the set, and one Undo takes it back', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async ({ grid }) => ({
      grid: grid.map((row, r) =>
        row.map((cell, c) => (r === 1 && c < 7 ? { ...cell, letter: 'SUNRISE'[c], isThemeLocked: true } : cell))
      ),
      added_black_squares: [],
    }));
    const { user, container } = await boot();
    await addToSet(user, 'Sun rise');
    typeQ(container);
    await openSearch(user);
    await findSunrise(user);
    await screen.findByText(/Place writes it and marks it as a theme word/);

    await user.click(within(placeRow()).getByRole('button', { name: 'Place' }));
    await waitFor(() => expect(letters(container)).toEqual([...'SUNRISE', 'Q']));
    expect(locks(container)).toBe(7);
    expect(api.themeApplyPlacement).toHaveBeenCalledWith({
      grid: expect.any(Array),
      placement: { word: 'SUNRISE', row: 1, col: 0, direction: 'across' },
    });
    expect(toast.success).toHaveBeenCalledWith('Placed SUNRISE at 16 Across');

    await user.click(undo());
    expect(letters(container)).toEqual(['Q']);
    expect(locks(container)).toBe(0);
  });

  it('never on a word of the list above takes the places away, until Find places is pressed again', async () => {
    const listed = 'CROSSWORDPUZZLE';
    api.rankWords.mockResolvedValue({
      success: true,
      refuted: false,
      dead_entry: null,
      total: 1,
      next: null,
      left_out: 0,
      timed_out: false,
      not_tried: 0,
      words: [{ word: listed, score: 90, room: 12 }],
    });
    const verdicts = mockVerdictApi();
    try {
      const { user, container } = await boot();
      await user.click(cells(container)[15 + 6]); // the list above is for the selected entry
      await openSearch(user);
      const never = await screen.findByRole('button', { name: `Never offer ${listed} again` });
      await findSunrise(user);

      await user.click(never);
      await waitFor(() => expect(verdicts.setVerdict).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(document.querySelector('.theme-fit-place')).toBeNull());
      expect(box()).toHaveValue('sunrise');
      expect(api.themeFit).toHaveBeenCalledTimes(1);

      await user.click(findButton());
      await screen.findByText('16 Across', { selector: '.theme-fit-where' });
      expect(api.themeFit).toHaveBeenCalledTimes(2);
      expect('verdictsEpoch' in api.themeFit.mock.calls[1][0]).toBe(false);
    } finally {
      verdicts.restore();
    }
  });

  it('pointing at a place shows the word on the grid, and leaving it takes it away', async () => {
    const { user, container } = await boot();
    await openSearch(user);
    await findSunrise(user);
    const shownWord = () => [...container.querySelectorAll('[data-preview]')].map((el) => el.textContent).join('');
    const marked = () => container.querySelectorAll('[data-placement="word"]').length;

    await user.hover(placeRow());
    expect(shownWord()).toBe('SUNRISE');
    expect(marked()).toBe(7);
    await user.unhover(placeRow());
    expect(shownWord()).toBe('');
    expect(marked()).toBe(0);
    expect(letters(container)).toEqual([]);
  });
});
