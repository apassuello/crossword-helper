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
const WORD = {
  row: 0,
  col: 4,
  direction: 'down',
  length: 5,
  pattern: 'ARISE',
  cells: [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]],
};
const DEAD_WITH_WORDS = { ...DEAD, take_back: [WORD], take_back_timed_out: false };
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
    expect(checkFill).toHaveBeenCalledTimes(2);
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
    expect(checkFill).toHaveBeenCalledTimes(2);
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
      .mockReturnValueOnce(second.p)
      .mockResolvedValue(CLEAR);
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

  it('gives the question it has answered only while there is no dead end', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValueOnce(CLEAR).mockResolvedValue(DEAD);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props({ minScore: 50 }) });
    expect(result.current.checked).toBeNull();
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.checked).toEqual(checkFill.mock.calls[0][0]);

    rerender(props({ minScore: 50, grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
    expect(result.current.checked).toBeNull();
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');
    expect(result.current.checked).toBeNull();
  });

  describe('the squares that would free the grid', () => {
    const SQUARES = [{ row: 2, col: 0 }, { row: 2, col: 4 }];
    const WITH_SQUARES = { ...DEAD_WITH_WORDS, free_squares: SQUARES, free_squares_timed_out: false };

    it('come in the same second answer as the words to take back', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockResolvedValueOnce(WITH_SQUARES);
      const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill).toHaveBeenCalledTimes(2);
      expect('freeSquares' in checkFill.mock.calls[0][0]).toBe(false);
      expect(result.current.freeSquares).toEqual(SQUARES);
      expect(result.current.takeBack).toEqual([WORD]);
    });

    it('are none when the answer has none, and leave with the grid they were asked for', async () => {
      vi.spyOn(api, 'checkFill')
        .mockResolvedValueOnce(DEAD)
        .mockResolvedValueOnce(DEAD_WITH_WORDS)
        .mockResolvedValueOnce(DEAD)
        .mockResolvedValueOnce(WITH_SQUARES)
        .mockResolvedValue(CLEAR);
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      expect(result.current.freeSquares).toEqual([]);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.takeBack).toEqual([WORD]);
      expect(result.current.freeSquares).toEqual([]);

      rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.freeSquares).toEqual(SQUARES);
      rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Z')) }));
      expect(result.current.freeSquares).toEqual([]);
    });
  });

  describe('the words to take back', () => {
    it('after a dead end it asks once more, about the same grid, and gives the words', async () => {
      const checkFill = vi
        .spyOn(api, 'checkFill')
        .mockResolvedValueOnce(DEAD)
        .mockResolvedValueOnce(DEAD_WITH_WORDS);
      const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);

      expect(checkFill).toHaveBeenCalledTimes(2);
      const [first, second] = checkFill.mock.calls.map((call) => call[0]);
      expect('takeBack' in first).toBe(false);
      expect(second).toEqual({ ...first, takeBack: true, freeSquares: true });
      expect(result.current.status).toBe('dead');
      expect(result.current.entry).toEqual(ENTRY);
      expect(result.current.takeBack).toEqual([WORD]);
    });

    it('the dead entry is shown while the words are still on their way', async () => {
      const words = d();
      vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockReturnValueOnce(words.p);
      const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      expect(result.current.deadCells.size).toBe(5);
      expect(result.current.takeBack).toEqual([]);

      await act(async () => {
        words.resolve(DEAD_WITH_WORDS);
      });
      expect(result.current.takeBack).toEqual([WORD]);
      expect(result.current.entry).toEqual(ENTRY);
    });

    it('no dead end asks for no words to take back and names none', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
      const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill).toHaveBeenCalledTimes(2);
      expect(checkFill.mock.calls.some(([q]) => q.takeBack)).toBe(false);
      expect(result.current.takeBack).toEqual([]);
    });

    it('words that arrive after a newer edit are dropped', async () => {
      const words = d();
      vi.spyOn(api, 'checkFill')
        .mockResolvedValueOnce(DEAD)
        .mockReturnValueOnce(words.p)
        .mockResolvedValue(CLEAR);
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');

      rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
      expect(result.current.takeBack).toEqual([]);
      await act(async () => {
        words.resolve(DEAD_WITH_WORDS);
      });
      expect(result.current.status).toBe('waiting');
      expect(result.current.takeBack).toEqual([]);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('clear');
      expect(result.current.takeBack).toEqual([]);
    });

    it('words asked before it was switched off do not land after it is switched on again', async () => {
      const words = d();
      vi.spyOn(api, 'checkFill')
        .mockResolvedValueOnce(DEAD)
        .mockReturnValueOnce(words.p)
        .mockResolvedValueOnce(DEAD)
        .mockReturnValue(new Promise(() => {}));
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ enabled: false }));
      rerender(props());
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');

      await act(async () => {
        words.resolve(DEAD_WITH_WORDS);
      });
      expect(result.current.takeBack).toEqual([]);
    });

    it('an error, or an answer without words, leaves the dead entry as it is', async () => {
      vi.spyOn(api, 'checkFill')
        .mockResolvedValueOnce(DEAD)
        .mockRejectedValueOnce(new Error('boom'))
        .mockResolvedValueOnce(DEAD)
        .mockResolvedValueOnce({ success: true, refuted: true, entry: ENTRY });
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      expect(result.current.takeBack).toEqual([]);

      rerender(props({ grid: gridFromRows(withLetter(ROWS, 4, 4, 'Y')) }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      expect(result.current.takeBack).toEqual([]);
    });

    it('the five-second limit does not turn a dead end into "unchecked" while the words are awaited', async () => {
      vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockReturnValueOnce(new Promise(() => {}));
      const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      await wait(FILL_CHECK_LIMIT_MS + 1);
      expect(result.current.status).toBe('dead');
    });
  });

  describe('the red square', () => {
    const typed = (rows, r, c, ch) => gridFromRows(withLetter(rows, r, c, ch));
    const EMPTY = gridFromRows(ROWS);
    const ONE = typed(ROWS, 2, 0, 'Q');
    const TWO = typed(withLetter(ROWS, 2, 0, 'Q'), 0, 0, 'S');
    const deadAt = (row, col) => ({ ...DEAD_WITH_WORDS, went_dead_at: { row, col }, went_dead_timed_out: false });

    /**
     * `answer(question)` gives each reply; the empty grid has no dead end and has been checked. As the
     * command does, a reply names a square only when the question carries the squares written.
     */
    const start = async (answer) => {
      const checkFill = vi.spyOn(api, 'checkFill').mockImplementation(async (question) => {
        if (!question.grid.flat().some((ch) => /[A-Z]/.test(ch))) return CLEAR;
        const { went_dead_at: square, ...reply } = await answer(question);
        return question.written ? { ...reply, went_dead_at: square } : reply;
      });
      const view = renderHook((p) => useFillCheck(p), { initialProps: props({ grid: EMPTY }) });
      await wait(FILL_CHECK_WAIT_MS);
      expect(view.result.current.status).toBe('clear');
      const write = (from, to) => {
        act(() => view.result.current.noteLetters(from, to));
        view.rerender(props({ grid: to }));
      };
      return { ...view, checkFill, write };
    };

    it('the second question carries the squares written since there was no dead end, and its answer names one', async () => {
      const { result, checkFill, write } = await start(() => deadAt(2, 0));
      write(EMPTY, ONE);
      write(ONE, TWO);
      expect(result.current.redSquare).toBeNull();
      await wait(FILL_CHECK_WAIT_MS);
      const [, , first, second] = checkFill.mock.calls.map((call) => call[0]);
      expect('written' in first).toBe(false);
      expect(second.written).toEqual([[2, 0, ''], [0, 0, '']]);
      expect(second.takeBack).toBe(true);
      expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
    });

    it('stays while a later letter waits for its answer, and that answer moves it or takes it away', async () => {
      const answers = [deadAt(2, 0), deadAt(0, 0), { ...DEAD_WITH_WORDS, went_dead_at: null, went_dead_timed_out: true }];
      const { result, write } = await start(({ takeBack }) => (takeBack ? answers.shift() : DEAD));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      write(ONE, TWO);
      expect(result.current.status).toBe('waiting');
      expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.redSquare).toEqual({ row: 0, col: 0 });
      const THREE = typed(withLetter(withLetter(ROWS, 2, 0, 'Q'), 0, 0, 'S'), 0, 1, 'S');
      write(TWO, THREE);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.redSquare).toBeNull();
    });

    it('goes at the answer that finds no dead end, and the squares are counted from there', async () => {
      let dead = true;
      const { result, checkFill, write } = await start(() => (dead ? deadAt(2, 0) : CLEAR));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      dead = false;
      write(ONE, TWO);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.redSquare).toBeNull();
      dead = true;
      const THREE = typed(withLetter(withLetter(ROWS, 2, 0, 'Q'), 0, 0, 'S'), 0, 1, 'S');
      write(TWO, THREE);
      expect(result.current.status).toBe('waiting');
      expect(result.current.redSquare).toBeNull(); // the old one does not come back for the wait
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill.mock.calls.at(-1)[0].written).toEqual([[0, 1, '']]);
    });

    it('goes with its document, and so do the squares written, when another with the same letters replaces it', async () => {
      const { result, rerender, checkFill, write } = await start(() => deadAt(2, 0));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
      const same = typed(ROWS, 2, 0, 'Q');
      rerender(props({ grid: same, docEpoch: 1 }));
      expect(result.current.redSquare).toBeNull();
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      expect(result.current.redSquare).toBeNull();

      act(() => result.current.noteLetters(same, TWO));
      rerender(props({ grid: TWO, docEpoch: 1 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill.mock.calls.at(-1)[0].written).toEqual([[0, 0, '']]);
    });

    it('does not appear in a document that replaced the one it was asked for', async () => {
      const late = d();
      const { result, rerender, write } = await start(({ takeBack }) => (takeBack ? late.p : DEAD));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ grid: typed(ROWS, 2, 0, 'Q'), docEpoch: 1 }));
      await act(async () => late.resolve(deadAt(2, 0)));
      expect(result.current.redSquare).toBeNull();
    });

    it('an edit that is not a letter takes it off at once, and asks for no square', async () => {
      const { result, checkFill, write, rerender } = await start(() => deadAt(2, 0));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      const blackened = gridFromRows(withLetter(withLetter(ROWS, 2, 0, 'Q'), 1, 1, '#'));
      rerender(props({ grid: blackened }));
      expect(result.current.redSquare).toBeNull();
      await wait(FILL_CHECK_WAIT_MS);
      expect('written' in checkFill.mock.calls.at(-1)[0]).toBe(false);
      expect(result.current.status).toBe('dead');
      expect(result.current.redSquare).toBeNull();
    });

    const BLACKENED = withLetter(withLetter(ROWS, 2, 0, 'Q'), 1, 1, '#');

    it.each([['on', true], ['off', false]])(
      'does not come back at the next letter after an edit that is not one, made with the check switched %s',
      async (_, enabled) => {
        const { result, checkFill, write, rerender } = await start(() => deadAt(2, 0));
        write(EMPTY, ONE);
        await wait(FILL_CHECK_WAIT_MS);
        expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
        rerender(props({ grid: gridFromRows(BLACKENED), enabled }));
        write(gridFromRows(BLACKENED), typed(BLACKENED, 0, 0, 'S'));
        expect(result.current.status).toBe('waiting');
        expect(result.current.redSquare).toBeNull();
        await wait(FILL_CHECK_WAIT_MS);
        expect(checkFill.mock.calls.at(-1)[0].written).toEqual([[0, 0, '']]);
      }
    );

    it.each([['on', true], ['off', false]])(
      'a redo of letters asks for no square, with the check switched %s at the undo',
      async (_, enabled) => {
        const { result, checkFill, write, rerender } = await start(() => deadAt(2, 0));
        write(EMPTY, ONE);
        write(ONE, TWO);
        await wait(FILL_CHECK_WAIT_MS);
        expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
        rerender(props({ grid: ONE, enabled }));
        rerender(props({ grid: TWO }));
        expect(result.current.redSquare).toBeNull();
        await wait(FILL_CHECK_WAIT_MS);
        expect(result.current.status).toBe('dead');
        expect('written' in checkFill.mock.calls.at(-1)[0]).toBe(false);
      }
    );

    it('a square named after a newer letter is dropped', async () => {
      const late = d();
      const { result, write } = await start(({ takeBack }) => (takeBack ? late.p : DEAD));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      write(ONE, TWO);
      await act(async () => {
        late.resolve(deadAt(2, 0));
      });
      expect(result.current.status).toBe('waiting');
      expect(result.current.redSquare).toBeNull();
    });

    it('a second question that fails, or an answer that names no square, leaves none', async () => {
      let fails = false;
      const { result, write } = await start(async ({ takeBack }) => {
        if (takeBack && fails) throw new Error('no answer');
        return takeBack ? deadAt(2, 0) : DEAD;
      });
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.redSquare).toEqual({ row: 2, col: 0 });
      fails = true;
      write(ONE, TWO);
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('dead');
      expect(result.current.redSquare).toBeNull();
    });

    it('is not shown while the check is switched off', async () => {
      const { result, write, rerender } = await start(() => deadAt(2, 0));
      write(EMPTY, ONE);
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ grid: ONE, enabled: false }));
      expect(result.current.redSquare).toBeNull();
    });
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
    expect(checkFill).toHaveBeenCalledTimes(8);
    expect(checkFill.mock.calls[4][0].grid[0][0]).toBe('#');
    expect(checkFill.mock.calls[6][0].wordlists).toEqual(['core/crosswordese']);
  });

  describe('the minimum score', () => {
    it('is sent with the question only when there is one, and the take-back question carries it too', async () => {
      const checkFill = vi
        .spyOn(api, 'checkFill')
        .mockResolvedValueOnce(CLEAR)
        .mockResolvedValueOnce(CLEAR)
        .mockResolvedValueOnce(DEAD)
        .mockResolvedValueOnce(DEAD_WITH_WORDS);
      const { rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect('minScore' in checkFill.mock.calls[0][0]).toBe(false);

      rerender(props({ minScore: 50 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill).toHaveBeenCalledTimes(4);
      expect(checkFill.mock.calls[2][0].minScore).toBe(50);
      expect(checkFill.mock.calls[3][0]).toEqual({ ...checkFill.mock.calls[2][0], takeBack: true, freeSquares: true });
    });

    it('a change of the figure, or of the box, asks again and drops the old answer at once', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
      await wait(FILL_CHECK_WAIT_MS);
      expect(result.current.status).toBe('clear');

      rerender(props({ minScore: 30 }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ minScore: 40 }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ minScore: null }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill).toHaveBeenCalledTimes(8);
      expect(checkFill.mock.calls.map((c) => c[0].minScore)).toEqual([undefined, undefined, 30, 30, 40, 40, undefined, undefined]);
    });

    it('the short-entry cut-off is sent only when there is one, and a change of it asks again', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
      const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props({ minScore: 50 }) });
      await wait(FILL_CHECK_WAIT_MS);
      expect('anyScoreUpTo' in checkFill.mock.calls[0][0]).toBe(false);

      rerender(props({ minScore: 50, anyScoreUpTo: 4 }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ minScore: 50, anyScoreUpTo: 3 }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      rerender(props({ minScore: 50, anyScoreUpTo: null }));
      expect(result.current.status).toBe('waiting');
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill).toHaveBeenCalledTimes(8);
      expect(checkFill.mock.calls.map((c) => c[0].anyScoreUpTo)).toEqual([undefined, undefined, 4, 4, 3, 3, undefined, undefined]);
    });

    it('the take-back question carries the cut-off too', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockResolvedValueOnce(DEAD_WITH_WORDS);
      renderHook((p) => useFillCheck(p), { initialProps: props({ minScore: 50, anyScoreUpTo: 4 }) });
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill.mock.calls[1][0]).toEqual({ ...checkFill.mock.calls[0][0], takeBack: true, freeSquares: true });
      expect(checkFill.mock.calls[1][0].anyScoreUpTo).toBe(4);
    });

    it('a minimum of 0 is a minimum', async () => {
      const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
      renderHook((p) => useFillCheck(p), { initialProps: props({ minScore: 0 }) });
      await wait(FILL_CHECK_WAIT_MS);
      expect(checkFill.mock.calls[0][0].minScore).toBe(0);
    });
  });

  it('a new grid object with the same letters and black squares does not ask again or drop the answer', async () => {
    // Renumbering, a red mark or a lock rewrites the grid without changing what the check reads.
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(DEAD);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(2); // the check, then the words to take back
    const renumbered = gridFromRows(ROWS).map((row) => row.map((cell) => ({ ...cell, number: 7, isError: true })));
    rerender(props({ grid: renumbered, wordlists: ['comprehensive'] }));
    expect(result.current.status).toBe('dead');
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(2);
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
    expect(checkFill).toHaveBeenCalledTimes(2); // the check, then the words to take back
    expect(checkFill.mock.calls.map((call) => call[0].grid[0][0])).toEqual(['S', 'S']);
    expect(result.current.status).toBe('dead');
  });

  it('switching it off drops the answer shown and the one on its way', async () => {
    const slow = d();
    const checkFill = vi
      .spyOn(api, 'checkFill')
      .mockResolvedValueOnce(DEAD) // the first grid's check
      .mockResolvedValueOnce(DEAD) // its words to take back: none in this answer
      .mockReturnValueOnce(slow.p); // the edited grid's check
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');

    const edited = gridFromRows(withLetter(ROWS, 4, 4, 'Y'));
    rerender(props({ grid: edited }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(3);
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
    expect(checkFill).toHaveBeenCalledTimes(3);
    expect(result.current.status).toBe('clear');
  });

  it('an answer that lands while it is switched off is not shown when it is switched on again', async () => {
    const first = d();
    vi.spyOn(api, 'checkFill').mockReturnValueOnce(first.p).mockReturnValue(new Promise(() => {}));
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    rerender(props({ enabled: false }));
    await act(async () => {
      first.resolve(DEAD);
    });
    expect(result.current.status).toBe('off');
    rerender(props());
    expect(result.current.status).toBe('waiting');
    expect(result.current.deadCells.size).toBe(0);
  });

  it('no grid, no question', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props({ grid: null }) });
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).not.toHaveBeenCalled();
    expect(result.current.status).toBe('off');
  });
});

