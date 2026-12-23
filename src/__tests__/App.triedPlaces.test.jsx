/**
 * The places the assistant tried, in the real App (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md,
 * section C, points 24 and 25): pointing at a card draws its word, the button writes every word as one undo step,
 * marks the words and tells the fill check. Real App, real hooks; the backend is msw's, its results written by hand.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { undoBtn } from './appClues';

// The real view, wrapped only to keep the props App hands it: the write can then be asked for past a button that is off.
const captured = vi.hoisted(() => ({}));
vi.mock('../components/AssistantView', async () => {
  const actual = await vi.importActual('../components/AssistantView');
  const R = await import('react');
  const Wrapped = (props) => {
    if (props) captured.assistant = props;
    return R.createElement(actual.default, props);
  };
  return { ...actual, default: Wrapped };
});

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const PAUSED = 'Editing is paused while autofill runs.';

// Rows and columns of the tool's result count from 1.
const placeAt = (word, number, row, col, direction, black = []) => ({
  word,
  number,
  row,
  col,
  direction,
  length: word.length,
  black_squares: black,
  edge_to_edge: 0,
  crossings: [],
});
// The two black squares are each other's mirror square; (8, 8) is its own.
const HAIL = placeAt('HAIL', 23, 3, 6, 'down', [[7, 6], [9, 10]]);
const HAIL_BARE = { ...HAIL, black_squares: [] };
const HAIL_CENTRE = { ...HAIL, black_squares: [[8, 8]] };
const FOG = placeAt('FOG', 4, 11, 2, 'across');
const SNOW = placeAt('SNOW', 31, 13, 8, 'across');

const tried = (places) => ({
  type: 'tool',
  name: 'try_places',
  summary: `Tried ${places.length} places`,
  failed: false,
  result: {
    success: true,
    places,
    dead_end: false,
    dead_end_any: false,
    dead_entry: null,
    before: { dead_end: false, dead_entry: null },
    counted: 'words of any score',
  },
});

// By "row,col" from 0, as `drawn` gives the grid.
const HAIL_GREY = { '2,5': '(H)', '3,5': '(A)', '4,5': '(I)', '5,5': '(L)', '6,5': '+#', '8,9': '+#' };
const FOG_GREY = { '10,1': '(F)', '10,2': '(O)', '10,3': '(G)' };
const WRITTEN = {
  '2,5': 'H!',
  '3,5': 'A!',
  '4,5': 'I!',
  '5,5': 'L!',
  '6,5': '#',
  '8,9': '#',
  '10,1': 'F!',
  '10,2': 'O!',
  '10,3': 'G!',
};

let answer;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  delete captured.assistant;
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' }],
    categories: {},
    tags: {},
  });
  answer = [];
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      const events = [...answer, { type: 'text', text: 'Put them there.' }, { type: 'done', stop: 'end', conversation: [] }];
      return new HttpResponse(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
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
 * to be black, "!" a theme lock. A square with none of these is left out.
 */
function drawn(container) {
  const found = {};
  squaresOf(container).forEach((rect, at) => {
    const square = rect.parentElement;
    const letter = square.querySelector('.xw-cell-letter:not([data-preview])')?.textContent ?? '';
    const grey = square.querySelector('[data-preview="true"]')?.textContent ?? '';
    const black = square.querySelector('rect[fill="var(--ink)"]') ? '#' : '';
    const toBeBlack = square.querySelector('[data-placement="black"]') ? '+#' : '';
    const locked = square.querySelector('path[fill="var(--accent)"]') ? '!' : '';
    const shown = `${letter}${grey && `(${grey})`}${black}${toBeBlack}${locked}`;
    if (shown) found[`${Math.floor(at / 15)},${at % 15}`] = shown;
  });
  return found;
}

/** The words of the theme set, as the Theme panel lists them. */
const themeWords = () =>
  screen
    .queryAllByRole('button', { name: 'Remove' })
    .map((each) => each.closest('li').firstElementChild.textContent)
    .sort();

async function addEntry(user, entry) {
  await user.type(screen.getByLabelText('Add entries'), entry);
  await user.click(button('Add'));
}

