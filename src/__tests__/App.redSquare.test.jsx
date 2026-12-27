/**
 * The red square in the real App (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md,
 * section 4): every way of writing letters tells the check which squares it wrote, and the square the
 * check names is red. The panels are probes that expose the props App hands them; only the API is spied.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const probes = vi.hoisted(() => ({}));
vi.mock('../components/bench/RankedWords', () => ({ default: (props) => { probes.ranked = props; return null; } }));
vi.mock('../components/PatternMatcher', () => ({ default: (props) => { probes.pattern = props; return null; } }));
vi.mock('../components/ImportPanel', () => ({ default: (props) => { probes.importing = props; return null; } }));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => { probes.theme = props; return null; },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

const SLOW = { timeout: 3000 };
const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const red = (c) => c.querySelectorAll('[data-went-dead="true"]');
const amber = (c) => c.querySelectorAll('[data-dead-end="true"]');
const FIRST_ACROSS = {
  row: 0, col: 0, direction: 'across', length: 15, pattern: 'Q??????????????',
  cells: Array.from({ length: 15 }, (_, c) => [0, c]),
};
const DEAD = { success: true, refuted: true, entry: FIRST_ACROSS };

let checkSpy;
const lastWritten = () => checkSpy.mock.calls.filter(([q]) => q.takeBack).at(-1)?.[0].written;

beforeEach(() => {
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [] });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1 } });
  // A grid with a letter is a dead end, made by the first square written.
  checkSpy = vi.spyOn(api, 'checkFill').mockImplementation(async ({ grid, takeBack, written }) => {
    if (!grid.flat().some((ch) => /[A-Z]/.test(ch))) return { success: true, refuted: false, entry: null };
    if (!takeBack) return DEAD;
    const square = written ? { went_dead_at: { row: written[0][0], col: written[0][1] }, went_dead_timed_out: false } : {};
    return { ...DEAD, take_back: [], take_back_timed_out: false, ...square };
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function setup(tool) {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  await waitFor(() => expect(view.container.querySelector('p.xw-fill-check').textContent).toBe('No dead end found.'), SLOW);
  if (tool) await user.click(screen.getByRole('button', { name: tool }));
  return { user, ...view };
}

describe('the red square in the App', () => {
  it('letters typed in a burst are told in the order typed, and the square named is red among the amber', async () => {
    const { user, container } = await setup();
    await user.click(cells(container)[0]);
    await user.keyboard('QXZ');
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
    expect(lastWritten()).toEqual([[0, 0, ''], [0, 1, ''], [0, 2, '']]);
    expect(amber(container)).toHaveLength(14);
  });

  it('a word clicked in the Search list, ranked or matched, tells its squares', async () => {
    const { user, container } = await setup(/^search$/i);
    await user.click(cells(container)[0]);
    act(() => probes.ranked.onSelectWord('CAT', { row: 0, col: 3, direction: 'down' }));
    await waitFor(() => expect(lastWritten()).toEqual([[0, 3, ''], [1, 3, ''], [2, 3, '']]), SLOW);
    act(() => probes.pattern.onSelectWord('OX'));
    await waitFor(
      () => expect(lastWritten()).toEqual([[0, 3, ''], [1, 3, ''], [2, 3, ''], [0, 0, ''], [0, 1, '']]),
      SLOW
    );
  });

  it('a theme word that is applied tells its squares, black squares and all', async () => {
    const { container } = await setup(/^theme$/i);
    const sentGrid = probes.theme.grid;
    const reply = sentGrid.map((row, r) => row.map((cell, c) => {
      if (r === 0 && c < 3) return { ...cell, letter: 'CAT'[c], isThemeLocked: true };
      return r === 0 && c === 3 ? { ...cell, isBlack: true } : cell;
    }));
    act(() => {
      probes.theme.onApplyPlacement(reply, { word: 'CAT' }, { sentGrid, docEpoch: probes.theme.docEpoch, addedBlackSquares: [[0, 3]] });
    });
    await waitFor(() => expect(lastWritten()).toEqual([[0, 0, ''], [0, 1, ''], [0, 2, '']]), SLOW);
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
  });

  it('an undo that leaves a dead end reddens nothing', async () => {
    const { user, container } = await setup();
    await user.click(cells(container)[0]);
    await user.keyboard('Q');
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
    await user.keyboard('X');
    await waitFor(() => expect(lastWritten()).toHaveLength(2), SLOW);
    await user.click(screen.getByRole('button', { name: /undo/i }));
    expect(red(container)).toHaveLength(0);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    await waitFor(() => expect(lastWritten()).toBeUndefined(), SLOW);
    expect(red(container)).toHaveLength(0);
  });

  it('a letter typed right after an undo does not bring the old red square back', async () => {
    const { user, container } = await setup();
    await user.click(cells(container)[0]);
    await user.keyboard('Q');
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
    await user.click(screen.getByRole('button', { name: /undo/i }));
    await user.click(cells(container)[30]);
    await user.keyboard('A');
    expect(red(container)).toHaveLength(0);
    await waitFor(() => expect(lastWritten()).toEqual([[2, 0, '']]), SLOW);
  });

  it('an import of a grid with the same letters reddens nothing', async () => {
    const { user, container } = await setup(/^import$/i);
    await user.click(cells(container)[0]);
    await user.keyboard('Q');
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
    const same = Array.from({ length: 15 }, (_, r) =>
      Array.from({ length: 15 }, (__, c) => ({ letter: r + c === 0 ? 'Q' : '', isBlack: false, number: null }))
    );
    act(() => probes.importing.onImport({ grid: same, size: 15 }));
    expect(red(container)).toHaveLength(0);
    await waitFor(() => expect(lastWritten()).toBeUndefined(), SLOW);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    expect(red(container)).toHaveLength(0);
  });

  it('a redo reddens nothing', async () => {
    const { user, container } = await setup();
    await user.click(cells(container)[0]);
    await user.keyboard('QX');
    await waitFor(() => expect(red(container)).toHaveLength(1), SLOW);
    await user.click(screen.getByRole('button', { name: /undo/i }));
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    const asked = checkSpy.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /redo/i }));
    await waitFor(() => expect(checkSpy.mock.calls.slice(asked).some(([q]) => q.takeBack)).toBe(true), SLOW);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    expect(lastWritten()).toBeUndefined();
    expect(red(container)).toHaveLength(0);
  });
});
