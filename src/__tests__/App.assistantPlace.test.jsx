/**
 * The assistant's own place in the tool rail (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md,
 * section A, points 1, 8 and 9): its panel over the tool column, what closes it and what `×` shows again, and
 * what goes on while it is closed or covers the Theme panel. Real App; the backend is msw's.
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

// The review list asks a route the shared mocks do not answer; only its place in the rail matters here.
vi.mock('../components/bench/ReviewList', () => ({ default: () => <h3>Review</h3> }));

const UNDER_LOAD = { timeout: 5000 };
const TOOLS = ['Grid', 'Search', 'Autofill', 'Clues', 'Theme', 'Assistant', 'Review', 'Lists', 'Import', 'Export'];

const button = (name) => screen.getByRole('button', { name });
const rail = (name) => within(screen.getByRole('navigation')).getByRole('button', { name });
const marked = () => TOOLS.filter((name) => rail(name).classList.contains('on'));
const heading = (name) => screen.queryByRole('heading', { name });
const messageBox = () => screen.queryByRole('textbox', { name: 'Message' });
const squares = (container) => container.querySelectorAll('rect[fill="transparent"]');
const letters = (container) => Array.from(container.querySelectorAll('.xw-cell-letter')).map((el) => el.textContent);

/** The `×` of the assistant's panel: a covered Theme panel has one of its own. */
function assistantClose() {
  let panel = screen.getByRole('heading', { name: 'Assistant' });
  while (!within(panel).queryByRole('button', { name: '×' })) panel = panel.parentElement;
  return within(panel).getByRole('button', { name: '×' });
}

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const stream = (events) =>
  new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  });

let turns;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  // The Lists panel reads `categories`, which the shared mock of the lists leaves out.
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive', category: 'core' },
      { key: 'themed/foreign_words', name: 'Foreign Words', category: 'themed' },
    ],
    categories: {},
    tags: {},
  });
  turns = 0;
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      turns += 1;
      return stream([
        { type: 'text', text: `Answer ${turns}` },
        { type: 'done', stop: 'end', conversation: [] },
      ]);
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(squares(container)).toHaveLength(225), UNDER_LOAD);
  return { user, container };
}

async function openAssistant(user) {
  await user.click(rail('Assistant'));
  await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD);
}

