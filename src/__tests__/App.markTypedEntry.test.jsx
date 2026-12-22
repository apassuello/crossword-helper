/**
 * The black squares of an entry typed by hand (plan of 2026-12-22, section B): marking a run of
 * letters that stops short of its entry's end takes the run as the word, and closes it with the
 * squares `theme place` answers. The routes answer with values written here.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { deferred, routePlacements } from './themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const WORD = 'BRAINSTORM';
const FINISH = 'Finish the word first, then mark it as a theme word.';
const SHORT = 'A theme word needs three letters or more.';
const MARKED = 'Marked BRAINSTORM as a theme word (added 2 black squares).';
/** Row 3, column 11 and row 13, column 5, counted from 1. */
const ENDS = [[2, 10], [12, 4]];
/** Reasons in `theme place`'s words, for the mirrors of the black squares at HOUSE's ends. */
const holdsA = (at, mirror) =>
  `Boundary black square at ${at} requires a symmetric black square at ${mirror}, but that cell contains 'A'`;
const REASON = holdsA('(1, 6)', '(15, 10)');
const notAdded = (why) => `Marked HOUSE as a theme word. No black square added: ${why}`;
const ADDED_ONE = 'Marked HOUSE as a theme word (added 1 black square).';
const RUN = [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8], [2, 9]];

// ---- the routes ----

/** No entry faces anything: the partner slot is not what this file is about, unless a test says. */
function routePartner(respond = () => ({ success: true, word: '', place: null, entries: [] })) {
  const calls = [];
  server.use(
    http.post('/api/theme/partner', async ({ request }) => {
      const body = await request.json();
      calls.push(body);
      return HttpResponse.json(await respond(body));
    })
  );
  return calls;
}

/**
 * As the apply route: the word's squares lettered and locked, and the black squares `blacks(placement)`
 * gives. `answer(body)`, when it returns something, is sent in place of that.
 */
function routeApply(blacks = () => ENDS, answer = () => undefined) {
  const calls = [];
  server.use(
    http.post('/api/theme/apply-placement', async ({ request }) => {
      const body = await request.json();
      calls.push(body);
      const other = await answer(body);
      if (other) return other;
      const { word, row, col, direction } = body.placement;
      const grid = body.grid.map((r) => [...r]);
      [...word].forEach((letter, i) => {
        const [r, c] = direction === 'across' ? [row, col + i] : [row + i, col];
        const cell = typeof grid[r][c] === 'object' ? grid[r][c] : { isBlack: false };
        grid[r][c] = { ...cell, letter, isThemeLocked: true };
      });
      const added = blacks(body.placement);
      added.forEach(([r, c]) => {
        grid[r][c] = typeof grid[r][c] === 'object' ? { letter: '', isBlack: true } : '#';
      });
      return HttpResponse.json({ grid, applied: true, added_black_squares: added });
    })
  );
  return calls;
}

const refusal = (body) => () => HttpResponse.json(body, { status: 400 });

// ---- the page ----

const svg = () => document.querySelector('.xw-grid-svg');
const cells = () => svg().querySelectorAll('rect[fill="transparent"]');
const cell = (r, c) => cells()[r * 15 + c];
const focusEl = () => document.querySelector('.xw-grid-focus');
const press = (key, over = {}) => fireEvent.keyDown(focusEl(), { key, ...over });
const markKey = () => press('l', { metaKey: true });
const markButton = () => screen.getByRole('button', { name: /mark (as )?theme word/i });
const squareOf = (el) => {
  const rects = [...cells()];
  let index = rects.indexOf(el);
  const inside = el.querySelectorAll('rect[fill="transparent"]');
  if (index < 0 && inside.length === 1) index = rects.indexOf(inside[0]); // the square's own group
  if (index < 0) {
    const own = el.parentElement.querySelectorAll(':scope > rect[fill="transparent"]');
    if (own.length === 1) index = rects.indexOf(own[0]);
  }
  if (index < 0) {
    // drawn in a layer of its own: the square under its middle
    const middle = (at, side) => Number(el.getAttribute(at)) + Number(el.getAttribute(side)) / 2;
    const [x, y] = [middle('x', 'width'), middle('y', 'height')];
    index = rects.findIndex((rect) => {
      const [left, top, side] = ['x', 'y', 'width'].map((a) => Number(rect.getAttribute(a)));
      return x > left && x < left + side && y > top && y < top + side;
    });
  }
  return [Math.floor(index / 15), index % 15];
};
const squares = (selector) =>
  [...svg().querySelectorAll(selector)].map(squareOf).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const blacks = () => squares('rect[fill="var(--ink)"]');
const locks = () => squares('path[fill="var(--accent)"]');
const letters = () => [...svg().querySelectorAll('.xw-cell-letter')].map((el) => el.textContent).join('');
const said = () => [...document.querySelectorAll('.xw-toast-msg')].map((el) => el.textContent);
const setTexts = () => [...document.querySelectorAll('.theme-entry-text')].map((el) => el.textContent);
const undo = (user) => user.click(screen.getByRole('button', { name: /^undo/i }));
const settle = (ms = 150) => act(() => new Promise((r) => setTimeout(r, ms)));
/** A grid as a route got it, one string a row, whichever form its cells are in. */
const rowsOf = (grid) =>
  grid.map((row) =>
    row.map((c) => (typeof c === 'string' ? c : c.isBlack ? '#' : c.letter || '.')).join('')
  );
/** `n` squares across from (row, col). */
const across = (row, col, n) => Array.from({ length: n }, (_, i) => [row, col + i]);

beforeEach(() => {
  vi.clearAllMocks();
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [] });
  vi.spyOn(storage, 'load').mockResolvedValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(storage, 'save').mockResolvedValue({ savedAt: 'x', id: 'x', name: 'n', forked: false });
});
afterEach(() => vi.restoreAllMocks());

