/**
 * The counts on the grid in the real App (plan of 2026-12-18, item A,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): an open entry with few words
 * left carries its count, the rail names the tightest entry and a click selects it, and the rail
 * shows the grid's counts beside the limits of its size.
 * Real App, real hooks, real timers; only the API client is spied.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const marks = (c) => [...c.querySelectorAll('[data-entry-count]')].map((m) => m.textContent);
const railStat = (c, label) =>
  [...c.querySelectorAll('.xw-rail-stat')].find((row) => row.firstChild.textContent === label);
const SLOW = { timeout: 3000 };
const CELL = 38;
const PAD = 12;

// The blank 15x15: 1 Across has 7 words left, 4 Down has 3 and 1 Down has plenty.
const COUNTS = [
  { row: 0, col: 0, direction: 'across', count: 7 },
  { row: 0, col: 0, direction: 'down', count: 250 },
  { row: 0, col: 3, direction: 'down', count: 3 },
];
const CLEAR = { success: true, refuted: false, entry: null, counts: COUNTS, tightest: COUNTS[2] };
const DEAD = {
  success: true,
  refuted: true,
  entry: {
    row: 0,
    col: 0,
    direction: 'across',
    length: 15,
    pattern: 'Q??????????????',
    cells: Array.from({ length: 15 }, (_, c) => [0, c]),
  },
  counts: [],
  tightest: null,
};

let store;

beforeEach(() => {
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' }],
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1, '(0,3)': 4 } });
  vi.spyOn(api, 'validateGrid').mockResolvedValue({
    valid: true,
    word_count: 30,
    three_letter_word_count: 0,
    black_square_count: 0,
    limits: { word_ceiling: 78, black_limit: 38, three_letter_words: 20 },
    warnings: [],
    suggestions: [],
  });
  // A grid with a letter typed in is a dead end; an empty one is not.
  vi.spyOn(api, 'checkFill').mockImplementation(async ({ grid, takeBack }) => {
    if (!grid.flat().some((ch) => /[A-Z]/.test(ch))) return CLEAR;
    return takeBack ? { ...DEAD, take_back: [], take_back_timed_out: false } : DEAD;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function setup() {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  await waitFor(() => expect(marks(view.container)).toHaveLength(2), SLOW);
  return { user, ...view };
}

describe('the counts on the grid in the App', () => {
  it('an entry with fewer than 100 words left carries its count; a roomier one shows nothing', async () => {
    const { container } = await setup();
    expect(marks(container).sort()).toEqual(['7▸', '▾3']);
  });

  it('the rail names the tightest entry by its number, and a click selects it in its direction', async () => {
    const { user, container } = await setup();
    const button = await screen.findByRole('button', { name: 'Tightest entry: 4 Down, 3 words' });

    await user.click(button);

    const ring = container.querySelector('rect[stroke="var(--accent)"]');
    expect(Number(ring.getAttribute('x'))).toBe(PAD + 3 * CELL + 1);
    expect(Number(ring.getAttribute('y'))).toBe(PAD + 1);
    // Down: a letter typed there moves the focus one row down, in the same column.
    await user.keyboard('S');
    const moved = container.querySelector('rect[stroke="var(--accent)"]');
    expect(Number(moved.getAttribute('x'))).toBe(PAD + 3 * CELL + 1);
    expect(Number(moved.getAttribute('y'))).toBe(PAD + CELL + 1);
  });

  it('a dead end takes the counts and the tightest entry off the screen', async () => {
    const { user, container } = await setup();
    await user.click(cells(container)[0]);
    await user.keyboard('Q');

    await waitFor(() => expect(container.querySelectorAll('[data-dead-end="true"]')).toHaveLength(15), SLOW);
    expect(marks(container)).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Tightest entry/ })).toBeNull();
  });

  it('the counts of one size are not shown for another: a new 11x11 waits for its own answer', async () => {
    const { user, container } = await setup();
    await waitFor(() => expect(railStat(container, 'Words').lastChild.textContent).toBe('30/78'));
    // The answer for the next grid never comes.
    api.validateGrid.mockImplementation(() => new Promise(() => {}));

    await user.click(screen.getByRole('button', { name: '11×11' }));

    await waitFor(() => expect(cells(container)).toHaveLength(121));
    expect(railStat(container, 'Words').lastChild.textContent).toBe('–');
    expect(railStat(container, 'Black').lastChild.textContent).toBe('0·0.0%');
    expect(railStat(container, '3-letter')).toBeUndefined();
  });

  it('the rail shows the counts of the validation answer beside the limits of the size', async () => {
    const { container } = await setup();
    await waitFor(() => expect(railStat(container, 'Words').lastChild.textContent).toBe('30/78'));
    expect(railStat(container, 'Black').lastChild.textContent).toBe('0/38');
    expect(railStat(container, '3-letter').lastChild.textContent).toBe('0/20');
  });
});
