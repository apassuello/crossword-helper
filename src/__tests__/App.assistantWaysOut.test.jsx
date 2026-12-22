/**
 * The ways out of an area with no fill, in the real App: the assistant's answer has a card for each way that works,
 * pointing at one or reaching it with the keyboard draws its fill in grey, and a word to take back or a black
 * square goes into the grid with a button, as one undo step. A smaller grid takes the cards away. Real App, real
 * hooks; the backend is msw's, its search results written by hand.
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
import { undoBtn } from './appClues';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };

// Rows and columns of the tool's result count from 1.
const word = (row, col, direction, text) => ({ number: 1, row, col, direction, word: text, score: 60 });
const fill = (...words) => ({ words });
const takenBack = (row, col, pattern, cleared, found) => ({
  entry: { number: row, row, col, direction: 'across', length: pattern.length, pattern },
  cleared,
  fill: found,
});

// STORAGE in row 1; its S is held by the word down, so the other six squares are cleared. The fill writes two words
// down, over the second and third of them: the other four stay empty.
const STORAGE = takenBack(
  1,
  1,
  'STORAGE',
  [[1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7]],
  fill(word(1, 2, 'down', 'OWE'), word(1, 3, 'down', 'OAK'))
);
const CAT = takenBack(5, 1, 'CAT', [[5, 2], [5, 3]], fill(word(5, 1, 'across', 'CUB')));
const BLACK = { squares: [[1, 12], [15, 4]], fill: fill(word(7, 1, 'across', 'DOG')) };
const AT_45 = { min_score: 45, fill: fill(word(11, 1, 'across', 'PEA')) };
const AT_0 = { min_score: 0, fill: fill(word(11, 1, 'across', 'PEA')) };
const UP_TO_4 = { any_score_up_to: 4, fill: fill(word(13, 1, 'across', 'ELM')) };
const THEME_WORD = takenBack(9, 1, 'TIE', [[9, 1], [9, 2], [9, 3]], fill(word(9, 1, 'across', 'TOE')));

const part = (found = [], tried = found.length) => ({ found, tried, timed_out: false });
const ways = ({ takeBack = [], black = [], minimum = [], theme = null } = {}) => ({
  take_back: part(takeBack, 3),
  black_squares: part(black, 3),
  minimum: part(minimum, 3),
  take_back_theme: theme && part(theme),
});
const searched = (waysOut, over = {}) => ({
  type: 'tool',
  name: 'search_area',
  summary: 'Searched it: no fill exists',
  failed: false,
  result: {
    success: true,
    entries: [],
    fills: [],
    dropped: 0,
    ended: 'exhausted',
    no_word: [],
    dead_entry: null,
    outcome: 'no fill exists',
    counted: 'words of any score',
    ways_out: waysOut,
    ...over,
  },
});

const EVERY_KIND = ways({ takeBack: [STORAGE, CAT], black: [BLACK], minimum: [AT_45, UP_TO_4] });
const NAMES = {
  storage: 'Take back STORAGE',
  cat: 'Take back CAT',
  black: 'A black square at row 1, column 12',
  at45: 'It fills at 45',
  upTo4: 'It fills with any word in entries of up to 4 letters',
};
const ADD = 'Add a black square at row 1, column 12';

// What the grid holds when the message is sent, by "row,col" from 0: STORAGE, SAT down from its S, and CAT.
const TYPED = {
  ...Object.fromEntries([...'STORAGE'].map((letter, col) => [`0,${col}`, letter])),
  '1,0': 'A',
  '2,0': 'T',
  '4,0': 'C',
  '4,1': 'A',
  '4,2': 'T',
};
const without = (grid, ...squares) => Object.fromEntries(Object.entries(grid).filter(([key]) => !squares.includes(key)));
const STORAGE_OUT = without(TYPED, '0,1', '0,2', '0,3', '0,4', '0,5', '0,6');

let answers;

// An answer is its tool runs, or those and a promise that the reply waits for. A promise among the runs holds the
// stream where it stands.
function answerStream({ runs, held }, at) {
  const encoder = new TextEncoder();
  const send = (controller, event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
  return new ReadableStream({
    async start(controller) {
      for (const run of runs) {
        if (run instanceof Promise) await run;
        else send(controller, run);
      }
      await held;
      send(controller, { type: 'text', text: `Answer ${at}` });
      send(controller, { type: 'done', stop: 'end', conversation: [] });
      controller.close();
    },
  });
}

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' },
      { key: 'custom/demo_words', name: 'Demo Words', category: 'custom' },
    ],
    categories: {},
    tags: {},
  });
  answers = [];
  let asked = 0;
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      asked += 1;
      return new HttpResponse(answerStream(answers[asked - 1], asked), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const squaresOf = (container) => container.querySelectorAll('rect[fill="transparent"]');

/**
 * The grid as drawn, by "row,col" from 0: a letter, a grey one in brackets, "#" a black square, "+#" one shown as
 * to be black. A square with none of these is left out.
 */
