/**
 * The current step and the next one under the grid, in the real App
 * (docs/superpowers/plans/2026-12-26-procedure-visible.md, items 9 and 10 and "The names the tests use").
 * Real hooks and storage; the backend is msw's, its answers written by hand.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { entryOf, saveGrid } from './appClues';
import { fileOf, importFile } from './appCluesImport';
import { mockVerdictApi } from './verdictsApi';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const UNDER_LOAD = { timeout: 5000 };

const SQUARES = {
  step: 'squares',
  text: 'Next: black squares. 12 in, 38 is the usual maximum.',
  note: 'black-squares',
  steps: {
    current: { step: 'squares', title: 'Place the black squares', progress: '12 in, 38 is the usual maximum' },
    following: { step: 'fill', title: 'Fill the grid' },
    pool: null,
  },
};
const SQUARES_ROWS = [
  ['Current step', 'Place the black squares. 12 in, 38 is the usual maximum.'],
  ['Now', 'Black squares. 12 in, 38 is the usual maximum.'],
  ['Next step', 'Fill the grid'],
];
const FILL = {
  step: 'fill',
  text: 'Next: fill. The tightest entry is 56 Down, 1 word left.',
  note: 'fill-order',
  steps: {
    current: { step: 'fill', title: 'Fill the grid', progress: '17 squares left' },
    following: { step: 'review', title: 'Review the full grid' },
    pool: { on_grid: 0, total: 5 },
  },
};
const FILL_ROWS = [
  ['Current step', 'Fill the grid. 17 squares left. Pool: 0 of 5 on the grid.'],
  ['Now', 'Fill. The tightest entry is 56 Down, 1 word left.'],
  ['Next step', 'Review the full grid'],
];

const squares = (container) => container.querySelectorAll('rect[fill="transparent"]');
const rail = (name) => within(screen.getByRole('navigation')).getByRole('button', { name });
const block = () => screen.queryByRole('group', { name: 'Where you are' });
const theBlock = () => screen.getByRole('group', { name: 'Where you are' });
const clean = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const rows = () =>
  Array.from(theBlock().querySelectorAll('dt')).map((term) => [clean(term), clean(term.nextElementSibling)]);
const shows = (expected) => waitFor(() => expect(rows()).toEqual(expected), UNDER_LOAD);
const busy = () => theBlock().getAttribute('aria-busy') === 'true';
const comesBefore = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const settle = (ms = 1200) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const deferred = () => {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

let store;
let asked; // the bodies of the next-step requests
let askedAt; // when each arrived
let reply; // what the next next-step request is answered with

const answerWith = (line) => {
  reply = () => HttpResponse.json(line);
};
/** The next request gets `line` once `release` is called. */
const holdBack = (line) => {
  const gate = deferred();
  reply = () => gate.promise.then(() => HttpResponse.json(line));
  return { release: () => act(async () => gate.resolve()) };
};
const lastAsked = () => asked[asked.length - 1];
const askedAgain = (before) => waitFor(() => expect(asked.length).toBeGreaterThan(before), UNDER_LOAD);

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  global.localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive', category: 'core' },
      { key: 'themed/foreign_words', name: 'Foreign Words', category: 'themed' },
    ],
    categories: {},
    tags: {},
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  toast.error.mockClear();
  asked = [];
  askedAt = [];
  answerWith(SQUARES);
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/next-step', async ({ request }) => {
      const answer = reply;
      const at = Date.now();
      asked.push(await request.json());
      askedAt.push(at);
      return answer();
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start() {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  const { container } = view;
  await waitFor(() => expect(squares(container)).toHaveLength(225), UNDER_LOAD);
  const type = async (at, text) => {
    await user.click(squares(container)[at]);
    await user.keyboard(text);
  };
  // The centre square is its own mirror.
  const blacken = () => fireEvent.click(squares(container)[112], { shiftKey: true });
  return { ...view, user, type, blacken };
}

/** The App with the block of SQUARES in and nothing left to be asked. */
async function started() {
  const app = await start();
  await shows(SQUARES_ROWS);
  await settle();
  return app;
}

async function addToSet(user, ...texts) {
  await user.click(rail('Theme'));
  for (const text of texts) {
    await user.type(screen.getByLabelText('Add entries'), text);
    await user.click(screen.getByRole('button', { name: 'Add' }));
  }
}
const row = (text) =>
  Array.from(document.querySelectorAll('.theme-entry')).find(
    (r) => r.querySelector('.theme-entry-text').textContent === text
  );
