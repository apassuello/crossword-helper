/**
 * In a marked area, the words with a fill behind them (milestone 3 design, section 7 (b) and (c); plan 4 of
 * milestone 3, points 7 to 13): the `Marked area` region of the Search tool, the block above the list of words,
 * and the grey letters on the grid. Real App, real hooks; only the API client and storage are faked.
 * The grid is a saved 15x15 whose black squares wall off a 5x5 corner, so the entries in it have five letters.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { cells, entryOf, openTool, spyApp, undoBtn } from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const BLOCK = 'With a fill of the marked area behind them';
const SEARCHING = 'Searching the area…';
const ALL = 'These are all of them.';
const MORE = 'There may be others.';
const NONE = 'No word of this entry has a fill of the marked area behind it.';
const NONE_IN_TIME = 'No word found in ten seconds. There may be some.';
const FAILED = 'The area could not be searched.';
// Each differs from its plain sentence by a comma where that one goes on or ends, so neither holds the other.
const ALL_ASIDE = 'These are all of them, theme words aside.';
const NONE_ASIDE = 'No word of this entry, theme words aside, has a fill of the marked area behind it.';
const ONE_FILL = 'One fill this word allows.';
const SENTENCES = [ALL, ALL_ASIDE, MORE, NONE, NONE_ASIDE, NONE_IN_TIME, FAILED];
const LINE = '5 tried: 4 kept, 1 would block. 5 not tried yet.';
const PAUSED = 'Editing is paused while autofill runs.';
const SLOW = { timeout: 5000 };
const LONG = 30000;
const LISTED = /^(STAGE|STARE|STORE|STIRE|SPICE|SPADE)/;

// ---------- the answers ----------

const lettersOf = (row, text) => [...text].map((letter, col) => ({ row, col, letter }));
/** A fill of the corner: `word` in row 1, and `below` in row 2, which no shared letter covers. */
const fillOf = (word, below) => ({
  words: [{ number: 1, row: 0, col: 0, direction: 'across', word, score: 60 }],
  letters: [...lettersOf(0, word), ...lettersOf(1, below)],
});
// The place of a word's fill is not its place among the words.
const FILLS = [fillOf('STARE', 'AAAAA'), fillOf('STIRE', 'BBBBB'), fillOf('STORE', 'CCCCC')];
const WORDS = [
  { word: 'STORE', score: 80, fill: 2 },
  { word: 'STARE', score: 50, fill: 0 },
  { word: 'STIRE', score: 50, fill: 1 },
];
const SHARED = [[0, 0, 'S'], [0, 1, 'T'], [0, 3, 'R'], [0, 4, 'E']];
const answer = (over = {}) => ({
  success: true,
  entries: [],
  fills: FILLS,
  dropped: 0,
  ended: 'exhausted',
  outcome: '3 fills',
  counted: 'words of any score',
  no_word: [],
  dead_entry: null,
  differ_in: { number: 1, row: 0, col: 0, direction: 'across', length: 5, pattern: '?????' },
  differ_in_words: WORDS,
  differ_in_complete: true,
  shared_letters: SHARED,
  ...over,
});
const noWords = (over) => answer({ fills: [], differ_in_words: [], shared_letters: [], ...over });
/** One word, maybe not the only one, for the entry of row `row` (from 0). */
const oneWord = (word, row) =>
  answer({
    ended: 'timed_out',
    fills: [{ words: [], letters: lettersOf(row, word) }],
    differ_in: { number: 1, row, col: 0, direction: 'across', length: 5, pattern: '?????' },
    differ_in_words: [{ word, score: 60, fill: 0 }],
    differ_in_complete: false,
    shared_letters: [],
  });

/** Grey letters by "row,col" from 0. */
const SHARED_GREY = { '0,0': 'S', '0,1': 'T', '0,3': 'R', '0,4': 'E' };
const greyOfFill = (at) =>
  Object.fromEntries(FILLS[at].letters.map(({ row, col, letter }) => [`${row},${col}`, letter]));

const listed = (word, score, over = {}) => ({ word, score, room: 3, ...over });
const rankAnswer = (words, over) => ({
  success: true, refuted: false, dead_entry: null, total: 10, timed_out: true, left_out: 0, words, ...over,
});
// STARE and STORE are in the block too, STIRE is not on the first page; the order differs from the block's.
const PAGE_ONE = rankAnswer(
  [listed('STAGE', 90), listed('STARE', 50, { theme: true }), listed('STORE', 80), listed('SPICE', 40)],
  { next: 5, left_out: 1, not_tried: 5 }
);
const PAGE_TWO = rankAnswer([listed('SPADE', 30), listed('STIRE', 50)], { next: 7, not_tried: 3 });

// ---------- the page ----------

const squares = (c) => Array.from(cells(c));
const square = (c, row, col) => squares(c)[row * Math.sqrt(squares(c).length) + col];
function lettersDrawn(container, selector) {
  const all = squares(container);
  const size = Math.sqrt(all.length);
  const found = {};
  all.forEach((rect, at) => {
    const letter = rect.parentElement.querySelector(selector)?.textContent;
    if (letter) found[`${Math.floor(at / size)},${at % size}`] = letter;
  });
  return found;
}
const grey = (c) => lettersDrawn(c, '[data-preview="true"]');
const written = (c) => lettersDrawn(c, '.xw-cell-letter:not([data-preview])');
const outline = (c) => c.querySelector('[data-area-outline]');
const sheet = (c) => c.querySelector('[data-area-sheet]');

