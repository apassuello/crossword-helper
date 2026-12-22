/**
 * Point 10 of docs/superpowers/plans/2026-12-22-swap-and-flip.md, past the disabled buttons:
 * "Neither does anything while an autofill runs or Apply All places words." The Grid tool's panel
 * is replaced by a probe, and the handlers App hands it are called directly.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import {
  cells,
  entryOf,
  spyApp,
  rail,
  openTool,
  openClues,
  clueInputs,
  undoBtn,
} from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const probe = vi.hoisted(() => ({ grid: null, theme: null }));
vi.mock('../components/bench/GridPanel', () => ({
  default: (props) => {
    if (props) probe.grid = props;
    return <div />;
  },
  NEW_GRID_SIZES: [11, 15, 21],
}));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    if (props) probe.theme = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

beforeEach(() => {
  spyApp({ startFill: () => Promise.resolve({ task_id: 't1', ceiling_seconds: 300 }) });
  probe.grid = null;
  probe.theme = null;
  // The server's numbering never answers, so the numbers on screen are the app's own.
  vi.spyOn(api, 'numberGrid').mockImplementation(() => new Promise(() => {}));
});
afterEach(() => vi.restoreAllMocks());

// The plan's example, START and COMET marked.
const START = ['START', '.#...', '.....', '...#.', 'COMET'];
const SWAPPED = ['COMET', '.#...', '.....', '...#.', 'START'];
const FLIPPED = ['COMET', '...#.', '.....', '.#...', 'START'];
const MARKS = ['*****', '.....', '.....', '.....', '*****'];

const screenRows = (container) =>
  [...cells(container)]
    .map((hit) => {
      const square = hit.parentElement;
      if (square.querySelector('rect[fill="var(--ink)"]')) return '#';
      return square.querySelector('.xw-cell-letter')?.textContent || '.';
    })
    .join('')
    .match(/.{1,5}/g);

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const TOAST = /^(Swapped|Flipped|Not swapped|Not flipped)/;

const load = async () => {
  const edits = {};
  START.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      edits[`${r},${c}`] = {
        letter: ch === '#' || ch === '.' ? '' : ch,
        isBlack: ch === '#',
        isThemeLocked: MARKS[r][c] === '*',
      };
    })
  );
  const clues = {
    '0,0,across': { text: 'Opening', answer: 'START' },
    '4,0,across': { text: 'Closing', answer: 'COMET' },
  };
  storage.load.mockResolvedValue(entryOf('R', 'Repair', 5, edits, { clues }));
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(screenRows(view.container)).toEqual(START));
  return { user, ...view };
};

/** 1 Across and 9 Across are inputs 0 and 4 of the Clues tool. */
const acrossClues = async (user) => {
  await openClues(user);
  return [clueInputs()[0].value, clueInputs()[4].value];
};

const MOVES = [
  [
    'a swap',
    (panel) =>
      panel.onSwapThemeWords(
        { row: 0, col: 0, direction: 'across', word: 'START' },
        { row: 4, col: 0, direction: 'across', word: 'COMET' }
      ),
    SWAPPED,
    'Swapped START and COMET.',
  ],
  ['a flip', (panel) => panel.onFlipGrid('top-bottom'), FLIPPED, 'Flipped top to bottom.'],
];

const call = async (move) => {
  act(() => {
    move(probe.grid);
  });
  await flush();
};

/** The control: with nothing running, the same call moves the grid and is an Undo step. */
const movesNow = async (user, container, move, moved, toast) => {
  await openTool(user, 'Grid');
  await call(move);
  expect(screenRows(container)).toEqual(moved);
  expect(screen.getByText(toast)).toBeInTheDocument();
  expect(await acrossClues(user)).toEqual(['Closing', 'Opening']);
  expect(undoBtn()).toBeEnabled();
};

/** Nothing moved: the grid, the clues, and no toast. */
const nothingMoved = async (user, container) => {
  expect(screenRows(container)).toEqual(START);
  expect(screen.queryByText(TOAST)).toBeNull();
  expect(await acrossClues(user)).toEqual(['Opening', 'Closing']);
  expect(screenRows(container)).toEqual(START);
};

describe('the move handlers do nothing while something else is writing (point 10)', () => {
  it.each(MOVES)('%s, while an autofill runs', async (_name, move, moved, toast) => {
    const { user, container } = await load();
    vi.spyOn(api, 'cancelFill').mockResolvedValue({});
    await openTool(user, 'Autofill');
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(api.openProgress).toHaveBeenCalled());
    probe.grid = null;
    await openTool(user, 'Grid'); // the panel, mounted anew, holds the handlers of the running state
    expect(probe.grid).not.toBeNull();
    await call(move);
    await nothingMoved(user, container);

    await openTool(user, 'Autofill');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await flush();
    expect(undoBtn()).toBeDisabled(); // no step was recorded
    await movesNow(user, container, move, moved, toast);
  });

  it.each(MOVES)('%s, while Apply All places words', async (_name, move, moved, toast) => {
    const { user, container } = await load();
    await openTool(user, 'Theme');
    await waitFor(() => expect(probe.theme).not.toBeNull());
    const { onBatchBegin, onBatchEnd } = probe.theme;
    let token;
    act(() => {
      token = onBatchBegin();
    });
    probe.grid = null;
    await user.click(rail('Grid'));
    expect(probe.grid).not.toBeNull();
    await call(move);
    await nothingMoved(user, container);

    act(() => onBatchEnd(token));
    await flush();
    expect(undoBtn()).toBeDisabled(); // the batch holds no change
    await movesNow(user, container, move, moved, toast);
  });
});
