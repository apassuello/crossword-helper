/**
 * Fill an area in the real App (plan of 2026-12-18, item B, step 2,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): the fill shows in grey over cells
 * that stay empty, Accept writes it as one undo step, and whole-grid autofill ends it.
 * Real App, real hooks; only the API client and storage are spied. That the cells are still empty is
 * read from the document handed to `storage.save`: in the page a grey letter and a written one
 * differ by `data-preview` alone.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import { cells, openTool, saveGrid, savedDoc, spyApp, undoBtn, waitForBlank15 } from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const FIRST = {
  word: 'CAT',
  letters: [
    { row: 0, col: 0, letter: 'C' },
    { row: 0, col: 1, letter: 'A' },
    { row: 1, col: 0, letter: 'O' },
  ],
  seconds: 1.5,
};
const textOf = (nodes) => Array.from(nodes).map((el) => el.textContent);
const grey = (c) => textOf(c.querySelectorAll('.xw-cell-letter[data-preview="true"]'));
const written = (c) => textOf(c.querySelectorAll('.xw-cell-letter:not([data-preview])'));
const savedLetters = (n) => savedDoc(n).grid.flat().map((cell) => cell.letter).filter(Boolean);

let stream;

beforeEach(() => {
  stream = null;
  spyApp();
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'startAreaFill').mockResolvedValue({ task_id: 'area-1', progress_url: '/api/progress/area-1' });
  vi.spyOn(api, 'cancelFill').mockResolvedValue({ success: true });
  api.openProgress.mockImplementation((taskId, handlers) => {
    stream = { taskId, ...handlers, close: vi.fn() };
    return stream;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function firstFillShown() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitForBlank15(container);
  await user.click(cells(container)[0]);
  await openTool(user, /^autofill$/i);
  await user.click(await screen.findByRole('button', { name: 'Fill this area' }));
  await waitFor(() => expect(stream).not.toBeNull());
  act(() => stream.onEvent({ status: 'running', progress: 20, message: 'Alternative found', data: { alternative: FIRST } }));
  return { user, container };
}

describe('Fill an area in the App', () => {
  it('asks about the selected entry and its crossings, and shows the first fill over cells still empty', async () => {
    const { user, container } = await firstFillShown();

    const asked = api.startAreaFill.mock.calls[0][0];
    expect(asked.size).toBe(15);
    expect(asked.wordlists).toEqual(['comprehensive']);
    expect(asked.cells).toHaveLength(225); // blank 15x15: every column crosses the first row

    expect(grey(container)).toEqual(['C', 'A', 'O']);
    expect(written(container)).toEqual([]);
    expect(undoBtn()).toBeDisabled();
    await saveGrid(user);
    expect(savedLetters(0)).toEqual([]);
    expect(grey(container)).toEqual(['C', 'A', 'O']);
  });

  it('Accept writes the fill and ends the search; one Undo empties the cells again', async () => {
    const { user, container } = await firstFillShown();

    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(written(container)).toEqual(['C', 'A', 'O']);
    expect(grey(container)).toEqual([]);
    expect(api.cancelFill).toHaveBeenCalledWith('area-1');
    await saveGrid(user);
    expect(savedLetters(0)).toEqual(['C', 'A', 'O']);

    await user.click(undoBtn());
    expect(written(container)).toEqual([]);
    expect(grey(container)).toEqual([]);
    expect(undoBtn()).toBeDisabled();
  });

  it('Discard leaves the grid as it was, with nothing to undo', async () => {
    const { user, container } = await firstFillShown();

    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(grey(container)).toEqual([]);
    expect(written(container)).toEqual([]);
    expect(undoBtn()).toBeDisabled();
  });

  it('starting whole-grid autofill drops the fill shown and ends its command', async () => {
    const { user, container } = await firstFillShown();

    await user.click(screen.getByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(grey(container)).toEqual([]));
    expect(api.cancelFill).toHaveBeenCalledWith('area-1');
    expect(storage.save).not.toHaveBeenCalled();
  });
});