const marked = () => screen.getByRole('region', { name: 'Marked area' });
const areaText = (text) => within(marked()).getByText(text);
const panelNow = () => screen.getByRole('region', { name: 'Words for the selected entry' });
const blockList = () => within(panelNow()).queryByRole('list', { name: BLOCK });
// Each word of the block has a `never` beside it, which is no word.
const isNever = (el) => Boolean(el.getAttribute('aria-label')?.startsWith('Never offer '));
const blockButtons = () =>
  (blockList() ? within(blockList()).queryAllByRole('button') : []).filter((b) => !isNever(b));
const blockWords = () => blockButtons().map((b) => b.textContent.match(LISTED)?.[0] ?? b.textContent);
const blockWord = (word) => within(blockList()).getByRole('button', { name: new RegExp(`^${word}`) });
const listWords = () =>
  within(panelNow())
    .queryAllByRole('button')
    .filter((b) => !blockList()?.contains(b))
    .map((b) => b.textContent.match(LISTED)?.[0])
    .filter(Boolean);
const says = (text) => (panelNow().textContent.includes(text) ? text : null);
const sentences = () => SENTENCES.filter(says);
const shown = (words) => waitFor(() => expect(blockWords()).toEqual(words), SLOW);
const allShown = () => shown(['STORE', 'STARE', 'STIRE']);
const greyIs = (container, letters) => waitFor(() => expect(grey(container)).toEqual(letters), SLOW);

// The 15x15 is drawn 594 wide: a margin of 12 and cells of 38.
function drag(container, [top, left], [bottom, right]) {
  expect(sheet(container)).not.toBeNull();
  const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 594, height: 594 });
  fireEvent.pointerDown(sheet(container), { clientX: 31 + 38 * left, clientY: 31 + 38 * top, pointerId: 1 });
  fireEvent.pointerUp(sheet(container), { clientX: 31 + 38 * right, clientY: 31 + 38 * bottom, pointerId: 1 });
  box.mockRestore();
}

/** Rows and columns from 0; by default rows 1 to 2, columns 1 to 5. */
async function choose(user, container, from = [0, 0], to = [1, 4]) {
  await user.click(within(marked()).getByRole('button', { name: 'Choose an area' }));
  drag(container, from, to);
}

// The rail's button: the Search tool has a `Search` button of its own.
async function openSearch(user) {
  await user.click(screen.getByTitle('Search'));
  await screen.findByRole('region', { name: 'Marked area' });
}
const openAutofill = (user) => openTool(user, /^autofill$/i);
/** Tabs on to the next stop that is not a word's `never`. */
async function tabOn(user) {
  await user.tab();
  if (isNever(document.activeElement)) await user.tab();
}
const quiet = () => act(() => new Promise((resolve) => setTimeout(resolve, 600)));

async function loaded() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="var(--ink)"]')).toHaveLength(10), SLOW);
  return { user, container };
}

async function put(user, container, [row, col], text) {
  await user.click(square(container, row, col));
  await user.keyboard(text);
}

/** The Search tool with the entry through `at` selected; `typed` is a list of [square, letters]. */
async function searchOpen({ typed = [], at = [0, 2] } = {}) {
  const app = await loaded();
  for (const [from, text] of typed) await put(app.user, app.container, from, text);
  await app.user.click(square(app.container, ...at));
  await openSearch(app.user);
  return app;
}

/** As `searchOpen`, with the rectangle drawn and the block's three words on screen. */
async function wordsShown(options) {
  const app = await searchOpen(options);
  await choose(app.user, app.container);
  await allShown();
  return app;
}

const asked = () => search.mock.calls[search.mock.calls.length - 1][0];
const byPlace = (list) => [...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const askedSoon = (what) => waitFor(() => what(asked()), SLOW);

/** Every question waits until the test answers it. */
function held() {
  const pending = [];
  search.mockImplementation(
    (question, options) =>
      new Promise((resolve, reject) => pending.push({ question, signal: options?.signal, resolve, reject }))
  );
  return pending;
}
const asks = (pending, count) => waitFor(() => expect(pending).toHaveLength(count), SLOW);

/** The saved grid each test opens; `over` adds to the document. */
function corner(over) {
  const blacks = {};
  for (let i = 0; i < 5; i += 1) {
    blacks[`${i},5`] = { isBlack: true };
    blacks[`5,${i}`] = { isBlack: true };
  }
  return entryOf('A', 'Corner', 15, blacks, over);
}

const realSearchArea = api.searchArea;
let search;
let rank;

beforeEach(() => {
  spyApp();
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  storage.load.mockResolvedValue(corner());
  api.getWordlists.mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' },
      { key: 'custom/demo_words', name: 'Demo Words', category: 'custom' },
    ],
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1 } });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  rank = vi.spyOn(api, 'rankWords').mockImplementation(async (q) => (q.offset ? PAGE_TWO : PAGE_ONE));
  search = vi.fn(async () => answer());
  api.searchArea = search;
  // No key for the assistant: nothing here needs one.
  server.use(
    http.get('*/api/assistant/status', () =>
      HttpResponse.json({ available: false, missing: ['ANTHROPIC_API_KEY'], commands: [] }))
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (realSearchArea) api.searchArea = realSearchArea;
  else delete api.searchArea;
});