const boot = async () => {
  const user = userEvent.setup();
  render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells()).toHaveLength(225));
  return user;
};
const openTheme = (user) => user.click(screen.getByRole('button', { name: /^Theme$/ }));
const addEntries = async (user, ...words) => {
  await user.type(screen.getByRole('textbox', { name: 'Add entries' }), words.join('{Enter}'));
  await user.click(screen.getByRole('button', { name: 'Add' }));
};
/** Types `word` across from (row, col) and puts the cursor on its letter number `at`. */
const typeAcross = (row, col, word, at = 1) => {
  fireEvent.click(cell(row, col));
  for (const key of word) press(key);
  fireEvent.click(cell(row, col + at));
};
const typeDown = (row, col, word, at = 1) => {
  fireEvent.click(cell(row, col));
  press('Enter');
  for (const key of word) press(key);
  fireEvent.click(cell(row + at, col));
};
/** Black squares with no mirror square: laid while Symmetry is off, which is then put on again. */
const layAlone = async (user, ...where) => {
  const symmetry = () => screen.getByRole('button', { name: /^symmetry$/i });
  await user.click(symmetry());
  where.forEach(([r, c]) => fireEvent.click(cell(r, c), { shiftKey: true }));
  await user.click(symmetry());
};
const landed = (count) => waitFor(() => expect(locks()).toHaveLength(count));
/** Types `word` from (row, col) and leaves the cursor where typing leaves it. */
const typeOnly = (row, col, word, direction = 'across') => {
  fireEvent.click(cell(row, col));
  if (direction === 'down') press('Enter');
  for (const key of word) press(key);
};
/** The square the cursor's ring is drawn on. */
const cursor = () => squares('rect[stroke="var(--accent)"][stroke-width="1.5"]');
const brainstormMarked = async () => {
  const applied = routeApply();
  const user = await boot();
  typeAcross(2, 0, WORD, 4);
  markKey();
  await landed(10);
  return { user, applied };
};

describe('a run of letters that stops short of its entry', () => {
  it.each([
    ['Cmd+L', 0, async () => markKey()],
    ['Cmd+L', 4, async () => markKey()],
    ['Cmd+L', 9, async () => markKey()],
    ['the button', 4, async (user) => user.click(markButton())],
  ])('%s with the cursor on letter %i takes the run as the word', async (_name, at, mark) => {
    routePartner();
    const applied = routeApply();
    const user = await boot();
    await openTheme(user);
    typeAcross(2, 0, WORD, at);
    await mark(user);

    await landed(10);
    expect(applied).toHaveLength(1);
    expect(applied[0].placement).toEqual({ word: WORD, row: 2, col: 0, direction: 'across' });
    expect(applied[0].mirror_ends ?? false).toBe(false);
    expect(rowsOf(applied[0].grid)[2]).toBe('BRAINSTORM.....');
    expect(locks()).toEqual(RUN);
    expect(blacks()).toEqual(ENDS);
    expect(letters()).toBe(WORD);
    expect(said()).toEqual([MARKED]);
    await waitFor(() => expect(setTexts()).toEqual([WORD]));
    expect(markButton()).toHaveTextContent('Unmark theme word');
  });

  it('one Undo takes the locks and the black squares back together, and the letters stay', async () => {
    routePartner();
    const { user } = await brainstormMarked();

    await undo(user);
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe(WORD);

    await undo(user);
    expect(letters()).toBe('BRAINSTOR');
  });

  it('is the run the cursor is in, not the other letters of the row', async () => {
    routePartner();
    const applied = routeApply(() => [[4, 4], [4, 9], [10, 5], [10, 10]]);
    await boot();
    typeAcross(4, 0, 'ABC');
    typeAcross(4, 5, 'DEFG');
    markKey();

    await landed(4);
    expect(applied[0].placement).toEqual({ word: 'DEFG', row: 4, col: 5, direction: 'across' });
    expect(locks()).toEqual(across(4, 5, 4));
    expect(said()).toEqual(['Marked DEFG as a theme word (added 4 black squares).']);
  });

  it('goes by the selected direction: a run going down is the word', async () => {
    routePartner();
    const applied = routeApply(() => [[3, 0], [9, 0], [5, 14], [11, 14]]);
    await boot();
    typeDown(4, 0, 'COMET', 2);
    markKey();

    await landed(5);
    expect(applied[0].placement).toEqual({ word: 'COMET', row: 4, col: 0, direction: 'down' });
    expect(locks()).toEqual([[4, 0], [5, 0], [6, 0], [7, 0], [8, 0]]);
    expect(blacks()).toEqual([[3, 0], [5, 14], [9, 0], [11, 14]]);
    expect(said()).toEqual(['Marked COMET as a theme word (added 4 black squares).']);
  });

  it('says one black square in the singular', async () => {
    routePartner();
    routeApply(() => [[6, 5]]);
    const user = await boot();
    await layAlone(user, [8, 9]);
    typeAcross(6, 0, 'HOUSE');
    markKey();

    await landed(5);
    expect(said()).toEqual(['Marked HOUSE as a theme word (added 1 black square).']);
  });

  it.each([
    ['as typed', WORD],
    ['with the same grid form', 'Brain storm'],
  ])('is not added to the set a second time when it is there %s', async (_name, text) => {
    routePartner();
    routeApply();
    const user = await boot();
    await openTheme(user);
    await addEntries(user, text);
    typeAcross(2, 0, WORD);
    markKey();

    await landed(10);
    await settle();
    expect(setTexts()).toEqual([text]);
  });

  it('goes in as a word does: its partner is asked for, once, and lit', async () => {
    const partner = routePartner(() => ({
      success: true,
      word: WORD,
      place: { row: 12, col: 5, direction: 'across', length: 10 },
      entries: [{ word: 'WATERMELON', black_squares: [] }],
    }));
    routeApply();
    const user = await boot();
    await openTheme(user);
    await addEntries(user, WORD, 'WATERMELON');
    typeAcross(2, 0, WORD);
    markKey();

    const line = await screen.findByRole('group', { name: 'Partner slot' });
    await settle(700);
    expect(line.textContent).toMatch(/^Faces BRAINSTORM:/);
    expect(within(line).getByRole('button', { name: 'WATERMELON' })).toBeInTheDocument();
    expect(squares('[data-partner-slot="true"]')).toEqual(across(12, 5, 10));
    expect(partner).toHaveLength(1);
    expect(partner[0]).toMatchObject({ row: 2, col: 0, direction: 'across' });
    expect(rowsOf(partner[0].grid)[2]).toBe('BRAINSTORM#....');
    expect(rowsOf(partner[0].grid)[12]).toBe('....#..........');
  });
});

