/**
 * The partner slot (plan of 2026-12-22, section A3): after one theme word goes in, the squares facing
 * it are lit and a line under the grid offers the entries of the set that fit there. The whole page is
 * driven, the Theme panel included; the server's routes answer with values written here.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import toast from 'react-hot-toast';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { deferred, reportFor, routePlacements, routeReport } from './themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const SET = ['STARLIGHT', 'MOONBEAMS', 'COMET', 'ORBIT'];
const APPLIED = 'Applied "STARLIGHT" to grid! (added 1 black square)';
/** Where a half turn puts STARLIGHT written at row 3 from column 0. */
const FACING = [[11, 6], [11, 7], [11, 8], [11, 9], [11, 10], [11, 11], [11, 12], [11, 13], [11, 14]];

const STARLIGHT = { word: 'STARLIGHT', row: 3, col: 0, direction: 'across', added_black_squares: [[3, 9]] };
const MOONBEAMS = { word: 'MOONBEAMS', row: 7, col: 0, direction: 'across', added_black_squares: [[7, 9]] };
const COMET = { word: 'COMET', row: 2, col: 2, direction: 'across', added_black_squares: [[2, 7]] };
const ORBIT_DOWN = { word: 'ORBIT', row: 0, col: 3, direction: 'down', added_black_squares: [[5, 3]] };

const lists = (word, place, ...entries) => ({ success: true, word, place, entries });
/** What the partner route answers, by the square and direction asked about. */
const ANSWERS = {
  '3,0,across': lists('STARLIGHT', { row: 11, col: 6, direction: 'across', length: 9 }, {
    word: 'MOONBEAMS',
    black_squares: [[11, 5]],
  }),
  '2,2,across': lists(
    'COMET',
    { row: 12, col: 8, direction: 'across', length: 5 },
    { word: 'ORBIT', black_squares: [] },
    { word: 'VENUS', black_squares: [[12, 7]] }
  ),
  '0,3,down': lists('ORBIT', { row: 10, col: 11, direction: 'down', length: 5 }, {
    word: 'COMET',
    black_squares: [[9, 11]],
  }),
  '12,0,across': lists('COMET', { row: 2, col: 10, direction: 'across', length: 5 }, {
    word: 'ORBIT',
    black_squares: [],
  }),
};
const byTable = (body) => ANSWERS[`${body.row},${body.col},${body.direction}`] || lists('', null);

// ---- the routes ----

function routePartner(respond = byTable) {
  const calls = [];
  server.use(
    http.post('/api/theme/partner', async ({ request }) => {
      const body = await request.json();
      calls.push(body);
      const answer = await respond(body);
      return answer instanceof Response ? answer : HttpResponse.json(answer);
    })
  );
  return calls;
}

/** As the apply route: the word's squares lettered and locked, and the black squares given for the word. */
function routeApply(blacks = {}) {
  const calls = [];
  server.use(
    http.post('/api/theme/apply-placement', async ({ request }) => {
      const body = await request.json();
      calls.push(body);
      const { word, row, col, direction } = body.placement;
      const grid = body.grid.map((r) => [...r]);
      [...word].forEach((letter, i) => {
        const [r, c] = direction === 'across' ? [row, col + i] : [row + i, col];
        const cell = typeof grid[r][c] === 'object' ? grid[r][c] : { isBlack: false };
        grid[r][c] = { ...cell, letter, isThemeLocked: true };
      });
      const added = blacks[word] || [];
      added.forEach(([r, c]) => {
        grid[r][c] = typeof grid[r][c] === 'object' ? { letter: '', isBlack: true } : '#';
      });
      return HttpResponse.json({ grid, applied: true, added_black_squares: added });
    })
  );
  return calls;
}

/** A later apply route before `routeApply`'s: what `answer` gives is sent; given nothing, the request goes on. */
function routeApplyFirst(answer) {
  const calls = [];
  server.use(
    http.post('/api/theme/apply-placement', async ({ request }) => {
      calls.push(await request.clone().json());
      return answer();
    })
  );
  return calls;
}