describe('the assistant in the rail', () => {
  it('stands between Theme and Review', async () => {
    await start();
    const names = within(screen.getByRole('navigation'))
      .getAllByRole('button')
      .map((each) => each.textContent);
    const theme = names.indexOf('Theme');
    expect(names.slice(theme, theme + 3)).toEqual(['Theme', 'Assistant', 'Review']);
  });

  it('opens a panel headed Assistant with a ×, and the rail marks it and no other tool', async () => {
    const { user } = await start();
    expect(marked()).toEqual(['Grid']);
    await openAssistant(user);
    expect(heading('Assistant')).toBeInTheDocument();
    expect(assistantClose()).toBeInTheDocument();
    expect(marked()).toEqual(['Assistant']);
  });

  it('is not a view of the Theme panel: that one shows the set, with no Set and Assistant buttons', async () => {
    const { user } = await start();
    await user.click(rail('Theme'));
    expect(screen.getByLabelText('Add entries')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Set' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'Assistant' })).toEqual([rail('Assistant')]);
  });

  it.each(TOOLS.filter((name) => name !== 'Assistant'))('is closed by %s, which the rail then marks', async (tool) => {
    const { user } = await start();
    await openAssistant(user);
    await user.click(rail(tool));
    expect(heading('Assistant')).toBeNull();
    expect(messageBox()).toBeNull();
    expect(marked()).toEqual([tool]);
  });

  it('closes with the Theme panel under it when another tool is picked', async () => {
    const { user } = await start();
    await user.click(rail('Theme'));
    await openAssistant(user);
    await user.click(rail('Grid'));
    expect(heading('Assistant')).toBeNull();
    expect(heading('Theme')).toBeNull();
    expect(marked()).toEqual(['Grid']);
  });

  it.each(['Symmetry', 'Fill check'])('stays open when the %s switch of the rail is clicked', async (name) => {
    const { user } = await start();
    await openAssistant(user);
    await user.click(rail(name));
    expect(heading('Assistant')).toBeInTheDocument();
    expect(marked()).toEqual(['Assistant']);
  });
});

describe('the × of the assistant', () => {
  it('shows the Theme panel it was opened from, with what was typed there', async () => {
    const { user } = await start();
    await user.click(rail('Theme'));
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await openAssistant(user);
    await user.click(assistantClose());
    expect(heading('Assistant')).toBeNull();
    expect(screen.getByLabelText('Add entries')).toBeVisible();
    expect(screen.getByLabelText('Add entries')).toHaveValue('Moon River');
    expect(marked()).toEqual(['Theme']);
  });

  it.each([
    ['Grid', 'Grid'],
    ['Search', 'Pattern Search'],
    ['Lists', 'Word List Management'],
    ['Import', 'Import Grid'],
    ['Export', 'Export Grid'],
  ])('shows %s again when it was opened from there', async (tool, title) => {
    const { user } = await start();
    await user.click(rail(tool));
    await openAssistant(user);
    await user.click(assistantClose());
    expect(heading('Assistant')).toBeNull();
    expect(heading('Theme')).toBeNull();
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(marked()).toEqual([tool]);
  });
});

describe('what outlives a closed assistant', () => {
  it.each([
    ['its ×', (user) => user.click(assistantClose())],
    ['a stay at another tool', (user) => user.click(rail('Lists'))],
  ])('the answer still running and the text typed, after %s', async (_how, leave) => {
    const rest = deferred();
    server.use(
      http.post('*/api/assistant/turns', () => {
        turns += 1;
        const send = (controller, event) =>
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        const body = new ReadableStream({
          async start(controller) {
            send(controller, { type: 'text', text: 'Half' });
            await rest.promise;
            send(controller, { type: 'text', text: ' and the rest' });
            send(controller, { type: 'done', stop: 'end', conversation: [] });
            controller.close();
          },
        });
        return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
      })
    );
    const { user } = await start();
    await openAssistant(user);
    await user.type(messageBox(), 'What pairs?{Enter}');
    await screen.findByText('Half', {}, UNDER_LOAD);
    await user.type(messageBox(), 'And the centre');

    await leave(user);
    expect(messageBox()).toBeNull();
    await act(async () => rest.resolve());

    await openAssistant(user);
    expect(await screen.findByText('Half and the rest', {}, UNDER_LOAD)).toBeInTheDocument();
    expect(messageBox()).toHaveValue('And the centre');
    expect(turns).toBe(1);
  });
});

const placement = (word, row) => ({ word, row, col: 0, direction: 'across', score: 90, reasoning: 'ok' });

/** The set of `words` typed in the Theme panel, their places found, and Apply All pressed. */
async function applyAll(user, words) {
  vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
    suggestions: words.map((word, at) => ({ word, length: word.length, suggestions: [placement(word, at * 2)] })),
  });
  await user.click(rail('Theme'));
  await user.type(screen.getByLabelText('Add entries'), words.join('{Enter}'));
  await user.click(button('Add'));
  await waitFor(() => expect(button('Find placements')).toBeEnabled(), UNDER_LOAD);
  await user.click(button('Find placements'));
  await user.click(await screen.findByRole('button', { name: /apply all best placements/i }, UNDER_LOAD));
}

