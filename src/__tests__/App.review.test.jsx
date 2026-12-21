/**
 * The review list in the real App (fill design, package 4, section 6.3): the `Review` tool in the rail
 * opens it, it asks about the grid with the ticked lists, and a click on an entry selects that entry
 * on the grid and gives the grid the keyboard. Real App, real hook, real timers; only the API client
 * is spied.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
let reviewSpy;

beforeEach(() => {
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core' }] });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1, '(1,0)': 16 } });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 0, next: null, left_out: 0, timed_out: false, words: [],
  });
  reviewSpy = vi.spyOn(api, 'reviewGrid').mockResolvedValue({
    success: true,
    open: 29,
    entries: [{ number: 16, direction: 'across', row: 1, col: 0, word: 'ZZQ', score: null, in_lists: false, theme: false }],
    repeats: [],
  });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('the review list in the App', () => {
  it('opens from the rail, asks about the grid, and a click selects the entry', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(cells(container)).toHaveLength(225));

    await user.click(screen.getByRole('button', { name: /^review$/i }));
    const panel = await screen.findByRole('region', { name: 'Review' });
    await within(panel).findByText('29 entries still open');
    const asked = reviewSpy.mock.calls[0][0];
    expect(asked.size).toBe(15);
    expect(asked.grid).toHaveLength(15);
    expect(asked.wordlists).toEqual(['comprehensive']);

    await user.click(within(panel).getByRole('button', { name: /16 Across/ }));
    expect(container.querySelector('.xw-grid-focus')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^search$/i }));
    const search = await screen.findByRole('region', { name: 'Words for the selected entry' });
    await waitFor(() => expect(search).toHaveTextContent('Words for 16 Across'));
  });
});