describe('the Marked area region of the Search tool', () => {
  it('stands above the words with one button; with no rectangle there is no block and no request', async () => {
    await searchOpen();
    expect(marked().compareDocumentPosition(panelNow()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(marked()).getByRole('button', { name: 'Choose an area' })).toBeInTheDocument();
    expect(within(marked()).queryByRole('button', { name: 'Choose another' })).toBeNull();
    expect(within(marked()).queryByRole('button', { name: 'Clear the area' })).toBeNull();

    await waitFor(() => expect(listWords()).toContain('STAGE'), SLOW);
    await quiet();
    expect(search).not.toHaveBeenCalled();
    expect(says(BLOCK)).toBeNull();
    expect(says(SEARCHING)).toBeNull();
  }, LONG);

  it('says to drag while a rectangle is being dragged, and Cancel ends that', async () => {
    const { user, container } = await searchOpen();
    await user.click(within(marked()).getByRole('button', { name: 'Choose an area' }));
    expect(areaText('Drag a rectangle on the grid.')).toBeInTheDocument();
    expect(sheet(container)).not.toBeNull();
    expect(within(marked()).queryByRole('button', { name: 'Choose an area' })).toBeNull();

    await user.click(within(marked()).getByRole('button', { name: 'Cancel' }));
    expect(within(marked()).getByRole('button', { name: 'Choose an area' })).toBeInTheDocument();
    expect(within(marked()).queryByText('Drag a rectangle on the grid.')).toBeNull();
    expect(sheet(container)).toBeNull();
    expect(outline(container)).toBeNull();
    expect(search).not.toHaveBeenCalled();
  }, LONG);

  it('names the rectangle, lets another be dragged, and Clear the area takes it all away', async () => {
    const { user, container } = await searchOpen();
    await choose(user, container, [0, 0], [4, 4]);
    expect(areaText('Area: rows 1 to 5, columns 1 to 5.')).toBeInTheDocument();
    expect(outline(container)).not.toBeNull();
    expect(sheet(container)).toBeNull();
    await allShown();
    expect(asked().cells).toHaveLength(25);

    await user.click(within(marked()).getByRole('button', { name: 'Choose another' }));
    expect(areaText('Drag a rectangle on the grid.')).toBeInTheDocument();
    expect(within(marked()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    drag(container, [0, 1], [1, 3]);
    expect(areaText('Area: rows 1 to 2, columns 2 to 4.')).toBeInTheDocument();
    await askedSoon((q) => expect(byPlace(q.cells)).toEqual([[0, 1], [0, 2], [0, 3], [1, 1], [1, 2], [1, 3]]));
    await allShown();
    await greyIs(container, SHARED_GREY);

    const calls = search.mock.calls.length;
    await user.click(within(marked()).getByRole('button', { name: 'Clear the area' }));
    expect(outline(container)).toBeNull();
    expect(within(marked()).getByRole('button', { name: 'Choose an area' })).toBeInTheDocument();
    expect(says(BLOCK)).toBeNull();
    expect(grey(container)).toEqual({});
    expect(listWords()).toEqual(['STAGE', 'STARE', 'STORE', 'SPICE']);
    await quiet();
    expect(search).toHaveBeenCalledTimes(calls);
  }, LONG);

  it('keeps the rectangle drawn on an idle Autofill, not on another tool, and has it again on Search', async () => {
    const { user, container } = await wordsShown();
    await openTool(user, 'Grid');
    expect(outline(container)).toBeNull();
    expect(grey(container)).toEqual({});
    await openTool(user, 'Clues');
    expect(outline(container)).toBeNull();
    await openAutofill(user);
    expect(outline(container)).not.toBeNull();
    await openSearch(user);
    expect(outline(container)).not.toBeNull();
    expect(areaText('Area: rows 1 to 2, columns 1 to 5.')).toBeInTheDocument();
    await allShown();
    await greyIs(container, SHARED_GREY);
  }, LONG);
});

describe('the question the block asks', () => {
  it('is the entry, the grid, the empty squares of the rectangle and the ticked lists, a moment later', async () => {
    const { user, container } = await searchOpen({ typed: [[[1, 2], 'Q']] });
    // Columns 1 to 7 take in the two black squares of column 6.
    await choose(user, container, [0, 0], [1, 6]);
    expect(search).not.toHaveBeenCalled();
    await waitFor(() => expect(search).toHaveBeenCalled(), SLOW);

    expect(asked()).toMatchObject({ size: 15, wordlists: ['comprehensive'], differIn: [0, 0, 'across'] });
    expect(byPlace(asked().cells)).toEqual([
      [0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 6],
      [1, 0], [1, 1], [1, 3], [1, 4], [1, 6],
    ]);
    expect(asked().minScore ?? null).toBeNull();
    expect(asked().anyScoreUpTo ?? null).toBeNull();
    await waitFor(() => expect(rank).toHaveBeenCalled(), SLOW);
    expect(asked().grid).toEqual(rank.mock.calls[rank.mock.calls.length - 1][0].grid);

    // A second click on the selected square turns to the down entry.
    await user.click(square(container, 0, 2));
    await askedSoon((q) => expect(q.differIn).toEqual([0, 2, 'down']));
  }, LONG);

  it('is asked again when the minimum, the cut-off, the grid or the ticked lists change', async () => {
    const { user, container } = await wordsShown();
    await user.click(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }));
    await askedSoon((q) => expect(q.minScore).toBe(30));
    await user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');
    await askedSoon((q) => expect(q).toMatchObject({ minScore: 30, anyScoreUpTo: 4 }));

    await put(user, container, [1, 1], 'Z');
    await user.click(square(container, 0, 2));
    await askedSoon((q) => {
      expect(q.differIn).toEqual([0, 0, 'across']);
      expect(q.cells).toHaveLength(9);
      expect(q.cells).not.toContainEqual([1, 1]);
      expect(q.grid[1][1]).toBe('Z');
    });

    await openAutofill(user);
    await user.click(await screen.findByLabelText('Demo Words'));
    await openSearch(user);
    await askedSoon((q) => expect(q.wordlists).toEqual(['comprehensive', 'custom/demo_words']));
  }, LONG);

  it('is not asked by moving inside the entry', async () => {
    const { user, container } = await wordsShown();
    const calls = search.mock.calls.length;
    await user.click(square(container, 0, 4));
    await user.click(square(container, 0, 0));
    expect(blockWords()).toEqual(['STORE', 'STARE', 'STIRE']);
    await quiet();
    expect(search).toHaveBeenCalledTimes(calls);
    expect(blockWords()).toEqual(['STORE', 'STARE', 'STIRE']);
  }, LONG);

  it('is not asked, and no block shows, for an entry with no empty square inside the rectangle', async () => {
    const { user, container } = await searchOpen();
    await choose(user, container, [0, 0], [1, 1]);
    await allShown();

    // A row under the corner.
    const calls = search.mock.calls.length;
    await user.click(square(container, 7, 2));
    await quiet();
    expect(says(BLOCK)).toBeNull();
    expect(grey(container)).toEqual({});
    expect(search).toHaveBeenCalledTimes(calls);

    // Row 1 keeps three empty squares, all of them outside the rectangle.
    await put(user, container, [0, 0], 'ST');
    await quiet();
    expect(says(BLOCK)).toBeNull();
    expect(search.mock.calls.filter(([q]) => q.grid[0][1] === 'T')).toEqual([]);
  }, LONG);

  it('makes an answer still on its way worthless once it changes', async () => {
    const pending = held();
    const { user, container } = await searchOpen();
    await choose(user, container);
    await asks(pending, 1);

    await user.click(square(container, 1, 2));
    await asks(pending, 2);
    expect(pending[1].question.differIn).toEqual([1, 0, 'across']);
    await act(async () => pending[0].resolve(answer()));
    expect(blockWords()).toEqual([]);
    expect(says(SEARCHING)).toBe(SEARCHING);
    expect(grey(container)).toEqual({});

    await act(async () => pending[1].resolve(oneWord('SPADE', 1)));
    await shown(['SPADE']);

    // Back to the first entry: what was shown answers another question now.
    await user.click(square(container, 0, 2));
    expect(blockWords()).toEqual([]);
    await asks(pending, 3);
    await user.click(square(container, 1, 2));
    await asks(pending, 4);
    await act(async () => pending[3].resolve(oneWord('SPICE', 1)));
    await shown(['SPICE']);
    await act(async () => pending[2].resolve(answer()));
    expect(blockWords()).toEqual(['SPICE']);
    expect(grey(container)).toEqual({});
  }, LONG);

  // Whether the words are still there after leaving Search during a run is not pinned: any that are do nothing.
  it('is not asked and nothing is drawn for it while an autofill runs', async () => {
    const { user, container } = await wordsShown();
    await greyIs(container, SHARED_GREY);
    const calls = search.mock.calls.length;
    await openAutofill(user);
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await screen.findByText(PAUSED, {}, SLOW);

    await openSearch(user);
    await quiet();
    expect(grey(container)).toEqual({});
    for (const button of blockButtons()) {
      await user.hover(button);
      expect(grey(container)).toEqual({});
      await user.click(button);
    }
    expect(written(container)).toEqual({});

    await user.click(square(container, 1, 2));
    await quiet();
    expect(search).toHaveBeenCalledTimes(calls);
    expect(grey(container)).toEqual({});
  }, LONG);
});

describe('a search nobody needs any more', () => {
  const dropped = (signal) => waitFor(() => expect(signal?.aborted).toBe(true), SLOW);
  const MIN_BOX = () => screen.getByRole('checkbox', { name: 'Count only words of 30 or more' });

  /** The Search tool with one question on its way. */
  async function asking(pending, before) {
    const app = await searchOpen();
    if (before) await before(app);
    await choose(app.user, app.container);
    await asks(pending, 1);
    return app;
  }

  it('is not dropped while its question stands, nor by moving inside the entry', async () => {
    const pending = held();
    const { user, container } = await asking(pending);
    const { signal } = pending[0];
    expect(signal?.aborted).toBe(false);

    await user.click(square(container, 0, 4));
    await user.click(square(container, 0, 0));
    await quiet();
    expect(signal.aborted).toBe(false);

    await act(async () => pending[0].resolve(answer()));
    await allShown();
    await user.click(square(container, 0, 3));
    await quiet();
    expect(signal.aborted).toBe(false);
    expect(pending).toHaveLength(1);
  }, LONG);

  it.each([
    ['another entry', async ({ user, container }) => user.click(square(container, 1, 2))],
    [
      'a letter',
      async ({ user, container }) => {
        await user.click(square(container, 0, 1));
        await user.keyboard('Z');
      },
    ],
    ['a tick of the minimum', async ({ user }) => user.click(MIN_BOX())],
    [
      'the short-entry cut-off',
      async ({ user }) => user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4'),
      async ({ user }) => user.click(MIN_BOX()),
    ],
    [
      'a new rectangle',
      async ({ user, container }) => {
        await user.click(within(marked()).getByRole('button', { name: 'Choose another' }));
        drag(container, [0, 0], [1, 3]);
      },
    ],
  ])('is dropped for %s, and the new question has a signal of its own', async (_what, change, before) => {
    const pending = held();
    const app = await asking(pending, before);
    expect(pending[0].signal?.aborted).toBe(false);

    await change(app);
    await asks(pending, 2);
    await dropped(pending[0].signal);
    expect(pending[1].signal).not.toBe(pending[0].signal);
    await quiet();
    expect(pending[1].signal.aborted).toBe(false);
  }, LONG);

  it.each([
    ['Clear the area', async ({ user }) => user.click(within(marked()).getByRole('button', { name: 'Clear the area' }))],
    ['an entry outside the area', async ({ user, container }) => user.click(square(container, 7, 2))],
    ['leaving for the Grid tool', async ({ user }) => openTool(user, 'Grid')],
    ['leaving for Autofill, where the rectangle stays', async ({ user }) => openAutofill(user)],
  ])('is dropped by %s', async (_what, leave) => {
    const pending = held();
    const app = await asking(pending);
    expect(pending[0].signal?.aborted).toBe(false);

    await leave(app);
    await dropped(pending[0].signal);
    await quiet();
    expect(pending).toHaveLength(1);
  }, LONG);

  it.each([
    ['the entry changed', 1, async ({ user, container }) => user.click(square(container, 1, 2)), null],
    [
      'the area was cleared',
      0,
      async ({ user }) => user.click(within(marked()).getByRole('button', { name: 'Clear the area' })),
      async ({ user, container }) => choose(user, container),
    ],
    ['the Search tool was left', 0, async ({ user }) => openTool(user, 'Grid'), async ({ user }) => openSearch(user)],
  ])('shows no failure when it rejects with an AbortError after %s', async (_what, row, drop, back) => {
    const pending = [];
    // As fetch does: the promise rejects when its signal is aborted.
    search.mockImplementation(
      (question, options) =>
        new Promise((resolve, reject) => {
          pending.push({ question, signal: options?.signal, resolve });
          options?.signal?.addEventListener('abort', () =>
            reject(new DOMException('This operation was aborted', 'AbortError')));
        })
    );
    const app = await asking(pending);

    await drop(app);
    await dropped(pending[0].signal);
    await act(async () => {});
    expect(screen.queryByText(FAILED)).toBeNull();
    if (back) await back(app);
    expect(screen.queryByText(FAILED)).toBeNull();

    await asks(pending, 2);
    await act(async () => pending[1].resolve(oneWord('SPADE', row)));
    await shown(['SPADE']);
    expect(says(FAILED)).toBeNull();
  }, LONG);
});

describe('the block', () => {
  it('shows that it searches until there is an answer, over the whole list', async () => {
    held();
    const { user, container } = await searchOpen();
    await choose(user, container);
    await waitFor(() => expect(search).toHaveBeenCalled(), SLOW);
    await waitFor(() => expect(listWords()).toEqual(['STAGE', 'STARE', 'STORE', 'SPICE']), SLOW);
    expect(says(BLOCK)).toBe(BLOCK);
    expect(says(SEARCHING)).toBe(SEARCHING);
    expect(blockWords()).toEqual([]);
    expect(sentences()).toEqual([]);
    expect(grey(container)).toEqual({});
  }, LONG);

  it('stands under the heading and above the line and the list, its words as buttons with a score', async () => {
    // STARE is a theme word, in row 2: the block marks none.
    const { user, container } = await searchOpen({ typed: [[[1, 0], 'STARE']] });
    await user.click(square(container, 1, 1));
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'l', ctrlKey: true });
    await user.click(square(container, 0, 2));
    await waitFor(() => {
      const theme = rank.mock.calls[rank.mock.calls.length - 1][0].theme;
      expect((theme?.entries || []).map((entry) => entry.text)).toEqual(['STARE']);
    }, SLOW);
    await choose(user, container);
    await allShown();

    const scores = [/^STORE\D*80$/, /^STARE\D*50$/, /^STIRE\D*50$/];
    blockButtons().forEach((button, at) => {
      expect(button.textContent).toMatch(scores[at]);
      expect(button).not.toHaveTextContent(/leaves|theme/);
    });
    await waitFor(() => expect(says(LINE)).toBe(LINE), SLOW);
    const text = panelNow().textContent;
    const places = ['Words for 1 Across', BLOCK, 'STORE', ALL_ASIDE, LINE, 'STAGE'].map((part) => text.indexOf(part));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(says(ONE_FILL)).toBeNull();
    expect(says(SEARCHING)).toBeNull();
  }, LONG);

  it.each([
    ['all of the words, though the time ran out later', answer({ ended: 'timed_out' }), ['STORE', 'STARE', 'STIRE'], ALL],
    [
      'words that may not be all',
      answer({ ended: 'found', differ_in_complete: false, shared_letters: [] }),
      ['STORE', 'STARE', 'STIRE'],
      MORE,
    ],
    ['no word, searched to the end', noWords({ ended: 'exhausted' }), [], NONE],
    ['no word in the time', noWords({ ended: 'timed_out', differ_in_complete: false }), [], NONE_IN_TIME],
  ])('says so for %s', async (_what, reply, words, sentence) => {
    search.mockResolvedValue(reply);
    const { user, container } = await searchOpen();
    await choose(user, container);
    await waitFor(() => expect(sentences()).toEqual([sentence]), SLOW);
    expect(blockWords()).toEqual(words);
    expect(says(SEARCHING)).toBeNull();
  }, LONG);

  it.each(['no_word', 'dead_end'])('is not there at all when the search ended %s', async (ended) => {
    const pending = held();
    const { user, container } = await searchOpen();
    await choose(user, container);
    await asks(pending, 1);
    expect(says(SEARCHING)).toBe(SEARCHING);

    await act(async () =>
      pending[0].resolve(noWords({ ended, differ_in: null, differ_in_complete: false })));
    expect(says(BLOCK)).toBeNull();
    expect(says(SEARCHING)).toBeNull();
    expect(sentences()).toEqual([]);
    expect(listWords()).toEqual(['STAGE', 'STARE', 'STORE', 'SPICE']);
  }, LONG);

  it('says that the area could not be searched when the request fails', async () => {
    search.mockRejectedValue(new Error('boom'));
    const { user, container } = await searchOpen();
    await choose(user, container);
    await waitFor(() => expect(sentences()).toEqual([FAILED]), SLOW);
    expect(says(SEARCHING)).toBeNull();
    expect(grey(container)).toEqual({});
    await waitFor(() => expect(listWords()).toEqual(['STAGE', 'STARE', 'STORE', 'SPICE']), SLOW);
  }, LONG);

  it('takes its words out of the list under it, whose line and Check more stay its own', async () => {
    const pending = held();
    const { user, container } = await searchOpen();
    await choose(user, container);
    await asks(pending, 1);
    await waitFor(() => expect(listWords()).toEqual(['STAGE', 'STARE', 'STORE', 'SPICE']), SLOW);
    expect(says(LINE)).toBe(LINE);

    await act(async () => pending[0].resolve(answer()));
    await allShown();
    expect(listWords()).toEqual(['STAGE', 'SPICE']);
    expect(says(LINE)).toBe(LINE);

    // STIRE comes with the second page, and is the block's.
    await user.click(within(panelNow()).getByRole('button', { name: 'Check more' }));
    await waitFor(() => expect(listWords()).toEqual(['STAGE', 'SPICE', 'SPADE']), SLOW);
    expect(says('7 tried: 6 kept, 1 would block. 3 not tried yet.')).not.toBeNull();
    expect(blockWords()).toEqual(['STORE', 'STARE', 'STIRE']);
    expect(pending).toHaveLength(1);
  }, LONG);
});