/** Suggestions for `placements`, and an apply route that adds the black squares they name. */
function offer(...placements) {
  routePlacements(() => ({
    suggestions: placements.map((p) => ({
      word: p.word,
      length: p.word.length,
      suggestions: [{ ...p, score: 90, reasoning: 'Fits' }],
    })),
  }));
  const blacks = Object.fromEntries(placements.map((p) => [p.word, p.added_black_squares]));
  return routeApply({ ...blacks, MOONBEAMS: blacks.MOONBEAMS || [[11, 5]], VENUS: [[12, 7]] });
}

// ---- the page ----

const svg = () => document.querySelector('.xw-grid-svg');
const cells = () => svg().querySelectorAll('rect[fill="transparent"]');
const cell = (r, c) => cells()[r * 15 + c];
const focusEl = () => document.querySelector('.xw-grid-focus');
const press = (key, over = {}) => fireEvent.keyDown(focusEl(), { key, ...over });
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
const locks = () => svg().querySelectorAll('path[fill="var(--accent)"]').length;
const letters = () => [...svg().querySelectorAll('.xw-cell-letter')].map((el) => el.textContent).join('');
const lit = () => squares('[data-partner-slot="true"]');
const drawn = () => ({
  letters: [...svg().querySelectorAll('[data-preview]')].map((el) => el.textContent).join(''),
  word: svg().querySelectorAll('[data-placement="word"]').length,
  black: squares('[data-placement="black"]'),
});
const NOTHING_DRAWN = { letters: '', word: 0, black: [] };
const said = () => [...document.querySelectorAll('.xw-toast-msg')].map((el) => el.textContent);
const line = () => screen.queryByRole('group', { name: 'Partner slot' });
const findLine = () => screen.findByRole('group', { name: 'Partner slot' });
const inLine = (name) => within(line()).getByRole('button', { name });
const expectOut = () => {
  expect(line()).toBeNull();
  expect(lit()).toEqual([]);
};
const settle = (ms = 150) => act(() => new Promise((r) => setTimeout(r, ms)));

/** The text cells of an empty grid with the given rows written over it. */
const textGrid = (rows = {}) =>
  Array.from({ length: 15 }, (_, r) => (rows[r] || '...............').split(''));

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
const addEntries = async (user, ...words) => {
  await user.type(screen.getByRole('textbox', { name: 'Add entries' }), words.join('{Enter}'));
  await user.click(screen.getByRole('button', { name: 'Add' }));
};
const openTheme = async (user, words = SET) => {
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await addEntries(user, ...words);
};
const findPlacements = async (user) => {
  const find = await screen.findByRole('button', { name: /find placements/i });
  await waitFor(() => expect(find).toBeEnabled(), { timeout: 4000 });
  await user.click(find);
  await screen.findAllByRole('button', { name: /apply this placement/i });
};
const applyThis = async (user) => {
  await user.click(screen.getAllByRole('button', { name: /apply this placement/i })[0]);
  await waitFor(() => expect(locks()).toBeGreaterThan(0));
};
/** The page with the set in the panel and one word placed by Apply This Placement. */
const placed = async ({ word = STARLIGHT, words = SET, before } = {}) => {
  const applied = offer(word);
  const user = await boot();
  if (before) await before(user);
  await openTheme(user, words);
  await findPlacements(user);
  await applyThis(user);
  return { user, applied };
};
/** Black at row 3 column 9 (and its mirror), STARLIGHT typed from row 3 column 0, the cursor on it. */
const typeStarlight = () => {
  fireEvent.click(cell(3, 9), { shiftKey: true });
  fireEvent.click(cell(3, 0));
  for (const key of 'STARLIGHT') press(key);
  fireEvent.click(cell(3, 1));
};
const markKey = () => press('l', { metaKey: true });

