/**
 * The word lists ticked in Autofill are remembered across a page reload (owner, 2026-12-17), and a
 * remembered list that no longer exists is dropped when the app starts: the live fill check asks with
 * them before any panel is opened, and the server refuses a list it does not know.
 * Real App, real hook; only the API client is spied. A reload is an unmount and a new render over the
 * same storage.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const KEY = 'crossword_ticked_wordlists';
const list = (key, name, category) => ({ key, name, category });
const ALL = [
  list('comprehensive', 'Comprehensive Dictionary', 'core'),
  list('core/crosswordese', 'Classic Crosswordese', 'core'),
  list('custom/mine', 'Mine', 'custom'),
];
let store;
let checkSpy;
let listsSpy;

beforeEach(() => {
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
  listsSpy = vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: ALL });
  checkSpy = vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
});
afterEach(() => { vi.restoreAllMocks(); });

const open = () => render(<App />, { wrapper: ToastProvider });
const lastAsked = () => checkSpy.mock.calls[checkSpy.mock.calls.length - 1][0].wordlists;
const asksWith = (names) =>
  waitFor(() => {
    expect(checkSpy).toHaveBeenCalled();
    expect(lastAsked()).toEqual(names);
  }, { timeout: 3000 });
const openAutofill = async (user) => {
  await user.click(screen.getByRole('button', { name: /^autofill$/i }));
  return screen.findByRole('checkbox', { name: /Comprehensive Dictionary/ });
};

describe('the ticked word lists across a reload', () => {
  it('first visit: Comprehensive is ticked', async () => {
    open();
    await asksWith(['comprehensive']);
    expect(await openAutofill(userEvent.setup())).toBeChecked();
  });

  it('the lists ticked before a reload are ticked after it', async () => {
    const user = userEvent.setup();
    const { unmount } = open();
    const comprehensive = await openAutofill(user);
    await user.click(screen.getByRole('checkbox', { name: /Mine/ }));
    await user.click(comprehensive);
    unmount();
    checkSpy.mockClear();

    open();
    await asksWith(['custom/mine']);
    expect(await openAutofill(user)).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Mine/ })).toBeChecked();
  });

  it('a remembered list that is gone is dropped at the start, with no panel opened', async () => {
    store.set(KEY, JSON.stringify(['custom/gone', 'custom/mine']));
    open();
    await asksWith(['custom/mine']);
    expect(JSON.parse(store.get(KEY))).toEqual(['custom/mine']);
  });

  it('when every remembered list is gone, Comprehensive is ticked again', async () => {
    store.set(KEY, JSON.stringify(['custom/gone']));
    open();
    await waitFor(() => expect(JSON.parse(store.get(KEY))).toEqual(['comprehensive']));
    await asksWith(['comprehensive']);
    expect(await openAutofill(userEvent.setup())).toBeChecked();
  });

  it.each([
    ['the request fails', () => listsSpy.mockRejectedValue(new Error('offline'))],
    ['the answer is empty', () => listsSpy.mockResolvedValue({ wordlists: [] })],
  ])('nothing is dropped when %s', async (_name, arrange) => {
    arrange();
    store.set(KEY, JSON.stringify(['custom/mine']));
    open();
    await waitFor(() => expect(listsSpy).toHaveBeenCalled());
    await asksWith(['custom/mine']);
    expect(JSON.parse(store.get(KEY))).toEqual(['custom/mine']);
  });

  it('started before the server: the deleted list is dropped once the server answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.health.mockRejectedValueOnce(new Error('offline'));
      listsSpy.mockRejectedValueOnce(new Error('offline'));
      store.set(KEY, JSON.stringify(['custom/gone', 'custom/mine']));
      open();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(JSON.parse(store.get(KEY))).toEqual(['custom/gone', 'custom/mine']);
      await act(() => vi.advanceTimersByTimeAsync(30000)); // the next health poll
      expect(JSON.parse(store.get(KEY))).toEqual(['custom/mine']);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['not json', '{"a":1}', '[1,2]', 'null'])('a stored value that is no list of names (%s) is a first visit', async (raw) => {
    store.set(KEY, raw);
    open();
    await asksWith(['comprehensive']);
  });
});