function drawn(container) {
  const found = {};
  squaresOf(container).forEach((rect, at) => {
    const square = rect.parentElement;
    const letter = square.querySelector('.xw-cell-letter:not([data-preview])')?.textContent ?? '';
    const grey = square.querySelector('[data-preview="true"]')?.textContent ?? '';
    const black = square.querySelector('rect[fill="var(--ink)"]') ? '#' : '';
    const toBeBlack = square.querySelector('[data-placement="black"]') ? '+#' : '';
    const shown = `${letter}${grey && `(${grey})`}${black}${toBeBlack}`;
    if (shown) found[`${Math.floor(at / 15)},${at % 15}`] = shown;
  });
  return found;
}

/**
 * The App with `typed` in its grid and the squares of `locked` theme locked, and the assistant open. The tool
 * `under` is chosen first: its panel stays on the page below the assistant's.
 */
async function opened({ typed = TYPED, locked = [], under } = {}) {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(squaresOf(container)).toHaveLength(225), UNDER_LOAD);
  const square = (key) => {
    const [row, col] = key.split(',').map(Number);
    return squaresOf(container)[row * 15 + col];
  };
  for (const [key, letter] of Object.entries(typed)) {
    await user.click(square(key));
    await user.keyboard(letter);
  }
  locked.forEach((key) => fireEvent.contextMenu(square(key)));
  expect(drawn(container)).toEqual(typed);
  if (under) await user.click(button(under));
  await user.click(button('Theme'));
  await user.click(button('Assistant'));
  return { user, container };
}

async function ask(user, turn) {
  await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
  await screen.findByText(`Answer ${turn}`, {}, UNDER_LOAD);
}

/** The App with one answer whose search gave `waysOut`, its list of cards on screen. */
async function answered(waysOut, grid) {
  answers = [{ runs: [searched(waysOut)] }];
  const app = await opened(grid);
  await ask(app.user, 1);
  const list = await screen.findByRole('list', { name: 'Ways out' }, UNDER_LOAD);
  const cards = () => within(list).getAllByRole('listitem').filter((item) => item.parentElement === list);
  const card = (name) => within(list).getByRole('listitem', { name });
  const buttons = () => within(list).getAllByRole('button');
  return { ...app, list, cards, card, buttons };
}

