/**
 * A verdict changed in the Lists tool puts the assistant's tried places out of date, in the real App
 * (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md, section C, point 40). Real App, real hooks; the
 * backend is msw's, its result written by hand, the check and the verdict calls are mocked, the latter keeping
 * what they are sent.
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
const OUT_OF_DATE =
  'These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.';

// Rows and columns of the tool's result count from 1.
const HAIL = {
  word: 'HAIL',
  number: 23,
  row: 3,
  col: 6,
  direction: 'down',
  length: 4,
  black_squares: [],
  edge_to_edge: 0,
  crossings: [],
};
const TRIED = {
  type: 'tool',
  name: 'try_places',
  summary: 'Tried HAIL at 23 Down',
  failed: false,
  result: {
    success: true,
    places: [HAIL],
    dead_end: false,
    dead_end_any: false,
    dead_entry: null,
    before: { dead_end: false, dead_end_any: false, dead_entry: null },
    counted: 'words of any score',
  },
};

let verdicts;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  let lines = [];
  verdicts = mockVerdictApi();
  verdicts.getVerdicts.mockImplementation(async () => answerOf(lines));
  verdicts.setVerdict.mockImplementation(async (line) => {
    lines = [...lines.filter(({ word }) => word !== line.word), line];
    return answerOf(lines);
  });
  verdicts.removeVerdict.mockImplementation(async (gone) => {
    lines = lines.filter(({ word }) => word !== gone);
    return answerOf(lines);
  });
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      const events = [TRIED, { type: 'text', text: 'Put it there.' }, { type: 'done', stop: 'end', conversation: [] }];
      return new HttpResponse(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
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

describe('the places the assistant tried, in the App, and `My verdicts`', () => {
  it('lose their button and say why once a verdict is changed after the answer', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
    await user.click(button('Lists'));
    const mine = within(screen.getByRole('region', { name: 'My verdicts' }));
    // One change before the question, so that the turn is sent with a number that is not 0.
    await user.type(mine.getByRole('textbox', { name: 'Word and score' }), 'ARONI;0{Enter}');
    expect(await mine.findByText('ARONI;0', {}, UNDER_LOAD)).toBeInTheDocument();

    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Where?{Enter}');
    await screen.findByText('Put it there.', {}, UNDER_LOAD);
    expect(await screen.findByRole('button', { name: 'Place' }, UNDER_LOAD)).toBeEnabled();
    expect(screen.queryByText(OUT_OF_DATE)).toBeNull();

    // A line removed is a change, and leaves `My verdicts` as it was before the first one.
    await user.click(mine.getByRole('button', { name: 'Remove ARONI' }));
    await waitFor(() => expect(mine.queryByText('ARONI;0')).toBeNull(), UNDER_LOAD);

    expect(await screen.findByText(OUT_OF_DATE, {}, UNDER_LOAD)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Place' })).toBeNull();
  });
});