const must = (text) => within(row(text)).getByRole('button', { name: 'Must go in' });
const tickMinimum = async (user) =>
  user.click(await screen.findByRole('checkbox', { name: 'Count only words of 30 or more' }, UNDER_LOAD));

const chooseShort = (user) =>
  user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');

const underTheGrid = async (container) => {
  const line = await waitFor(() => {
    const found = container.querySelector('p.xw-fill-check');
    expect(found).not.toBeNull();
    return found;
  }, UNDER_LOAD);
  expect(comesBefore(squares(container)[224], theBlock())).toBe(true);
  expect(comesBefore(theBlock(), line)).toBe(true);
};

describe('the block under the grid', () => {
  it("stands under the grid and above the fill check's line, with the Assistant panel closed", async () => {
    const { container } = await start();
    await shows(SQUARES_ROWS);
    expect(screen.queryByRole('heading', { name: 'Assistant' })).toBeNull();
    await underTheGrid(container);
  });

  it.each(['Theme', 'Autofill', 'Lists'])('stays, and follows a change, with %s open', async (tool) => {
    const { container, user, type } = await started();
    await user.click(rail(tool));
    expect(rows()).toEqual(SQUARES_ROWS);
    answerWith(FILL);
    await type(0, 'C');
    await shows(FILL_ROWS);
    await underTheGrid(container);
  });

  it('is asked for with the grid, its size and the ticked lists', async () => {
    const { type, blacken } = await started();
    answerWith(FILL);
    await type(0, 'C');
    blacken();
    await shows(FILL_ROWS);
    await settle();
    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    grid[0][0] = 'C';
    grid[7][7] = '#';
    const { theme: _theme, ...body } = lastAsked();
    expect(body).toEqual({ grid, size: 15, wordlists: ['comprehensive'] });
  });

  it.each([
    ['a black square', ({ blacken }) => blacken(), () => expect(lastAsked().grid[7][7]).toBe('#')],
    ['the minimum score', ({ user }) => tickMinimum(user), () => expect(lastAsked().min_score).toBe(30)],
    [
      'the ticked lists',
      async ({ user }) => {
        await user.click(rail('Lists'));
        await user.click(await screen.findByRole('checkbox', { name: 'Foreign Words' }, UNDER_LOAD));
      },
      () => expect(lastAsked().wordlists).toEqual(['comprehensive', 'themed/foreign_words']),
    ],
    [
      'the set',
      ({ user }) => addToSet(user, 'Moon River'),
      () => expect(lastAsked().theme.entries).toEqual([{ text: 'Moon River' }]),
    ],
    [
      'the short entries let in at any score',
      ({ user }) => chooseShort(user),
      () => expect(lastAsked()).toMatchObject({ min_score: 30, any_score_up_to: 4 }),
      // The cut-off shows only under a minimum score; that change is asked for and done with first.
      async ({ user }) => {
        const before = asked.length;
        await tickMinimum(user);
        await askedAgain(before);
        await settle();
      },
    ],
  ])('is asked for again after a change of %s', async (_what, change, sent, first) => {
    const app = await started();
    await first?.(app);
    answerWith(FILL);
    await change(app);
    await shows(FILL_ROWS);
    sent();
  });

  it('is asked for again after a change of My verdicts, the grid being the same', async () => {
    const verdicts = mockVerdictApi([{ word: 'ARONI', score: 0 }]);
    try {
      const { user } = await started();
      const { grid } = lastAsked();
      const before = asked.length;
      answerWith(FILL);
      await user.click(rail('Lists'));
      await user.click(await screen.findByRole('button', { name: 'Remove ARONI' }, UNDER_LOAD));
      await shows(FILL_ROWS);
      await settle();
      expect(asked).toHaveLength(before + 1);
      expect(lastAsked().grid).toEqual(grid);
    } finally {
      verdicts.restore();
    }
  });

  it('is asked for half a second after the last change, not at every keystroke', async () => {
    const { user, type } = await started();
    const before = asked.length;
    answerWith(FILL);
    await type(0, 'C');
    await settle(150);
    await user.keyboard('A');
    await settle(150);
    const last = Date.now();
    await user.keyboard('T');
    await shows(FILL_ROWS);
    await settle();
    expect(asked).toHaveLength(before + 1);
    expect(lastAsked().grid[0].slice(0, 3)).toEqual(['C', 'A', 'T']);
    expect(askedAt[before] - last).toBeGreaterThanOrEqual(420);
  });

  it('is dimmed while it is asked for again, then shows the new answer', async () => {
    const { type } = await started();
    expect(busy()).toBe(false);
    const before = asked.length;
    const second = holdBack(FILL);
    await type(0, 'C');
    await askedAgain(before);
    await waitFor(() => expect(busy()).toBe(true), UNDER_LOAD);
    expect(rows()).toEqual(SQUARES_ROWS);
    await second.release();
    await shows(FILL_ROWS);
    expect(busy()).toBe(false);
  });

  it('does not take the answer to an older question that arrives last', async () => {
    const { type } = await started();
    const older = holdBack(SQUARES);
    let before = asked.length;
    await type(0, 'C');
    await askedAgain(before);
    before = asked.length;
    const newer = holdBack(FILL);
    await type(1, 'A');
    await askedAgain(before);
    await newer.release();
    await shows(FILL_ROWS);
    await older.release();
    await settle(300);
    expect(rows()).toEqual(FILL_ROWS);
    expect(busy()).toBe(false);
  });

  const error = (status, code) => () =>
    HttpResponse.json({ error: { code, message: 'boom from the server' } }, { status });
  const FAILURES = [
    ['a refusal', error(400, 'INVALID_REQUEST')],
    ['a failure', error(500, 'INTERNAL_ERROR')],
    ['a server that cannot be reached', () => HttpResponse.error()],
  ];
  const noError = () => {
    expect(screen.queryAllByRole('alert')).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(Array.from(document.querySelectorAll('.xw-toast-msg')).map((el) => el.textContent)).toEqual([]);
    expect(screen.queryByText(/boom from the server|could not be reached|network|request failed/i)).toBeNull();
  };

  it.each(FAILURES)('is not there, and no error either, after %s', async (_what, failing) => {
    reply = failing;
    await start();
    await askedAgain(0);
    await settle(300);
    expect(block()).toBeNull();
    noError();
  });

  it.each(FAILURES)('goes after %s on an edit, and is back after the next good answer', async (_what, failing) => {
    const { type } = await started();
    reply = failing;
    await type(0, 'C');
    await waitFor(() => expect(block()).toBeNull(), UNDER_LOAD);
    noError();
    answerWith(FILL);
    await type(1, 'A');
    await shows(FILL_ROWS);
  });
});