describe('the assistant over the Theme panel', () => {
  it('shows none of that panel\'s controls, nor lets one be reached, until Theme in the rail', async () => {
    const { user } = await start();
    await user.click(rail('Theme'));
    const field = screen.getByRole('textbox', { name: 'Add entries' });
    await user.type(field, 'Moon River');
    let panel = field;
    while (!within(panel).queryByRole('heading', { name: 'Theme' })) panel = panel.parentElement;
    const buttons = within(panel).getAllByRole('button');
    expect(buttons.map((each) => each.textContent)).toEqual(expect.arrayContaining(['×', 'Add']));
    [field, ...buttons].forEach((each) => expect(each).toBeVisible());
    const controls = Array.from(panel.querySelectorAll('button, input, textarea, select, a[href], [tabindex]'));
    /** What Tab lands on, over more presses than the page has places to stop. */
    const tabbed = async () => {
      const stops = new Set();
      const presses = document.querySelectorAll('button, input, textarea, select, a[href], [tabindex]').length + 2;
      for (let press = 0; press < presses; press += 1) {
        await user.tab();
        stops.add(document.activeElement);
      }
      return stops;
    };
    expect((await tabbed()).has(field)).toBe(true);

    await openAssistant(user);
    expect(messageBox()).toBeVisible();
    expect(panel).toBeInTheDocument();
    const reachable = ['textbox', 'button', 'checkbox', 'radio', 'combobox', 'spinbutton', 'link'].flatMap((role) =>
      screen.queryAllByRole(role)
    );
    controls.forEach((each) => {
      expect(each).not.toBeVisible();
      expect(reachable.includes(each)).toBe(false);
    });
    expect(screen.queryByRole('textbox', { name: 'Add entries' })).toBeNull();
    const stops = await tabbed();
    expect(stops.has(messageBox())).toBe(true);
    expect(controls.filter((each) => stops.has(each))).toHaveLength(0);

    await user.click(rail('Theme'));
    expect(screen.getByRole('textbox', { name: 'Add entries' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Add entries' })).toHaveValue('Moon River');
    const back = screen.getAllByRole('button');
    buttons.forEach((each) => {
      expect(back.includes(each)).toBe(true);
      expect(each).toBeVisible();
    });
    expect(heading('Assistant')).toBeNull();
  });

  it('lets a running Apply All send and write every word', async () => {
    const first = deferred();
    const written = ['X', 'Y', 'Z'];
    let sent = 0;
    const applying = vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async (request) => {
      const at = sent;
      sent += 1;
      if (at === 0) await first.promise;
      const grid = request.grid.map((row) => row.map((cell) => ({ ...cell })));
      grid[at * 2][0] = { ...grid[at * 2][0], letter: written[at], isThemeLocked: true };
      return { grid };
    });
    const { user, container } = await start();
    await applyAll(user, ['ALPHA', 'BETA', 'GAMMA']);
    await waitFor(() => expect(applying).toHaveBeenCalledTimes(1), UNDER_LOAD);

    await openAssistant(user);
    await act(async () => first.resolve());

    await waitFor(() => expect(applying).toHaveBeenCalledTimes(3), UNDER_LOAD);
    await waitFor(() => expect(letters(container)).toEqual(written), UNDER_LOAD);
    expect(heading('Assistant')).toBeInTheDocument();
  });
});

const entry = { index: 0, text: 'Moon Rocks', length: 9, status: 'paired' };
const WRITING = [
  {
    type: 'tool',
    name: 'theme_report',
    summary: 'Checked 1 entry with your set',
    failed: false,
    result: { success: true, entries: [entry], lengths: [{ length: 9, indexes: [0] }] },
  },
  {
    type: 'tool',
    name: 'grid_report',
    summary: 'Tried 2 black squares',
    failed: false,
    result: {
      success: true,
      rows: ['.'],
      counts: { words: 0, black_squares: 2, three_letter_words: 0 },
      added: [
        { row: 1, col: 5 },
        { row: 15, col: 11 },
      ],
      refused: [],
    },
  },
  {
    type: 'tool',
    name: 'search_area',
    summary: 'Searched it: 1 fill found',
    failed: false,
    result: {
      success: true,
      fills: [{ words: [{ number: 1, row: 1, col: 1, direction: 'across', word: 'CAT', score: 60 }] }],
      ended: 'found',
      outcome: '1 fill found',
      counted: 'words of any score',
    },
  },
  { type: 'text', text: 'Any of these.' },
  { type: 'done', stop: 'end', conversation: [] },
];

describe('the buttons of an answer that write', () => {
  const writers = () => ['Add to set', 'Add these squares', 'Apply fill 1'].map(button);

  /** An answer with a button of each kind that writes, all of them on. */
  async function answered() {
    server.use(http.post('*/api/assistant/turns', () => stream(WRITING)));
    const app = await start();
    await openAssistant(app.user);
    await app.user.type(messageBox(), 'Next?{Enter}');
    await screen.findByText('Any of these.', {}, UNDER_LOAD);
    writers().forEach((each) => expect(each).toBeEnabled());
    return app;
  }

  it('are off while Apply All runs, and on again after it', async () => {
    const reply = deferred();
    const applying = vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async (request) => {
      await reply.promise;
      return { grid: request.grid };
    });
    const { user } = await answered();
    await applyAll(user, ['MOONRIVER']);
    await waitFor(() => expect(applying).toHaveBeenCalled(), UNDER_LOAD);

    await openAssistant(user);
    writers().forEach((each) => expect(each).toBeDisabled());

    await act(async () => reply.resolve());
    await waitFor(() => writers().forEach((each) => expect(each).toBeEnabled()), UNDER_LOAD);
  });

  it('are off while a fill runs, and on again after it', async () => {
    const fill = deferred();
    vi.spyOn(api, 'startFill').mockReturnValue(fill.promise);
    const { user } = await answered();
    await user.click(rail('Autofill'));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }, UNDER_LOAD));
    await screen.findByText('Editing is paused while autofill runs.', {}, UNDER_LOAD);

    await openAssistant(user);
    writers().forEach((each) => expect(each).toBeDisabled());

    await act(async () => fill.reject(Object.assign(new Error('the fill ended'), { code: 'X' })));
    await waitFor(() => writers().forEach((each) => expect(each).toBeEnabled()), UNDER_LOAD);
  });
});
