/**
 * The wait and the drawn squares in the real App (plan of 2026-12-22, five pieces, section B): the thinking as it
 * streams, with a search under it, and the proposed black squares on the grid. The backend is msw's.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const HEADING = 'Thinking, not checked:';
const LINE = 'What it considered';
const SEARCHING = 'Searching, up to a minute…';
const WHOLE = 'Working on the answer. It will arrive in one piece.';

const think = (words) => ({ type: 'thinking', text: words });
const DONE = { type: 'done', stop: 'end', conversation: [] };

/** The events of the one answer; a promise among them holds the stream where it stands. */
let events;
// Node passes an abort on through a WeakRef, so a request nothing holds may never hear of Stop.
let held;

function answerStream(request) {
  held = request;
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      // A mocked body outlives its request; a real one fails with it.
      request.signal.addEventListener('abort', () => controller.error(request.signal.reason));
      for (const event of events) {
        if (event instanceof Promise) await event;
        else controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }
      controller.close();
    },
  });
}

const gate = () => {
  let open;
  const passed = new Promise((resolve) => {
    open = resolve;
  });
  return { passed, open: () => act(async () => open()) };
};

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' }],
    categories: {},
    tags: {},
  });
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', ({ request }) =>
      new HttpResponse(answerStream(request), { headers: { 'Content-Type': 'text/event-stream' } })
    )
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const squaresOf = (container) => container.querySelectorAll('rect[fill="transparent"]');

/** The black squares as drawn, by "row,col" from 0: "#" black, "+#" shown as to be black. */
function drawn(container) {
  const found = {};
  squaresOf(container).forEach((rect, at) => {
    const square = rect.parentElement;
    const black = square.querySelector('rect[fill="var(--ink)"]') ? '#' : '';
    const toBeBlack = square.querySelector('[data-placement="black"]') ? '+#' : '';
    if (black || toBeBlack) found[`${Math.floor(at / 15)},${at % 15}`] = `${black}${toBeBlack}`;
  });
  return found;
}

async function opened() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(squaresOf(container)).toHaveLength(225), UNDER_LOAD);
  return { user, container };
}

async function ask(user) {
  await user.click(button('Theme'));
  await user.click(button('Assistant'));
  await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'What next?{Enter}');
}

const unseen = (words) => screen.queryAllByText(words).forEach((found) => expect(found).not.toBeVisible());

describe('the wait in the app', () => {
  const SEARCHED = {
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
      ways_out: null,
    },
  };

  it('shows the thinking as it comes, the search under it, and keeps every stretch under one line', async () => {
    const [searching, result, again, reply] = [gate(), gate(), gate(), gate()];
    events = [
      think('A first '),
      think('thought.'),
      searching.passed,
      { type: 'searching' },
      result.passed,
      SEARCHED,
      again.passed,
      think('A second thought.'),
      reply.passed,
      { type: 'text', text: 'The answer.' },
      DONE,
    ];
    const { user } = await opened();
    await ask(user);
    expect(await screen.findByText('A first thought.', {}, UNDER_LOAD)).toBeVisible();
    expect(screen.getByText(HEADING)).toBeVisible();
    expect(screen.queryByText('Thinking…')).toBeNull();

    await searching.open();
    const line = await screen.findByText(SEARCHING, {}, UNDER_LOAD);
    const stretch = screen.getByText('A first thought.');
    expect(stretch).toBeVisible();
    expect(stretch.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await result.open();
    await screen.findByText(SEARCHED.summary, {}, UNDER_LOAD);
    unseen('A first thought.');
    expect(screen.queryByText(SEARCHING)).toBeNull();
    expect(screen.getByText(WHOLE)).toBeInTheDocument();

    await again.open();
    expect(await screen.findByText('A second thought.', {}, UNDER_LOAD)).toBeVisible();
    expect(screen.queryByText(WHOLE)).toBeNull();
    unseen('A first thought.');

    await reply.open();
    await screen.findByText('The answer.', {}, UNDER_LOAD);
    unseen('A second thought.');
    await user.click(await screen.findByText(LINE, {}, UNDER_LOAD));
    expect(screen.getByText('A first thought.')).toBeVisible();
    expect(screen.getByText('A second thought.')).toBeVisible();
  });

  it('Stop before any text folds the thinking, and it can still be opened', async () => {
    events = [think('A first thought.'), new Promise(() => {})];
    const { user } = await opened();
    await ask(user);
    expect(await screen.findByText('A first thought.', {}, UNDER_LOAD)).toBeVisible();

    await user.click(button('Stop'));
    await screen.findByText(/You stopped this answer/, {}, UNDER_LOAD);
    expect(held.signal.aborted).toBe(true);
    unseen('A first thought.');
    await user.click(screen.getByText(LINE));
    expect(screen.getByText('A first thought.')).toBeVisible();
  });
});

describe('the proposed black squares in the app', () => {
  const rows = () => {
    const lines = Array.from({ length: 15 }, () => '.'.repeat(15));
    lines[0] = '.....#.........';
    lines[14] = '.........#.....';
    return lines;
  };
  const MOVE = {
    type: 'tool',
    name: 'grid_report',
    summary: 'Tried moving 2 black squares',
    failed: false,
    result: {
      success: true,
      rows: rows(),
      counts: { words: 0, black_squares: 2, three_letter_words: 0 },
      removed: [{ row: 1, col: 4 }, { row: 15, col: 12 }],
      added: [{ row: 1, col: 6 }, { row: 15, col: 10 }],
      refused: [],
      refuted: false,
      dead_entry: null,
      short: [],
      connected: true,
    },
  };
  const NOW = { '0,3': '#', '14,11': '#' };
  const PROPOSED = { '0,5': '+#', '14,9': '+#' };

  it('are drawn on the grid by pointer and by Tab, and only the click writes them', async () => {
    events = [MOVE, { type: 'text', text: 'Move them.' }, DONE];
    const { user, container } = await opened();
    await user.click(squaresOf(container)[3]);
    await user.keyboard(' ');
    expect(drawn(container)).toEqual(NOW);
    await ask(user);
    const change = await screen.findByRole('button', { name: 'Make these changes' }, UNDER_LOAD);
    const proposal = document.querySelector('.assistant-squares');

    await user.hover(proposal);
    expect(drawn(container)).toEqual(PROPOSED);
    await user.unhover(proposal);
    expect(drawn(container)).toEqual(NOW);

    await user.click(screen.getByRole('textbox', { name: 'Message' }));
    for (let press = 0; press < 30 && document.activeElement !== change; press += 1) await user.tab({ shift: true });
    expect(change).toHaveFocus();
    expect(drawn(container)).toEqual(PROPOSED);
    await user.tab();
    expect(drawn(container)).toEqual(NOW);

    await user.click(change);
    expect(drawn(container)).toEqual({ '0,5': '#', '14,9': '#' });
  });
});