/** The App with `typed` in its grid and `entries` in its theme set, and one answer that tried `places`, on screen. */
async function answered(places, { typed = {}, entries = [] } = {}) {
  answer = [tried(places)];
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(squaresOf(container)).toHaveLength(225), UNDER_LOAD);
  if (entries.length) {
    await user.click(button('Theme'));
    for (const entry of entries) await addEntry(user, entry);
  }
  for (const [key, letter] of Object.entries(typed)) {
    const [row, col] = key.split(',').map(Number);
    await user.click(squaresOf(container)[row * 15 + col]);
    await user.keyboard(letter);
  }
  expect(drawn(container)).toEqual(typed);
  await user.click(button('Assistant'));
  await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Where?{Enter}');
  await screen.findByText('Put them there.', {}, UNDER_LOAD);
  const list = () => screen.getByRole('list', { name: 'Places tried' });
  await screen.findByRole('list', { name: 'Places tried' }, UNDER_LOAD);
  const cards = () => within(list()).getAllByRole('listitem').filter((item) => item.parentElement === list());
  return { user, container, cards };
}

const placeButton = () => screen.queryByRole('button', { name: /^Place( all)?$/ });

describe('pointing at the places tried', () => {
  it('draws a card’s word and black squares, or all of them from the button, and writes nothing', async () => {
    const typed = { '0,0': 'Q' };
    const { user, container, cards } = await answered([HAIL, FOG], { typed });
    for (const [target, grey] of [
      [() => cards()[0], HAIL_GREY],
      [() => cards()[1], FOG_GREY],
      [placeButton, { ...HAIL_GREY, ...FOG_GREY }],
    ]) {
      await user.hover(target());
      expect(drawn(container)).toEqual({ ...typed, ...grey });
      await user.unhover(target());
      expect(drawn(container)).toEqual(typed);
    }
    // Undo takes back the letter typed: nothing drawn became a step.
    await user.click(undoBtn());
    expect(drawn(container)).toEqual({});
  });
});