describe('a theme word goes in', () => {
  it('by Apply This Placement: the route is asked once, with the grid, the set and the word', async () => {
    const partner = routePartner();
    const applied = offer(STARLIGHT);
    const user = await boot();
    await openTheme(user);
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Night');
    await findPlacements(user);
    await applyThis(user);

    await findLine();
    await settle(700);
    expect(applied).toHaveLength(1);
    expect(partner).toEqual([
      {
        grid: textGrid({ 3: 'STARLIGHT#.....' }),
        size: 15,
        theme: { entries: SET.map((text) => ({ text })) },
        row: 3,
        col: 0,
        direction: 'across',
      },
    ]);
  });

  it('the facing squares are lit, and a line under the grid offers the entry and a ×', async () => {
    routePartner();
    await placed();

    const group = await findLine();
    expect(lit()).toEqual(FACING);
    expect(group.textContent).toMatch(/^Faces STARLIGHT:/);
    const [word, hide, ...more] = within(group).getAllByRole('button');
    expect(word).toHaveAccessibleName('MOONBEAMS');
    expect(hide).toHaveAccessibleName('Hide the partner slot');
    expect(hide).toHaveTextContent('×');
    expect(more).toEqual([]);
    expect(svg().compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.closest('main')).not.toBeNull();
  });

  it('a word going down: asked as down, and the facing squares run down', async () => {
    const partner = routePartner();
    await placed({ word: ORBIT_DOWN });

    await findLine();
    expect(partner[0]).toMatchObject({ row: 0, col: 3, direction: 'down' });
    expect(lit()).toEqual([[10, 11], [11, 11], [12, 11], [13, 11], [14, 11]]);
    expect(line().textContent).toMatch(/^Faces ORBIT:/);
  });

  it('by Place in the list of where they fit', async () => {
    const partner = routePartner();
    routeApply({ STARLIGHT: [[3, 9]] });
    server.use(
      http.post('/api/theme/fit', () =>
        HttpResponse.json({
          success: true,
          entries: [
            {
              index: 0,
              normalized: 'STARLIGHT',
              length: 9,
              places: [{ row: 3, col: 0, direction: 'across', dead_end: false, room: 5, crossings: [] }],
            },
          ],
          counts: { words: 0, of: 4, squares: 0 },
          refuted: false,
          timed_out: false,
          dead_entry: null,
        })
      )
    );
    const user = await boot();
    await openTheme(user);
    await user.click(screen.getByRole('button', { name: 'List where they fit' }));
    await user.click(await screen.findByRole('button', { name: 'Place' }));

    await findLine();
    expect(lit()).toEqual(FACING);
    expect(partner).toHaveLength(1);
    expect(partner[0]).toMatchObject({ row: 3, col: 0, direction: 'across' });
    expect(partner[0].grid).toEqual(textGrid({ 3: 'STARLIGHT#.....' }));
  });

  it('by marking a typed word; unmarking it asks nothing', async () => {
    const partner = routePartner();
    routeApply();
    const user = await boot();
    await openTheme(user);
    typeStarlight();
    markKey();

    await findLine();
    expect(lit()).toEqual(FACING);
    expect(partner).toHaveLength(1);
    expect(partner[0]).toMatchObject({
      grid: textGrid({ 3: 'STARLIGHT#.....', 11: '.....#.........' }),
      theme: { entries: SET.map((text) => ({ text })) },
      row: 3,
      col: 0,
      direction: 'across',
    });

    markKey();
    await waitFor(() => expect(locks()).toBe(0));
    await settle(700);
    expect(partner).toHaveLength(1);
  });

  it.each([1, 2])('Apply All of %i word(s) asks nothing; a word marked afterwards is asked about', async (count) => {
    const partner = routePartner();
    const applied = offer(...[STARLIGHT, MOONBEAMS].slice(0, count));
    const user = await boot();
    await openTheme(user);
    await findPlacements(user);
    const applyAll = () => screen.getByRole('button', { name: /apply all best placements/i });
    await user.click(applyAll());
    await waitFor(() => expect(applied).toHaveLength(count));
    await waitFor(() => expect(locks()).toBe(9 * count));
    await waitFor(() => expect(applyAll()).toBeEnabled());
    await settle(700);
    expect(partner).toEqual([]);
    expectOut();

    fireEvent.click(cell(12, 5), { shiftKey: true });
    fireEvent.click(cell(12, 0));
    for (const key of 'COMET') press(key);
    fireEvent.click(cell(12, 1));
    markKey();

    await findLine();
    expect(partner).toHaveLength(1);
    expect(partner[0]).toMatchObject({ row: 12, col: 0, direction: 'across' });
    expect(line().textContent).toMatch(/^Faces COMET:/);
  });
});

