/**
 * The next-step line at the top of the assistant's panel, and its `Ask` button
 * (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md, section A, points 6, 7 and 10 to 14). Real App,
 * real hooks; the backend is msw's, its lines written by hand. The block under the grid asks the same route
 * (2026-12-26-procedure-visible.md, item 10), so requests are counted from just before an action.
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

const UNDER_LOAD = { timeout: 5000 };

const THEME = {
  step: 'theme',
  text: 'Next: a theme. Add its entries under Theme, or start on the black squares.',
  note: null,
};
const SQUARES = {
  step: 'squares',
  text: 'Next: black squares. 12 in, 38 is the usual maximum.',
  note: 'black-squares',
};
const MEND = { step: 'mend', text: 'Next: mend the pattern. 2 entries under three letters.', note: 'black-squares' };
const FILL = { step: 'fill', text: 'Next: fill. The tightest entry is 35 Down, 44 words left.', note: 'fill-order' };

const rail = (name) => within(screen.getByRole('navigation')).getByRole('button', { name });
const messageBox = () => screen.getByRole('textbox', { name: 'Message' });
const ask = () => screen.queryByRole('button', { name: 'Ask' });
const squares = (container) => container.querySelectorAll('rect[fill="transparent"]');
// The line of the panel, not the one a turn of the conversation keeps.
const lines = () =>
  screen
    .queryAllByText(/^Next: /)
    .filter((el) => !el.closest('[role="log"]'))
    .map((el) => el.textContent);
const theLine = () => screen.getAllByText(/^Next: /).find((el) => !el.closest('[role="log"]'));
const shows = ({ text }) => waitFor(() => expect(lines()).toEqual([text]), UNDER_LOAD);
const comesBefore = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
// Longer than any wait the page makes before it asks, so that a request it should not make has been made.
const settle = (ms = 1200) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const deferred = () => {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const stream = (events) =>
  new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  });

let asked; // the bodies of the next-step requests
let turns; // the bodies of the turns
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
  asked = [];
  turns = [];
  answerWith(SQUARES);
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/next-step', async ({ request }) => {
      const answer = reply;
      asked.push(await request.json());
      return answer();
    }),
    http.post('*/api/assistant/turns', async ({ request }) => {
      turns.push(await request.json());
      return stream([
        { type: 'text', text: `Answer ${turns.length}` },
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
  const type = async (at, text) => {
    await user.click(squares(container)[at]);
    await user.keyboard(text);
  };
  const open = async () => {
    await user.click(rail('Assistant'));
    await screen.findByRole('heading', { name: 'Assistant' }, UNDER_LOAD);
  };
  // The centre square is its own mirror.
  const blacken = () => fireEvent.click(squares(container)[112], { shiftKey: true });
  return { user, container, type, open, blacken };
}

/** The App with the panel open and the line of SQUARES in. */
async function opened() {
  const app = await start();
  await app.open();
  await shows(SQUARES);
  return app;
}

async function addToSet(user, text) {
  await user.click(rail('Theme'));
  await user.type(screen.getByLabelText('Add entries'), text);
  await user.click(screen.getByRole('button', { name: 'Add' }));
}

const tickMinimum = async (user) =>
  user.click(await screen.findByRole('checkbox', { name: 'Count only words of 30 or more' }, UNDER_LOAD));
const chooseShort = (user) =>
  user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');

// One request from the line of the panel and one from the block under the grid, both with the value.
const bothCarry = (values) => (sent) => {
  expect(sent).toHaveLength(2);
  sent.forEach((body) => expect(body).toMatchObject(values));
};

describe('the next-step line', () => {
  it('is read once when the panel opens, and not before', async () => {
    const { open } = await start();
    await settle();
    expect(lines()).toEqual([]);
    const before = asked.length;
    await open();
    await shows(SQUARES);
    await settle();
    expect(asked).toHaveLength(before + 1);
  });

  it('stands at the top of the panel, with Ask', async () => {
    await opened();
    expect(comesBefore(screen.getByRole('heading', { name: 'Assistant' }), theLine())).toBe(true);
    expect(comesBefore(theLine(), screen.getByRole('log', { name: 'Conversation' }))).toBe(true);
    expect(ask()).toBeEnabled();
  });

  it.each([
    ['no minimum score', async () => {}, {}],
    ['a minimum score', (user) => tickMinimum(user), { min_score: 30 }],
    [
      'a minimum score and short entries',
      async (user) => {
        await tickMinimum(user);
        await chooseShort(user);
      },
      { min_score: 30, any_score_up_to: 4 },
    ],
  ])('is asked for with the grid, its size and the ticked lists, under %s', async (_what, set, more) => {
    const { user, type, open, blacken } = await start();
    await type(0, 'C');
    blacken();
    await set(user);
    await open();
    await shows(SQUARES);
    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    grid[0][0] = 'C';
    grid[7][7] = '#';
    // Whether `theme` goes along when there is no set is not decided.
    const { theme: _theme, ...body } = lastAsked();
    expect(body).toEqual({ grid, size: 15, wordlists: ['comprehensive'], ...more });
  });

  it('is asked for with the set', async () => {
    const { user, open } = await start();
    await addToSet(user, 'Moon River');
    await open();
    await shows(SQUARES);
    expect(lastAsked().theme.entries).toEqual([{ text: 'Moon River' }]);
  });

  it.each([
    [
      'the set',
      (user) => addToSet(user, 'Moon River'),
      () => expect(lastAsked().theme.entries).toEqual([{ text: 'Moon River' }]),
    ],
    [
      'the ticked lists',
      async (user) => {
        await user.click(rail('Lists'));
        await user.click(await screen.findByRole('checkbox', { name: 'Foreign Words' }, UNDER_LOAD));
      },
      () => expect(lastAsked().wordlists).toEqual(['comprehensive', 'themed/foreign_words']),
    ],
  ])('is read again when the panel opens after %s changed', async (_what, change, sent) => {
    const { user, open } = await opened();
    answerWith(MEND);
    await change(user);
    await open();
    await shows(MEND);
    sent();
  });

  it.each([
    ['a letter', {}, ({ type }) => type(0, 'C'), () => expect(lastAsked().grid[0][0]).toBe('C')],
    ['a black square', {}, ({ blacken }) => blacken(), () => expect(lastAsked().grid[7][7]).toBe('#')],
    ['the minimum score', {}, ({ user }) => tickMinimum(user), bothCarry({ min_score: 30 })],
    [
      'the short entries',
      { before: tickMinimum },
      ({ user }) => chooseShort(user),
      bothCarry({ min_score: 30, any_score_up_to: 4 }),
    ],
  ])('follows an edit of %s', async (_what, { before }, edit, sent) => {
    const app = await start();
    await before?.(app.user);
    await app.open();
    await shows(SQUARES);
    await settle();
    const count = asked.length;
    answerWith(MEND);
    await edit(app);
    await shows(MEND);
    await settle();
    sent(asked.slice(count));
    expect(turns).toHaveLength(0);
  });

  it('follows an entry added to the set from an answer', async () => {
    const entry = { index: 0, text: 'Moon Rocks', length: 9, status: 'paired' };
    server.use(
      http.post('*/api/assistant/turns', () =>
        stream([
          {
            type: 'tool',
            name: 'theme_report',
            summary: 'Checked 1 entry with your set',
            failed: false,
            result: { success: true, entries: [entry], lengths: [{ length: 9, indexes: [0] }] },
          },
          { type: 'done', stop: 'end', conversation: [] },
        ])
      )
    );
    const { user } = await opened();
    await user.type(messageBox(), 'What pairs?{Enter}');
    const add = await screen.findByRole('button', { name: 'Add to set' }, UNDER_LOAD);
    answerWith(MEND);
    await user.click(add);
    await shows(MEND);
    expect(lastAsked().theme.entries).toEqual([{ text: 'Moon Rocks' }]);
  });

  it('is asked for once after several quick edits', async () => {
    const { type } = await opened();
    await settle();
    const before = asked.length;
    answerWith(MEND);
    await type(0, 'CAT');
    await shows(MEND);
    await settle();
    const sent = asked.slice(before);
    // One from the line, and one from the block under the grid; none for part of the word.
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(sent.length).toBeLessThanOrEqual(2);
    sent.forEach((body) => expect(body.grid[0].slice(0, 3)).toEqual(['C', 'A', 'T']));
  });

  it('stays, with Ask off, from an edit until the new line is in, and Ask then sends the new one', async () => {
    const { user, type } = await opened();
    await settle();
    const before = asked.length;
    const second = holdBack(MEND);
    await type(0, 'C');
    expect(lines()).toEqual([SQUARES.text]);
    expect(ask()).toBeDisabled();

    await waitFor(() => expect(asked.length).toBeGreaterThan(before), UNDER_LOAD);
    expect(lines()).toEqual([SQUARES.text]);
    expect(ask()).toBeDisabled();

    await second.release();
    await shows(MEND);
    expect(ask()).toBeEnabled();
    await user.click(ask());
    await waitFor(() => expect(turns).toHaveLength(1), UNDER_LOAD);
    expect(turns[0].next).toEqual({ step: MEND.step, text: MEND.text });
  });

  /** Two edits, the answer to each held back. */
  async function twoQuestions() {
    const { type } = await opened();
    await settle();
    // Long enough for the line and the block both to have asked, before the next answer is set.
    const edit = async (at, letter) => {
      const before = asked.length;
      await type(at, letter);
      await settle();
      expect(asked.length).toBeGreaterThan(before);
    };
    const older = holdBack(MEND);
    await edit(0, 'C');
    const newer = holdBack(FILL);
    await edit(1, 'A');
    return { older, newer };
  }

  it('drops the answer to an older question that arrives last', async () => {
    const { older, newer } = await twoQuestions();
    await newer.release();
    await shows(FILL);
    await older.release();
    await settle(300);
    expect(lines()).toEqual([FILL.text]);
    expect(ask()).toBeEnabled();
  });

  it('does not take the answer to an older question while the newest is out', async () => {
    const { older, newer } = await twoQuestions();
    await older.release();
    await settle(300);
    expect(lines()).toEqual([SQUARES.text]);
    expect(ask()).toBeDisabled();
    await newer.release();
    await shows(FILL);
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
    expect(screen.queryByText(/boom from the server|could not be reached|network|request failed/i)).toBeNull();
  };

  it.each(FAILURES)('is not there, and no error either, after %s when the panel opens', async (_what, failing) => {
    reply = failing;
    const { open } = await start();
    await settle();
    const before = asked.length;
    await open();
    await waitFor(() => expect(asked.length).toBeGreaterThan(before), UNDER_LOAD);
    await settle(300);
    expect(messageBox()).toBeInTheDocument();
    expect(lines()).toEqual([]);
    expect(ask()).toBeNull();
    noError();
  });

  it.each(FAILURES)('goes after %s on an edit, and is back after the next good answer', async (_what, failing) => {
    const { type } = await opened();
    await settle();
    const before = asked.length;
    reply = failing;
    await type(0, 'C');
    await waitFor(() => expect(asked.length).toBeGreaterThan(before), UNDER_LOAD);
    await waitFor(() => expect(lines()).toEqual([]), UNDER_LOAD);
    expect(ask()).toBeNull();
    noError();

    answerWith(MEND);
    await type(1, 'A');
    await shows(MEND);
    expect(ask()).toBeEnabled();
  });

  it('is not asked for while the panel is closed', async () => {
    const { user, type, blacken } = await opened();
    await user.click(rail('Grid'));
    await settle();
    // At most the one request of the block under the grid after each change.
    for (const edit of [() => type(0, 'C'), blacken]) {
      const before = asked.length;
      await edit();
      await settle();
      expect(asked.length - before).toBeLessThanOrEqual(1);
    }
  });

  it.each([
    ['credentials', /There is no Anthropic API key/],
    ['package', /package is not installed/],
    ['python', /needs Python 3\.10/],
  ])('shows and follows edits without Ask when %s is missing', async (missing, reason) => {
    server.use(
      http.get('*/api/assistant/status', () =>
        HttpResponse.json({ available: false, missing: [missing], commands: [] })
      )
    );
    const { type, open } = await start();
    await open();
    await shows(SQUARES);
    const note = await screen.findByText(reason, {}, UNDER_LOAD);
    expect(comesBefore(theLine(), note)).toBe(true);
    expect(ask()).toBeNull();

    answerWith(MEND);
    await type(0, 'C');
    await shows(MEND);
    expect(ask()).toBeNull();
    expect(turns).toHaveLength(0);
  });

  it('shows above the note that the state of the assistant could not be read', async () => {
    server.use(http.get('*/api/assistant/status', () => HttpResponse.error()));
    const { open } = await start();
    await open();
    await shows(SQUARES);
    const note = await screen.findByText('The backend could not be reached.', {}, UNDER_LOAD);
    expect(comesBefore(theLine(), note)).toBe(true);
  });
});

describe('the line and a fill', () => {
  let progress;

  beforeEach(() => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
    vi.spyOn(api, 'openProgress').mockImplementation((_id, handlers) => {
      progress = handlers;
      return { close() {} };
    });
    progress = null;
  });

  async function startFill(user) {
    await user.click(rail('Autofill'));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }, UNDER_LOAD));
    await waitFor(() => expect(progress).not.toBeNull(), UNDER_LOAD);
  }
  const writes = (letter) => {
    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    grid[0][0] = letter;
    act(() => progress.onEvent({ status: 'running', progress: 10, data: { grid } }));
  };

  it('is not asked for while the fill runs, whatever it writes', async () => {
    const { user, container, open } = await start();
    await settle();
    const before = asked.length;
    await startFill(user);
    await open();
    await settle();
    writes('B');
    expect(container.querySelector('.xw-cell-letter')).toHaveTextContent('B');
    await settle();
    expect(asked).toHaveLength(before);
  });

  it('gives no Ask to press while the fill runs', async () => {
    const { user, open } = await opened();
    expect(ask()).toBeEnabled();
    await startFill(user);
    await open();
    // Whether the line read before the fill still shows is not decided; an Ask that can be pressed is ruled out.
    expect(ask()?.disabled ?? true).toBe(true);
  });
});

