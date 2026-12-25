/**
 * `never` in the block of the words with a fill of the marked area behind them, and what the block does after a
 * change of the verdicts (word verdicts, source page, Part 5, AK to AQ). Real App, real hooks; the check, the
 * list of words, the verdict calls and storage are faked. The area search is faked too, except where the request
 * itself is the subject: there the real client sends it, and msw answers.
 *
 * The grid is a saved 15x15 whose black squares wall off a 5x5 corner. The rectangle is rows 1 to 2 of it.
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
import { answerOf, mockVerdictApi } from './verdictsApi';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const BLOCK = 'With a fill of the marked area behind them';
const SEARCHING = 'Searching the area…';
const PAUSED = 'Editing is paused while autofill runs.';
const SLOW = { timeout: 5000 };
const LONG = 30000;
const LISTED = /^(STAGE|STARE|STORE|STIRE|SPICE|SPADE)/;

// ---------- the answers ----------

const lettersOf = (row, text) => [...text].map((letter, col) => ({ row, col, letter }));
const fillOf = (word, below) => ({
  words: [{ number: 1, row: 0, col: 0, direction: 'across', word, score: 60 }],
  letters: [...lettersOf(0, word), ...lettersOf(1, below)],
});
const SHARED = [[0, 0, 'S'], [0, 1, 'T'], [0, 3, 'R'], [0, 4, 'E']];
const SHARED_GREY = { '0,0': 'S', '0,1': 'T', '0,3': 'R', '0,4': 'E' };
const answer = (words, fills) => ({
  success: true,
  entries: [],
  fills,
  dropped: 0,
  ended: 'exhausted',
  outcome: `${fills.length} fills`,
  counted: 'words of any score',
  no_word: [],
  dead_entry: null,
  differ_in: { number: 1, row: 0, col: 0, direction: 'across', length: 5, pattern: '?????' },
  differ_in_words: words,
  differ_in_complete: true,
  shared_letters: SHARED,
});
// STORE's one fill has STAGE under it, so STORE is gone whichever of the two is rejected.
const BEFORE = answer(
  [
    { word: 'STORE', score: 80, fill: 2 },
    { word: 'STARE', score: 50, fill: 0 },
    { word: 'STIRE', score: 50, fill: 1 },
  ],
  [fillOf('STARE', 'AAAAA'), fillOf('STIRE', 'BBBBB'), fillOf('STORE', 'STAGE')]
);
const AFTER = answer(
  [
    { word: 'STARE', score: 50, fill: 0 },
    { word: 'STIRE', score: 50, fill: 1 },
  ],
  [fillOf('STARE', 'AAAAA'), fillOf('STIRE', 'BBBBB')]
);

const listed = (word, score) => ({ word, score, room: 3 });
const PAGE_ONE = [listed('STAGE', 90), listed('STARE', 50), listed('STORE', 80), listed('SPICE', 40)];
const PAGE_TWO = [listed('SPADE', 30), listed('STIRE', 50)];
const rankAnswer = (words, next) => ({
  success: true, refuted: false, dead_entry: null, total: 10, timed_out: true, left_out: 0, words, next, not_tried: 5,
});

// ---------- the page ----------

const squares = (c) => Array.from(cells(c));
const square = (c, row, col) => squares(c)[row * 15 + col];
function lettersDrawn(container, selector) {
  const found = {};
  squares(container).forEach((rect, at) => {
    const letter = rect.parentElement.querySelector(selector)?.textContent;
    if (letter) found[`${Math.floor(at / 15)},${at % 15}`] = letter;
  });
  return found;
}
const grey = (c) => lettersDrawn(c, '[data-preview="true"]');
const written = (c) => lettersDrawn(c, '.xw-cell-letter:not([data-preview])');
const gridFocus = (c) => c.querySelector('.xw-grid-focus');

const marked = () => screen.getByRole('region', { name: 'Marked area' });
const panelNow = () => screen.getByRole('region', { name: 'Words for the selected entry' });
const blockList = () => within(panelNow()).queryByRole('list', { name: BLOCK });
const isNever = (el) => Boolean(el.getAttribute('aria-label')?.startsWith('Never offer '));
const blockWords = () =>
  (blockList() ? within(blockList()).queryAllByRole('button') : [])
    .filter((b) => !isNever(b))
    .map((b) => b.textContent.match(LISTED)?.[0] ?? b.textContent);
const listWords = () =>
  within(panelNow())
    .queryAllByRole('button')
    .filter((b) => !blockList()?.contains(b))
    .map((b) => b.textContent.match(LISTED)?.[0])
    .filter(Boolean);
const searching = () => panelNow().textContent.includes(SEARCHING);
const neverName = (word) => `Never offer ${word} again`;
const neverInBlock = (word) => within(blockList()).getByRole('button', { name: neverName(word) });
const shown = (words) => waitFor(() => expect(blockWords()).toEqual(words), SLOW);
const allShown = () => shown(['STORE', 'STARE', 'STIRE']);
// Only where the screen has nothing to wait for: a request that must not come. Elsewhere the fill check, which
// waits longer after a change than the area search does, is the clock.
const quiet = () => act(() => new Promise((resolve) => setTimeout(resolve, 800)));

// The 15x15 is drawn 594 wide: a margin of 12 and cells of 38.
function drag(container, [top, left], [bottom, right]) {
  const sheet = container.querySelector('[data-area-sheet]');
  expect(sheet).not.toBeNull();
  const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 594, height: 594 });
  fireEvent.pointerDown(sheet, { clientX: 31 + 38 * left, clientY: 31 + 38 * top, pointerId: 1 });
  fireEvent.pointerUp(sheet, { clientX: 31 + 38 * right, clientY: 31 + 38 * bottom, pointerId: 1 });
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

/** The Search tool with 1 Across selected, and the first fill check answered. */
async function searchOpen() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="var(--ink)"]')).toHaveLength(10), SLOW);
  await user.click(square(container, 0, 2));
  await openSearch(user);
  await waitFor(() => expect(container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'), SLOW);
  await waitFor(() => expect(listWords()).toContain('STAGE'), SLOW);
  return { user, container };
}

/** As `searchOpen`, with the rectangle drawn and the block's three words on screen. */
async function wordsShown() {
  const app = await searchOpen();
  await choose(app.user, app.container);
  await allShown();
  return app;
}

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
let verdicts;
let check;
let rank;
let search;
// The word rejected so far: the list of words no longer holds it.
let gone;

const checks = () => check.mock.calls.map(([asked]) => asked).filter((q) => !q.lettersAt && !q.takeBack && !q.corners);
const rejecting = async (line) => {
  gone = line.word;
  return answerOf([line]);
};

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  spyApp();
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  storage.load.mockResolvedValue(corner());
  api.getWordlists.mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' }],
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1 } });
  check = vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  gone = null;
  rank = vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
    const words = (q.offset ? PAGE_TWO : PAGE_ONE).filter(({ word }) => word !== gone);
    return rankAnswer(words, q.offset ? 7 : 5);
  });
  verdicts = mockVerdictApi();
  verdicts.setVerdict.mockImplementation(rejecting);
  search = vi.fn(async () => (gone ? AFTER : BEFORE));
  api.searchArea = search;
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
});
afterEach(() => {
  verdicts.restore();
  api.searchArea = realSearchArea;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('never, beside the words of the block', () => {
  it('each word has one; a click rejects it once, writes nothing and leaves the focus in the grid', async () => {
    const { user, container } = await wordsShown();
    for (const word of ['STORE', 'STARE', 'STIRE']) {
      const button = neverInBlock(word);
      expect(button.textContent).toBe('never');
      const beside = within(button.closest('li')).getAllByRole('button').filter((b) => !isNever(b));
      expect(beside.map((b) => b.textContent.match(LISTED)?.[0])).toEqual([word]);
    }
    // A click on another square of the selected entry: the focus is back in the grid.
    await user.click(square(container, 0, 4));
    expect(gridFocus(container)).toContainElement(document.activeElement);
    const never = neverInBlock('STORE');

    // The button held down, then let go: the focus has not moved at either point.
    await user.pointer({ keys: '[MouseLeft>]', target: never });
    expect(gridFocus(container)).toContainElement(document.activeElement);
    await user.pointer({ keys: '[/MouseLeft]', target: never });

    await shown(['STARE', 'STIRE']);
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'STORE', score: 0 });
    expect(written(container)).toEqual({});
    expect(undoBtn()).toBeDisabled();
    expect(gridFocus(container)).toContainElement(document.activeElement);
  }, LONG);

  // STIRE is not on the first page of the list, so only the set itself can say that it is a theme word.
  it.each(['Sti Re', 'stire'])('a theme word written %s has none; a word set aside has one', async (spelling) => {
    const theme = { entries: [{ text: spelling }, { text: 'Stare', aside: true }] };
    storage.load.mockResolvedValue(corner({ theme }));
    await wordsShown();

    await waitFor(() => expect(neverInBlock('STARE')).toBeInTheDocument(), SLOW);
    expect(neverInBlock('STORE')).toBeInTheDocument();
    expect(within(blockList()).queryByRole('button', { name: neverName('STIRE') })).toBeNull();
    expect(blockWords()).toEqual(['STORE', 'STARE', 'STIRE']);
  }, LONG);

  it('a request that fails is told once, and nothing is asked again', async () => {
    verdicts.setVerdict.mockRejectedValue(new Error('disk full'));
    const { user } = await wordsShown();
    const before = { search: search.mock.calls.length, rank: rank.mock.calls.length, checks: checks().length };

    await user.click(neverInBlock('STORE'));

    const message = 'STORE was not rejected: disk full';
    await waitFor(() => expect(screen.getAllByText(message).length).toBeGreaterThan(0), SLOW);
    await quiet();
    expect(within(panelNow()).getAllByRole('alert').map((n) => n.textContent)).toEqual([message]);
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect({ search: search.mock.calls.length, rank: rank.mock.calls.length, checks: checks().length }).toEqual(before);
    expect(blockWords()).toEqual(['STORE', 'STARE', 'STIRE']);
  }, LONG);
});