describe('with a theme set in the document', () => {
  // One entry set aside and one not: the set counts. STARE is one of the block's words too.
  const THEMED = { entries: [{ text: 'Tina Fey', aside: true }, { text: 'Stare' }] };
  const WORDS_SHOWN = ['STORE', 'STARE', 'STIRE'];

  /** The block for `reply`, in a document that holds `theme`: the list is asked with it, so it was opened. */
  async function blockWith(theme, reply) {
    storage.load.mockResolvedValue(corner({ theme }));
    search.mockResolvedValue(reply);
    const app = await searchOpen();
    await choose(app.user, app.container);
    if (theme.entries?.some((entry) => !entry.aside)) {
      await waitFor(() => expect(rank.mock.calls[rank.mock.calls.length - 1][0].theme).toEqual(theme), SLOW);
    }
    return app;
  }

  it.each([
    ['all of the words', answer(), WORDS_SHOWN, ALL_ASIDE],
    ['no word, searched to the end', noWords({ ended: 'exhausted' }), [], NONE_ASIDE],
  ])('says that theme words are aside for %s', async (_what, reply, words, sentence) => {
    await blockWith(THEMED, reply);
    await waitFor(() => expect(sentences()).toEqual([sentence]), SLOW);
    expect(blockWords()).toEqual(words);
  }, LONG);

  it.each([
    [
      'words that may not be all',
      answer({ ended: 'found', differ_in_complete: false, shared_letters: [] }),
      WORDS_SHOWN,
      MORE,
    ],
    ['no word in the time', noWords({ ended: 'timed_out', differ_in_complete: false }), [], NONE_IN_TIME],
  ])('says for %s what it says without a set', async (_what, reply, words, sentence) => {
    await blockWith(THEMED, reply);
    await waitFor(() => expect(sentences()).toEqual([sentence]), SLOW);
    expect(blockWords()).toEqual(words);
  }, LONG);

  it('keeps the words, the shared letters and the request, which carries no theme', async () => {
    const { container } = await blockWith(THEMED, answer());
    await allShown();
    await greyIs(container, SHARED_GREY);
    expect(asked()).toMatchObject({ size: 15, wordlists: ['comprehensive'], differIn: [0, 0, 'across'] });
    expect(asked().cells).toHaveLength(10);
    expect(asked().theme ?? null).toBeNull();
  }, LONG);

  it.each([
    ['no entry', { entries: [] }],
    ['only an entry set aside', { entries: [{ text: 'Stare', aside: true }] }],
    ['a title and no entries', { title: 'Pets' }],
  ])('of %s, says of all the words what it says without one', async (_what, theme) => {
    await blockWith(theme, answer());
    await waitFor(() => expect(sentences()).toEqual([ALL]), SLOW);
    expect(blockWords()).toEqual(WORDS_SHOWN);
  }, LONG);

  it.each([
    ['no entry', { entries: [] }],
    ['only an entry set aside', { entries: [{ text: 'Stare', aside: true }] }],
    ['a title and no entries', { title: 'Pets' }],
  ])('of %s, says of no word what it says without one', async (_what, theme) => {
    await blockWith(theme, noWords({ ended: 'exhausted' }));
    await waitFor(() => expect(sentences()).toEqual([NONE]), SLOW);
    expect(blockWords()).toEqual([]);
  }, LONG);
});