describe('the cards of the ways out', () => {
  it('are one for each way found, in the order of the answer, with a button on a word and a black square only', async () => {
    const { list, cards, card } = await answered(EVERY_KIND);
    const names = [NAMES.storage, NAMES.cat, NAMES.black, NAMES.at45, NAMES.upTo4];
    expect(cards()).toHaveLength(names.length);
    names.forEach((name, at) => {
      expect(cards()[at]).toHaveAccessibleName(name);
      expect(cards()[at]).toHaveTextContent(name);
    });
    expect(within(list).getByRole('button', { name: NAMES.storage })).toHaveTextContent(/^Take back$/);
    expect(within(list).getByRole('button', { name: NAMES.cat })).toHaveTextContent(/^Take back$/);
    expect(within(list).getByRole('button', { name: ADD })).toHaveTextContent(/^Add$/);
    for (const name of [NAMES.at45, NAMES.upTo4]) expect(within(card(name)).queryByRole('button')).toBeNull();
  });

  it('put a theme word last, say what it is and give it no button, and draw its fill over the locked squares', async () => {
    const squares = ['8,0', '8,1', '8,2'];
    const typed = { '8,0': 'T', '8,1': 'I', '8,2': 'E' };
    const { user, container, cards } = await answered(ways({ minimum: [AT_45], theme: [THEME_WORD] }), {
      typed,
      locked: squares,
    });
    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toHaveAccessibleName(NAMES.at45);
    expect(cards()[1]).toHaveTextContent('TIE');
    expect(cards()[1]).toHaveTextContent('theme word');
    expect(within(cards()[1]).queryByRole('button')).toBeNull();
    await user.hover(cards()[1]);
    expect(drawn(container)).toEqual({ '8,0': '(T)', '8,1': '(O)', '8,2': '(E)' });
  });

  it('say of a fill found only at 0 that it fills at 0, and give that card no button', async () => {
    const { cards } = await answered(ways({ minimum: [AT_0, UP_TO_4] }));
    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toHaveAccessibleName('It fills at 0');
    expect(cards()[0]).toHaveTextContent('It fills at 0');
    expect(within(cards()[0]).queryByRole('button')).toBeNull();
    expect(cards()[1]).toHaveAccessibleName(NAMES.upTo4);
  });

  it('are those of the last search of a finished answer that found a way out', async () => {
    const nothing = [searched(ways()), searched(null, { ended: 'timed_out' })];
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    answers = [
      { runs: nothing },
      { runs: [searched(ways({ minimum: [AT_45] })), searched(ways({ minimum: [UP_TO_4] })), ...nothing], held },
    ];
    const { user } = await opened();
    await ask(user, 1);
    expect(screen.queryByRole('list', { name: 'Ways out' })).toBeNull();

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Again{Enter}');
    await waitFor(() => expect(screen.getAllByText('Searched it: no fill exists')).toHaveLength(6), UNDER_LOAD);
    expect(screen.queryByRole('list', { name: 'Ways out' })).toBeNull();
    await act(async () => release());

    const list = await screen.findByRole('list', { name: 'Ways out' }, UNDER_LOAD);
    expect(within(list).getByRole('listitem', { name: NAMES.upTo4 })).toBeInTheDocument();
    expect(within(list).queryByRole('listitem', { name: NAMES.at45 })).toBeNull();
    expect(screen.getAllByRole('list', { name: 'Ways out' })).toHaveLength(1);
  });

  it('draw the fill found, in grey, while they are pointed at, and write nothing', async () => {
    const { user, container, card } = await answered(EVERY_KIND);
    const shown = {
      // The cleared squares hold the fill's letter in grey, one it had before among them, or nothing.
      [NAMES.storage]: {
        ...STORAGE_OUT,
        '0,1': '(O)',
        '0,2': '(O)',
        '1,1': '(W)',
        '2,1': '(E)',
        '1,2': '(A)',
        '2,2': '(K)',
      },
      [NAMES.cat]: { ...TYPED, '4,1': '(U)', '4,2': '(B)' },
      [NAMES.black]: { ...TYPED, '0,11': '+#', '14,3': '+#', '6,0': '(D)', '6,1': '(O)', '6,2': '(G)' },
      [NAMES.at45]: { ...TYPED, '10,0': '(P)', '10,1': '(E)', '10,2': '(A)' },
      [NAMES.upTo4]: { ...TYPED, '12,0': '(E)', '12,1': '(L)', '12,2': '(M)' },
    };
    for (const [name, grid] of Object.entries(shown)) {
      await user.hover(card(name));
      expect(drawn(container)).toEqual(grid);
      await user.unhover(card(name));
      expect(drawn(container)).toEqual(TYPED);
    }
    // Undo takes back the last letter typed: nothing drawn became a step.
    await user.click(undoBtn());
    expect(drawn(container)).toEqual(without(TYPED, '4,2'));
  });

  it('do what was tried with their button, as one undo step and without a letter written', async () => {
    const { user, container, list, card, buttons } = await answered(EVERY_KIND);
    const off = () => buttons().forEach((each) => expect(each).toBeDisabled());
    const on = () => buttons().forEach((each) => expect(each).toBeEnabled());
    expect(buttons()).toHaveLength(3);
    on();

    await user.click(within(list).getByRole('button', { name: NAMES.storage }));
    expect(drawn(container)).toEqual(STORAGE_OUT);
    off();
    await user.hover(card(NAMES.black));
    expect(drawn(container)).toEqual(STORAGE_OUT);
    await user.click(undoBtn());
    expect(drawn(container)).toEqual(TYPED);
    on();

    await user.click(within(list).getByRole('button', { name: ADD }));
    expect(drawn(container)).toEqual({ ...TYPED, '0,11': '#', '14,3': '#' });
    off();
    await user.hover(card(NAMES.cat));
    expect(drawn(container)).toEqual({ ...TYPED, '0,11': '#', '14,3': '#' });
    await user.click(undoBtn());
    expect(drawn(container)).toEqual(TYPED);
    on();
  });

  it.each([
    ['the grid', async ({ user }) => user.click(undoBtn())],
    ['the minimum', async ({ user }) => user.click(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }))],
    [
      'the ticked lists',
      async ({ user }) => {
        await user.click(button('Lists'));
        await user.click(await screen.findByRole('checkbox', { name: 'Demo Words' }, UNDER_LOAD));
        await user.click(button('Theme'));
        await user.click(button('Assistant'));
      },
    ],
  ])('have their buttons off once %s changed since the search', async (_what, change) => {
    const app = await answered(EVERY_KIND);
    const buttons = () => within(screen.getByRole('list', { name: 'Ways out' })).getAllByRole('button');
    expect(buttons()).toHaveLength(3);
    buttons().forEach((each) => expect(each).toBeEnabled());
    await change(app);
    await screen.findByRole('list', { name: 'Ways out' }, UNDER_LOAD);
    expect(buttons()).toHaveLength(3);
    buttons().forEach((each) => expect(each).toBeDisabled());
  });

  it('never empty a square with a theme lock', async () => {
    // (0,3) is a square STORAGE would empty. (4,0) is CAT's too, but not one it would.
    const { list } = await answered(EVERY_KIND, { locked: ['0,3', '4,0'] });
    expect(within(list).getByRole('button', { name: NAMES.storage })).toBeDisabled();
    expect(within(list).getByRole('button', { name: NAMES.cat })).toBeEnabled();
    expect(within(list).getByRole('button', { name: ADD })).toBeEnabled();
  });

  it.each([
    ['the square', 0, 11],
    ['the mirror', 14, 3],
  ])('never black a square with a theme lock, be it %s', async (_which, row, col) => {
    const { container, list } = await answered(EVERY_KIND);
    const add = () => within(list).getByRole('button', { name: ADD });
    const square = () => squaresOf(container)[row * 15 + col];
    const lockMark = () => square().parentElement.querySelector('path[fill="var(--accent)"]');
    expect(add()).toBeEnabled();

    fireEvent.contextMenu(square());
    expect(lockMark()).not.toBeNull();
    expect(add()).toBeDisabled();
    expect(within(list).getByRole('button', { name: NAMES.cat })).toBeEnabled();

    fireEvent.contextMenu(square());
    expect(add()).toBeEnabled();
  });

  it('have their buttons off while Apply All runs, as the theme set does', async () => {
    const placed = { word: 'MOONRIVER', row: 12, col: 0, direction: 'across', score: 90, reasoning: 'ok' };
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
      suggestions: [{ word: 'MOONRIVER', length: 9, suggestions: [placed] }],
    });
    const applying = vi.spyOn(api, 'themeApplyPlacement').mockReturnValue(new Promise(() => {}));
    const { user, buttons } = await answered(EVERY_KIND);
    buttons().forEach((each) => expect(each).toBeEnabled());

    await user.click(button('Theme'));
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await waitFor(() => expect(button('Find placements')).toBeEnabled(), UNDER_LOAD);
    await user.click(button('Find placements'));
    await user.click(await screen.findByRole('button', { name: /apply all best placements/i }, UNDER_LOAD));
    await waitFor(() => expect(applying).toHaveBeenCalled(), UNDER_LOAD);
    await user.click(button('Assistant'));

    const list = await screen.findByRole('list', { name: 'Ways out' }, UNDER_LOAD);
    const now = within(list).getAllByRole('button');
    expect(now).toHaveLength(3);
    now.forEach((each) => expect(each).toBeDisabled());
  });
});

