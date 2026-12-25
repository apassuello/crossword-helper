/**
 * A change of the verdicts changes the counts of the fill check, so the check is asked again for the same grid,
 * whichever panel made the change (word verdicts, source page, T). The assistant's cards are in
 * App.assistantVerdicts.test.jsx. Real App, real hooks, real timers; only the API client is mocked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { mockVerdictApi } from './verdictsApi';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const button = (name) => screen.getByRole('button', { name });
const SLOW = { timeout: 3000 };
const WORD = 'CROSSWORDPUZZLE';

let checkSpy;
let verdicts;

beforeEach(() => {
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  verdicts = mockVerdictApi([{ word: 'ARONI', score: 0 }]);
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core' }],
    categories: {},
    tags: {},
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1, '(1,0)': 16 } });
  checkSpy = vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 1, next: null, left_out: 0, timed_out: false, not_tried: 0,
    words: [{ word: WORD, score: 90, room: 12 }],
  });
  vi.spyOn(api, 'reviewGrid').mockResolvedValue({
    success: true,
    open: 29,
    entries: [
      { number: 16, direction: 'across', row: 1, col: 0, word: 'ZZQ', score: 10, in_lists: true, theme: false, rejected: false },
    ],
    repeats: [],
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

/** The check's own questions: not the ones about the letters of a square, or about a dead end. */
const checks = () => checkSpy.mock.calls.map(([asked]) => asked).filter((q) => !q.lettersAt && !q.takeBack && !q.corners);

// Each way opens its panel, and gives back the one step that changes the verdicts.
const WAYS = [
  [
    'never in the words for an entry',
    'setVerdict',
    async (user, container) => {
      await user.click(cells(container)[15 + 6]);
      await user.click(button(/^search$/i));
      const never = await screen.findByRole('button', { name: `Never offer ${WORD} again` });
      return () => user.click(never);
    },
  ],
  [
    'never in the Review list',
    'setVerdict',
    async (user) => {
      await user.click(button(/^review$/i));
      const never = await screen.findByRole('button', { name: 'Never offer ZZQ again' });
      return () => user.click(never);
    },
  ],
  [
    'a line added in the Lists tab',
    'setVerdict',
    async (user) => {
      await user.click(button(/^lists$/i));
      const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
      return () => user.type(mine.getByRole('textbox', { name: 'Word and score' }), 'PRETTY;95{Enter}');
    },
  ],
  [
    'a line removed in the Lists tab',
    'removeVerdict',
    async (user) => {
      await user.click(button(/^lists$/i));
      const remove = await screen.findByRole('button', { name: 'Remove ARONI' });
      return () => user.click(remove);
    },
  ],
];

describe('after a change of the verdicts', () => {
  it.each(WAYS)('the grid is checked again: %s', async (_name, call, open) => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(cells(container)).toHaveLength(225));
    await waitFor(() => expect(container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'), SLOW);
    const change = await open(user, container);
    const before = checks().length;

    await change();

    await waitFor(() => expect(checks()).toHaveLength(before + 1), SLOW);
    expect(verdicts[call]).toHaveBeenCalledTimes(1);
    const [last, again] = checks().slice(before - 1);
    expect(again).toMatchObject({ grid: last.grid, size: 15, wordlists: ['comprehensive'] });
  });
});