describe('grey letters on the grid', () => {
  it('are the shared letters, and the fill of a word while it is pointed at', async () => {
    const { user, container } = await wordsShown();
    await greyIs(container, SHARED_GREY);

    await user.hover(blockWord('STORE'));
    expect(grey(container)).toEqual(greyOfFill(2));
    const text = panelNow().textContent;
    expect(text.indexOf(ONE_FILL)).toBeGreaterThan(text.indexOf(ALL));
    expect(written(container)).toEqual({});
    expect(undoBtn()).toBeDisabled();

    await user.unhover(blockWord('STORE'));
    expect(grey(container)).toEqual(SHARED_GREY);
    expect(says(ONE_FILL)).toBeNull();

    await user.hover(blockWord('STARE'));
    expect(grey(container)).toEqual(greyOfFill(0));
  }, LONG);

  it('are the fill of a word that has the focus, each word being one Tab stop', async () => {
    const { user, container } = await wordsShown();
    const list = blockList();
    const [store, stare, stire] = blockButtons();

    act(() => store.focus());
    expect(grey(container)).toEqual(greyOfFill(2));
    expect(says(ONE_FILL)).toBe(ONE_FILL);
    await tabOn(user);
    expect(stare).toHaveFocus();
    expect(grey(container)).toEqual(greyOfFill(0));
    await tabOn(user);
    expect(stire).toHaveFocus();
    expect(grey(container)).toEqual(greyOfFill(1));
    await tabOn(user);
    expect(list).not.toContainElement(document.activeElement);
    expect(grey(container)).toEqual(SHARED_GREY);
    expect(says(ONE_FILL)).toBeNull();
    expect(written(container)).toEqual({});
  }, LONG);

  it('show no shared letter while the words may not be all', async () => {
    search.mockResolvedValue(answer({ ended: 'timed_out', differ_in_complete: false, shared_letters: [] }));
    const { user, container } = await wordsShown();
    expect(grey(container)).toEqual({});
    await user.hover(blockWord('STORE'));
    expect(grey(container)).toEqual(greyOfFill(2));
    await user.unhover(blockWord('STORE'));
    expect(grey(container)).toEqual({});
  }, LONG);

  it('are an Autofill fill not yet accepted rather than the shared letters', async () => {
    let stream;
    vi.spyOn(api, 'startAreaFill').mockResolvedValue({ task_id: 'area-1', progress_url: '/api/progress/area-1' });
    vi.spyOn(api, 'cancelFill').mockResolvedValue({ success: true });
    api.openProgress.mockImplementation((taskId, handlers) => {
      stream = { taskId, ...handlers, close: vi.fn() };
      return stream;
    });
    const { user, container } = await wordsShown();
    await openAutofill(user);
    await user.click(await screen.findByRole('button', { name: 'Fill this area' }));
    await waitFor(() => expect(stream).toBeDefined(), SLOW);
    const letters = [{ row: 0, col: 0, letter: 'Q' }, { row: 1, col: 1, letter: 'Z' }];
    act(() =>
      stream.onEvent({
        status: 'running', progress: 20, message: 'Alternative found',
        data: { alternative: { word: 'QAT', letters, seconds: 1 } },
      }));
    const fill = { '0,0': 'Q', '1,1': 'Z' };
    expect(grey(container)).toEqual(fill);

    await openSearch(user);
    await allShown();
    await quiet();
    expect(grey(container)).toEqual(fill);
    await user.hover(blockWord('STORE'));
    expect(grey(container)).toEqual(greyOfFill(2));
    await user.unhover(blockWord('STORE'));
    expect(grey(container)).toEqual(fill);

    await openAutofill(user);
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await openSearch(user);
    await allShown();
    await greyIs(container, SHARED_GREY);
  }, LONG);
});

