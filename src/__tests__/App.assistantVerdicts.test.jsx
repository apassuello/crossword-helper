/**
 * `never` on a card of the assistant's fills, in the real App: the fill check is asked again for the same grid
 * (word verdicts, source page, T). Real App, real hooks; the backend is msw's, the check and the verdict calls
 * are mocked.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { mockVerdictApi } from './verdictsApi';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const FILL = {
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: 'ARONI', score: 60 },
    { number: 16, row: 2, col: 1, direction: 'across', word: 'CROCI', score: 55 },
  ],
};
const result = { success: true, fills: [FILL], ended: 'found', outcome: '1 fill found', counted: 'words of any score' };

let verdicts;
let checkSpy;
let questions;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  verdicts = mockVerdictApi();
  checkSpy = vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  questions = 0;
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', () => {
      questions += 1;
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

describe('after never on a card of the assistant', () => {
  it('the grid is checked again, and no question goes to the assistant', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
    await waitFor(
      () => expect(container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'),
      UNDER_LOAD
    );
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD), 'Fill it{Enter}');
    await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);
    const never = screen.getByRole('button', { name: 'Never offer ARONI again' });
    const before = checks().length;

    await user.click(never);

    await waitFor(() => expect(checks()).toHaveLength(before + 1), UNDER_LOAD);
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    const [last, again] = checks().slice(before - 1);
    expect(again).toMatchObject({ grid: last.grid, size: 15, wordlists: last.wordlists });
    expect(questions).toBe(1);
  });
});