describe('the cursor on the square that typing leaves it on', () => {
  it.each([
    ['Cmd+L', async () => markKey()],
    ['the button', async (user) => user.click(markButton())],
  ])('%s takes the run just typed as the word, and the cursor stays where typing left it', async (_name, mark) => {
    routePartner();
    const applied = routeApply();
    const user = await boot();
    await openTheme(user);
    typeOnly(2, 0, WORD);
    expect(cursor()).toEqual([[2, 10]]);
    await mark(user);

    await landed(10);
    expect(applied).toHaveLength(1);
    expect(applied[0].placement).toEqual({ word: WORD, row: 2, col: 0, direction: 'across' });
    expect(applied[0].mirror_ends ?? false).toBe(false);
    expect(locks()).toEqual(RUN);
    expect(blacks()).toEqual(ENDS);
    expect(letters()).toBe(WORD);
    expect(said()).toEqual([MARKED]);
    expect(cursor()).toEqual([]); // it is on a black square now
    expect(markButton()).toHaveTextContent('Unmark theme word');
    await waitFor(() => expect(setTexts()).toEqual([WORD]));
    press('ArrowRight');
    expect(cursor()).toEqual([[2, 11]]);
  });

  it('a second Cmd+L, from the square that is black now, unmarks the word; its black squares stay', async () => {
    routePartner();
    const applied = routeApply();
    await boot();
    typeOnly(2, 0, WORD);
    markKey();
    await landed(10);
    expect(cursor()).toEqual([]);

    markKey();
    await landed(0);
    await settle();
    expect(blacks()).toEqual(ENDS);
    expect(letters()).toBe(WORD);
    expect(applied).toHaveLength(1);
  });

  it('going down: the word is the run above, and the cursor stays under it', async () => {
    routePartner();
    const applied = routeApply(() => [[3, 0], [9, 0], [5, 14], [11, 14]]);
    await boot();
    typeOnly(4, 0, 'COMET', 'down');
    expect(cursor()).toEqual([[9, 0]]);
    markKey();

    await landed(5);
    expect(applied[0].placement).toEqual({ word: 'COMET', row: 4, col: 0, direction: 'down' });
    expect(locks()).toEqual([[4, 0], [5, 0], [6, 0], [7, 0], [8, 0]]);
    expect(blacks()).toEqual([[3, 0], [5, 14], [9, 0], [11, 14]]);
    expect(said()).toEqual(['Marked COMET as a theme word (added 4 black squares).']);
    expect(cursor()).toEqual([]);
    expect(markButton()).toHaveTextContent('Unmark theme word');

    markKey();
    await landed(0);
    press('ArrowDown');
    expect(cursor()).toEqual([[10, 0]]);
  });

  it.each([
    [
      'theme place refuses',
      400,
      {
        error: 'Placement conflicts detected',
        conflicts: ['Black square at (3, 13) would leave a 2-letter entry at (3, 14)-(3, 15)'],
        applied: false,
      },
      'Black square at (3, 13) would leave a 2-letter entry at (3, 14)-(3, 15)',
    ],
    [
      'the request fails',
      500,
      { error: { code: 'INTERNAL_ERROR', message: 'Applying the placement failed' } },
      'Applying the placement failed',
    ],
  ])('when %s nothing is written and the cursor stays, so that typing goes on there', async (_name, status, body, why) => {
    routePartner();
    const applied = routeApply(undefined, () => HttpResponse.json(body, { status }));
    await boot();
    typeOnly(2, 13, 'AB');
    typeOnly(2, 7, 'HOUSE');
    expect(cursor()).toEqual([[2, 12]]);
    markKey();

    await waitFor(() => expect(said()).toEqual([why]));
    await settle();
    expect(applied).toHaveLength(1);
    expect(applied[0].placement).toEqual({ word: 'HOUSE', row: 2, col: 7, direction: 'across' });
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(cursor()).toEqual([[2, 12]]);

    press('S');
    expect(letters()).toBe('HOUSESAB');
  });

  it('with letters further along the row the run before the cursor is the word', async () => {
    routePartner();
    const applied = routeApply(() => [[2, 5], [12, 9]]);
    await boot();
    typeOnly(2, 6, 'CAT');
    typeOnly(2, 0, 'HOUSE');
    markKey();

    await landed(5);
    expect(applied[0].placement).toEqual({ word: 'HOUSE', row: 2, col: 0, direction: 'across' });
    expect(locks()).toEqual(across(2, 0, 5));
    expect(blacks()).toEqual([[2, 5], [12, 9]]);
    expect(letters()).toBe('HOUSECAT');
    expect(cursor()).toEqual([]);
    press('ArrowRight');
    expect(cursor()).toEqual([[2, 6]]);
  });

  it('a locked run of an unfinished entry is unmarked from the empty square after it', async () => {
    const applied = routeApply();
    await boot();
    typeOnly(7, 0, 'ABC');
    [0, 1, 2].forEach((c) => fireEvent.contextMenu(cell(7, c)));
    expect(cursor()).toEqual([[7, 3]]); // a right-click leaves it where typing did
    expect(locks()).toEqual(across(7, 0, 3));
    expect(markButton()).toHaveTextContent('Unmark theme word');
    markKey();

    await landed(0);
    await settle();
    expect(applied).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe('ABC');
    expect(cursor()).toEqual([[7, 3]]);
  });

  it.each([
    ['A', 'across', [2, 4]],
    ['AB', 'across', [2, 5]],
    ['AB', 'down', [4, 3]],
  ])('a run of %s just typed %s is too short', async (run, direction, after) => {
    const applied = routeApply();
    await boot();
    typeOnly(2, 3, run, direction);
    expect(cursor()).toEqual([after]);
    markKey();

    await waitFor(() => expect(said()).toEqual([SHORT]));
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);
    expect(cursor()).toEqual([after]);
  });

  it.each([
    ['before the first letter', () => fireEvent.click(cell(2, 2)), [2, 2]],
    ['with an empty square between it and the letters', () => fireEvent.click(cell(2, 7)), [2, 7]],
    ['after letters that run the other way than the selected direction', () => press('Enter'), [2, 6]],
  ])('an empty square %s still says to finish the word', async (_name, move, at) => {
    const applied = routeApply();
    await boot();
    typeOnly(2, 3, 'ABC');
    move();
    markKey();

    await waitFor(() => expect(said()).toEqual([FINISH]));
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);
    expect(cursor()).toEqual([at]);
  });
});