describe('the block and another document', () => {
  const lettersOf = (container) =>
    Array.from(container.querySelectorAll('.xw-cell-letter')).map((el) => el.textContent);
  const newGrid = async (user, size) => user.click(screen.getByRole('button', { name: size }));
  const replace = async (user) => user.click(screen.getByRole('button', { name: 'Replace' }));
  const hasSquares = (container, count) =>
    waitFor(() => expect(squares(container)).toHaveLength(count), UNDER_LOAD);
  /** A letter in, so that the document to be replaced differs from the one that replaces it. */
  const written = async () => {
    const app = await started();
    const before = asked.length;
    await app.type(0, 'C');
    await askedAgain(before);
    await settle();
    expect(rows()).toEqual(SQUARES_ROWS);
    return app;
  };

  it.each([
    [
      'New at another size',
      async ({ user, container }) => {
        await newGrid(user, '11×11');
        await replace(user);
        await hasSquares(container, 121);
      },
    ],
    [
      'New at the same size',
      async ({ user, container }) => {
        await newGrid(user, '15×15');
        await replace(user);
        await waitFor(() => expect(lettersOf(container)).toEqual([]), UNDER_LOAD);
      },
    ],
    [
      'opening a saved grid',
      async ({ user, container }) => {
        const kept = JSON.parse(store.get(SAVE_KEY) ?? '[]');
        store.set(SAVE_KEY, JSON.stringify([...kept, entryOf('Z', 'Zed', 15, { '2,2': { letter: 'Z' } })]));
        await user.click(screen.getByRole('button', { name: 'Open saved' }));
        const entry = (await screen.findByText('Zed', {}, UNDER_LOAD)).closest('li');
        await user.click(within(entry).getByRole('button', { name: 'Open' }));
        await replace(user);
        await waitFor(() => expect(lettersOf(container)).toEqual(['Z']), UNDER_LOAD);
      },
    ],
    [
      'an import',
      async ({ user, container }) => {
        await importFile(user, fileOf(5, { cells: { '0,0': 'Q' } }), { ask: true });
        await replace(user);
        await hasSquares(container, 25);
      },
    ],
  ])('takes the block of the previous one away at once after %s', async (_what, another) => {
    const app = await written();
    const next = holdBack(FILL);
    const before = asked.length;
    await another(app);
    expect(block()).toBeNull();
    await askedAgain(before);
    await settle(300);
    expect(block()).toBeNull();
    await next.release();
    await shows(FILL_ROWS);
    expect(busy()).toBe(false);
  });

  it('does so after New over a blank grid too, and shows the block of the new one', async () => {
    const { user } = await started();
    const next = holdBack(FILL);
    const before = asked.length;
    await newGrid(user, '15×15');
    expect(block()).toBeNull();
    await askedAgain(before);
    expect(block()).toBeNull();
    await next.release();
    await shows(FILL_ROWS);
  });
});