describe('a click on a word of the block', () => {
  it('writes the word alone, as one Undo step, and leaves the rectangle and the focus', async () => {
    search.mockResolvedValue(answer({ shared_letters: SHARED.slice(1) }));
    const { user, container } = await wordsShown({ typed: [[[0, 0], 'S']] });
    await greyIs(container, { '0,1': 'T', '0,3': 'R', '0,4': 'E' });
    await user.click(square(container, 0, 4));
    expect(container.querySelector('.xw-grid-focus')).toContainElement(document.activeElement);

    await user.click(blockWord('STORE'));
    expect(written(container)).toEqual({ '0,0': 'S', '0,1': 'T', '0,2': 'O', '0,3': 'R', '0,4': 'E' });
    await waitFor(() => expect(says('This entry is full. Clear it to see words.')).not.toBeNull(), SLOW);
    expect(says(BLOCK)).toBeNull();
    expect(grey(container)).toEqual({});
    expect(outline(container)).not.toBeNull();
    expect(areaText('Area: rows 1 to 2, columns 1 to 5.')).toBeInTheDocument();
    expect(container.querySelector('.xw-grid-focus')).toContainElement(document.activeElement);

    await user.click(undoBtn());
    expect(written(container)).toEqual({ '0,0': 'S' });
  }, LONG);
});