describe('a black square directly after a letter counts as that letter', () => {
  const off = () => markButton().getAttribute('aria-disabled') === 'true';
  /** A black square, its mirror with it while Symmetry is on. */
  const black = (row, col) => fireEvent.click(cell(row, col), { shiftKey: true });
  const down = (n) => Array.from({ length: n }, (_, i) => [i, 0]);

  it.each([
    ['across', 'Cmd+L', [0, 5], [[0, 5], [14, 9]], across(0, 0, 5), 'ArrowRight', [0, 6]],
    ['across', 'the button', [0, 5], [[0, 5], [14, 9]], across(0, 0, 5), 'ArrowRight', [0, 6]],
    ['down', 'Cmd+L', [5, 0], [[5, 0], [9, 14]], down(5), 'ArrowDown', [6, 0]],
    ['down', 'the button', [5, 0], [[5, 0], [9, 14]], down(5), 'ArrowDown', [6, 0]],
  ])('HOUSE typed %s up to a black square: %s marks it, and again unmarks it',
    async (direction, how, end, both, word, arrow, next) => {
      routePartner();
      routeApply(() => []);
      const user = await boot();
      await openTheme(user);
      black(...end);
      typeOnly(0, 0, 'HOUSE', direction);
      expect(off()).toBe(false);
      expect(markButton()).toHaveTextContent('Mark as theme word');
      const mark = async () => (how === 'Cmd+L' ? markKey() : user.click(markButton()));

      await mark();
      await landed(5);
      expect(locks()).toEqual(word);
      expect(blacks()).toEqual(both);
      expect(markButton()).toHaveTextContent('Unmark theme word');
      await waitFor(() => expect(setTexts()).toEqual(['HOUSE']));

      await mark();
      await landed(0);
      expect(blacks()).toEqual(both);
      expect(letters()).toBe('HOUSE');
      press(arrow);
      expect(cursor()).toEqual([next]);
    });

  it.each([
    ['across', [0, 5], [14, 9], across(0, 0, 5)],
    ['down', [5, 0], [9, 14], down(5)],
  ])('going %s, a mirror the square misses is added from there as from a letter', async (direction, end, mirror, word) => {
    routePartner();
    const applied = routeApply(() => [mirror]);
    const user = await boot();
    await layAlone(user, end);
    typeOnly(0, 0, 'HOUSE', direction);
    markKey();

    await landed(5);
    expect(applied).toHaveLength(1);
    expect(applied[0].placement).toEqual({ word: 'HOUSE', row: 0, col: 0, direction });
    expect(applied[0].mirror_ends).toBe(true);
    expect(locks()).toEqual(word);
    expect(blacks()).toEqual([end, mirror]);
    expect(said()).toEqual([ADDED_ONE]);

    markKey();
    await landed(0);
    expect(blacks()).toEqual([end, mirror]);
    expect(applied).toHaveLength(1);
  });

  it('a mirror that is refused from there: the word is marked, and told why', async () => {
    routePartner();
    const refused = { error: 'Placement conflicts detected', conflicts: [REASON], applied: false };
    routeApply(undefined, refusal(refused));
    const user = await boot();
    await layAlone(user, [0, 5]);
    typeOnly(0, 0, 'HOUSE');
    markKey();

    await waitFor(() => expect(said()).toEqual([notAdded(REASON)]));
    expect(locks()).toEqual(across(0, 0, 5));
    expect(blacks()).toEqual([[0, 5]]);
  });

  it('a run that stops short on its other side is taken as the word, as from its last letter', async () => {
    routePartner();
    const applied = routeApply(() => [[0, 2], [14, 12]]);
    await boot();
    black(0, 8);
    typeOnly(0, 3, 'HOUSE');
    markKey();

    await landed(5);
    expect(applied[0].placement).toEqual({ word: 'HOUSE', row: 0, col: 3, direction: 'across' });
    expect(applied[0].mirror_ends ?? false).toBe(false);
    expect(locks()).toEqual(across(0, 3, 5));
    expect(said()).toEqual(['Marked HOUSE as a theme word (added 2 black squares).']);
  });

  it.each([
    ['A in an open row', 'across', [2, 3], 'A', [2, 4]],
    ['AB in an open row', 'across', [2, 3], 'AB', [2, 5]],
    ['AB filling an entry from the edge', 'across', [7, 0], 'AB', [7, 2]],
    ['AB going down', 'down', [2, 3], 'AB', [4, 3]],
  ])('after %s it says the word is too short', async (_name, direction, [row, col], run, end) => {
    const applied = routeApply();
    await boot();
    black(...end);
    typeOnly(row, col, run, direction);
    expect(off()).toBe(false);
    expect(markButton()).toHaveTextContent('Mark as theme word');
    markKey();

    await waitFor(() => expect(said()).toEqual([SHORT]));
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);
  });

  it.each([
    ['another black square before it', () => {
      black(7, 4);
      black(7, 5);
      typeOnly(7, 1, 'ABC');
      fireEvent.click(cell(7, 5));
    }],
    ['an empty square before it', () => {
      black(7, 4);
      typeOnly(7, 0, 'ABC');
      fireEvent.click(cell(7, 4));
    }],
    ['the edge before it', () => {
      black(7, 0);
      fireEvent.click(cell(7, 0));
    }],
    ['its letter in the other direction than the selected one', () => {
      black(7, 3);
      typeOnly(7, 0, 'ABC');
      press('Enter');
    }],
  ])('on a black square with %s nothing happens, and the button is off', async (_name, arrange) => {
    const applied = routeApply();
    const user = await boot();
    arrange();
    expect(off()).toBe(true);
    markKey();
    await user.click(markButton());
    await settle();

    expect(said()).toEqual([]);
    expect(locks()).toEqual([]);
    expect(applied).toEqual([]);
  });
});