describe('the block and the Assistant panel', () => {
  const panelLines = () => screen.queryAllByText(/^Next: /).map((el) => el.textContent);

  it('leaves the Next: line of the open panel where it was', async () => {
    const { user } = await start();
    await user.click(rail('Assistant'));
    await screen.findByRole('heading', { name: 'Assistant' }, UNDER_LOAD);
    await shows(SQUARES_ROWS);
    await waitFor(() => expect(panelLines()).toEqual([SQUARES.text]), UNDER_LOAD);
  });

  it('asks for itself: with the panel open the route is called twice after a change', async () => {
    const { user, type } = await started();
    await user.click(rail('Assistant'));
    await waitFor(() => expect(panelLines()).toEqual([SQUARES.text]), UNDER_LOAD);
    await settle();
    const before = asked.length;
    answerWith(FILL);
    await type(0, 'C');
    await shows(FILL_ROWS);
    await waitFor(() => expect(panelLines()).toEqual([FILL.text]), UNDER_LOAD);
    await settle();
    expect(asked).toHaveLength(before + 2);
  });
});

describe('the block and a fill', () => {
  it('asks nothing while editing is paused, and is dimmed', async () => {
    let progress = null;
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
    vi.spyOn(api, 'openProgress').mockImplementation((_id, handlers) => {
      progress = handlers;
      return { close() {} };
    });
    const { container, user } = await started();
    const before = asked.length;
    await user.click(rail('Autofill'));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }, UNDER_LOAD));
    await waitFor(() => expect(progress).not.toBeNull(), UNDER_LOAD);
    await waitFor(() => expect(busy()).toBe(true), UNDER_LOAD);

    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    grid[0][0] = 'B';
    act(() => progress.onEvent({ status: 'running', progress: 10, data: { grid } }));
    expect(container.querySelector('.xw-cell-letter')).toHaveTextContent('B');
    await settle();
    expect(asked).toHaveLength(before);
    expect(rows()).toEqual(SQUARES_ROWS);
    expect(busy()).toBe(true);
  });
});

describe('Must go in', () => {
  it('goes to the route as `must: true` in the next request, and pressed again as no key', async () => {
    const { user } = await started();
    await addToSet(user, 'Moon River', 'Night Owl');
    await settle();
    expect(lastAsked().theme.entries).toStrictEqual([{ text: 'Moon River' }, { text: 'Night Owl' }]);

    let before = asked.length;
    await user.click(must('Night Owl'));
    expect(must('Night Owl')).toHaveAttribute('aria-pressed', 'true');
    await askedAgain(before);
    await settle();
    expect(lastAsked().theme.entries).toStrictEqual([{ text: 'Moon River' }, { text: 'Night Owl', must: true }]);

    before = asked.length;
    await user.click(must('Night Owl'));
    await askedAgain(before);
    await settle();
    expect(lastAsked().theme.entries).toStrictEqual([{ text: 'Moon River' }, { text: 'Night Owl' }]);
  });

  it('survives a save: the saved entry holds it, and the reopened document shows it pressed', async () => {
    const first = await start();
    await addToSet(first.user, 'Moon River');
    await first.user.click(must('Moon River'));
    await saveGrid(first.user);
    await screen.findByText(/^saved locally/);
    const stored = JSON.parse(store.get(SAVE_KEY));
    expect(stored).toHaveLength(1);
    expect(stored[0].theme).toStrictEqual({ entries: [{ text: 'Moon River', must: true }] });

    first.unmount();
    const second = await start();
    await screen.findByText(/^Restored "/, {}, UNDER_LOAD);
    await second.user.click(rail('Theme'));
    await waitFor(() => expect(must('Moon River')).toHaveAttribute('aria-pressed', 'true'), UNDER_LOAD);
  });
});
