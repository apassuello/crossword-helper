/**
 * The letters a square can hold, shown before a change of the verdicts, are not shown again before the new
 * answer (word verdicts, source page, AJ). Real App, real hooks, real timers; only the API client is mocked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { mockVerdictApi } from './verdictsApi';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const SLOW = { timeout: 3000 };
const CLEAR = { success: true, refuted: false, entry: null };

let verdicts;
let lettersQuestions; // one per question about a square, with what answers it

beforeEach(() => {
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  verdicts = mockVerdictApi([{ word: 'ARONI', score: 0 }]);
  lettersQuestions = [];
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core' }],
    categories: {},
    tags: {},
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1 } });
  vi.spyOn(api, 'checkFill').mockImplementation(({ lettersAt }) => {
    if (!lettersAt) return Promise.resolve(CLEAR);
    return new Promise((resolve) => {
      lettersQuestions.push((letters) => resolve({ ...CLEAR, letters, letters_timed_out: false }));
    });
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

describe('the letters of the selected square after a change of the verdicts', () => {
  it('the old ones are not shown again while the new ones are asked for', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    const squares = () => container.querySelectorAll('rect[fill="transparent"]');
    const line = () => container.querySelector('p.xw-square-letters').textContent;
    await waitFor(() => expect(squares()).toHaveLength(225));
    await user.click(squares()[15 + 6]);
    await waitFor(() => expect(lettersQuestions).toHaveLength(1), SLOW);
    await act(async () => lettersQuestions[0]('AEO'));
    await waitFor(() => expect(line()).toBe('This square can hold: A E O'), SLOW);

    await user.click(screen.getByRole('button', { name: /^lists$/i }));
    await user.click(await screen.findByRole('button', { name: 'Remove ARONI' }));

    // The check has answered again and the square is asked about; that answer is not in yet.
    await waitFor(() => expect(lettersQuestions).toHaveLength(2), SLOW);
    expect(line()).not.toContain('A E O');

    await act(async () => lettersQuestions[1]('AE'));
    await waitFor(() => expect(line()).toBe('This square can hold: A E'), SLOW);
  });
});
