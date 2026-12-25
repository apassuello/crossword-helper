/**
 * After a change of the verdicts, every list of proposed words open at that time asks again, once, the panel of
 * the click included (word verdicts, source page, AD). Real App, real hooks, real timers; the assistant's
 * backend is msw's, the API client is mocked.
 *
 * "Not twice" is counted once the fill check has asked again: it waits longer after a change than a list does.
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
const FILL = {
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: 'ARONI', score: 60 },
    { number: 16, row: 2, col: 1, direction: 'across', word: 'CROCI', score: 55 },
  ],
};
const result = { success: true, fills: [FILL], ended: 'found', outcome: '1 fill found', counted: 'words of any score' };

const ranked = (text) => ({ word: text, score: 60, room: 3 });
const page = (words, next = null) => ({
  success: true, refuted: false, dead_entry: null, total: 3, words: words.map(ranked), next, left_out: 0,
  timed_out: next !== null, not_tried: next === null ? 0 : 1,
});
const entry = (number, word, rejected) => ({
  number, direction: 'across', row: number, col: 0, word, score: rejected ? 0 : 60, in_lists: true, theme: false, rejected,
});
const review = (rejected) => ({
  success: true,
  open: 29,
  entries: [entry(1, 'ARONI', rejected), entry(2, 'SHOJI', false)],
  repeats: [],
});

let verdicts;
let checkSpy;
let rankSpy;
let reviewSpy;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  let rejected = false;
  verdicts = mockVerdictApi();
  verdicts.setVerdict.mockImplementation(async (line) => {
    rejected = true;
    return answerOf([line]);
  });
  checkSpy = vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  rankSpy = vi.spyOn(api, 'rankWords').mockImplementation(async ({ offset }) => {
    if (rejected) return page(['SHOJI']);
    return offset === 0 ? page(['ARONI', 'SHOJI'], 2) : page(['BROWI']);
  });
  reviewSpy = vi.spyOn(api, 'reviewGrid').mockImplementation(async () => review(rejected));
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
afterEach(() => {
  verdicts.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const checks = () => checkSpy.mock.calls.map(([asked]) => asked).filter((q) => !q.lettersAt && !q.takeBack && !q.corners);
const shownWords = (list) => Array.from(list.querySelectorAll('.xw-ranked-text'), (n) => n.textContent);

// An open list of proposed words: how it is opened, its requests, and whether it shows the answer after the change.
const SEARCH = {
  async open(user, container) {
    await user.click(container.querySelectorAll('rect[fill="transparent"]')[15 + 6]);
    await user.click(button(/^search$/i));
    const list = await screen.findByRole('region', { name: 'Words for the selected entry' });
    await user.click(await within(list).findByRole('button', { name: 'Check more' }));
    await waitFor(() => expect(shownWords(list)).toEqual(['ARONI', 'SHOJI', 'BROWI']), UNDER_LOAD);
    return list;
  },
  requests: () => rankSpy.mock.calls,
  isNew(list) {
    expect(rankSpy.mock.calls.at(-1)[0].offset).toBe(0);
    expect(shownWords(list)).toEqual(['SHOJI']);
  },
};
const REVIEW = {
  async open(user) {
    await user.click(button(/^review$/i));
    const list = await screen.findByRole('region', { name: 'Review' });
    await within(list).findByText('29 entries still open');
    return list;
  },
  requests: () => reviewSpy.mock.calls,
  isNew(list) {
    expect(within(list).getByText('rejected')).toBeInTheDocument();
  },
};

// Where the click is made.
const ON_THE_CARD = {
  async open(user) {
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
    await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);
  },
  within: () => screen.getByRole('listitem', { name: 'Fill 1' }),
};
const IN_THE_LIST = { async open() {}, within: (list) => list };

describe('after never, each open list asks once', () => {
  it.each([
    ['the words for the entry', 'the assistant’s card', SEARCH, ON_THE_CARD],
    ['the review', 'the assistant’s card', REVIEW, ON_THE_CARD],
    ['the words for the entry', 'those words', SEARCH, IN_THE_LIST],
    ['the review', 'the review', REVIEW, IN_THE_LIST],
  ])('%s, after a click on %s', async (_list, _where, opened, clicked) => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
    await waitFor(
      () => expect(container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'),
      UNDER_LOAD
    );
    const list = await opened.open(user, container);
    await clicked.open(user);
    const never = within(clicked.within(list)).getByRole('button', { name: 'Never offer ARONI again' });
    const before = opened.requests().length;
    const checked = checks().length;

    await user.click(never);
    await waitFor(() => expect(checks()).toHaveLength(checked + 1), UNDER_LOAD);

    expect(opened.requests().length - before).toBe(1);
    await waitFor(() => opened.isNew(list), UNDER_LOAD);
    expect(opened.requests().length - before).toBe(1);
  });
});
