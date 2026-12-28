/**
 * docs/superpowers/plans/2026-12-28-empty-the-fill.md, "Two gaps of the last piece": an automatic save
 * that makes a new saved grid changes `docId`, though the document is the same. Real App, real save
 * machine and storage, real Theme panel; the API is stubbed. The save happens to a full saved grid
 * from which one letter was erased, as in App.fullGridKept.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { reportFor } from './themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const letters = (c) =>
  Array.from(c.querySelectorAll('.xw-cell-letter:not(.xw-cell-preview)')).map((el) => el.textContent).join('');
const focusEl = (c) => c.querySelector('.xw-grid-focus');
const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = (name) => screen.getByRole('button', { name });

// Row 4 starts with the whole entry ZAF, and its mirror entry ends row 12.
const BLACKS = ['0,4', '14,10', '3,3', '11,11'];
const WHITE = 15 * 15 - BLACKS.length;
const seedCells = () =>
  Array.from({ length: 15 }, (_, r) =>
    Array.from({ length: 15 }, (_, c) => {
      const isBlack = BLACKS.includes(`${r},${c}`);
      let letter = isBlack ? '' : 'A';
      if (r === 3 && c < 3) letter = 'ZAF'[c];
      return { letter, isBlack, isThemeLocked: false, number: null, isError: false, isAutofilled: false };
    })
  );
const seed = (theme) => ({
  id: 'G', name: 'First version', savedAt: '2026-10-22T09:30:00.000Z', size: 15, grid: seedCells(),
  numbering: {}, symmetryEnabled: true, ...(theme ? { theme } : {}),
});
const OTHER = {
  ...seed(), id: 'H', name: 'Other grid', savedAt: '2026-10-21T09:30:00.000Z',
  grid: seedCells().map((row) => row.map((c) => ({ ...c, letter: c.isBlack ? '' : 'B' }))),
};

const WORDS = ['BLORP', 'MIRKY', 'FENZA'];
const ROWS_OF_WORDS = [5, 7, 9];
const SET = { entries: WORDS.map((text) => ({ text })) };
const SHORT = 'Left 1 entry shorter than 3 letters at (8, 4): black it out before filling.';

/** What the apply route answers: the word written and locked, and `black` turned black when given. */
const written = ({ grid, placement }, black) => {
  const next = grid.map((row) => row.map((c) => ({ ...c })));
  [...placement.word].forEach((letter, i) => {
    next[placement.row][placement.col + i] = { ...next[placement.row][placement.col + i], letter, isThemeLocked: true };
  });
  if (black) next[black[0]][black[1]] = { ...next[black[0]][black[1]], letter: '', isBlack: true, isThemeLocked: false };
  return { grid: next, added_black_squares: black ? [black] : [] };
};

const deferred = () => {
  let resolve;
  const promise = new Promise((res) => (resolve = res));
  return { promise, land: (value) => act(async () => resolve(value)) };
};

let store;
const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');

