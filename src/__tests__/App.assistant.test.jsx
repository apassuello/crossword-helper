// The assistant in the app: its two view buttons, and a chat that outlives the panel
// (theme-assistant spec, section 5).
import { transferableAbortController } from 'node:util';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './fixtures/apiMocks';
import { api } from '../api/client';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';

const button = (name) => screen.getByRole('button', { name });
// A full run under load once outlasted the default 1 s wait (2026-12-19); 5 s stays well inside the 15 s testTimeout.
const UNDER_LOAD = { timeout: 5000 };
let bodies;
// The requests of turns that a test stops. Node's Request passes its caller's abort on through a WeakRef,
// so a request nothing holds can be collected and the abort never reaches the mocked answer.
let held;

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc');

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  bodies = [];
  held = [];
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', async ({ request }) => {
      bodies.push(await request.json());
      const events = [
        { type: 'text', text: `Answer ${bodies.length}` },
        { type: 'done', stop: 'end', conversation: [{ role: 'user', content: `turn ${bodies.length}` }] },
      ];
      return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openTheme(user) {
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
  await user.click(button('Theme'));
}

describe('the assistant in the theme panel', () => {
  it('opens on Set, and what is typed there survives a look at the assistant', async () => {
    const user = userEvent.setup();
    await openTheme(user);
    expect(button('Set')).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Assistant'));
    expect(button('Assistant')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Add entries')).not.toBeVisible();
    await user.click(button('Set'));
    expect(screen.getByLabelText('Add entries')).toBeVisible();
    expect(screen.getByLabelText('Add entries')).toHaveValue('Moon River');
  });

  it('answers about the set on screen, and the chat outlives the panel', async () => {
    const user = userEvent.setup();
    await openTheme(user);
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({ message: 'What pairs?', size: 15, wordlists: ['comprehensive'] });
    expect(bodies[0].theme.entries).toEqual([{ text: 'Moon River' }]);
    expect(bodies[0].grid).toEqual(Array.from({ length: 15 }, () => Array(15).fill('.')));
    expect(bodies[0]).not.toHaveProperty('clues');
    expect(bodies[0]).not.toHaveProperty('min_score');

    await user.click(button('×'));
    expect(screen.queryByText('Answer 1')).toBeNull();
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    expect(screen.getByText('Answer 1')).toBeInTheDocument();
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'And now?{Enter}');
    expect(await screen.findByText('Answer 2')).toBeInTheDocument();
    expect(bodies[1].conversation).toEqual([{ role: 'user', content: 'turn 1' }]);
  });

  it('sends the locked squares, an empty one too, and the entry that is selected, with the message', async () => {
    // The mock of `/api/number` gives no numbers, and the answer of the server is the one that stays.
    const across = (n) => Object.fromEntries(Array.from({ length: n }, (_, at) => [`(0,${at})`, at + 1]));
    server.use(http.post('*/api/number', async ({ request }) => HttpResponse.json({ grid: (await request.json()).grid, numbering: across(15) })));
    const user = userEvent.setup();
    await openTheme(user);
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'Where?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0]).not.toHaveProperty('locked');
    expect(bodies[0]).not.toHaveProperty('selected');

    // The grid is still on screen: square (0, 2) is selected, down, and (3, 4) is locked while empty.
    await waitFor(() => expect(document.querySelectorAll('.xw-cell-number')).toHaveLength(15), UNDER_LOAD);
    const squares = document.querySelectorAll('rect[fill="transparent"]');
    await user.click(squares[2]);
    await user.click(squares[2]); // a second click on the square turns the entry to down
    fireEvent.contextMenu(squares[3 * 15 + 4]);
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'And now?{Enter}');
    expect(await screen.findByText('Answer 2')).toBeInTheDocument();
    expect(bodies[1].locked).toEqual([[3, 4]]);
    expect(bodies[1].selected).toBe('3 Down');
  });

  it('sends the minimum score of the box under the grid, when it is ticked', async () => {
    const user = userEvent.setup();
    const view = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
    await user.click(await screen.findByRole('checkbox', { name: 'Count only words of 30 or more' }));
    await user.click(button('Theme'));
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0].min_score).toBe(30);
    expect(bodies[0]).not.toHaveProperty('any_score_up_to');
  });

  it('sends the short-entry cut-off beside the minimum score, when the box is ticked and one is chosen', async () => {
    const user = userEvent.setup();
    const view = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
    await user.click(await screen.findByRole('checkbox', { name: 'Count only words of 30 or more' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');
    await user.click(button('Theme'));
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0].min_score).toBe(30);
    expect(bodies[0].any_score_up_to).toBe(4);
  });

  it('searches the shipped list when none is ticked in Autofill, as Verify does', async () => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue({
      wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core', word_count: 10 }],
    });
    const user = userEvent.setup();
    await openTheme(user);
    await user.click(button('×'));
    await user.click(button('Autofill'));
    const box = await screen.findByLabelText(/^Comprehensive/);
    await user.click(box);
    expect(box).not.toBeChecked();
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0].wordlists).toEqual(['comprehensive']);
  });

  it('a proposed entry is added to the set with a click', async () => {
    const entry = (index, text, status) => ({ index, text, length: 9, status });
    const result = {
      success: true,
      entries: [entry(0, 'Moon River', 'paired'), entry(1, 'Moon Rocks', 'paired')],
      lengths: [{ length: 9, indexes: [0, 1] }],
    };
    const events = [
      { type: 'tool', name: 'theme_report', summary: 'Checked 1 entry with your set', result, failed: false },
      { type: 'done', stop: 'end', conversation: [] },
    ];
    server.use(
      http.post('*/api/assistant/turns', () =>
        new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        })
      )
    );
    const user = userEvent.setup();
    await openTheme(user);
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add to set' }));
    expect(await screen.findByText('in your set')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to set' })).toBeNull();
    await user.click(button('Set'));
    expect(screen.getAllByText('Moon Rocks').some((el) => el.closest('.theme-workbench'))).toBe(true);
  });

  it('tried squares go into the grid with a click, and one Undo takes them all out', async () => {
    const added = [{ row: 1, col: 5 }, { row: 15, col: 11 }];
    const result = { success: true, rows: ['.'], counts: { words: 0, black_squares: 2, three_letter_words: 0 }, added, refused: [] };
    const events = [
      { type: 'tool', name: 'grid_report', summary: 'Tried 2 black squares', result, failed: false },
      { type: 'text', text: 'Add these.' },
      { type: 'done', stop: 'end', conversation: [] },
    ];
    server.use(
      http.post('*/api/assistant/turns', async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      })
    );
    const user = userEvent.setup();
    await openTheme(user);
    await user.click(button('Assistant'));
    const message = await screen.findByRole('textbox', { name: 'Message' });
    await user.type(message, 'Next?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add these squares' }));
    expect(await screen.findByText('Added 2 black squares.')).toBeInTheDocument();
    expect(screen.getByText('in your grid')).toBeInTheDocument();
    await user.type(message, 'And now?{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect([bodies[1].grid[0][4], bodies[1].grid[14][10], bodies[1].grid.flat().filter((cell) => cell === '#').length]).toEqual(['#', '#', 2]);

    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(await screen.findAllByRole('button', { name: 'Add these squares' })).toHaveLength(2);
    expect(screen.queryByText('in your grid')).toBeNull();
  });

  it('a tried move goes into the grid with one click, and one Undo takes all of it back', async () => {
    const counts = { words: 0, black_squares: 2, three_letter_words: 0 };
    const rowsWith = (...blacks) =>
      Array.from({ length: 15 }, (_, r) => Array.from({ length: 15 }, (_, c) => (blacks.some(([br, bc]) => br === r && bc === c) ? '#' : '.')).join(''));
    const first = [{ row: 1, col: 5 }, { row: 15, col: 11 }];
    const second = [{ row: 1, col: 6 }, { row: 15, col: 10 }];
    const results = [
      { success: true, rows: rowsWith([0, 4], [14, 10]), counts, removed: [], added: first, refused: [], refuted: false, dead_entry: null },
      { success: true, rows: rowsWith([0, 5], [14, 9]), counts, removed: first, added: second, refused: [], refuted: false, dead_entry: null },
    ];
    server.use(
      http.post('*/api/assistant/turns', async ({ request }) => {
        bodies.push(await request.json());
        const events = [
          { type: 'tool', name: 'grid_report', summary: 'Tried squares', result: results[bodies.length - 1] ?? results[1], failed: false },
          { type: 'text', text: 'These.' },
          { type: 'done', stop: 'end', conversation: [] },
        ];
        return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      })
    );
    const blacks = (body) => body.grid.flatMap((row, r) => row.flatMap((cell, c) => (cell === '#' ? [`${r},${c}`] : [])));
    const user = userEvent.setup();
    await openTheme(user);
    await user.click(button('Assistant'));
    const message = await screen.findByRole('textbox', { name: 'Message' });
    await user.type(message, 'Next?{Enter}');
    expect(await screen.findByText('With these changes: No dead end found.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Add these squares' }));

    await user.type(message, 'Move them?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Make these changes' }));
    expect(await screen.findByText('Opened 2 squares and added 2 black squares.')).toBeInTheDocument();
    expect(screen.getAllByText('in your grid')).toHaveLength(1);

    await user.type(message, 'And now?{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(blacks(bodies[2])).toEqual(['0,5', '14,9']);

    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    await user.type(message, 'And after Undo?{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(4));
    expect(blacks(bodies[3])).toEqual(['0,4', '14,10']);
  });

  it('says what was added when the squares to open were open already', async () => {
    const result = {
      success: true,
      rows: ['.'],
      counts: { words: 0, black_squares: 2, three_letter_words: 0 },
      removed: [{ row: 1, col: 5 }, { row: 15, col: 11 }],
      added: [{ row: 1, col: 6 }, { row: 15, col: 10 }],
      refused: [],
    };
    const events = [
      { type: 'tool', name: 'grid_report', summary: 'Tried squares', result, failed: false },
      { type: 'text', text: 'These.' },
      { type: 'done', stop: 'end', conversation: [] },
    ];
    server.use(
      http.post('*/api/assistant/turns', () =>
        new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        })
      )
    );
    const user = userEvent.setup();
    await openTheme(user);
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'Move them?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Make these changes' }));
    expect(await screen.findByText('Added 2 black squares.')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });

  describe('while the model still writes', () => {
    // A turn that says "half" and then goes on without a word.
    const askWithoutEnd = async (user) => {
      server.use(
        http.post(
          '*/api/assistant/turns',
          async ({ request }) => {
            bodies.push(await request.json());
            held.push(request);
            const body = new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('data: {"type":"text","text":"half"}\n\n'));
                // A mocked body outlives its request; a real one fails with it.
                request.signal.addEventListener('abort', () => controller.error(request.signal.reason));
              },
            });
            return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
          },
          { once: true }
        )
      );
      await openTheme(user);
      await user.click(button('Assistant'));
      await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'What pairs?{Enter}');
      expect(await screen.findByText('half', {}, UNDER_LOAD)).toBeInTheDocument();
      // What a loaded run does now and then by chance (CI, 2026-12-19 to 12-22): without `held`, Stop then hangs.
      await new Promise((resolve) => setTimeout(resolve, 0));
      collectGarbage();
    };

    it('Stop ends the turn, keeps what came and puts the message back', async () => {
      const user = userEvent.setup();
      await askWithoutEnd(user);
      await user.click(button('Stop'));
      expect(await screen.findByText(/You stopped this answer/, {}, UNDER_LOAD)).toBeInTheDocument();
      expect(screen.getByText('half')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('What pairs?');
      await user.click(button('Send'));
      expect(await screen.findByText('Answer 2', {}, UNDER_LOAD)).toBeInTheDocument();
    });

    it('a new grid stops the turn and starts a new conversation', async () => {
      const user = userEvent.setup();
      await askWithoutEnd(user);
      await user.click(button('×'));
      await user.click(button('Grid'));
      await user.click(button('11×11'));
      await user.click(button('Theme'));
      await user.click(button('Assistant'));
      const input = await screen.findByRole('textbox', { name: 'Message' });
      expect(screen.queryByText('half')).toBeNull();
      expect(input).toHaveValue('');
      await user.type(input, 'And now?{Enter}');
      expect(await screen.findByText('Answer 2')).toBeInTheDocument();
      expect(bodies[1]).not.toHaveProperty('conversation');
      expect(bodies[1].size).toBe(11);
    });
  });
});