/** Shift+Tab until `target` has the focus: the cards stand before the message box. */
async function tabBackTo(user, target) {
  for (let press = 0; press < 40 && document.activeElement !== target; press += 1) await user.tab({ shift: true });
  expect(target).toHaveFocus();
}

/** Shift+Tab from the message box until the focus is before `list`: the stops on the way that were in it. */
async function stopsIn(user, list) {
  await user.click(screen.getByRole('textbox', { name: 'Message' }));
  const stops = [];
  for (let press = 0; press < 40; press += 1) {
    await user.tab({ shift: true });
    const at = document.activeElement;
    if (list.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING) return stops;
    if (list.contains(at)) stops.push(at);
  }
  throw new Error('Shift+Tab did not get back past the list');
}

describe('the cards of the ways out, with the keyboard', () => {
  const TIE = { '8,0': 'T', '8,1': 'I', '8,2': 'E' };
  // What STORAGE's card and the black square's draw over the typed grid.
  const downs = { '0,1': '(O)', '0,2': '(O)', '1,1': '(W)', '2,1': '(E)', '1,2': '(A)', '2,2': '(K)' };
  const STORAGE_DRAWN = { ...STORAGE_OUT, ...downs };
  const BLACK_DRAWN = { ...TYPED, '0,11': '+#', '14,3': '+#', '6,0': '(D)', '6,1': '(O)', '6,2': '(G)' };

  it.each([
    [
      'a lower minimum',
      ways({ minimum: [AT_45] }),
      {},
      { ...TYPED, '10,0': '(P)', '10,1': '(E)', '10,2': '(A)' },
    ],
    ['a cut-off', ways({ minimum: [UP_TO_4] }), {}, { ...TYPED, '12,0': '(E)', '12,1': '(L)', '12,2': '(M)' }],
    [
      'a theme word',
      ways({ theme: [THEME_WORD] }),
      { typed: TIE, locked: Object.keys(TIE) },
      { '8,0': '(T)', '8,1': '(O)', '8,2': '(E)' },
    ],
    [
      'a word to take back whose button a theme lock turns off',
      ways({ takeBack: [STORAGE] }),
      { locked: ['0,3'] },
      STORAGE_DRAWN,
    ],
    [
      'a black square whose button a theme lock turns off',
      ways({ black: [BLACK] }),
      { locked: ['14,3'] },
      BLACK_DRAWN,
    ],
  ])('reach the card itself of %s, which draws its fill until the focus leaves', async (_what, waysOut, grid, shown) => {
    const { user, container, cards } = await answered(waysOut, grid);
    const resting = grid.typed ?? TYPED;
    expect(cards()).toHaveLength(1);
    await user.hover(cards()[0]);
    expect(drawn(container)).toEqual(shown);
    await user.unhover(cards()[0]);
    expect(drawn(container)).toEqual(resting);

    await tabBackTo(user, cards()[0]);
    expect(drawn(container)).toEqual(shown);
    await user.tab();
    expect(cards()[0]).not.toHaveFocus();
    expect(drawn(container)).toEqual(resting);
  });

  it('stop once on a card whose button can be pressed, on that button, which draws its fill', async () => {
    const { user, container, list, card } = await answered(EVERY_KIND);
    const take = (name) => within(list).getByRole('button', { name });

    await tabBackTo(user, take(NAMES.storage));
    expect(drawn(container)).toEqual(STORAGE_DRAWN);
    await user.tab();
    expect(take(NAMES.cat)).toHaveFocus();
    expect(drawn(container)).toEqual({ ...TYPED, '4,1': '(U)', '4,2': '(B)' });
    await user.tab();
    expect(take(ADD)).toHaveFocus();
    expect(drawn(container)).toEqual(BLACK_DRAWN);

    // Back over the same stops: the first card is not one, so the focus leaves the list and draws nothing.
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(take(NAMES.storage)).toHaveFocus();
    await user.tab({ shift: true });
    expect(card(NAMES.storage)).not.toHaveFocus();
    expect(list).not.toContainElement(document.activeElement);
    expect(drawn(container)).toEqual(TYPED);
  });

  it('stop on no card once the grid is no longer the one searched', async () => {
    // The black square's button is off for a theme lock, so its card is a stop too while the grid is the one searched.
    const { user, container, list, card } = await answered(EVERY_KIND, { locked: ['14,3'] });
    const itself = [NAMES.black, NAMES.at45, NAMES.upTo4].map(card);
    expect(await stopsIn(user, list)).toEqual(expect.arrayContaining(itself));

    await user.click(within(list).getByRole('button', { name: NAMES.storage }));
    expect(drawn(container)).toEqual(STORAGE_OUT);
    expect(await stopsIn(user, list)).toEqual([]);
  });
});