describe('a smaller grid in place of the marked one', () => {
  const ELEVEN = entryOf('eleven', 'Eleven', 11);

  it.each([
    ['made new', async (user) => user.click(screen.getByRole('button', { name: '11×11' }))],
    [
      'opened from the saved ones',
      async (user) => {
        storage.list.mockResolvedValue([ELEVEN]);
        await user.click(screen.getByRole('button', { name: 'Open saved' }));
        const row = (await screen.findByText('Eleven', {}, SLOW)).closest('li');
        await user.click(within(row).getByRole('button', { name: 'Open' }));
      },
    ],
  ])('has no rectangle, block or grey letter when it is %s', async (_how, bring) => {
    // Rows and columns 13 and 14, which an 11x11 does not have.
    search.mockResolvedValue(
      answer({
        fills: [{ words: [], letters: [{ row: 12, col: 12, letter: 'S' }, { row: 12, col: 13, letter: 'T' }] }],
        differ_in: { number: 1, row: 12, col: 0, direction: 'across', length: 15, pattern: '?'.repeat(15) },
        differ_in_words: [{ word: 'STORE', score: 80, fill: 0 }],
        shared_letters: [[12, 12, 'S'], [12, 13, 'T']],
      })
    );
    const { user, container } = await searchOpen({ at: [12, 13] });
    await choose(user, container, [12, 12], [13, 13]);
    await shown(['STORE']);
    await greyIs(container, { '12,12': 'S', '12,13': 'T' });
    const calls = search.mock.calls.length;

    await openTool(user, 'Grid');
    await bring(user);
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(squares(container).length).not.toBe(225), SLOW);
    expect(squares(container)).toHaveLength(121);
    expect(outline(container)).toBeNull();
    expect(grey(container)).toEqual({});

    await openSearch(user);
    expect(within(marked()).getByRole('button', { name: 'Choose an area' })).toBeInTheDocument();
    await quiet();
    expect(says(BLOCK)).toBeNull();
    expect(outline(container)).toBeNull();
    expect(sheet(container)).toBeNull();
    expect(grey(container)).toEqual({});
    expect(search).toHaveBeenCalledTimes(calls);
  }, LONG);
});