describe('the line under the grid', () => {
  it('pointing at a word draws it and its black squares; moving off takes the drawing away', async () => {
    routePartner();
    const { user } = await placed();
    await findLine();

    await user.hover(inLine('MOONBEAMS'));
    expect(drawn()).toEqual({ letters: 'MOONBEAMS', word: 9, black: [[11, 5]] });
    expect(locks()).toBe(9);

    await user.unhover(inLine('MOONBEAMS'));
    expect(drawn()).toEqual(NOTHING_DRAWN);
    expect(letters()).toBe('STARLIGHT');
  });

  it('reaching a word with Tab draws it as pointing does, and Tab onwards takes it away', async () => {
    routePartner();
    const { user } = await placed();
    await findLine();
    act(() => inLine('Hide the partner slot').focus());
    await user.tab({ shift: true });

    expect(document.activeElement).toBe(inLine('MOONBEAMS'));
    expect(drawn()).toEqual({ letters: 'MOONBEAMS', word: 9, black: [[11, 5]] });

    await user.tab();
    expect(drawn()).toEqual(NOTHING_DRAWN);
  });

  it('two entries are two buttons in the order listed, each drawing and placing its own word', async () => {
    routePartner();
    const { user, applied } = await placed({ word: COMET, words: ['COMET', 'ORBIT', 'VENUS'] });
    const group = await findLine();
    const buttons = within(group).getAllByRole('button');
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveAccessibleName('ORBIT');
    expect(buttons[1]).toHaveAccessibleName('VENUS');
    expect(buttons[2]).toHaveAccessibleName('Hide the partner slot');

    await user.hover(buttons[0]);
    expect(drawn()).toEqual({ letters: 'ORBIT', word: 5, black: [] });
    await user.unhover(buttons[0]);
    act(() => buttons[0].focus());
    await user.tab();
    expect(drawn()).toEqual({ letters: 'VENUS', word: 5, black: [[12, 7]] });

    await user.click(buttons[1]);
    await waitFor(() => expect(locks()).toBe(10));
    expect(applied[1].placement).toEqual({ word: 'VENUS', row: 12, col: 8, direction: 'across' });
    await waitFor(expectOut);
  });

  it('a click places and locks the word, puts the light out, and one Undo takes it all back', async () => {
    routePartner();
    const { user, applied } = await placed();
    await findLine();

    await user.click(inLine('MOONBEAMS'));
    await waitFor(() => expect(locks()).toBe(18));
    expect(applied).toHaveLength(2);
    expect(applied[1].placement).toEqual({ word: 'MOONBEAMS', row: 11, col: 6, direction: 'across' });
    expect(letters()).toBe('STARLIGHTMOONBEAMS');
    expect(blacks()).toEqual([[3, 9], [11, 5]]);
    await waitFor(() => {
      expect(drawn()).toEqual(NOTHING_DRAWN);
      expectOut();
    });

    await user.click(screen.getByRole('button', { name: /^undo/i }));
    expect(letters()).toBe('STARLIGHT');
    expect(locks()).toBe(9);
    expect(blacks()).toEqual([[3, 9]]);
  });

  it('a double click on a word sends one apply-placement request and places one word', async () => {
    routePartner();
    const { user, applied } = await placed();
    await findLine();
    const gate = deferred();
    const sent = routeApplyFirst(() => gate.promise);

    await user.dblClick(inLine('MOONBEAMS'));
    await settle();
    expect(sent).toHaveLength(1);

    await act(async () => gate.resolve());
    await waitFor(() => expect(locks()).toBe(18));
    await settle();
    expect(sent).toHaveLength(1);
    expect(applied).toHaveLength(2);
    expect(letters()).toBe('STARLIGHTMOONBEAMS');

    await user.click(screen.getByRole('button', { name: /^undo/i }));
    expect(locks()).toBe(9);
  });

  it('a word that apply-placement refuses: its first reason is said, and the grid is as it was', async () => {
    routePartner();
    const { user } = await placed();
    await findLine();
    const first = 'Cell (12, 7) is locked';
    const conflicts = [first, 'Cell (12, 8) is locked'];
    const sent = routeApplyFirst(() =>
      HttpResponse.json({ error: 'Placement conflicts detected', conflicts, applied: false }, { status: 400 })
    );

    await user.click(inLine('MOONBEAMS'));
    await waitFor(() => expect(said()).toHaveLength(2));
    await settle();

    expect(sent).toHaveLength(1);
    expect(said()).toEqual([APPLIED, `${first} (+1 more)`]);
    // the pointer leaves the button, so that the grid is read without the suggestion drawn on it
    await user.hover(screen.getByRole('textbox', { name: 'Add entries' }));
    expect(letters()).toBe('STARLIGHT');
    expect(locks()).toBe(9);
    expect(blacks()).toEqual([[3, 9]]);
  });

  it('a click on a lit square moves the cursor there and places nothing: it can be typed in', async () => {
    routePartner();
    const { user, applied } = await placed();
    await findLine();

    await user.click(cell(11, 8));
    await settle();
    expect(applied).toHaveLength(1);
    expect(letters()).toBe('STARLIGHT');
    expect(lit()).toEqual(FACING);

    press('Z');
    expect(letters()).toBe('STARLIGHTZ');
    expect(applied).toHaveLength(1);
    expectOut();
  });
});

