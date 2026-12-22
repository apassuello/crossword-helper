/**
 * Tests for useSquareLetters (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 6):
 * the letters the selected empty square can hold, asked for the grid the fill check has just answered.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSquareLetters, SQUARE_LETTERS_WAIT_MS } from '../useSquareLetters';
import { api } from '../../api/client';

const asked = (rows) => ({ grid: rows.map((row) => [...row]), size: 3, wordlists: ['comprehensive'], minScore: 50 });
const CHECKED = asked(['...', '.#.', 'A..']);
const at = (row, col) => ({ row, col, direction: 'across' });
const held = (letters, timedOut = false) => ({ success: true, refuted: false, letters, letters_timed_out: timedOut });
const wait = (ms = SQUARE_LETTERS_WAIT_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const start = (props) => renderHook((p) => useSquareLetters(p), { initialProps: props });

describe('useSquareLetters', () => {
  let checkFill;
  beforeEach(() => {
    vi.useFakeTimers();
    checkFill = vi.spyOn(api, 'checkFill').mockResolvedValue(held('AEO'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks the question the check has answered, for the selected square, and gives its letters', async () => {
    const { result } = start({ checked: CHECKED, square: at(0, 2) });
    expect(result.current).toBeNull();
    await wait();
    expect(checkFill.mock.calls).toEqual([[{ ...CHECKED, lettersAt: [0, 2] }]]);
    expect(result.current).toEqual({ letters: 'AEO', timedOut: false });
  });

  it.each([
    ['no answer from the check', { checked: null, square: at(0, 2) }],
    ['no square selected', { checked: CHECKED, square: null }],
    ['a black square', { checked: CHECKED, square: at(1, 1) }],
    ['a square that holds a letter', { checked: CHECKED, square: at(2, 0) }],
  ])('asks nothing for %s', async (_what, props) => {
    const { result } = start(props);
    await wait(2000);
    expect(checkFill).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('squares passed through on the way are not asked about', async () => {
    const { rerender } = start({ checked: CHECKED, square: at(0, 0) });
    await wait(SQUARE_LETTERS_WAIT_MS - 1);
    rerender({ checked: CHECKED, square: at(0, 1) });
    await wait(SQUARE_LETTERS_WAIT_MS - 1);
    rerender({ checked: CHECKED, square: at(0, 2) });
    await wait();
    expect(checkFill.mock.calls.map(([question]) => question.lettersAt)).toEqual([[0, 2]]);
  });

  it('turning the direction, or the same question in a new object, keeps the letters and asks nothing more', async () => {
    const { result, rerender } = start({ checked: CHECKED, square: at(0, 2) });
    await wait();
    rerender({ checked: { ...CHECKED }, square: { row: 0, col: 2, direction: 'down' } });
    expect(result.current.letters).toBe('AEO');
    await wait(2000);
    expect(checkFill).toHaveBeenCalledTimes(1);
  });

  it('an answer for a square he has left is dropped, also when he has come back to it', async () => {
    let answerFirst;
    checkFill.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    const { result, rerender } = start({ checked: CHECKED, square: at(0, 0) });
    await wait();
    rerender({ checked: CHECKED, square: at(0, 1) });
    await wait();
    expect(result.current.letters).toBe('AEO');
    rerender({ checked: CHECKED, square: at(0, 0) });
    await act(async () => answerFirst(held('Z')));
    expect(result.current).toBeNull();
  });

  it('the letters leave with the grid they were asked for', async () => {
    const { result, rerender } = start({ checked: CHECKED, square: at(0, 2) });
    await wait();
    rerender({ checked: null, square: at(0, 2) }); // an edit: the check has no answer for the new grid yet
    expect(result.current).toBeNull();
    checkFill.mockResolvedValue(held('E'));
    rerender({ checked: asked(['B..', '.#.', 'A..']), square: at(0, 2) });
    expect(result.current).toBeNull();
    await wait();
    expect(result.current.letters).toBe('E');
  });

  it('says when letters can be missing, and nothing after an error or an answer without letters', async () => {
    checkFill.mockResolvedValueOnce(held('A', true)).mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(held(null));
    const { result, rerender } = start({ checked: CHECKED, square: at(0, 0) });
    await wait();
    expect(result.current).toEqual({ letters: 'A', timedOut: true });
    rerender({ checked: CHECKED, square: at(0, 1) });
    await wait();
    expect(result.current).toBeNull();
    rerender({ checked: CHECKED, square: at(0, 2) });
    await wait();
    expect(checkFill).toHaveBeenCalledTimes(3);
    expect(result.current).toBeNull();
  });
});