describe('when theme place refuses', () => {
  const conflict = 'Row 3, column 11 has a letter';
  const second = 'Row 13, column 5 is locked';
  it.each([
    ['one reason', { error: 'Cannot place', conflicts: [conflict], applied: false }, conflict],
    ['two reasons', { error: 'Cannot place', conflicts: [conflict, second], applied: false }, `${conflict} (+1 more)`],
    ['a message alone', { error: { code: 'INVALID_REQUEST', message: 'No room for a black square' } }, 'No room for a black square'],
  ])('with %s: it is said, and nothing changes', async (_name, body, message) => {
    const partner = routePartner();
    const applied = routeApply(undefined, refusal(body));
    const user = await boot();
    await openTheme(user);
    typeAcross(2, 0, WORD);
    markKey();

    await waitFor(() => expect(applied).toHaveLength(1));
    await waitFor(() => expect(said().join('\n')).toContain(message));
    await settle();
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe(WORD);
    expect(setTexts()).toEqual([]);
    expect(partner).toEqual([]);
    // no undo step was made: Undo takes back the last letter typed
    await undo(user);
    expect(letters()).toBe('BRAINSTOR');
  });
});

describe('what is not a run to mark', () => {
  it('an empty square of an unfinished entry says to finish the word; a letter of the run marks it', async () => {
    routePartner();
    const applied = routeApply();
    await boot();
    typeAcross(2, 0, WORD);
    fireEvent.click(cell(2, 12));
    markKey();

    expect(await screen.findByText(FINISH)).toBeInTheDocument();
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);

    fireEvent.click(cell(2, 9));
    markKey();
    await landed(10);
    expect(applied).toHaveLength(1);
  });

  it.each(['A', 'AB'])('a run of %s in an open row is too short', async (run) => {
    const applied = routeApply();
    await boot();
    typeAcross(2, 3, run, 0);
    markKey();

    expect(await screen.findByText(SHORT)).toBeInTheDocument();
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);
  });

  it('letters across with Down selected are a run of one: too short', async () => {
    const applied = routeApply();
    await boot();
    typeAcross(2, 0, WORD, 4);
    press('Enter');
    markKey();

    expect(await screen.findByText(SHORT)).toBeInTheDocument();
    expect(applied).toEqual([]);
    expect(locks()).toEqual([]);
  });
});