describe('a smaller grid in place of the one searched', () => {
  // Cards that name squares an 11x11 does not have: BLACK in row 15, and a word to take back in row 14.
  const OWL = takenBack(14, 1, 'OWL', [[14, 1], [14, 2], [14, 3]], fill(word(14, 1, 'across', 'AXE')));
  const WITH_OWL = { ...TYPED, '13,0': 'O', '13,1': 'W', '13,2': 'L' };
  const ELEVEN = {
    id: 'eleven',
    name: 'Eleven',
    savedAt: '2026-12-01T10:00:00.000Z',
    size: 11,
    grid: Array.from({ length: 11 }, () =>
      Array.from({ length: 11 }, () => ({
        letter: '',
        isBlack: false,
        isThemeLocked: false,
        number: null,
        isError: false,
        isAutofilled: false,
      }))
    ),
    numbering: {},
    symmetryEnabled: true,
  };

  it.each([
    ['made new', async (user) => user.click(button('11×11'))],
    [
      'opened from the saved ones',
      async (user) => {
        storage.list.mockResolvedValue([ELEVEN]);
        await user.click(button('Open saved'));
        const row = (await screen.findByText('Eleven', {}, UNDER_LOAD)).closest('li');
        await user.click(within(row).getByRole('button', { name: 'Open' }));
      },
    ],
  ])('is shown, and the cards are gone, when it is %s', async (_how, bring) => {
    const grid = { typed: WITH_OWL, under: 'Grid' };
    const { user, container, card } = await answered(ways({ takeBack: [OWL], black: [BLACK] }), grid);
    expect(card('Take back OWL')).toBeInTheDocument();
    expect(card(NAMES.black)).toBeInTheDocument();

    await bring(user);
    await user.click(button('Replace'));
    // A page that broke has no square left, and fails on the count below at once.
    await waitFor(() => expect(squaresOf(container).length).not.toBe(225), UNDER_LOAD);
    expect(squaresOf(container)).toHaveLength(121);
    expect(screen.queryByRole('list', { name: 'Ways out' })).toBeNull();
  });
});