// Plan of 2026-12-18, item A: the answer to a grid with no dead end carries, for each open entry,
// the words it has left, and the entry with the fewest.
describe('useFillCheck counts', () => {
  const COUNTS = [
    { row: 0, col: 0, direction: 'across', count: 2 },
    { row: 0, col: 1, direction: 'down', count: 1 },
  ];
  const CLEAR_WITH_COUNTS = { ...CLEAR, counts: COUNTS, tightest: COUNTS[1] };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('gives the counts and the tightest entry of a grid with no dead end', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR_WITH_COUNTS);
    const { result } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    expect(result.current.counts).toEqual([]);
    expect(result.current.tightest).toBeNull();

    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
    expect(result.current.counts).toEqual(COUNTS);
    expect(result.current.tightest).toEqual(COUNTS[1]);
  });

  it('takes them off the screen with the edit that outdates them, before the next answer', async () => {
    vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR_WITH_COUNTS);
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.counts).toEqual(COUNTS);

    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, 'S')) }));
    expect(result.current.status).toBe('waiting');
    expect(result.current.counts).toEqual([]);
    expect(result.current.tightest).toBeNull();
  });

  it('gives none for a dead end, and none for an answer from a command that has no counts yet', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue({ ...DEAD, counts: [], tightest: null });
    const { result, rerender } = renderHook((p) => useFillCheck(p), { initialProps: props() });
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('dead');
    expect(result.current.counts).toEqual([]);

    checkFill.mockResolvedValue(CLEAR);
    rerender(props({ grid: gridFromRows(withLetter(ROWS, 0, 0, 'S')) }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
    expect(result.current.counts).toEqual([]);
    expect(result.current.tightest).toBeNull();
  });
});

