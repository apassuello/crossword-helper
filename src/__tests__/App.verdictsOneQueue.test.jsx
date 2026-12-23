/**
 * The changes of `My verdicts` in the real App: one queue for the Lists tool and for `never`, whichever panel is
 * open, and a `My verdicts` open under the assistant shows what a card rejected. Real App, real hooks; the
 * assistant's backend is msw's, the check and the verdict calls are mocked.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { holder, keptVerdicts, settle, timedOut } from './heldVerdicts';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const FILL = {
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: 'ARONI', score: 60 },
    { number: 16, row: 2, col: 1, direction: 'across', word: 'CROCI', score: 55 },
  ],
};
const result = { success: true, fills: [FILL], ended: 'found', outcome: '1 fill found', counted: 'words of any score' };
const NOTE = 'ARONI is rejected. Ask again for fills without it.';
const NO_ANSWER =
  'No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.';
const BOGUS = { word: 'BOGUS', score: 0 };
const PRETTY = { word: 'PRETTY', score: 95 };
const SNEERAT = { word: 'SNEERAT', score: null };

let verdicts;
let held;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  verdicts = keptVerdicts([BOGUS, PRETTY, SNEERAT]);
  held = holder();
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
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
});
afterEach(async () => {
  await held.releaseAll();
  verdicts.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
  return user;
}
const myVerdicts = () => within(screen.getByRole('region', { name: 'My verdicts' }));
const shown = () => myVerdicts().queryAllByRole('listitem').map((line) => line.querySelector('span').textContent);
async function openLists(user) {
  await user.click(button('Lists'));
  await myVerdicts().findByText('SNEERAT', {}, UNDER_LOAD);
}
const remove = (user, word) => user.click(myVerdicts().getByRole('button', { name: `Remove ${word}` }));
const add = (user, line) => user.type(myVerdicts().getByRole('textbox', { name: 'Word and score' }), `${line}{Enter}`);
/** Opens the assistant over the tool that is open, and asks for fills. */
async function ask(user) {
  await user.click(button('Assistant'));
  await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
  await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);
}
const never = (user) => user.click(screen.getByRole('button', { name: 'Never offer ARONI again' }));

describe('Lists closed with a change unanswered, and opened again', () => {
  it('a second change waits for the first, and the lines end right', async () => {
    const user = await start();
    await openLists(user);
    const gate = held.holdNext(verdicts.removeVerdict);
    await remove(user, 'BOGUS');
    await user.click(button('Grid'));
    await openLists(user);

    await remove(user, 'PRETTY');
    await settle();
    expect(verdicts.removeVerdict.mock.calls).toEqual([['BOGUS']]);

    await gate.answer();
    await waitFor(() => expect(verdicts.removeVerdict.mock.calls).toEqual([['BOGUS'], ['PRETTY']]), UNDER_LOAD);
    await waitFor(() => expect(shown()).toEqual(['SNEERAT']), UNDER_LOAD);
  });

  it('a change the closed panel still held goes before a newer one of the same word', async () => {
    const user = await start();
    await openLists(user);
    const gate = held.holdNext(verdicts.removeVerdict);
    await remove(user, 'BOGUS');
    await remove(user, 'PRETTY');
    await user.click(button('Grid'));
    await openLists(user);

    await add(user, 'PRETTY;50');
    await settle();
    expect(verdicts.setVerdict).not.toHaveBeenCalled();

    await gate.answer();
    await waitFor(() => expect(verdicts.setVerdict).toHaveBeenCalledTimes(1), UNDER_LOAD);
    expect(verdicts.removeVerdict.mock.calls).toEqual([['BOGUS'], ['PRETTY']]);
    await waitFor(() => expect(shown()).toEqual(['SNEERAT', 'PRETTY;50']), UNDER_LOAD);
  });
});

describe('never and the Lists tool share one queue', () => {
  it.each([
    ['still open under the assistant', async () => {}],
    ['closed since', (user) => user.click(button('Grid'))],
  ])('never waits behind an unanswered change from Lists, %s', async (_name, leave) => {
    const user = await start();
    await openLists(user);
    const gate = held.holdNext(verdicts.removeVerdict);
    await remove(user, 'PRETTY');
    await leave(user);
    await ask(user);

    await never(user);
    await settle();
    expect(verdicts.setVerdict).not.toHaveBeenCalled();

    await gate.answer();
    await waitFor(() => expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'ARONI', score: 0 }), UNDER_LOAD);
    expect(await screen.findByText(NOTE, {}, UNDER_LOAD)).toBeInTheDocument();
  });

  it('a change from Lists waits behind an unanswered never', async () => {
    const user = await start();
    await openLists(user);
    await ask(user);
    const gate = held.holdNext(verdicts.setVerdict);
    await never(user);

    await remove(user, 'PRETTY');
    await settle();
    expect(verdicts.removeVerdict).not.toHaveBeenCalled();

    await gate.answer();
    await waitFor(() => expect(verdicts.removeVerdict.mock.calls).toEqual([['PRETTY']]), UNDER_LOAD);
    await waitFor(() => expect(shown()).toEqual(['BOGUS;0', 'SNEERAT', 'ARONI;0']), UNDER_LOAD);
  });
});

describe('never on a card, with Lists open under the assistant', () => {
  it('adds the word’s line, with its remove, to My verdicts', async () => {
    const user = await start();
    await openLists(user);
    await ask(user);

    await never(user);
    await screen.findByText(NOTE, {}, UNDER_LOAD);

    expect(await myVerdicts().findByRole('button', { name: 'Remove ARONI' }, UNDER_LOAD)).toBeInTheDocument();
    expect(myVerdicts().getByText('ARONI;0')).toBeInTheDocument();
  });

  it('without an answer, shows the line that was saved all the same, and marks the card', async () => {
    const save = verdicts.setVerdict.getMockImplementation();
    verdicts.setVerdict.mockImplementation(async (line) => {
      await save(line);
      throw timedOut();
    });
    const user = await start();
    await openLists(user);
    await ask(user);

    await never(user);

    expect(await screen.findByText(NO_ANSWER, {}, UNDER_LOAD)).toBeInTheDocument();
    expect(await myVerdicts().findByRole('button', { name: 'Remove ARONI' }, UNDER_LOAD)).toBeInTheDocument();
    expect(await screen.findByText(NOTE, {}, UNDER_LOAD)).toBeInTheDocument();
  });
});