beforeEach(() => {
  vi.clearAllMocks();
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive' }] });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'themeReport').mockImplementation(async (body) => reportFor(body));
  vi.spyOn(api, 'themePlaced').mockResolvedValue({ success: true, on_grid: [], places: [] });
  vi.spyOn(api, 'writeThemeList').mockImplementation(() => new Promise(() => {}));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The App on the full saved grid, with the letter of row 2, column 2 erased: a save is 30 s away. */
async function erasedOneLetter({ theme } = {}) {
  store.set(SAVE_KEY, JSON.stringify([seed(theme), OTHER]));
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(letters(container)).toHaveLength(WHITE));
  await waitFor(() => expect(button(/verify words/i)).toBeEnabled());
  await user.click(cells(container)[1 * 15 + 1]);
  fireEvent.keyDown(focusEl(container), { key: 'Backspace' });
  expect(letters(container)).toHaveLength(WHITE - 1);
  return { user, container };
}

/** The automatic save, which leaves the full grid as it was and makes a new one. */
async function savedUnderANewId() {
  expect(stored(), 'no save yet').toHaveLength(2);
  await advance(30000);
  expect(stored().map((e) => e.name)).toEqual(['First version (2)', 'First version', 'Other grid']);
}

const newGrid = async (user) => {
  await user.click(button('15×15'));
  await user.click(button('Replace'));
};
const openOther = async (user) => {
  await user.click(button('Open saved'));
  const row = (await screen.findByText('Other grid', { selector: '.xw-saved-name' })).closest('li');
  await user.click(within(row).getByRole('button', { name: 'Open' }));
  await user.click(button('Replace'));
};

describe('the Save grid prompt', () => {
  const box = () => screen.getByLabelText('Name this grid');
  const typedName = async (user, name) => {
    await user.click(button(/save grid/i));
    await waitFor(() => expect(box()).toHaveValue('First version'));
    await user.clear(box());
    await user.type(box(), name);
  };

  it('stays open with the typed name, and saves under it', async () => {
    const { user } = await erasedOneLetter();
    await typedName(user, 'Kept name');
    await savedUnderANewId();

    expect(box()).toHaveValue('Kept name');
    await user.click(button('Save'));
    await waitFor(() => expect(screen.queryByLabelText('Name this grid')).toBeNull());
    expect(stored().map((e) => e.name)).toEqual(['Kept name', 'First version (2)', 'First version', 'Other grid']);
  });

  it('has read the saved grids again: the first version is now another grid’s name', async () => {
    const { user } = await erasedOneLetter();
    await typedName(user, 'First version');
    await savedUnderANewId();

    await user.click(button('Save'));
    expect(screen.getByRole('group', { name: 'Replace the saved grid named "First version"?' })).toBeInTheDocument();
  });

  it('with nothing typed takes the new grid’s name, and Save leaves the full grid as it was', async () => {
    const { user } = await erasedOneLetter();
    await user.click(button(/save grid/i));
    await waitFor(() => expect(box()).toHaveValue('First version'));
    await savedUnderANewId();

    await waitFor(() => expect(box()).toHaveValue('First version (2)'));
    await user.click(button('Save'));
    expect(screen.queryByRole('group', { name: /^Replace the saved grid/ })).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText('Name this grid')).toBeNull());
    expect(stored().map((e) => e.name)).toEqual(['First version (2)', 'First version', 'Other grid']);
    expect(stored().find((e) => e.id === 'G')).toEqual(seed());
  });

  it('counts a name changed and put back by hand as typed: it stays, and Save asks before replacing', async () => {
    const { user } = await erasedOneLetter();
    await user.click(button(/save grid/i));
    await waitFor(() => expect(box()).toHaveValue('First version'));
    await user.type(box(), 'x{Backspace}');
    await savedUnderANewId();

    expect(box()).toHaveValue('First version');
    await user.click(button('Save'));
    expect(screen.getByRole('group', { name: 'Replace the saved grid named "First version"?' })).toBeInTheDocument();
  });

  it('closes on New grid', async () => {
    const { user } = await erasedOneLetter();
    await typedName(user, 'Kept name');
    await newGrid(user);
    expect(screen.queryByLabelText('Name this grid')).toBeNull();
  });
});