describe('one rectangle for the Search tool and the assistant', () => {
  let bodies;
  // A way out whose fill writes PEA in row 2 (its rows and columns count from 1).
  const WAY = {
    type: 'tool',
    name: 'search_area',
    summary: 'Searched it: no fill exists',
    failed: false,
    result: {
      success: true, entries: [], fills: [], dropped: 0, ended: 'exhausted', no_word: [], dead_entry: null,
      outcome: 'no fill exists', counted: 'words of any score',
      ways_out: {
        take_back: { found: [], tried: 0, timed_out: false },
        black_squares: { found: [], tried: 0, timed_out: false },
        minimum: {
          found: [{
            min_score: 45,
            fill: { words: [{ number: 1, row: 2, col: 1, direction: 'across', word: 'PEA', score: 60 }] },
          }],
          tried: 1,
          timed_out: false,
        },
        take_back_theme: null,
      },
    },
  };

  beforeEach(() => {
    // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
    vi.stubGlobal('AbortController', function () {
      return transferableAbortController();
    });
    bodies = [];
    server.use(
      http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
      http.post('*/api/assistant/turns', async ({ request }) => {
        bodies.push(await request.json());
        const events = [WAY, { type: 'text', text: 'Answered.' }, { type: 'done', stop: 'end', conversation: [] }];
        return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      })
    );
  });

  const openAssistant = async (user) => {
    await user.click(screen.getByRole('button', { name: 'Theme' }));
    await user.click(screen.getByRole('button', { name: 'Assistant' }));
  };
  const send = async (user) => {
    await user.type(await screen.findByRole('textbox', { name: 'Message' }, SLOW), 'Hello{Enter}');
    await screen.findByText('Answered.', {}, SLOW);
  };

  it('chosen on the Search tool, it goes with a message to the assistant', async () => {
    const { user, container } = await searchOpen();
    await choose(user, container, [0, 0], [4, 4]);
    await openAssistant(user);
    expect(outline(container)).not.toBeNull();
    await send(user);
    expect(bodies[0].area).toEqual({ top: 0, left: 0, bottom: 4, right: 4 });
  }, LONG);

  it('chosen in the assistant, it is the Search tool\'s, and cleared there it goes with no message', async () => {
    const { user, container } = await loaded();
    await user.click(square(container, 0, 2));
    await openAssistant(user);
    await user.click(await screen.findByRole('button', { name: 'Choose an area' }, SLOW));
    drag(container, [0, 0], [1, 4]);

    await openSearch(user);
    expect(areaText('Area: rows 1 to 2, columns 1 to 5.')).toBeInTheDocument();
    expect(outline(container)).not.toBeNull();
    await allShown();
    expect(asked().cells).toHaveLength(10);

    await user.click(within(marked()).getByRole('button', { name: 'Clear the area' }));
    await openAssistant(user);
    await send(user);
    expect(bodies[0]).not.toHaveProperty('area');
  }, LONG);

  it('draws what a card of the assistant points at in place of the shared letters', async () => {
    const { user, container } = await wordsShown();
    await openAssistant(user);
    await send(user);
    const list = await screen.findByRole('list', { name: 'Ways out' }, SLOW);
    const card = within(list).getByRole('listitem', { name: 'It fills at 45' });
    await allShown();
    await greyIs(container, SHARED_GREY);

    await user.hover(card);
    expect(grey(container)).toEqual({ '1,0': 'P', '1,1': 'E', '1,2': 'A' });
    await user.unhover(card);
    expect(grey(container)).toEqual(SHARED_GREY);
  }, LONG);
});