describe('a whole entry', () => {
  it.each([
    ['at one end', [[0, 5]], [0, 0], [[14, 9]], [[0, 5], [14, 9]], '1 black square'],
    ['at both ends', [[1, 0], [1, 6]], [1, 1], [[13, 8], [13, 14]], [[1, 0], [1, 6], [13, 8], [13, 14]], '2 black squares'],
  ])('with a black square %s whose mirror is open gets the mirror, and one Undo takes it back',
    async (_name, laid, [row, col], added, after, count) => {
      routePartner();
      const applied = routeApply(() => added);
      const user = await boot();
      await layAlone(user, ...laid);
      typeAcross(row, col, 'HOUSE');
      markKey();

      await waitFor(() => expect(blacks()).toEqual(after));
      expect(applied).toHaveLength(1);
      expect(applied[0].placement).toEqual({ word: 'HOUSE', row, col, direction: 'across' });
      expect(applied[0].mirror_ends).toBe(true);
      expect(locks()).toEqual(across(row, col, 5));
      expect(said()).toEqual([`Marked HOUSE as a theme word (added ${count}).`]);

      await undo(user);
      expect(locks()).toEqual([]);
      expect(blacks()).toEqual(laid);
      expect(letters()).toBe('HOUSE');
    });

  it.each([
    ['first', [1, 0], [1, 6], [13, 14], [[1, 0], [1, 6], [13, 8]]],
    ['second', [1, 6], [1, 0], [13, 8], [[1, 0], [1, 6], [13, 14]]],
  ])('between two black squares, only the %s one’s mirror missing, gets that mirror',
    async (_name, alone, paired, mirror, laid) => {
      routePartner();
      const applied = routeApply(() => [mirror]);
      const user = await boot();
      await layAlone(user, alone);
      fireEvent.click(cell(...paired), { shiftKey: true });
      expect(blacks()).toEqual(laid);
      typeAcross(1, 1, 'HOUSE');
      markKey();

      await landed(5);
      expect(applied).toHaveLength(1);
      expect(applied[0].mirror_ends).toBe(true);
      expect(blacks()).toEqual([[1, 0], [1, 6], [13, 8], [13, 14]]);
      expect(said()).toEqual([ADDED_ONE]);

      await undo(user);
      expect(locks()).toEqual([]);
      expect(blacks()).toEqual(laid);
    });

  it('with Symmetry off gets none and nothing is asked; marked again with it on, it gets the mirror', async () => {
    routePartner();
    const applied = routeApply(() => [[14, 9]]);
    const user = await boot();
    const symmetry = () => screen.getByRole('button', { name: /^symmetry$/i });
    await user.click(symmetry());
    fireEvent.click(cell(0, 5), { shiftKey: true });
    typeAcross(0, 0, 'HOUSE');
    markKey();
    await landed(5);
    await settle();
    expect(applied).toEqual([]);
    expect(blacks()).toEqual([[0, 5]]);
    expect(said().join('\n')).not.toMatch(/added/);

    markKey();
    await landed(0);
    await user.click(symmetry());
    markKey();
    await waitFor(() => expect(blacks()).toEqual([[0, 5], [14, 9]]));
    expect(applied).toHaveLength(1);
    expect(applied[0].mirror_ends).toBe(true);
    expect(locks()).toEqual(across(0, 0, 5));
  });

  const conflicts = (...reasons) => ({ error: 'Placement conflicts detected', conflicts: reasons, applied: false });

  it.each([
    ['theme place refuses', [[0, 5]], [0, 0], 400, conflicts(REASON), REASON],
    [
      'theme place refuses for two reasons',
      [[1, 0], [1, 6]],
      [1, 1],
      400,
      conflicts(holdsA('(2, 1)', '(14, 15)'), holdsA('(2, 7)', '(14, 9)')),
      `${holdsA('(2, 1)', '(14, 15)')} (+1 more)`,
    ],
    [
      'the request fails',
      [[0, 5]],
      [0, 0],
      500,
      { error: { code: 'INTERNAL_ERROR', message: 'Applying the placement failed' } },
      'Applying the placement failed',
    ],
  ])('is marked all the same when %s, with no black square and the reason',
    async (_name, laid, [row, col], status, body, why) => {
      routePartner();
      const applied = routeApply(undefined, () => HttpResponse.json(body, { status }));
      const user = await boot();
      await layAlone(user, ...laid);
      await openTheme(user);
      typeAcross(row, col, 'HOUSE');
      markKey();

      await landed(5);
      await waitFor(() => expect(setTexts()).toEqual(['HOUSE']));
      expect(applied).toHaveLength(1);
      expect(applied[0].placement).toEqual({ word: 'HOUSE', row, col, direction: 'across' });
      expect(applied[0].mirror_ends).toBe(true);
      expect(locks()).toEqual(across(row, col, 5));
      expect(blacks()).toEqual(laid);
      expect(letters()).toBe('HOUSE');
      expect(said()).toEqual([notAdded(why)]);
      expect(markButton()).toHaveTextContent('Unmark theme word');
    });

  it('whose mirror square holds a letter is asked about, marked, and told why', async () => {
    routePartner();
    const applied = routeApply(
      () => [[14, 9]],
      ({ grid }) =>
        rowsOf(grid)[14][9] === 'A' ? HttpResponse.json(conflicts(REASON), { status: 400 }) : undefined
    );
    const user = await boot();
    await layAlone(user, [0, 5]);
    fireEvent.click(cell(14, 9));
    press('A');
    typeAcross(0, 0, 'HOUSE');
    markKey();

    await landed(5);
    expect(applied).toHaveLength(1);
    expect(applied[0].mirror_ends).toBe(true);
    expect(rowsOf(applied[0].grid)[14][9]).toBe('A');
    expect(blacks()).toEqual([[0, 5]]);
    expect(letters()).toBe('HOUSEA');
    expect(said()).toEqual([notAdded(REASON)]);
  });

  it('marked without its black square is one step: Undo takes the locks back', async () => {
    routePartner();
    routeApply(undefined, refusal(conflicts(REASON)));
    const user = await boot();
    await layAlone(user, [0, 5]);
    typeAcross(0, 0, 'HOUSE');
    markKey();
    await waitFor(() => expect(said()).toEqual([notAdded(REASON)]));
    expect(locks()).toEqual(across(0, 0, 5));

    await undo(user);
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([[0, 5]]);
    expect(letters()).toBe('HOUSE');

    await undo(user);
    expect(letters()).toBe('HOUS');
  });

  describe.each([
    ['an answer with the mirror', () => undefined, [[0, 5], [14, 9]], ADDED_ONE],
    ['a refusal', () => HttpResponse.json(conflicts(REASON), { status: 400 }), [[0, 5]], notAdded(REASON)],
  ])('with %s still to come', (_name, answer, after, message) => {
    const held = async () => {
      routePartner();
      const gate = deferred();
      const applied = routeApply(() => [[14, 9]], () => gate.promise);
      const user = await boot();
      await layAlone(user, [0, 5]);
      await openTheme(user);
      typeAcross(0, 0, 'HOUSE');
      markKey();
      await waitFor(() => expect(applied).toHaveLength(1));
      expect(locks()).toEqual([]);
      const land = async () => {
        await act(async () => gate.resolve(answer()));
        await settle();
      };
      return { user, land };
    };

    it('marks the word when it comes and nothing changed meanwhile', async () => {
      const { land } = await held();
      await land();
      expect(locks()).toEqual(across(0, 0, 5));
      expect(blacks()).toEqual(after);
      expect(said()).toEqual([message]);
    });

    it.each([
      ['a letter typed far from the word', [[0, 5]], 'HOUSEZ', async () => {
        fireEvent.click(cell(9, 9));
        press('Z');
      }],
      ['New grid', [], '', async (user) => {
        await user.click(screen.getByRole('button', { name: '15×15' }));
        await user.click(screen.getByRole('button', { name: 'Replace' }));
      }],
    ])('is dropped after %s: nothing is marked', async (_change, black, left, change) => {
      const { user, land } = await held();
      await change(user);
      await land();
      expect(locks()).toEqual([]);
      expect(blacks()).toEqual(black);
      expect(letters()).toBe(left);
      expect(setTexts()).toEqual([]);
      expect(said().join('\n')).not.toMatch(/Marked/);
    });
  });
});

