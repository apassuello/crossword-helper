/**
 * The marks on the assistant's fill cards are those of `My verdicts`, in the real App: they are there when the
 * Assistant is opened again, and a word rejected in the Lists tool shows on an open card. Real App, real hooks;
 * the backend is msw's, the check and the verdict calls are mocked, the latter keeping what they are sent.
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
import { answerOf, mockVerdictApi } from './verdictsApi';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const words = (one, other) => ({
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: one, score: 60 },
    { number: 16, row: 2, col: 1, direction: 'across', word: other, score: 55 },
  ],
});
const FILLS = [words('ARONI', 'CROCI'), words('BREAD', 'TOAST')];
const result = { success: true, fills: FILLS, ended: 'found', outcome: '2 fills found', counted: 'words of any score' };
const NOTE = 'ARONI is rejected. Ask again for fills without it.';

let verdicts;
let questions;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  let lines = [];
  verdicts = mockVerdictApi();
  verdicts.getVerdicts.mockImplementation(async () => answerOf(lines));
  verdicts.setVerdict.mockImplementation(async (line) => {
    lines = [...lines.filter(({ word }) => word !== line.word), line];
    return answerOf(lines);
  });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  questions = 0;
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      questions += 1;
      const events = [
        { type: 'tool', name: 'search_area', summary: 'Searched it: 2 fills found', result, failed: false },
        { type: 'text', text: 'Take fill 2.' },
        { type: 'done', stop: 'end', conversation: [] },
      ];
      return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => {
  verdicts.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
  return { user, container };
}
async function ask(user) {
  await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
  await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);
  expect(button('Apply fill 1')).toBeEnabled();
  expect(screen.queryByText(NOTE)).toBeNull();
}
async function expectMarked() {
  expect(button('Apply fill 2')).toBeEnabled();
  expect(await screen.findByText(NOTE, {}, UNDER_LOAD)).toBeInTheDocument();
  expect(within(screen.getByRole('listitem', { name: 'Fill 1' })).getByText('rejected')).toBeInTheDocument();
  expect(button('Apply fill 1')).toBeDisabled();
}

describe('the marks of the assistant’s cards, in the App', () => {
  it('a word rejected from a card is still marked when the Assistant is opened again', async () => {
    const { user, container } = await start();
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    await ask(user);
    await user.click(button('Never offer ARONI again'));
    await expectMarked();

    await user.click(within(container.querySelector('.assistant-panel')).getByRole('button', { name: '×' }));
    expect(screen.queryByRole('listitem', { name: 'Fill 1' })).toBeNull();
    await user.click(button('Assistant'));
    await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);

    await expectMarked();
    expect(questions).toBe(1);
  });

  it('a word rejected in My verdicts, under the Assistant, is marked on the open card', async () => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
    const { user } = await start();
    await user.click(button('Lists'));
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    await ask(user);

    const mine = within(screen.getByRole('region', { name: 'My verdicts' }));
    await user.type(mine.getByRole('textbox', { name: 'Word and score' }), 'ARONI;0{Enter}');
    expect(await mine.findByText('ARONI;0', {}, UNDER_LOAD)).toBeInTheDocument();
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);

    await expectMarked();
    expect(questions).toBe(1);
  });
});