describe('Verify words and Clean grid', () => {
  const flagged = {
    invalid_words: [{ word: 'AA', status: 'invalid', cells: [[5, 0], [5, 1]] }],
    invalid_count: 1,
    total_checked: 3,
  };
  const cleaned = () => ({
    grid: seedCells().map((row, r) => row.map((c, i) => ({ letter: r === 5 && i < 2 ? '' : c.letter, isBlack: c.isBlack }))),
    removed_count: 2,
  });
  const CASES = [
    ['Verify words', 'verifyWords', () => flagged, () => screen.queryByText(/1 of 3 words flagged/)],
    ['Clean grid', 'cleanGrid', cleaned, () => screen.queryByRole('group', { name: 'Clean will remove 2 letters' })],
  ];

  async function asked(name, method) {
    const view = await erasedOneLetter();
    const answer = deferred();
    vi.spyOn(api, method).mockReturnValue(answer.promise);
    await view.user.click(button(new RegExp(name, 'i')));
    expect(api[method]).toHaveBeenCalledTimes(1);
    return { ...view, answer };
  }

  it.each(CASES)('%s: an answer that lands after the save is applied', async (name, method, reply, shown) => {
    const { answer } = await asked(name, method);
    await savedUnderANewId();
    await answer.land(reply());
    expect(shown(), `${name} shows its result`).not.toBeNull();
  });

  it.each(CASES)('%s: an answer that lands after New grid is dropped', async (name, method, reply, shown) => {
    const { user, answer } = await asked(name, method);
    await newGrid(user);
    await answer.land(reply());
    expect(shown()).toBeNull();
  });
});