describe('a placement that is not a typed entry asks for no mirror', () => {
  const found = async (partner) => {
    routePartner(partner);
    routePlacements(() => ({
      suggestions: [
        {
          word: 'STARLIGHT',
          length: 9,
          suggestions: [{ word: 'STARLIGHT', row: 3, col: 0, direction: 'across', score: 90, reasoning: 'Fits' }],
        },
      ],
    }));
    const applied = routeApply(() => []);
    const user = await boot();
    await openTheme(user);
    await addEntries(user, 'STARLIGHT', 'MOONBEAMS');
    const find = await screen.findByRole('button', { name: /find placements/i });
    await waitFor(() => expect(find).toBeEnabled(), { timeout: 4000 });
    await user.click(find);
    await screen.findByRole('button', { name: /apply all best placements/i });
    return { user, applied };
  };

  it.each([
    ['Apply This Placement', /apply this placement/i],
    ['Apply All', /apply all best placements/i],
  ])('by %s', async (_name, button) => {
    const { user, applied } = await found();
    await user.click(screen.getByRole('button', { name: button }));

    await landed(9);
    expect(applied).toHaveLength(1);
    expect(applied[0].mirror_ends ?? false).toBe(false);
  });

  it('by a click on the partner', async () => {
    const { user, applied } = await found(() => ({
      success: true,
      word: 'STARLIGHT',
      place: { row: 11, col: 6, direction: 'across', length: 9 },
      entries: [{ word: 'MOONBEAMS', black_squares: [] }],
    }));
    await user.click(screen.getByRole('button', { name: /apply this placement/i }));
    const line = await screen.findByRole('group', { name: 'Partner slot' });
    await user.click(within(line).getByRole('button', { name: 'MOONBEAMS' }));

    await landed(18);
    expect(applied).toHaveLength(2);
    expect(applied[1].placement).toEqual({ word: 'MOONBEAMS', row: 11, col: 6, direction: 'across' });
    expect(applied[1].mirror_ends ?? false).toBe(false);
  });
});

describe('unmarking', () => {
  it('a word marked this way is unlocked, and its black squares stay', async () => {
    routePartner();
    const { applied } = await brainstormMarked();
    markKey();

    await landed(0);
    await settle();
    expect(blacks()).toEqual(ENDS);
    expect(letters()).toBe(WORD);
    expect(applied).toHaveLength(1);
  });

  it('a locked run that is not a whole entry is unlocked, and gets no black square', async () => {
    const applied = routeApply();
    await boot();
    typeAcross(7, 0, 'ABC');
    [0, 1, 2].forEach((c) => fireEvent.contextMenu(cell(7, c)));
    expect(locks()).toEqual(across(7, 0, 3));
    markKey();

    await landed(0);
    expect(applied).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe('ABC');
  });
});