describe('the button of the places tried', () => {
  it('writes every letter with a theme lock and the black squares, as one undo step', async () => {
    // The H stands there already and is locked with the rest.
    const typed = { '2,5': 'H', '0,0': 'Q' };
    const { user, container, cards } = await answered([HAIL, FOG], { typed });
    expect(placeButton()).toHaveTextContent('Place all');

    await user.click(placeButton());

    expect(drawn(container)).toEqual({ '0,0': 'Q', ...WRITTEN });
    expect(placeButton()).toBeNull();
    cards().forEach((card) => expect(within(card).getByText('in your grid')).toBeInTheDocument());
    expect(screen.queryByText(/^These places were tried/)).toBeNull();

    await user.click(undoBtn());
    expect(drawn(container)).toEqual(typed);
    expect(placeButton()).toBeEnabled();
    cards().forEach((card) => expect(within(card).queryByText('in your grid')).toBeNull());
    await user.click(undoBtn());
    expect(drawn(container)).toEqual({ '2,5': 'H' });
  });

  it.each([
    ['one word', [HAIL_BARE], 'Placed HAIL.'],
    ['one word and one black square', [HAIL_CENTRE], 'Placed HAIL. Added 1 black square.'],
    ['two words and two black squares', [HAIL, FOG], 'Placed HAIL and FOG. Added 2 black squares.'],
    ['three words', [HAIL_BARE, FOG, SNOW], 'Placed HAIL, FOG and SNOW.'],
  ])('says what it placed: %s', async (_, places, message) => {
    const { user } = await answered(places);
    await user.click(placeButton());
    expect(await screen.findByText(message, {}, UNDER_LOAD)).toBeInTheDocument();
  });

  it.each([
    ['both to an empty set', [], ['FOG', 'HAIL']],
    ['the one that is not in it, whatever its spelling there', ['Hail'], ['FOG', 'Hail']],
  ])('adds the words to the theme set: %s', async (_, entries, words) => {
    const { user } = await answered([HAIL, FOG], { entries });
    await user.click(placeButton());
    await user.click(button('Theme'));
    await waitFor(() => expect(themeWords()).toEqual(words), UNDER_LOAD);
    // A second HAIL would come with the report on the set, after the first words are in.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(themeWords()).toEqual(words);
  });

  it('tells the fill check which letters it wrote, which then names the square that made a dead end', async () => {
    const asked = [];
    const cells = [[2, 5], [3, 5], [4, 5], [5, 5]];
    const entry = { row: 2, col: 5, direction: 'down', length: 4, pattern: 'HAIL', cells };
    server.use(
      http.post('*/api/grid/check-fill', async ({ request }) => {
        const question = await request.json();
        asked.push(question);
        if (question.grid[5][5] !== 'L') return HttpResponse.json({ success: true, refuted: false, entry: null });
        const dead = { success: true, refuted: true, entry };
        if (!question.take_back) return HttpResponse.json(dead);
        const [row, col] = question.written?.[0] ?? [];
        return HttpResponse.json({
          ...dead,
          take_back: [],
          take_back_timed_out: false,
          ...(question.written ? { went_dead_at: { row, col }, went_dead_timed_out: false } : {}),
        });
      })
    );
    const { user, container } = await answered([HAIL, FOG], { typed: { '2,5': 'H' } });
    // The check must have answered for the grid before the click: only then does it follow what is written next.
    await waitFor(() => expect(asked.at(-1)?.grid[2][5]).toBe('H'), UNDER_LOAD);
    await waitFor(
      () => expect(container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'),
      UNDER_LOAD
    );

    await user.click(placeButton());

    await waitFor(() => expect(container.querySelectorAll('[data-went-dead="true"]')).toHaveLength(1), UNDER_LOAD);
    expect(asked.filter((question) => question.take_back).at(-1).written).toEqual([
      [3, 5, ''],
      [4, 5, ''],
      [5, 5, ''],
      [10, 1, ''],
      [10, 2, ''],
      [10, 3, ''],
    ]);
  });

  const HAIL_FROM_0 = { word: 'HAIL', row: 2, col: 5, direction: 'down', black_squares: [[6, 5], [8, 9]] };
  const FOG_FROM_0 = { word: 'FOG', row: 10, col: 1, direction: 'across', black_squares: [] };

  async function startAutofill(user) {
    vi.spyOn(api, 'startFill').mockReturnValue(new Promise(() => {}));
    await user.click(button('Autofill'));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }, UNDER_LOAD));
    await screen.findByText(PAUSED, {}, UNDER_LOAD);
  }

  async function startApplyAll(user) {
    const found = { word: 'MOONRIVER', row: 12, col: 0, direction: 'across', score: 90, reasoning: 'ok' };
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
      suggestions: [{ word: 'MOONRIVER', length: 9, suggestions: [found] }],
    });
    const applying = vi.spyOn(api, 'themeApplyPlacement').mockReturnValue(new Promise(() => {}));
    await user.click(button('Theme'));
    await addEntry(user, 'Moon River');
    await waitFor(() => expect(button('Find placements')).toBeEnabled(), UNDER_LOAD);
    await user.click(button('Find placements'));
    await user.click(await screen.findByRole('button', { name: /apply all best placements/i }, UNDER_LOAD));
    await waitFor(() => expect(applying).toHaveBeenCalled(), UNDER_LOAD);
  }

  it.each([
    ['an autofill runs', startAutofill],
    ['Apply All runs', startApplyAll],
  ])('writes nothing while %s', async (_, start) => {
    const { user, container } = await answered([HAIL, FOG]);
    expect(placeButton()).toBeEnabled();

    await start(user);
    await user.click(button('Assistant'));
    await screen.findByRole('list', { name: 'Places tried' }, UNDER_LOAD);
    expect(placeButton()).toBeDisabled();
    act(() => captured.assistant.onPlaceWords([HAIL_FROM_0, FOG_FROM_0]));

    expect(drawn(container)).toEqual({});
    expect(screen.queryByText(/^Placed /)).toBeNull();
  });

  it('writes when the same call is made with nothing running', async () => {
    const { container } = await answered([HAIL, FOG]);
    act(() => captured.assistant.onPlaceWords([HAIL_FROM_0, FOG_FROM_0]));
    expect(drawn(container)).toEqual(WRITTEN);
    expect(await screen.findByText('Placed HAIL and FOG. Added 2 black squares.', {}, UNDER_LOAD)).toBeInTheDocument();
  });

  it('leaves no drawing behind when the click comes from the keyboard', async () => {
    const { user, container } = await answered([HAIL, FOG]);
    act(() => placeButton().focus());
    expect(drawn(container)).toEqual({ ...HAIL_GREY, ...FOG_GREY });
    // The button goes with the press and is never left: the grid must be clear of the drawing all the same.
    await user.keyboard('{Enter}');
    expect(drawn(container)).toEqual(WRITTEN);
  });
});
