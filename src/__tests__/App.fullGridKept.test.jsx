/**
 * docs/superpowers/plans/2026-12-27-full-grid-kept.md, "What he sees": the real App, save machine
 * and storage, on a full saved grid.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const letters = (c) => Array.from(c.querySelectorAll('.xw-cell-letter')).map((el) => el.textContent);
const focusEl = (c) => c.querySelector('.xw-grid-focus');
const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const BLACKS = ['0,4', '14,10'];
const WHITE = 15 * 15 - BLACKS.length;
const fullGrid = () =>
  Array.from({ length: 15 }, (_, r) =>
    Array.from({ length: 15 }, (_, c) => {
      const isBlack = BLACKS.includes(`${r},${c}`);
      return {
        letter: isBlack ? '' : 'A', isBlack, isThemeLocked: false, number: null, isError: false,
        isAutofilled: false,
      };
    })
  );
const rowsOf = (grid) => grid.map((row) => row.map((c) => (c.isBlack ? '#' : c.letter || '.')).join(''));
const FULL_ROWS = rowsOf(fullGrid());
const EMPTIER_ROWS = FULL_ROWS.map((row, r) => (r === 1 ? `${row[0]}.${row.slice(2)}` : row));
const seed = {
  id: 'G', name: 'First version', savedAt: '2026-10-22T09:30:00.000Z', size: 15, grid: fullGrid(),
  numbering: {}, symmetryEnabled: true,
};
const MESSAGE = '"First version" stays full. Your changes are now saved as "First version (2)".';

let store;
const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');
const fullEntry = () => stored().find((e) => e.id === 'G');

beforeEach(() => {
  store = new Map([[SAVE_KEY, JSON.stringify([seed])]]);
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive' }] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const deleteOneLetter = async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(letters(container)).toHaveLength(WHITE));
  await user.click(cells(container)[1 * 15 + 1]);
  fireEvent.keyDown(focusEl(container), { key: 'Backspace' });
  expect(letters(container)).toHaveLength(WHITE - 1);
  return { user, container };
};

describe('App: a full saved grid and a deleted letter', () => {
  it('keeps the full entry, saves the emptier grid as "(2)" and says so; Undo goes on in "(2)"', async () => {
    const { user, container } = await deleteOneLetter();
    await advance(30000);

    expect(fullEntry()).toEqual(seed);
    expect(stored().map((e) => e.name)).toEqual(['First version (2)', 'First version']);
    expect(rowsOf(stored()[0].grid)).toEqual(EMPTIER_ROWS);
    expect(screen.getByText(MESSAGE).closest('[role="status"]')).not.toBeNull();
    const secondId = stored()[0].id;

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(letters(container)).toHaveLength(WHITE);
    await advance(30000);

    expect(stored().map((e) => [e.id, e.name])).toEqual([
      [secondId, 'First version (2)'],
      ['G', 'First version'],
    ]);
    expect(rowsOf(stored()[0].grid)).toEqual(FULL_ROWS);
    expect(fullEntry()).toEqual(seed);
  });

  it('retyping the letter within the 30 s makes no second entry', async () => {
    const { container } = await deleteOneLetter();
    await advance(10000);
    fireEvent.keyDown(focusEl(container), { key: 'A' });
    expect(letters(container)).toHaveLength(WHITE);
    await advance(30000);

    expect(stored().map((e) => [e.id, e.name])).toEqual([['G', 'First version']]);
    expect(rowsOf(fullEntry().grid)).toEqual(FULL_ROWS);
    expect(screen.queryByText(/stays full/)).toBeNull();
  });
});