describe('an answer that comes late', () => {
  const held = async () => {
    routePartner();
    const gate = deferred();
    const applied = routeApply(undefined, () => gate.promise);
    const user = await boot();
    await openTheme(user);
    typeAcross(2, 0, WORD);
    markKey();
    await waitFor(() => expect(applied).toHaveLength(1));
    const land = async () => {
      await act(async () => gate.resolve());
      await settle();
    };
    return { user, land };
  };

  it('marks the word when nothing changed meanwhile', async () => {
    const { land } = await held();
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    await land();
    expect(locks()).toEqual(RUN);
    expect(blacks()).toEqual(ENDS);
    expect(said()).toEqual([MARKED]);
  });

  const openSameGrid = async (user) => {
    const grid = Array.from({ length: 15 }, (_, r) =>
      Array.from({ length: 15 }, (_, c) => ({
        letter: (r === 2 && WORD[c]) || '',
        isBlack: false,
        isThemeLocked: false,
        number: null,
        isError: false,
        isAutofilled: false,
      }))
    );
    storage.list.mockResolvedValue([
      { id: 'G', name: 'Gee', savedAt: '2026-10-22T09:30:00.000Z', size: 15, grid, numbering: {}, symmetryEnabled: true },
    ]);
    await user.click(screen.getByRole('button', { name: 'Open saved' }));
    const row = (await screen.findByText('Gee')).closest('li');
    await user.click(within(row).getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    await settle();
  };

  it.each([
    ['a letter typed far from the word', WORD + 'Z', async () => {
      fireEvent.click(cell(9, 9));
      press('Z');
    }],
    ['Undo', 'BRAINSTOR', undo],
    ['New grid', '', async (user) => {
      await user.click(screen.getByRole('button', { name: '15×15' }));
      await user.click(screen.getByRole('button', { name: 'Replace' }));
    }],
    ['another document opened, with the same grid', WORD, openSameGrid],
  ])('is dropped after %s: nothing is marked', async (_name, left, change) => {
    const { user, land } = await held();
    await change(user);
    await land();
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe(left);
    expect(setTexts()).toEqual([]);
    expect(said().join('\n')).not.toMatch(/Marked/);
  });
});

describe('an answer that comes when the grid has become busy', () => {
  it('is dropped once a fill has started: nothing is marked', async () => {
    routePartner();
    const gate = deferred();
    const applied = routeApply(undefined, () => gate.promise);
    const startFill = vi.spyOn(api, 'startFill').mockImplementation(() => deferred().promise);
    const user = await boot();
    typeAcross(2, 0, WORD);
    markKey();
    await waitFor(() => expect(applied).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: /^autofill$/i }));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await screen.findByText('Editing is paused while autofill runs.');
    expect(startFill).toHaveBeenCalledTimes(1);

    await act(async () => gate.resolve());
    await settle();
    expect(screen.getByText('Editing is paused while autofill runs.')).toBeInTheDocument();
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(letters()).toBe(WORD);
    expect(said().join('\n')).not.toMatch(/Marked/);
  });

  it('is dropped once Apply All has started: nothing is marked', async () => {
    routePartner();
    const marking = deferred();
    const batch = deferred();
    const placements = routePlacements(() => ({
      suggestions: [
        {
          word: 'STARLIGHT',
          length: 9,
          suggestions: [{ word: 'STARLIGHT', row: 3, col: 0, direction: 'across', score: 90, reasoning: 'Fits' }],
        },
      ],
    }));
    const applied = routeApply(
      ({ word }) => (word === WORD ? ENDS : []),
      ({ placement }) => (placement.word === WORD ? marking.promise : batch.promise)
    );
    const user = await boot();
    await openTheme(user);
    await addEntries(user, 'STARLIGHT');
    const find = await screen.findByRole('button', { name: /find placements/i });
    await waitFor(() => expect(find).toBeEnabled(), { timeout: 4000 });
    await user.click(find);
    await screen.findByRole('button', { name: /apply all best placements/i });
    typeAcross(2, 0, WORD);
    // the grid changed: the suggestions are asked for again before Apply All will run
    await waitFor(() => expect(placements).toHaveLength(2));
    await settle();
    markKey();
    await waitFor(() => expect(applied).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: /apply all best placements/i }));
    await waitFor(() => expect(applied).toHaveLength(2));
    expect(applied[1].placement.word).toBe('STARLIGHT');

    await act(async () => marking.resolve());
    await settle();
    expect(locks()).toEqual([]);
    expect(blacks()).toEqual([]);
    expect(said().join('\n')).not.toMatch(/Marked/);

    await act(async () => batch.resolve());
    await landed(9);
    expect(blacks()).toEqual([]);
    expect(said().join('\n')).not.toMatch(/Marked/);
  });
});

describe('while the grid is busy marking is off', () => {
  it('during a fill', async () => {
    routePartner();
    const started = deferred();
    vi.spyOn(api, 'startFill').mockImplementation(() => started.promise);
    const applied = routeApply();
    const user = await boot();
    typeAcross(7, 0, 'COMET');
    typeAcross(2, 0, WORD);
    markKey();
    await landed(10);

    await user.click(screen.getByRole('button', { name: /^autofill$/i }));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await screen.findByText('Editing is paused while autofill runs.');
    fireEvent.click(cell(7, 2));
    markKey();
    await user.click(markButton());
    await settle();
    expect(markButton()).toHaveAttribute('aria-disabled', 'true');
    expect(applied).toHaveLength(1);
    expect(locks()).toEqual(RUN);
  });

  it('while Apply All runs, and on again afterwards', async () => {
    routePartner();
    const gate = deferred();
    const placements = routePlacements(() => ({
      suggestions: [
        {
          word: 'STARLIGHT',
          length: 9,
          suggestions: [{ word: 'STARLIGHT', row: 3, col: 0, direction: 'across', score: 90, reasoning: 'Fits' }],
        },
      ],
    }));
    const applied = routeApply(
      () => [],
      ({ placement }) => (placement.word === 'STARLIGHT' ? gate.promise : undefined)
    );
    const user = await boot();
    await openTheme(user);
    await addEntries(user, 'STARLIGHT');
    const find = await screen.findByRole('button', { name: /find placements/i });
    await waitFor(() => expect(find).toBeEnabled(), { timeout: 4000 });
    await user.click(find);
    await screen.findByRole('button', { name: /apply all best placements/i });
    typeAcross(12, 0, 'HOUSE');
    // the grid changed: the suggestions are asked for again before Apply All will run
    await waitFor(() => expect(placements).toHaveLength(2));
    await settle();
    await user.click(screen.getByRole('button', { name: /apply all best placements/i }));
    await waitFor(() => expect(applied).toHaveLength(1));

    fireEvent.click(cell(12, 2));
    markKey();
    await user.click(markButton());
    await settle();
    expect(markButton()).toHaveAttribute('aria-disabled', 'true');
    expect(applied).toHaveLength(1);
    expect(locks()).toEqual([]);

    await act(async () => gate.resolve());
    await landed(9);
    await waitFor(() => expect(markButton()).not.toHaveAttribute('aria-disabled'));
    markKey();
    await landed(14);
    expect(applied).toHaveLength(2);
    expect(applied[1].placement).toEqual({ word: 'HOUSE', row: 12, col: 0, direction: 'across' });
  });
});