describe('the line of an answer while the assistant searches', () => {
  const SEARCHING = 'Searching, up to a minute…';
  const WHOLE = 'Working on the answer. It will arrive in one piece.';
  const NOTE = { type: 'tool', name: 'read_note', summary: 'Read the note: expand', failed: false, result: { text: 'x' } };
  const lines = () => [SEARCHING, WHOLE, 'Thinking…'].filter((line) => screen.queryByText(line));

  const gate = () => {
    let open;
    const passed = new Promise((resolve) => {
      open = resolve;
    });
    return { passed, open: () => act(async () => open()) };
  };

  it.each([
    ['with nothing in the answer yet', [], 'Thinking…', ['Thinking…']],
    ['after a sentence written before the search', [{ type: 'text', text: 'Let me search.' }], 'Let me search.', []],
    ['after an earlier look-up', [NOTE], NOTE.summary, [WHOLE]],
  ])('says that it searches, %s, until the search has its result', async (_when, before, last, until) => {
    const searching = gate();
    const result = gate();
    const reply = gate();
    answers = [
      { runs: [...before, searching.passed, { type: 'searching' }, result.passed, searched(null)], held: reply.passed },
    ];
    const { user } = await opened();
    await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
    await screen.findByText(last, {}, UNDER_LOAD);
    expect(lines()).toEqual(until);

    await searching.open();
    await screen.findByText(SEARCHING, {}, UNDER_LOAD);
    expect(lines()).toEqual([SEARCHING]);

    await result.open();
    await screen.findByText('Searched it: no fill exists', {}, UNDER_LOAD);
    expect(lines()).toEqual([WHOLE]);

    await reply.open();
    await screen.findByText('Answer 1', {}, UNDER_LOAD);
    expect(lines()).toEqual([]);
  });
});