const newGrid = async (user) => {
  await user.click(screen.getByRole('button', { name: '15×15' }));
  await user.click(screen.getByRole('button', { name: 'Replace' }));
  await waitFor(() => expect(letters()).toBe(''));
};

/** A saved document holding the very grid and set on screen: opening it changes the document alone. */
const openSameDocument = async (user) => {
  const grid = textGrid({ 3: 'STARLIGHT#.....' }).map((row) =>
    row.map((ch) => ({
      letter: /[A-Z]/.test(ch) ? ch : '',
      isBlack: ch === '#',
      isThemeLocked: /[A-Z]/.test(ch),
      number: null,
      isError: false,
      isAutofilled: false,
    }))
  );
  storage.list.mockResolvedValue([
    {
      id: 'G',
      name: 'Gee',
      savedAt: '2026-10-22T09:30:00.000Z',
      size: 15,
      grid,
      numbering: {},
      symmetryEnabled: true,
      theme: { entries: SET.map((text) => ({ text })) },
    },
  ]);
  await user.click(screen.getByRole('button', { name: 'Open saved' }));
  const row = (await screen.findByText('Gee')).closest('li');
  await user.click(within(row).getByRole('button', { name: 'Open' }));
  await user.click(screen.getByRole('button', { name: 'Replace' }));
  await settle();
};

const CHANGES = [
  ['a letter typed', async () => {
    fireEvent.click(cell(7, 7));
    press('A');
  }],
  ['a black square added', async () => fireEvent.click(cell(7, 0), { shiftKey: true })],
  ['Undo', async (user) => user.click(screen.getByRole('button', { name: /^undo/i }))],
  ['an entry added to the set', async (user) => addEntries(user, 'VENUS')],
  ['an entry removed from the set', async (user) => {
    const row = [...document.querySelectorAll('.theme-entry')].find((li) => li.textContent.startsWith('ORBIT'));
    await user.click(within(row).getByRole('button', { name: 'Remove' }));
  }],
  ['New grid', newGrid],
  ['another document opened, with the same grid and set', openSameDocument],
];

describe('what puts the light out', () => {
  it('the ×', async () => {
    routePartner();
    const { user } = await placed();
    await findLine();

    await user.click(inLine('Hide the partner slot'));
    expectOut();
    expect(letters()).toBe('STARLIGHT');
    expect(locks()).toBe(9);
  });

  it.each(CHANGES)('%s', async (_name, change) => {
    routePartner();
    const { user } = await placed();
    await findLine();
    expect(lit()).toEqual(FACING);

    await change(user);
    await settle();
    expectOut();
  });

  it('a change while a word is pointed at takes the drawing away with the line', async () => {
    routePartner();
    const { user } = await placed();
    await findLine();
    await user.hover(inLine('MOONBEAMS'));
    expect(drawn().word).toBe(9);

    fireEvent.click(cell(7, 7));
    press('A');
    expectOut();
    expect(drawn()).toEqual(NOTHING_DRAWN);
  });

  it('a square locked by a right-click', async () => {
    routePartner();
    await placed({
      before: () => {
        fireEvent.click(cell(7, 0));
        press('A');
      },
    });
    await findLine();
    expect(lit()).toEqual(FACING);
    expect(locks()).toBe(9);

    fireEvent.contextMenu(cell(7, 0));
    expect(locks()).toBe(10);
    await settle();
    expectOut();
  });

  it('the start of a fill', async () => {
    routePartner();
    const started = deferred();
    const startFill = vi.spyOn(api, 'startFill').mockImplementation(() => started.promise);
    // The Autofill tool is opened first, so that the fill starts with no change of tool in between.
    const { user } = await placed({
      before: (u) => u.click(screen.getByRole('button', { name: /^autofill$/i })),
    });
    await findLine();

    await user.click(screen.getByRole('button', { name: /start autofill/i }));
    await screen.findByText('Editing is paused while autofill runs.');
    expect(startFill).toHaveBeenCalledTimes(1);
    await waitFor(expectOut);
  });
});

