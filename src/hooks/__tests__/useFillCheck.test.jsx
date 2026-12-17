/**
 * Tests for useFillCheck (milestone 2 core plan, docs/superpowers/plans/2026-12-17-milestone-2-core.md):
 * half a second after the last edit the grid is checked, and an answer belongs only to the grid it
 * was asked for.
 *
 * Conventions as in useNumbering.test.jsx: fake timers, `vi.spyOn(api, ...)`, `renderHook`/`act`,
 * and a deferred promise for the out-of-order cases.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFillCheck, FILL_CHECK_WAIT_MS, FILL_CHECK_LIMIT_MS } from '../useFillCheck';
import { api } from '../../api/client';
import { gridFromRows } from './gridFixtures';

const ROWS = ['...#.', '...#.', '.....', '#....', '.#...'];
const ENTRY = {
  row: 2,
  col: 0,
  direction: 'across',
  length: 5,
  pattern: '?????',
  cells: [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]],
};
const DEAD = { success: true, refuted: true, entry: ENTRY };
const CLEAR = { success: true, refuted: false, entry: null };

const d = () => {
  let resolve;
  let reject;
  const p = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { p, resolve, reject };
};

const withLetter = (rows, r, c, ch) =>
  rows.map((row, i) => (i === r ? row.slice(0, c) + ch + row.slice(c + 1) : row));

const props = (overrides = {}) => ({
  grid: gridFromRows(ROWS),
  gridSize: 5,
  wordlists: ['comprehensive'],
  enabled: true,
  ...overrides,
});

const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useFillCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks half a second after the grid appears, with the grid as the CLI reads it and the ticked lists', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const grid = gridFromRows(withLetter(ROWS, 0, 4, 'a'));
    renderHook((p) => useFillCheck(p), { initialProps: props({ grid, wordlists: ['comprehensive', 'core/crosswordese'] }) });

    await wait(FILL_CHECK_WAIT_MS - 1);
    expect(checkFill).not.toHaveBeenCalled();
    await wait(1);
    expect(checkFill).toHaveBeenCalledTimes(1);
    expect(checkFill).toHaveBeenCalledWith({
      grid: [
        ['.', '.', '.', '#', 'A'],
        ['.', '.', '.', '#', '.'],
        ['.', '.', '.', '.', '.'],
        ['#', '.', '.', '.', '.'],
        ['.', '#', '.', '.', '.'],
      ],
      size: 5,
      wordlists: ['comprehensive', 'core/crosswordese'],
    });
  });

  it('edits made within the wait become one question, about the last grid', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const { rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(300);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, 'S')) }));
    await wait(300);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, 'P')) }));
    await wait(FILL_CHECK_WAIT_MS - 1);
    expect(checkFill).not.toHaveBeenCalled();
    await wait(1);
    expect(checkFill).toHaveBeenCalledTimes(1);
    expect(checkFill.mock.calls[0][0].grid[0][0]).toBe('P');
  });

  it('a dead end gives the entry and its cells', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue(DEAD);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    expect(result.current.status).toBe('waiting');
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');
    expect(result.current.entry).toEqual(ENTRY);
    expect([...result.current.deadCells].sort()).toEqual(['2-0', '2-1', '2-2', '2-3', '2-4']);
  });

  it('no dead end gives no cells', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
    expect(result.current.entry).toBeNull();
    expect(result.current.deadCells.size).toBe(0);
  });

  it('an edit takes the last answer off the screen at once: it was about another grid', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue(DEAD);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');

    rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
    expect(result.current.status).toBe('waiting');
    expect(result.current.entry).toBeNull();
    expect(result.current.deadCells.size).toBe(0);
  });

  it('an answer older than the last edit is dropped', async () => {
    const first = d();
    const second = d();
    const checkFill = vi
      .spyOn(api, 'checkFill')
      .mockReturnValueOnce(first.p)
      .mockReturnValueOnce(second.p);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS); // the first question is out
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
    await wait(FILL_CHECK_WAIT_MS); // the second is out too
    expect(checkFill).toHaveBeenCalledTimes(2);

    await act(async () => {
      first.resolve(DEAD);
    });
    expect(result.current.status).toBe('waiting');
    expect(result.current.deadCells.size).toBe(0);

    await act(async () => {
      second.resolve(CLEAR);
    });
    expect(result.current.status).toBe('clear');
  });

  it('an answer for a grid the user has gone back to is still dropped once a newer edit was made', async () => {
    const first = d();
    vi.spyOn(api, 'checkFill').mockReturnValueOnce(first.p).mockResolvedValue(CLEAR);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
    rerender(props()); // back to the first grid, before the new wait is over
    await act(async () => {
      first.resolve(DEAD);
    });
    expect(result.current.status).toBe('waiting');
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
  });

  it('an error is "unchecked", never an answer', async () => {
    vi.spyOn(api, 'checkFill').mockRejectedValue(new Error('boom'));
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('unchecked');
    expect(result.current.deadCells.size).toBe(0);
  });

  it('an answer that is not a verdict is "unchecked"', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue({});
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('unchecked');
  });

  it('five seconds without an answer is "unchecked"; the answer still counts if it comes for the same grid', async () => {
    const slow = d();
    vi.spyOn(api, 'checkFill').mockReturnValue(slow.p);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS + FILL_CHECK_LIMIT_MS - 1);
    expect(result.current.status).toBe('waiting');
    await wait(1);
    expect(result.current.status).toBe('unchecked');

    await act(async () => {
      slow.resolve(DEAD);
    });
    expect(result.current.status).toBe('dead');
  });

  it('the five-second limit of a dropped question changes nothing', async () => {
    const slow = d();
    vi.spyOn(api, 'checkFill').mockReturnValueOnce(slow.p).mockResolvedValue(CLEAR);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS + 1000);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
    await wait(FILL_CHECK_LIMIT_MS);
    expect(result.current.status).toBe('clear');
  });

  it('a letter, a black square and a change of lists each ask again', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const { rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, 'S')) }));
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, '#')) }));
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, '#')), wordlists: ['core/crosswordese'] }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(4);
    expect(checkFill.mock.calls[2][0].grid[0][0]).toBe('#');
    expect(checkFill.mock.calls[3][0].wordlists).toEqual(['core/crosswordese']);
  });

  it('a new grid object with the same letters and black squares does not ask again or drop the answer', async () => {
    // Renumbering, a red mark or a lock rewrites the grid without changing what the check reads.
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(DEAD);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    const renumbered = gridFromRows(ROWS).map((row) => row.map((cell) => ({ ...cell, number: 7, isError: true })));
    rerender(props({ grid: renumbered, wordlists: ['comprehensive'] }));
    expect(result.current.status).toBe('dead');
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(1);
  });

  it('switched off it asks nothing and shows nothing; switched on it checks the grid as it is then', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(DEAD);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props({ enabled: false }) });
    await wait(FILL_CHECK_WAIT_MS * 3);
    expect(checkFill).not.toHaveBeenCalled();
    expect(result.current.status).toBe('off');

    const later = gridFromRows(withLetter(ROWS, 0, 0, 'S'));
    rerender(props({ enabled: false, grid: later }));
    rerender(props({ enabled: true, grid: later }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(1);
    expect(checkFill.mock.calls[0][0].grid[0][0]).toBe('S');
    expect(result.current.status).toBe('dead');
  });

  it('switching it off drops the answer shown and the one on its way', async () => {
    const slow = d();
    vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockReturnValueOnce(slow.p);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');

    const edited = gridFromRows(withLetter(ROWS, 4, 4, 'Y'));
    rerender(props({ grid: edited }));
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ grid: edited, enabled: false }));
    expect(result.current.status).toBe('off');
    expect(result.current.deadCells.size).toBe(0);
    await act(async () => {
      slow.resolve(DEAD);
    });
    expect(result.current.status).toBe('off');
    expect(result.current.deadCells.size).toBe(0);
  });

  it('a question asked before it was switched off is not answered after it is switched on again', async () => {
    // An autofill run switches it off and on; nothing asked before the run may land after it.
    const first = d();
    const checkFill = vi.spyOn(api, 'checkFill').mockReturnValueOnce(first.p).mockResolvedValue(CLEAR);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ enabled: false }));
    rerender(props());
    await act(async () => {
      first.resolve(DEAD);
    });
    expect(result.current.status).toBe('waiting');
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('clear');
  });

  it('no grid, no question', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props({ grid: null }) });
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).not.toHaveBeenCalled();
    expect(result.current.status).toBe('off');
  });
});