describe('Ask', () => {
  it.each([
    ['the words typed', 'Which corner first?'],
    ['nothing typed', ''],
  ])('sends the line shown in place of a command, with %s, and empties the box', async (_what, words) => {
    const { user } = await opened();
    if (words) await user.type(messageBox(), words);
    await user.click(ask());
    await screen.findByText('Answer 1', {}, UNDER_LOAD);
    expect(turns).toHaveLength(1);
    expect(turns[0].next).toEqual({ step: SQUARES.step, text: SQUARES.text });
    expect(turns[0]).not.toHaveProperty('command');
    expect(turns[0].message ?? '').toBe(words);
    expect(turns[0]).toMatchObject({ size: 15, wordlists: ['comprehensive'] });
    expect(messageBox()).toHaveValue('');
  });

  it('leaves its line in the conversation where the name of a command stands, as it was sent', async () => {
    const { user, type } = await opened();
    await user.type(messageBox(), 'Which corner first?');
    await user.click(ask());
    await screen.findByText('Answer 1', {}, UNDER_LOAD);
    const log = screen.getByRole('log', { name: 'Conversation' });
    const said = [SQUARES.text, 'Which corner first?', 'Answer 1'].map((text) => log.textContent.indexOf(text));
    expect(said[0]).toBeGreaterThanOrEqual(0);
    expect(said).toEqual([...said].sort((a, b) => a - b));

    answerWith(MEND);
    await type(0, 'C');
    await shows(MEND);
    expect(within(log).getByText(SQUARES.text)).toBeInTheDocument();
    expect(within(log).queryByText(MEND.text)).toBeNull();
  });

  it('goes with its own turn only: a message typed after it carries no next', async () => {
    const { user } = await opened();
    await user.click(ask());
    await screen.findByText('Answer 1', {}, UNDER_LOAD);
    await user.type(messageBox(), 'And why?{Enter}');
    await screen.findByText('Answer 2', {}, UNDER_LOAD);
    expect(turns[1].message).toBe('And why?');
    expect(turns[1]).not.toHaveProperty('next');
  });

  it.each([
    [
      'a refused turn',
      () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'The turn broke' } }, { status: 500 }),
    ],
    ['a turn that ends in an error', () => stream([{ type: 'error', message: 'The turn broke' }])],
  ])('puts the words typed back after %s', async (_what, failing) => {
    server.use(http.post('*/api/assistant/turns', failing));
    const { user } = await opened();
    await user.type(messageBox(), 'Which corner first?');
    await user.click(ask());
    expect(await screen.findByRole('alert', {}, UNDER_LOAD)).toHaveTextContent('The turn broke');
    expect(messageBox()).toHaveValue('Which corner first?');
    expect(ask()).toBeEnabled();
  });

  it('is off while an answer runs', async () => {
    const rest = deferred();
    server.use(
      http.post('*/api/assistant/turns', () => {
        const send = (controller, event) =>
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        const body = new ReadableStream({
          async start(controller) {
            send(controller, { type: 'text', text: 'Half' });
            await rest.promise;
            send(controller, { type: 'done', stop: 'end', conversation: [] });
            controller.close();
          },
        });
        return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
      })
    );
    const { user } = await opened();
    await user.type(messageBox(), 'What pairs?{Enter}');
    await screen.findByText('Half', {}, UNDER_LOAD);
    expect(ask()).toBeDisabled();
    await act(async () => rest.resolve());
    await waitFor(() => expect(ask()).toBeEnabled(), UNDER_LOAD);
  });

  it('is not there for the step theme, and is there for the next step', async () => {
    answerWith(THEME);
    const { type, open } = await start();
    await open();
    await shows(THEME);
    await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD);
    expect(ask()).toBeNull();

    answerWith(SQUARES);
    await type(0, 'C');
    await shows(SQUARES);
    expect(ask()).toBeEnabled();
  });
});