// ---------- after a change ----------

const FILL = {
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: 'STORE', score: 80 },
    { number: 6, row: 2, col: 1, direction: 'across', word: 'STAGE', score: 60 },
  ],
};

/** One answer of the assistant, with a card that holds STORE. */
function assistantAnswers() {
  const result = { success: true, fills: [FILL], ended: 'found', outcome: '1 fill found', counted: 'words of any score' };
  server.use(
    http.post('*/api/assistant/turns', () => {
      const events = [
        { type: 'tool', name: 'search_area', summary: 'Searched it: 1 fill found', result, failed: false },
        { type: 'text', text: 'Take fill 1.' },
        { type: 'done', stop: 'end', conversation: [] },
      ];
      return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
}

/** Where the click is made: the word it rejects, and the words the list under the block then shows. */
const ORIGINS = [
  {
    origin: 'the block',
    word: 'STORE',
    rest: ['STAGE', 'SPICE'],
    button: () => neverInBlock('STORE'),
  },
  {
    origin: 'the list under it',
    word: 'STAGE',
    rest: ['STORE', 'SPICE'],
    button: () => within(panelNow()).getByRole('button', { name: neverName('STAGE') }),
  },
  {
    origin: 'the assistant’s card',
    word: 'STORE',
    rest: ['STAGE', 'SPICE'],
    async open(user) {
      await user.click(screen.getByRole('button', { name: 'Assistant' }));
      await user.type(await screen.findByRole('textbox', { name: 'Message' }, SLOW), 'Fill it{Enter}');
      await screen.findByRole('button', { name: 'Apply fill 1' }, SLOW);
    },
    button: () => within(screen.getByRole('listitem', { name: 'Fill 1' })).getByRole('button', { name: neverName('STORE') }),
    // The pointer on a card draws its fill in grey. The button under the pointer is gone after the click,
    // which user-event's `unhover` cannot leave from.
    leave: () => fireEvent.mouseLeave(screen.getByRole('listitem', { name: 'Fill 1' })),
  },
];

describe('after a change of the verdicts', () => {
  it.each(ORIGINS)('made in $origin, the area is searched once more, and the list asks once', async (from) => {
    // The request itself is the subject: the real client sends it.
    api.searchArea = realSearchArea;
    const bodies = [];
    let release;
    const second = new Promise((resolve) => { release = resolve; });
    server.use(
      http.post('*/api/fill/search-area', async ({ request }) => {
        bodies.push(await request.json());
        if (bodies.length === 1) return HttpResponse.json(BEFORE);
        await second;
        return HttpResponse.json(AFTER);
      })
    );
    assistantAnswers();
    const { user, container } = await wordsShown();
    await waitFor(() => expect(grey(container)).toEqual(SHARED_GREY), SLOW);
    // The list is on its second page, so that asking for the first one again is told apart.
    await user.click(within(panelNow()).getByRole('button', { name: 'Check more' }));
    await waitFor(() => expect(listWords()).toContain('SPADE'), SLOW);
    await from.open?.(user);
    const never = from.button();
    expect(bodies).toHaveLength(1);
    const asked = rank.mock.calls.length;
    const checked = checks().length;

    await user.click(never);
    from.leave?.();

    await waitFor(() => expect(checks()).toHaveLength(checked + 1), SLOW);
    await waitFor(() => expect(bodies).toHaveLength(2), SLOW);
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: from.word, score: 0 });
    expect(searching()).toBe(true);
    expect(blockWords()).toEqual([]);
    expect(grey(container)).toEqual({});

    const [first, again] = bodies;
    expect(again).toEqual(first);
    const inOrder = [...first.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const blankCorner = Array.from({ length: 15 }, (_, r) =>
      Array.from({ length: 15 }, (_, c) => ((r === 5 && c < 5) || (c === 5 && r < 5) ? '#' : '.'))
    );
    expect({ ...first, cells: inOrder }).toEqual({
      grid: blankCorner,
      size: 15,
      wordlists: ['comprehensive'],
      cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4]],
      differ_in: [0, 0, 'across'],
    });

    await act(async () => release());
    await shown(['STARE', 'STIRE']);
    await waitFor(() => expect(grey(container)).toEqual(SHARED_GREY), SLOW);
    await waitFor(() => expect(listWords()).toEqual(from.rest), SLOW);
    expect(bodies).toHaveLength(2);
    expect(rank.mock.calls.slice(asked).map(([q]) => q.offset)).toEqual([0]);
  }, LONG);

  it('an answer from before the click is not shown, and its request is dropped', async () => {
    const pending = [];
    search.mockImplementation(
      (question, options) => new Promise((resolve) => pending.push({ question, signal: options?.signal, resolve }))
    );
    const { user, container } = await searchOpen();
    await choose(user, container);
    await waitFor(() => expect(pending).toHaveLength(1), SLOW);
    expect(pending[0].signal.aborted).toBe(false);

    // The block has no word yet, so the click is in the list under it.
    await user.click(within(panelNow()).getByRole('button', { name: neverName('STAGE') }));
    await waitFor(() => expect(pending[0].signal.aborted).toBe(true), SLOW);
    await act(async () => pending[0].resolve(BEFORE));
    expect(blockWords()).toEqual([]);
    expect(searching()).toBe(true);
    expect(grey(container)).toEqual({});

    await waitFor(() => expect(pending).toHaveLength(2), SLOW);
    expect(pending[1].question).toEqual(pending[0].question);
    expect(pending[1].signal.aborted).toBe(false);
    await act(async () => pending[1].resolve(AFTER));
    await shown(['STARE', 'STIRE']);
    expect(pending).toHaveLength(2);
  }, LONG);

  it('while an autofill runs, asks nothing; the area is searched once when the run ends', async () => {
    let answerTheClick;
    verdicts.setVerdict.mockImplementation(
      (line) => new Promise((resolve) => { answerTheClick = () => resolve(rejecting(line)); })
    );
    let endTheRun;
    api.startFill.mockImplementation(() => new Promise((_, reject) => { endTheRun = reject; }));
    const { user } = await wordsShown();
    const calls = search.mock.calls.length;

    // The answer to the click comes only once the run is under way.
    await user.click(within(panelNow()).getByRole('button', { name: neverName('STAGE') }));
    await openTool(user, /^autofill$/i);
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await screen.findByText(PAUSED, {}, SLOW);
    await openSearch(user);
    const checked = checks().length;
    await act(async () => answerTheClick());
    await quiet();
    expect(screen.getByText(PAUSED)).toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(calls);

    await act(async () => endTheRun(new Error('stopped')));
    await waitFor(() => expect(checks().length).toBeGreaterThan(checked), SLOW);
    await shown(['STARE', 'STIRE']);
    expect(search).toHaveBeenCalledTimes(calls + 1);
  }, LONG);

  it.each([
    ['no rectangle', async () => {}],
    [
      'an entry outside the rectangle',
      async ({ user, container }) => {
        await choose(user, container);
        await allShown();
        await user.click(square(container, 7, 2));
      },
    ],
    [
      'an entry with no empty square inside it',
      async ({ user, container }) => {
        await choose(user, container, [0, 0], [1, 1]);
        await allShown();
        await user.click(square(container, 0, 0));
        await user.keyboard('ST');
      },
    ],
  ])('with %s, sends no area search', async (_what, arrange) => {
    const app = await searchOpen();
    await arrange(app);
    await waitFor(() => expect(blockList()).toBeNull(), SLOW);
    await waitFor(() => expect(listWords()).toContain('STAGE'), SLOW);
    // A check of the letters just typed may still be on its way, and would pass for the click's.
    await quiet();
    const calls = search.mock.calls.length;
    const asked = rank.mock.calls.length;
    const checked = checks().length;

    await app.user.click(within(panelNow()).getByRole('button', { name: neverName('STAGE') }));

    // The change has happened: the check and the list ask again.
    await waitFor(() => expect(checks()).toHaveLength(checked + 1), SLOW);
    await waitFor(() => expect(rank.mock.calls.length).toBe(asked + 1), SLOW);
    expect(search).toHaveBeenCalledTimes(calls);
    expect(blockList()).toBeNull();
  }, LONG);
});