describe('where the keyboard focus goes', () => {
  const shown = async () => {
    routePartner();
    const { user } = await placed();
    await findLine();
    return user;
  };
  const field = () => screen.getByRole('textbox', { name: 'Add entries' });

  it.each([
    ['Enter', '{Enter}'],
    ['Space', ' '],
  ])('to the grid when × is pressed with %s', async (_name, key) => {
    const user = await shown();
    act(() => inLine('Hide the partner slot').focus());

    await user.keyboard(key);
    expectOut();
    expect(document.activeElement).toBe(focusEl());
  });

  it('to the grid when a change of the grid takes away the word button that has it', async () => {
    const user = await shown();
    act(() => inLine('MOONBEAMS').focus());
    expect(document.activeElement).toBe(inLine('MOONBEAMS'));

    await user.keyboard('{Meta>}z{/Meta}');
    expect(letters()).toBe('');
    expectOut();
    expect(document.activeElement).toBe(focusEl());
  });

  it('nowhere when × is clicked with the mouse: a field outside the grid keeps it', async () => {
    const user = await shown();
    await user.click(field());
    expect(document.activeElement).toBe(field());

    await user.click(inLine('Hide the partner slot'));
    expectOut();
    expect(document.activeElement).toBe(field());
  });

  it('to the grid when a click has placed a partner', async () => {
    const user = await shown();
    await user.click(field());
    expect(document.activeElement).toBe(field());

    await user.click(inLine('MOONBEAMS'));
    await waitFor(() => expect(locks()).toBe(18));
    await waitFor(() => expect(document.activeElement).toBe(focusEl()));
  });
});

describe('for a screen reader', () => {
  it('the line comes and goes inside a polite live region that is there, empty, before any word goes in', async () => {
    routePartner();
    let before;
    const { user } = await placed({
      before: () => {
        const regions = [...document.querySelectorAll('[aria-live="polite"]')];
        before = new Map(regions.map((el) => [el, el.textContent]));
      },
    });
    await findLine();

    const region = line().closest('[aria-live="polite"]');
    expect(region).not.toBeNull();
    expect(before.get(region)).toBe('');
    expect(region).toHaveTextContent('Faces STARLIGHT:');
    expect(region).toHaveTextContent('MOONBEAMS');

    await user.click(inLine('Hide the partner slot'));
    expectOut();
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toBe('');
  });
});

describe('an answer that comes late', () => {
  const held = async () => {
    const answer = deferred();
    const partner = routePartner(() => answer.promise);
    const { user } = await placed();
    await waitFor(() => expect(partner).toHaveLength(1));
    const land = async () => {
      await act(async () => answer.resolve(ANSWERS['3,0,across']));
      await settle();
    };
    return { user, land };
  };

  it('lights the slot when nothing changed meanwhile', async () => {
    const { land } = await held();
    expectOut();
    await land();
    expect(lit()).toEqual(FACING);
    expect(line()).not.toBeNull();
  });

  it.each(CHANGES)('is dropped after %s', async (_name, change) => {
    const { user, land } = await held();
    await change(user);
    await land();
    expectOut();
  });
});