// docs/superpowers/plans/2026-12-25-corner-check.md, points 8 and 9: a grid with no dead end is asked about a second
// time, for its corners.
describe('useFillCheck corners', () => {
  // The corners of a 5x5 are two squares a side.
  const corner = (name, row, col, state) => ({ corner: name, row, col, size: 2, state });
  const CORNERS = [
    corner('top left', 0, 0, 'no_fill'),
    corner('top right', 0, 3, 'no_fill'),
    corner('bottom left', 3, 0, 'not_settled'),
    corner('bottom right', 3, 3, 'fill'),
  ];
  // The top right corner has two black squares, a letter and one empty square.
  const LETTERED = withLetter(ROWS, 0, 4, 'A');
  const LIT = ['0-0', '0-1', '1-0', '1-1', '1-4'];
  const COUNTS = [{ row: 0, col: 0, direction: 'across', count: 2 }];
  const COUNTED = { ...CLEAR, counts: COUNTS, tightest: COUNTS[0] };
  const WITH_CORNERS = { ...COUNTED, corners: CORNERS };

  const lettered = (overrides) => props({ grid: gridFromRows(LETTERED), ...overrides });
  const run = (initialProps = lettered()) => renderHook((p) => useFillCheck(p), { initialProps });
  /** Every check finds no dead end; `second()` answers each question for the corners. */
  const clearThen = (second) =>
    vi.spyOn(api, 'checkFill').mockImplementation(({ corners }) => (corners ? second() : Promise.resolve(COUNTED)));
  const lit = (result) => [...result.current.deadCells].sort();

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows the clear answer at once, then asks again with corners and gives them', async () => {
    const second = d();
    const checkFill = clearThen(() => second.p);
    const { result, rerender } = run();
    expect(result.current.corners).toEqual([]);
    await wait(FILL_CHECK_WAIT_MS);

    expect(checkFill).toHaveBeenCalledTimes(2);
    const [first, again] = checkFill.mock.calls.map((call) => call[0]);
    expect('corners' in first).toBe(false);
    expect(again).toEqual({ ...first, corners: true });
    expect(result.current.status).toBe('clear');
    expect(result.current.counts).toEqual(COUNTS);
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);

    await act(async () => second.resolve(WITH_CORNERS));
    expect(result.current.corners).toEqual(CORNERS);
    expect(lit(result)).toEqual(LIT);
    expect(result.current.status).toBe('clear');
    expect(result.current.entry).toBeNull();
    expect(result.current.counts).toEqual(COUNTS);
    expect(result.current.tightest).toEqual(COUNTS[0]);
    expect(result.current.checked).toEqual(first);

    // Renumbering rewrites the grid and changes nothing the check reads.
    const renumbered = gridFromRows(LETTERED).map((row) => row.map((cell) => ({ ...cell, number: 7 })));
    rerender(props({ grid: renumbered }));
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.corners).toEqual(CORNERS);
    expect(checkFill).toHaveBeenCalledTimes(2);
  });

  it('asks for the corners at the same minimum score and cut-off', async () => {
    const checkFill = clearThen(() => Promise.resolve(WITH_CORNERS));
    run(lettered({ minScore: 50, anyScoreUpTo: 4 }));
    await wait(FILL_CHECK_WAIT_MS);
    const [first, again] = checkFill.mock.calls.map((call) => call[0]);
    expect(again).toEqual({ ...first, corners: true });
    expect([again.minScore, again.anyScoreUpTo]).toEqual([50, 4]);
  });

  it('lights no square of a corner that has a fill, is full or was not settled', async () => {
    const states = [
      corner('top left', 0, 0, 'fill'),
      corner('top right', 0, 3, 'full'),
      corner('bottom left', 3, 0, 'not_settled'),
      corner('bottom right', 3, 3, 'fill'),
    ];
    clearThen(() => Promise.resolve({ ...COUNTED, corners: states }));
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.corners).toEqual(states);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('takes the corners off with the edit, before the next answer', async () => {
    let next = () => Promise.resolve(WITH_CORNERS);
    clearThen(() => next());
    const { result, rerender } = run();
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.corners).toEqual(CORNERS);

    next = () => new Promise(() => {});
    rerender(props({ grid: gridFromRows(withLetter(LETTERED, 4, 4, 'Y')) }));
    expect(result.current.status).toBe('waiting');
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.status).toBe('clear');
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('drops the corners that arrive after a newer edit', async () => {
    const late = d();
    let next = () => late.p;
    clearThen(() => next());
    const { result, rerender } = run();
    await wait(FILL_CHECK_WAIT_MS);
    next = () => new Promise(() => {});

    rerender(props({ grid: gridFromRows(withLetter(LETTERED, 4, 4, 'Y')) }));
    await act(async () => late.resolve(WITH_CORNERS));
    expect(result.current.status).toBe('waiting');
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('drops the corners asked for before it was switched off', async () => {
    const late = d();
    let next = () => late.p;
    clearThen(() => next());
    const { result, rerender } = run();
    await wait(FILL_CHECK_WAIT_MS);
    next = () => new Promise(() => {});

    rerender(lettered({ enabled: false }));
    expect(result.current.corners).toEqual([]);
    rerender(lettered());
    await wait(FILL_CHECK_WAIT_MS);
    await act(async () => late.resolve(WITH_CORNERS));
    expect(result.current.status).toBe('clear');
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('leaves the line as it was when the second question fails', async () => {
    const checkFill = clearThen(() => Promise.reject(new Error('boom')));
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    await wait(FILL_CHECK_LIMIT_MS + 1);
    expect(checkFill).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('clear');
    expect(result.current.counts).toEqual(COUNTS);
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('gives no corners when the second answer has no list of them', async () => {
    const checkFill = clearThen(() => Promise.resolve(COUNTED));
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('clear');
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('takes corners null, the black squares not being in yet, as no answer', async () => {
    const second = d();
    clearThen(() => second.p);
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    await act(async () => second.resolve({ ...COUNTED, corners: null }));
    expect(result.current.status).toBe('clear');
    expect(result.current.counts).toEqual(COUNTS);
    expect(result.current.corners).toEqual([]);
    expect(result.current.deadCells.size).toBe(0);
  });

  it('puts no time limit on the second question: corners after more than five seconds still count', async () => {
    const slow = d();
    clearThen(() => slow.p);
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    await wait(FILL_CHECK_LIMIT_MS + 3000);
    expect(result.current.status).toBe('clear');
    await act(async () => slow.resolve(WITH_CORNERS));
    expect(result.current.status).toBe('clear');
    expect(result.current.corners).toEqual(CORNERS);
  });

  it('does not ask for the corners at a dead end', async () => {
    const checkFill = vi.spyOn(api, 'checkFill').mockResolvedValueOnce(DEAD).mockResolvedValue(DEAD_WITH_WORDS);
    const { result } = run();
    await wait(FILL_CHECK_WAIT_MS);
    expect(checkFill).toHaveBeenCalledTimes(2);
    expect(checkFill.mock.calls.some(([question]) => 'corners' in question)).toBe(false);
    expect(result.current.corners).toEqual([]);
  });

  it('gives none while waiting, switched off, unchecked or at a dead end, where only the entry is lit', async () => {
    let first = () => Promise.resolve(COUNTED);
    vi.spyOn(api, 'checkFill').mockImplementation(({ corners }) => (corners ? Promise.resolve(WITH_CORNERS) : first()));
    const { result, rerender } = run();
    await wait(FILL_CHECK_WAIT_MS);
    expect(result.current.corners).toEqual(CORNERS);

    rerender(lettered({ enabled: false }));
    expect([result.current.status, result.current.corners, result.current.deadCells.size]).toEqual(['off', [], 0]);

    first = () => Promise.resolve(DEAD);
    rerender(props({ grid: gridFromRows(withLetter(LETTERED, 4, 4, 'Y')) }));
    expect([result.current.status, result.current.corners, result.current.deadCells.size]).toEqual(['waiting', [], 0]);
    await wait(FILL_CHECK_WAIT_MS);
    expect([result.current.status, result.current.corners]).toEqual(['dead', []]);
    expect(lit(result)).toEqual(['2-0', '2-1', '2-2', '2-3', '2-4']);

    first = () => Promise.reject(new Error('boom'));
    rerender(props({ grid: gridFromRows(withLetter(LETTERED, 4, 4, 'Z')) }));
    await wait(FILL_CHECK_WAIT_MS);
    expect([result.current.status, result.current.corners, result.current.deadCells.size]).toEqual(['unchecked', [], 0]);
  });

  // Point 8: the same question asked again keeps what was said of the corners; a different one never shows it.
  describe('asked about again', () => {
    const OTHER = [
      corner('top left', 0, 0, 'fill'),
      corner('top right', 0, 3, 'fill'),
      corner('bottom left', 3, 0, 'full'),
      corner('bottom right', 3, 3, 'no_fill'),
    ];
    const OTHER_LIT = ['3-3', '3-4', '4-3', '4-4'];
    const CHANGED = withLetter(LETTERED, 4, 4, 'Y');
    const changed = () => gridFromRows(CHANGED);
    const never = () => new Promise(() => {});
    const failed = () => Promise.reject(new Error('boom'));

    /** The corners of the lettered grid are in. `set` says what later checks, and later corner questions, get. */
    async function inHand() {
      const answers = { first: () => Promise.resolve(COUNTED), second: () => Promise.resolve(WITH_CORNERS) };
      const checkFill = vi
        .spyOn(api, 'checkFill')
        .mockImplementation(({ corners }) => (corners ? answers.second() : answers.first()));
      const view = run();
      await wait(FILL_CHECK_WAIT_MS);
      expect(view.result.current.corners).toEqual(CORNERS);
      return { ...view, checkFill, set: (next) => Object.assign(answers, next) };
    }
    const shown = (result) => [result.current.status, result.current.corners, lit(result)];
    const KEPT = ['clear', CORNERS, LIT];
    const NOTHING = ['clear', [], []];

    const AGAIN = {
      'the check switched off and on': async ({ rerender }) => {
        rerender(lettered({ enabled: false }));
        rerender(lettered());
      },
      'a letter typed and undone within the half second': async ({ result, rerender }) => {
        rerender(props({ grid: changed() }));
        expect(shown(result)).toEqual(['waiting', [], []]);
        await wait(FILL_CHECK_WAIT_MS - 100);
        rerender(lettered());
      },
      'the same grid in another document': async ({ rerender }) => {
        rerender(lettered({ docEpoch: 1 }));
      },
    };

    it.each(Object.keys(AGAIN))('keeps the corners until the new answer on them, and if it fails: %s', async (way) => {
      const view = await inHand();
      const second = d();
      view.set({ second: () => second.p });

      await AGAIN[way](view);
      await wait(FILL_CHECK_WAIT_MS);
      expect(view.checkFill).toHaveBeenCalledTimes(4);
      expect(shown(view.result)).toEqual(KEPT);

      await act(async () => second.reject(new Error('boom')));
      expect(shown(view.result)).toEqual(KEPT);
    });

    it('keeps them when the new answer on the corners is null', async () => {
      const view = await inHand();
      view.set({ second: () => Promise.resolve({ ...COUNTED, corners: null }) });
      view.rerender(lettered({ docEpoch: 1 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(view.checkFill).toHaveBeenCalledTimes(4);
      expect(shown(view.result)).toEqual(KEPT);
    });

    it('replaces them by a new answer that says something else, and keeps that one from then on', async () => {
      const view = await inHand();
      const second = d();
      view.set({ second: () => second.p });
      view.rerender(lettered({ docEpoch: 1 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(KEPT);

      await act(async () => second.resolve({ ...COUNTED, corners: OTHER }));
      expect(shown(view.result)).toEqual(['clear', OTHER, OTHER_LIT]);

      view.set({ second: failed });
      view.rerender(lettered({ docEpoch: 2 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(view.checkFill).toHaveBeenCalledTimes(6);
      expect(shown(view.result)).toEqual(['clear', OTHER, OTHER_LIT]);
    });

    it.each([
      ['a dead end', () => Promise.resolve(DEAD), 'dead', ['2-0', '2-1', '2-2', '2-3', '2-4']],
      ['a failure', failed, 'unchecked', []],
    ])('shows them in no other status, also when the same question ends in %s', async (_, first, status, cells) => {
      const view = await inHand();
      view.set({ second: never });
      view.rerender(lettered({ docEpoch: 1 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(KEPT);

      view.set({ first });
      view.rerender(lettered({ docEpoch: 2 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual([status, [], cells]);
    });

    it.each([
      ['another grid', { grid: changed() }],
      ['other lists', { wordlists: ['core/crosswordese'] }],
      ['another minimum score', { minScore: 50 }],
      ['another cut-off', { anyScoreUpTo: 4 }],
      ['changed verdicts', { verdictsEpoch: 1 }],
    ])('never shows the earlier corners for %s', async (_, difference) => {
      const view = await inHand();
      const second = d();
      view.set({ second: never });
      view.rerender(lettered({ docEpoch: 1 }));
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(KEPT);

      view.set({ second: () => second.p });
      view.rerender(lettered({ docEpoch: 1, ...difference }));
      expect(shown(view.result)).toEqual(['waiting', [], []]);
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(NOTHING);
      await act(async () => second.reject(new Error('boom')));
      expect(shown(view.result)).toEqual(NOTHING);
    });

    it('never shows the earlier corners for a grid changed while the check was off', async () => {
      const view = await inHand();
      view.set({ second: never });
      view.rerender(lettered({ enabled: false }));
      view.rerender(lettered());
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(KEPT);

      view.rerender(lettered({ enabled: false }));
      view.rerender(props({ grid: changed(), enabled: false }));
      view.rerender(props({ grid: changed() }));
      expect(shown(view.result)).toEqual(['waiting', [], []]);
      await wait(FILL_CHECK_WAIT_MS);
      expect(shown(view.result)).toEqual(NOTHING);
    });
  });
});