describe('the Theme panel', () => {
  beforeEach(() => {
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
      suggestions: WORDS.map((word, i) => ({
        word,
        length: word.length,
        suggestions: [
          { word, row: ROWS_OF_WORDS[i], col: 0, direction: 'across', score: 90, reasoning: 'Good placement' },
        ],
      })),
    });
    vi.spyOn(api, 'themeShortEntries').mockResolvedValue({ short_entries: [] });
  });

  /** The apply route, its `held`-th request left out until `land`. */
  const apply = ({ held, black } = {}) => {
    const out = deferred();
    let request;
    let n = 0;
    const spy = vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async (body) => {
      n += 1;
      const addBlack = n === 1 ? black : undefined;
      if (n !== held) return written(body, addBlack);
      request = written(body, addBlack);
      return out.promise;
    });
    return { spy, land: () => out.land(request) };
  };

  async function suggestions() {
    const view = await erasedOneLetter({ theme: SET });
    await view.user.click(screen.getByTitle('Theme'));
    await screen.findByRole('button', { name: /apply all best placements/i });
    return view;
  }

  const toastsOf = (fn, id) => fn.mock.calls.filter((c) => c[1]?.id === id).map((c) => c[0]);
  const summaries = () => [
    ...toastsOf(toast.success, 'apply-all'),
    ...toastsOf(toast, 'apply-all-notice'),
    ...toastsOf(toast.error, 'apply-all-notice'),
  ];
  /** The grid's letters once the three words are in, on the grid with the erased letter. */
  const withWords = () =>
    seedCells()
      .map((row, r) => {
        const word = WORDS[ROWS_OF_WORDS.indexOf(r)];
        return row.map((c, i) => (r === 1 && i === 1 ? '' : (word && word[i]) || c.letter)).join('');
      })
      .join('');

  it.each([[1], [2]])(
    'Apply All goes on when the save comes while request %i is out, and is one Undo step',
    async (held) => {
      const route = apply({ held });
      const { user, container } = await suggestions();
      const before = letters(container);
      await user.click(button(/apply all best placements/i));
      await waitFor(() => expect(route.spy).toHaveBeenCalledTimes(held));
      await savedUnderANewId();
      await route.land();

      await waitFor(() => expect(summaries()).toEqual(['Placed 3 of 3 theme words.']));
      expect(route.spy).toHaveBeenCalledTimes(3);
      expect(letters(container)).toBe(withWords());

      await user.click(button('Undo'));
      expect(letters(container)).toBe(before);
      await user.click(button('Undo'));
      expect(letters(container)).toHaveLength(WHITE);
    }
  );

  it.each([
    ['New grid', newGrid, () => ''],
    ['Open saved', openOther, () => 'B'.repeat(WHITE)],
  ])('Apply All is dropped, with no summary, when %s replaces the document', async (_name, replace, left) => {
    const route = apply({ held: 1 });
    const { user, container } = await suggestions();
    await user.click(button(/apply all best placements/i));
    await waitFor(() => expect(route.spy).toHaveBeenCalledTimes(1));
    await replace(user);
    await route.land();

    await waitFor(() => expect(toast.dismiss).toHaveBeenCalledWith('apply-all'));
    expect(route.spy).toHaveBeenCalledTimes(1);
    expect(letters(container)).toBe(left());
    expect(summaries()).toEqual([]);
  });

  it('Apply All keeps the short-entries warning when the save comes while the check is out', async () => {
    apply({ black: [5, 5] });
    const check = deferred();
    api.themeShortEntries.mockReturnValue(check.promise);
    const { user } = await suggestions();
    await user.click(button(/apply all best placements/i));
    await waitFor(() => expect(api.themeShortEntries).toHaveBeenCalledTimes(1));
    await savedUnderANewId();
    await check.land({ short_entries: [[[7, 3]]] });

    await waitFor(() => expect(summaries()).toEqual([`Placed 3 of 3 theme words (added 1 black square). ${SHORT}`]));
  });

  it('Apply This Placement is applied after the save, with its short-entries warning', async () => {
    const route = apply({ held: 1, black: [5, 5] });
    const check = deferred();
    api.themeShortEntries.mockReturnValue(check.promise);
    const { user, container } = await suggestions();
    await user.click(screen.getAllByRole('button', { name: /apply this placement/i })[0]);
    expect(route.spy).toHaveBeenCalledTimes(1);
    await savedUnderANewId();
    await route.land();
    await waitFor(() => expect(api.themeShortEntries, 'the reply was applied').toHaveBeenCalledTimes(1));
    await check.land({ short_entries: [[[7, 3]]] });

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(`Applied BLORP to grid. ${SHORT}`));
    expect(letters(container)).toContain('BLORP');
  });

  it('a Place of the Search tool is applied after the save', async () => {
    vi.spyOn(api, 'themeFit').mockResolvedValue({
      success: true, refuted: false, refuted_any: false, dead_entry: null, on_grid: [],
      counts: { words: 0, of: 1, squares: 0 },
      entries: [{
        index: 0, text: 'Blorp', normalized: 'BLORP', length: 5,
        places: [{ row: 5, col: 0, direction: 'across', dead_end: false, dead_end_any: false, room: 41, crossings: [], corners: null }],
      }],
      timed_out: false, pattern_in: true, corners: [], corners_timed_out: false,
    });
    const route = apply({ held: 1 });
    const { user, container } = await erasedOneLetter({ theme: SET });
    await user.click(screen.getByTitle('Search'));
    await user.type(screen.getByLabelText('A word to place'), 'Blorp');
    await user.click(button('Find places'));
    await screen.findByText(/marks it as a theme word/);
    await user.click(button('Place'));
    expect(route.spy).toHaveBeenCalledTimes(1);
    await savedUnderANewId();
    await route.land();

    expect(screen.getByText('Applied "BLORP" to grid!')).toBeInTheDocument();
    expect(letters(container)).toContain('BLORP');
  });

  it('the partner’s place is applied after the save', async () => {
    vi.spyOn(api, 'themePartner').mockResolvedValue({
      success: true, word: 'ZAF',
      place: { row: 11, col: 12, direction: 'across', length: 3 },
      entries: [{ word: 'QUX', black_squares: [] }],
    });
    const route = apply({ held: 1 });
    const { user, container } = await erasedOneLetter({ theme: { entries: [{ text: 'Qux' }] } });
    await user.click(cells(container)[3 * 15]);
    fireEvent.keyDown(focusEl(container), { key: 'l', ctrlKey: true });
    const partner = await screen.findByRole('button', { name: 'QUX' });
    await user.click(partner);
    expect(route.spy).toHaveBeenCalledTimes(1);
    await savedUnderANewId();
    await route.land();

    expect(screen.getByText('Applied "QUX" to grid!')).toBeInTheDocument();
    expect(letters(container)).toContain('QUX');
  });
});