describe('a theme report that comes late', () => {
  /**
   * The page with `words` in the panel, and every report asked from now on held back: `held[i]()` lets
   * the i-th one go. The panel and a mark send the same body, so they are told apart by when they ask:
   * the panel 400 ms after the last change of the entries, so its own request is answered first.
   */
  const reportsHeld = async (words = SET) => {
    let holding = false;
    const held = [];
    const asked = routeReport((body) => {
      if (!holding) return reportFor(body);
      const answer = deferred();
      held.push(async () => {
        await act(async () => answer.resolve(reportFor(body)));
        await settle();
      });
      return answer.promise;
    });
    const user = await boot();
    await openTheme(user, words);
    await waitFor(() => expect(asked).toHaveLength(1), { timeout: 2000 });
    await settle(600);
    holding = true;
    return { user, held };
  };
  /** Marks the word at the cursor; `count` reports are then held, and the panel adds none of its own. */
  const mark = async (held, count) => {
    markKey();
    await waitFor(() => expect(held).toHaveLength(count));
    await settle(600);
    expect(held).toHaveLength(count);
  };
  const typeElsewhere = () => {
    fireEvent.click(cell(7, 7));
    press('A');
  };
  /** STARLIGHT and COMET typed, with their black squares, before either is marked; STARLIGHT then marked first. */
  const markBoth = async (held) => {
    typeStarlight();
    fireEvent.click(cell(12, 5), { shiftKey: true });
    fireEvent.click(cell(12, 0));
    for (const key of 'COMET') press(key);
    fireEvent.click(cell(3, 1));
    await mark(held, 1);
    fireEvent.click(cell(12, 1));
    await mark(held, 2);
    expect(locks()).toBe(14);
  };
  const aboutComet = [expect.objectContaining({ row: 12, col: 0, direction: 'across' })];
  const setTexts = () => [...document.querySelectorAll('.theme-entry-text')].map((el) => el.textContent);

  it('a letter typed elsewhere while it is out: no partner is asked for or lit, and the word stays marked', async () => {
    const partner = routePartner();
    const { held } = await reportsHeld();
    typeStarlight();
    await mark(held, 1);
    expect(partner).toEqual([]);
    typeElsewhere();

    await held[0]();
    expect(partner).toEqual([]);
    expectOut();
    expect(letters()).toBe('STARLIGHTA');
    expect(locks()).toBe(9);
  });

  it('two words marked, the second one’s report first: the line is the second one’s, and the first is not asked about', async () => {
    const partner = routePartner();
    const { held } = await reportsHeld();
    await markBoth(held);
    expect(partner).toEqual([]);

    await held[1]();
    await findLine();
    expect(line()?.textContent).toMatch(/^Faces COMET:/);
    await held[0]();
    expect(line()?.textContent).toMatch(/^Faces COMET:/);
    expect(partner).toEqual(aboutComet);
  });

  it('two words marked, the reports in the order asked: the first one’s brings nothing, the line is the second one’s', async () => {
    const partner = routePartner();
    const { held } = await reportsHeld();
    await markBoth(held);

    await held[0]();
    expect(partner).toEqual([]);
    expectOut();
    await held[1]();
    await findLine();
    expect(line()?.textContent).toMatch(/^Faces COMET:/);
    expect(partner).toEqual(aboutComet);
  });

  it('a word new to the set joins it, and stays marked, though a letter was typed while the report was out', async () => {
    routePartner();
    const { held } = await reportsHeld(['ORBIT']);
    typeStarlight();
    await mark(held, 1);
    typeElsewhere();
    expect(setTexts()).toEqual(['ORBIT']);

    await held[0]();
    await waitFor(() => expect(setTexts()).toEqual(['ORBIT', 'STARLIGHT']));
    expect(locks()).toBe(9);
  });
});

describe('nothing to offer', () => {
  it.each([
    ['no entry fits', lists('STARLIGHT', { row: 11, col: 6, direction: 'across', length: 9 })],
    ['the facing place is the word’s own', lists('STARLIGHT', null)],
    ['the route refuses', HttpResponse.json({ error: { code: 'NO_WORD', message: 'No whole word there' } }, { status: 400 })],
    ['the route times out', HttpResponse.json({ error: { code: 'TIMEOUT', message: 'Timed out' } }, { status: 504 })],
    ['the server cannot be reached', HttpResponse.error()],
  ])('%s: the word is in, and nothing is shown or said', async (_name, answer) => {
    const partner = routePartner(() => answer);
    await placed();
    await waitFor(() => expect(partner).toHaveLength(1));
    await settle();

    expectOut();
    expect(letters()).toBe('STARLIGHT');
    expect(locks()).toBe(9);
    expect(said()).toEqual([APPLIED]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('alert')).toEqual([]);
  });
});
