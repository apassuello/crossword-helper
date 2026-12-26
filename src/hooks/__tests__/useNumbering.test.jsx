/**
 * Tests for the numbering module (Task 8B pure helpers + Task 8C hook).
 *
 * localNumber/numberingMapFromGrid/structuralSigOf are PURE (Task 8B) — no
 * rendering. `useNumbering` (Task 8C) is the React hook layered on top: it
 * detects structural edits via structuralSigOf, paints optimistic numbers
 * synchronously, then reconciles server-wins numbering + validation under a
 * shared request token with a 150ms debounce.
 *
 * Hook-test conventions mirror useHealth.test.jsx / useSaveMachine.test.jsx:
 * fake timers, `vi.spyOn(api, ...)`, `renderHook`/`act`, and a deferred-promise
 * helper for the out-of-order cases. `pushToast`/`setGrid` are injected as
 * plain mocks (the hook takes them as params), so no provider wrapper is needed.
 */

import { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act } from '@testing-library/react';
import { localNumber, structuralSigOf, useNumbering } from '../useNumbering';
import { toCliStrings } from '../../api/gridCodec';
import { allSlots } from '../useGridGeometry';
import { api } from '../../api/client';
import { gridFromRows } from './gridFixtures';
import { gridWithBlackSquares } from '../../__tests__/fixtures/gridFixtures';

describe('localNumber', () => {
  it('does not mutate its input', () => {
    const grid = gridFromRows(['AB#C.', '.....', '#....', '.....', '.....']);
    const snap = JSON.stringify(grid);
    localNumber(grid);
    expect(JSON.stringify(grid)).toBe(snap);
  });

  it('numbers match the legacy algorithm on a sample 5x5', () => {
    const { numbering } = localNumber(
      gridFromRows(['.....', '.#...', '.....', '...#.', '.....'])
    );
    expect(numbering).toEqual({
      '0,0': 1,
      '0,2': 2,
      '0,3': 3,
      '0,4': 4,
      '1,2': 5,
      '2,0': 6,
      '2,1': 7,
      '3,0': 8,
      '4,0': 9,
    });
  });

  it('agrees with allSlots on every start cell', () => {
    const { numbering } = localNumber(gridWithBlackSquares);
    const { across, down } = allSlots(gridWithBlackSquares);
    for (const s of [...across, ...down]) {
      const [r, c] = s.cells[0];
      expect(numbering[`${r},${c}`]).toBeDefined();
    }
  });
});

// The linchpin property GC3 + the hook's change-detection both rely on:
// structuralSigOf is invariant to .letter, sensitive to .isBlack.
describe('structuralSigOf', () => {
  it('is identical when grids differ only in .letter', () => {
    const a = gridFromRows(['A#...', '.....', '.....', '.....', '.....']);
    const b = gridFromRows(['Z#...', '.....', '.....', '.....', '.....']);
    expect(structuralSigOf(5, a)).toBe(structuralSigOf(5, b));
  });

  it('differs when grids differ in .isBlack', () => {
    const a = gridFromRows(['A#...', '.....', '.....', '.....', '.....']);
    const c = gridFromRows(['A....', '.....', '.....', '.....', '.....']);
    expect(structuralSigOf(5, a)).not.toBe(structuralSigOf(5, c));
  });
});

// deferred-promise helper (out-of-order + mid-flight tests) — brief convention.
const d = () => {
  let r;
  const p = new Promise((res) => {
    r = res;
  });
  return { p, r };
};

// The hook's grid writes are functional updaters. Resolve call `i` (default: last) of a mock
// setGrid against `prev`, the grid the update would be applied to.
const writtenGrid = (setGrid, prev, i = -1) => setGrid.mock.calls.at(i)[0](prev);

const WHITE_5 = ['.....', '.....', '.....', '.....', '.....'];

describe('useNumbering hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('1. instant paint: optimistic setGrid is synchronous, api calls wait behind the 150ms debounce', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const validateGrid = vi
      .spyOn(api, 'validateGrid')
      .mockResolvedValue({ warnings: [], suggestions: [] });

    const gA = gridFromRows(WHITE_5);
    const { rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });
    // Null grid on mount → no fire.
    expect(setGrid).not.toHaveBeenCalled();

    // Structural rerender (null → grid): the sig changes → the effect fires.
    rerender({ grid: gA, gridSize: 5, setGrid, pushToast });

    // Optimistic paint happened synchronously (effect flushed inside act by rerender).
    expect(setGrid).toHaveBeenCalledTimes(1);
    expect(writtenGrid(setGrid, gA, 0)).toEqual(localNumber(gA).grid);
    // ...but the server calls are still parked behind the debounce.
    expect(numberGrid).not.toHaveBeenCalled();
    expect(validateGrid).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);
    expect(validateGrid).toHaveBeenCalledTimes(1);
  });

  it('2. server wins: reconciles to the server numbering, overriding the optimistic pass', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    // Optimistic localNumber gives (0,0)->1,(0,1)->2; server disagrees (paren keys).
    const serverNumbering = { '(0,0)': 42, '(0,1)': 7 };
    vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: serverNumbering });
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const gA = gridFromRows(WHITE_5);
    const { result, rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });
    rerender({ grid: gA, gridSize: 5, setGrid, pushToast });

    // Sanity: the optimistic pass and the server disagree.
    expect(localNumber(gA).numbering['0,0']).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    // Exposed numbering is the SERVER's (unparenthesized "row,col" keys).
    expect(result.current.numbering).toEqual({ '0,0': 42, '0,1': 7 });
    expect(result.current.unverified).toBe(false);

    // ...and the reconciled grid setGrid received carries the server numbers.
    const lastGrid = writtenGrid(setGrid, gA);
    expect(lastGrid[0][0].number).toBe(42);
    expect(lastGrid[0][1].number).toBe(7);
  });

  it('3. out-of-order discard: a late stale resolution never clobbers the newest (token guard is load-bearing)', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const d1 = d();
    const d2 = d();
    const numberGrid = vi
      .spyOn(api, 'numberGrid')
      .mockReturnValueOnce(d1.p)
      .mockReturnValueOnce(d2.p);
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const g1 = gridFromRows(WHITE_5);
    const g2 = gridFromRows(['#....', '.....', '.....', '.....', '.....']);
    const { result, rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });

    // Edit 1 → debounce → numberGrid #1 (token 1), pending on d1.p.
    rerender({ grid: g1, gridSize: 5, setGrid, pushToast });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    // Edit 2 → debounce → numberGrid #2 (token 2), pending on d2.p.
    rerender({ grid: g2, gridSize: 5, setGrid, pushToast });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(2);

    // Resolve the NEWEST first, then the stale one (reversed vs token order).
    await act(async () => {
      d2.r({ numbering: { '(1,1)': 9 } });
      await Promise.resolve();
    });
    await act(async () => {
      d1.r({ numbering: { '(0,0)': 1 } });
      await Promise.resolve();
    });

    // Final numbering is the SECOND (newest) response; the late first is discarded.
    // Without the token guard, the late d1 resolution would clobber this to {'0,0':1}.
    expect(result.current.numbering).toEqual({ '1,1': 9 });
  });

  it('4. mid-flight keystroke survives reconcile: a letter typed before the server responds is preserved', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const dNum = d();
    const numberGrid = vi.spyOn(api, 'numberGrid').mockReturnValue(dNum.p);
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const gStruct = gridFromRows(WHITE_5);
    const { rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });

    // Structural edit → debounce → numberGrid called, pending.
    rerender({ grid: gStruct, gridSize: 5, setGrid, pushToast });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);

    // BEFORE the server responds, a letter is typed (letter-only edit, same isBlack layout).
    const gTyped = gridFromRows(['Q....', '.....', '.....', '.....', '.....']);
    rerender({ grid: gTyped, gridSize: 5, setGrid, pushToast });
    // The letter edit must not fire another numbering call (sig unchanged).
    expect(numberGrid).toHaveBeenCalledTimes(1);

    // Server responds now → reconcile applies to gridRef.current (= gTyped).
    await act(async () => {
      dNum.r({ numbering: { '(0,0)': 1 } });
      await Promise.resolve();
    });

    const lastGrid = writtenGrid(setGrid, gTyped);
    expect(lastGrid[0][0].letter).toBe('Q'); // typed letter survived the reconcile
    expect(lastGrid[0][0].number).toBe(1); // and the server number was applied
  });

  it('5. letter typing fires neither numberGrid nor validateGrid', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const validateGrid = vi
      .spyOn(api, 'validateGrid')
      .mockResolvedValue({ warnings: [], suggestions: [] });

    const gStruct = gridFromRows(WHITE_5);
    const { rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: gStruct, gridSize: 5, setGrid, pushToast },
    });
    // Flush the mount's structural fire, then start from a clean slate.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);
    expect(validateGrid).toHaveBeenCalledTimes(1);
    numberGrid.mockClear();
    validateGrid.mockClear();

    // Letter-only edits (identical isBlack layout).
    rerender({ grid: gridFromRows(['A....', '.....', '.....', '.....', '.....']), gridSize: 5, setGrid, pushToast });
    rerender({ grid: gridFromRows(['AB...', '.....', '.....', '.....', '.....']), gridSize: 5, setGrid, pushToast });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).not.toHaveBeenCalled();
    expect(validateGrid).not.toHaveBeenCalled();
  });

  it('6. debounce coalesces N rapid structural edits into exactly one numberGrid call', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const { rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });

    // Three rapid structural edits (distinct isBlack layouts), no time between them.
    rerender({ grid: gridFromRows(['#....', '.....', '.....', '.....', '.....']), gridSize: 5, setGrid, pushToast });
    rerender({ grid: gridFromRows(['##...', '.....', '.....', '.....', '.....']), gridSize: 5, setGrid, pushToast });
    rerender({ grid: gridFromRows(['###..', '.....', '.....', '.....', '.....']), gridSize: 5, setGrid, pushToast });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);
  });

  it('7. failure path: numberGrid rejection keeps the optimistic numbers, sets unverified, pushes an error toast', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    vi.spyOn(api, 'numberGrid').mockRejectedValue(new Error('boom'));
    // validateGrid RESOLVES so only the numbering rejection surfaces a toast.
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const gA = gridFromRows(WHITE_5);
    const { result, rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });
    rerender({ grid: gA, gridSize: 5, setGrid, pushToast });

    // The optimistic paint is the only setGrid so far.
    expect(setGrid).toHaveBeenCalledTimes(1);
    const optimisticUpdater = setGrid.mock.calls[0][0];

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    expect(result.current.unverified).toBe(true);
    expect(pushToast).toHaveBeenCalledTimes(1);
    expect(pushToast).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));
    // No reconcile setGrid — the optimistic pass remains the latest grid write.
    expect(setGrid).toHaveBeenCalledTimes(1);
    expect(setGrid.mock.calls[0][0]).toBe(optimisticUpdater);
  });

  it('8. per-edit token: a stale in-flight call from edit 1 is rejected once a slower edit 2 lands (before edit 2 fires)', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const d1 = d();
    const numberGrid = vi
      .spyOn(api, 'numberGrid')
      .mockReturnValueOnce(d1.p)
      .mockResolvedValue({ numbering: {} });
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const g1 = gridFromRows(WHITE_5);
    const g2 = gridFromRows(['#....', '.....', '.....', '.....', '.....']);
    const { result, rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });

    // Edit 1 → advance past the debounce so call 1 actually fires (in-flight on d1.p).
    rerender({ grid: g1, gridSize: 5, setGrid, pushToast });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);

    // Edit 2 lands AFTER timer 1 already fired (its cleanup no-ops). Only the
    // optimistic paint runs — do NOT advance to timer 2 yet.
    rerender({ grid: g2, gridSize: 5, setGrid, pushToast });
    expect(numberGrid).toHaveBeenCalledTimes(1); // timer 2 not fired → still one call
    expect(result.current.unverified).toBe(true); // edit 2's optimistic paint set it

    // The STALE call-1 response resolves before timer 2 fires. Its numbering
    // targets (4,4) — a cell edit 2's optimistic pass never numbers (not a start).
    await act(async () => {
      d1.r({ numbering: { '(4,4)': 99 } });
      await Promise.resolve();
    });

    // Because the token is bumped PER EDIT (in the effect body), call 1's token
    // (1) no longer equals the current token (2) → the stale response is discarded:
    //   - unverified must NOT be falsely cleared,
    //   - the grid/numbering must NOT carry call 1's stale numbers.
    // Against the pre-fix code (token bumped inside the timeout) edit 2 would not
    // have advanced the token, call 1's guard would pass, and all three fail.
    expect(result.current.unverified).toBe(true);
    expect(result.current.numbering['4,4']).toBeUndefined();
    expect(writtenGrid(setGrid, g2)[4][4].number).toBeNull();
  });

  it('9. enabled=false suppresses the effect entirely; flipping back to true reconciles against the grid as it stands', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const validateGrid = vi
      .spyOn(api, 'validateGrid')
      .mockResolvedValue({ warnings: [], suggestions: [] });

    const gA = gridFromRows(WHITE_5);
    const gB = gridFromRows(['#....', '.....', '.....', '.....', '.....']);
    const { rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast, enabled: false },
    });

    // Structural rerender while disabled: sig changes (null -> gA) but the
    // effect must be a complete no-op — no optimistic paint, no API calls.
    rerender({ grid: gA, gridSize: 5, setGrid, pushToast, enabled: false });
    expect(setGrid).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(setGrid).not.toHaveBeenCalled();
    expect(numberGrid).not.toHaveBeenCalled();
    expect(validateGrid).not.toHaveBeenCalled();

    // Further structural drift while still disabled (muted mid-run).
    rerender({ grid: gB, gridSize: 5, setGrid, pushToast, enabled: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(setGrid).not.toHaveBeenCalled();
    expect(numberGrid).not.toHaveBeenCalled();

    // Flip back to true against the SAME grid (gB, sig unchanged from the last
    // rerender) — the dep-array catch-up must still fire a reconcile against
    // the current sig, not require a further structural edit.
    rerender({ grid: gB, gridSize: 5, setGrid, pushToast, enabled: true });

    expect(setGrid).toHaveBeenCalledTimes(1);
    expect(writtenGrid(setGrid, gB)).toEqual(localNumber(gB).grid);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(numberGrid).toHaveBeenCalledTimes(1);
    expect(validateGrid).toHaveBeenCalledTimes(1);
  });

  it('10. invalidate() makes an already-issued numbering resolution fail its token guard', async () => {
    const setGrid = vi.fn();
    const pushToast = vi.fn();
    const dNum = d();
    vi.spyOn(api, 'numberGrid').mockReturnValue(dNum.p);
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });

    const gA = gridFromRows(WHITE_5);
    const { result, rerender } = renderHook((props) => useNumbering(props), {
      initialProps: { grid: null, gridSize: 5, setGrid, pushToast },
    });
    rerender({ grid: gA, gridSize: 5, setGrid, pushToast });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    // Request in flight; only the optimistic paint has called setGrid so far.
    expect(setGrid).toHaveBeenCalledTimes(1);
    expect(result.current.unverified).toBe(true);

    act(() => {
      result.current.invalidate();
    });
    await act(async () => {
      dNum.r({ numbering: { '(0,0)': 42 } });
      await Promise.resolve();
    });

    expect(setGrid).toHaveBeenCalledTimes(1); // no reconciling setGrid
    expect(result.current.unverified).toBe(true);
    expect(result.current.numbering).toEqual({});
  });
});

// Task 6.15 regression: the hook's two grid writes must be functional updates. A write
// computed from `gridRef` (the last RENDER's grid) is queued after any update still pending
// from this tick, so it silently discards that update -- a reload's restore was lost this way.
// The harness uses a REAL useState so the update queue is real; `pending` is queued by an
// effect declared before useNumbering's, so it lands in the queue ahead of the hook's write.
describe('useNumbering grid writes do not discard a pending update', () => {
  const lettersOf = (g) => g.flat().map((c) => c.letter).join('');

  const mountHarness = () => {
    const pending = { current: null };
    const out = { grid: null, setGrid: null, hook: null };
    const Harness = () => {
      const [grid, setGrid] = useState(gridFromRows(WHITE_5));
      out.grid = grid;
      out.setGrid = setGrid;
      useEffect(() => {
        if (pending.current) {
          const g = pending.current;
          pending.current = null;
          setGrid(g);
        }
      }, [grid]);
      out.hook = useNumbering({ grid, gridSize: 5, setGrid, pushToast: vi.fn() });
      return null;
    };
    return { out, pending, ui: <Harness /> };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(api, 'validateGrid').mockResolvedValue({ warnings: [], suggestions: [] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('the optimistic paint keeps a letter update queued in the same tick as the structural edit', async () => {
    vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const { out, pending, ui } = mountHarness();
    render(ui);

    // A structural edit (a black square) arrives together with an update that carries letters.
    pending.current = gridFromRows(['Z#...', '.....', '.....', '.....', '.....']);
    act(() => out.setGrid(gridFromRows(['.#...', '.....', '.....', '.....', '.....'])));

    expect(lettersOf(out.grid)).toBe('Z');
    expect(out.grid[0][1].isBlack).toBe(true);
    expect(out.grid[0][0].number).toBe(1); // ...and it was still numbered by the paint
  });

  it('the server reconcile keeps a letter edit queued in the same tick as its resolution', async () => {
    const dNum = d();
    vi.spyOn(api, 'numberGrid').mockReturnValue(dNum.p);
    const { out, ui } = mountHarness();
    render(ui);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });

    await act(async () => {
      out.setGrid(gridFromRows(['Q....', '.....', '.....', '.....', '.....']));
      dNum.r({ numbering: { '(0,0)': 42 } });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(lettersOf(out.grid)).toBe('Q');
    expect(out.grid[0][0].number).toBe(42);
    expect(out.hook.numbering).toEqual({ '0,0': 42 });
  });
});

// Plan of 2026-12-18, item A: the validation answer's counts and limits, for the rail.
describe('useNumbering counts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const run = async (answer, gridSize = 5) => {
    vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    vi.spyOn(api, 'validateGrid').mockResolvedValue(answer);
    const hook = renderHook((props) => useNumbering(props), {
      initialProps: { grid: gridFromRows(WHITE_5), gridSize, setGrid: vi.fn(), pushToast: vi.fn() },
    });
    expect(hook.result.current.counts).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    return hook;
  };

  it('gives the counts with the size they are for and the limits under the rail\'s names', async () => {
    const { result } = await run({
      warnings: [],
      suggestions: [],
      word_count: 76,
      three_letter_word_count: 18,
      black_square_count: 36,
      limits: { word_ceiling: 78, black_limit: 38, three_letter_words: 20 },
    });
    expect(result.current.counts).toEqual({
      size: 5,
      words: 76,
      threeLetter: 18,
      limits: { words: 78, black: 38, threeLetter: 20 },
    });
  });

  it('a size with no limits has limits null, and a missing three-letter count is null', async () => {
    const { result } = await run({ warnings: [], suggestions: [], word_count: 10, limits: null });
    expect(result.current.counts).toEqual({ size: 5, words: 10, threeLetter: null, limits: null });
  });

  it('an answer with no word count gives no counts', async () => {
    const { result } = await run({ warnings: [], suggestions: [] });
    expect(result.current.counts).toBeNull();
  });
});

// The rail keeps the last counts on screen; `countsOutdated` says they are not for the pattern
// on screen (found by the buildbox reader on !41: a failed validation left them looking current).
describe('useNumbering countsOutdated', () => {
  const ANSWER = { warnings: [], suggestions: [], word_count: 10, three_letter_word_count: 0, limits: null };
  const BLOCKED_5 = ['..#..', '.....', '.....', '.....', '..#..'];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const start = async () => {
    vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const validateGrid = vi.spyOn(api, 'validateGrid').mockResolvedValue(ANSWER);
    const base = { gridSize: 5, setGrid: vi.fn(), pushToast: vi.fn() };
    const hook = renderHook((props) => useNumbering(props), { initialProps: { ...base, grid: gridFromRows(WHITE_5) } });
    expect(hook.result.current.countsOutdated).toBe(false); // no counts yet: nothing to be out of date
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(hook.result.current.countsOutdated).toBe(false);
    return { ...hook, base, validateGrid };
  };

  it('a change of pattern outdates the counts until the answer for it is in', async () => {
    const { result, rerender, base } = await start();

    rerender({ ...base, grid: gridFromRows(BLOCKED_5) });
    expect(result.current.counts.words).toBe(10);
    expect(result.current.countsOutdated).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(result.current.countsOutdated).toBe(false);
  });

  it('a letter typed outdates nothing', async () => {
    const { result, rerender, base } = await start();
    rerender({ ...base, grid: gridFromRows(['A....', '.....', '.....', '.....', '.....']) });
    expect(result.current.countsOutdated).toBe(false);
  });

  it('a validation that fails leaves the old counts marked outdated', async () => {
    const { result, rerender, base, validateGrid } = await start();
    validateGrid.mockRejectedValue(new Error('down'));

    rerender({ ...base, grid: gridFromRows(BLOCKED_5) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(result.current.counts.words).toBe(10);
    expect(result.current.countsOutdated).toBe(true);
  });
});

// A line names the letters of its short entry, so while there are lines a letter asks for them again.
describe('useNumbering lines of short entries', () => {
  const lineFor = (letters) =>
    `1 Across (row 1, column 1) has 2 squares${letters} and needs 3. ` +
    'Turn row 1, column 3 white, and its mirror (. key).';
  const answer = (...warnings) => ({
    warnings,
    suggestions: [],
    word_count: 10,
    three_letter_word_count: 0,
    limits: null,
  });
  const EMPTY = ['..#..', '.....', '.....', '.....', '..#..'];
  const A = ['A.#..', '.....', '.....', '.....', '..#..'];
  const AB = ['AB#..', '.....', '.....', '.....', '..#..'];
  const MORE_BLACK = ['..#..', '.....', '..#..', '.....', '..#..'];
  const MORE_BLACK_A = ['A.#..', '.....', '..#..', '.....', '..#..'];
  const MORE_BLACK_AB = ['AB#..', '.....', '..#..', '.....', '..#..'];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const wait = (ms = 150) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  const settle = (deferred, value) =>
    act(async () => {
      deferred.r(value);
      await Promise.resolve();
    });

  // Mounted and answered: the panel holds `lines`. The Symmetry switch is on unless `more` says otherwise.
  const start = async (rows = EMPTY, lines = [lineFor('')], more = {}) => {
    const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
    const validateGrid = vi.spyOn(api, 'validateGrid').mockResolvedValue(answer(...lines));
    const base = { gridSize: 5, setGrid: vi.fn(), pushToast: vi.fn(), symmetryEnabled: true, ...more };
    const hook = renderHook((props) => useNumbering(props), {
      initialProps: { ...base, grid: gridFromRows(rows) },
    });
    await wait();
    expect(hook.result.current.violations).toEqual(lines);
    const show = (nextRows, more = {}) => hook.rerender({ ...base, ...more, grid: gridFromRows(nextRows) });
    return { ...hook, show, numberGrid, validateGrid, pushToast: base.pushToast };
  };

  const asked = (rows, symmetry = true) => ({ grid: toCliStrings(gridFromRows(rows)), gridSize: 5, symmetry });
  const OFF = { symmetryEnabled: false };

  it('a letter typed asks for the lines again after the wait, and for nothing else', async () => {
    const { result, show, numberGrid, validateGrid } = await start();

    // Neither the arrival of the lines nor the same letters in a new grid object asks.
    await wait(1000);
    show(EMPTY);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(1);

    const again = d();
    validateGrid.mockReturnValueOnce(again.p);
    show(A);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);
    await wait(149);
    expect(validateGrid).toHaveBeenCalledTimes(1);
    await wait(1);

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(A));
    expect(numberGrid).toHaveBeenCalledTimes(1);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);

    await settle(again, answer(lineFor(' (A?)')));
    expect(result.current.violations).toEqual([lineFor(' (A?)')]);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);
    await wait(1000);
    expect(validateGrid).toHaveBeenCalledTimes(2);
  });

  it('a letter cleared asks for the lines again', async () => {
    const { result, show, validateGrid } = await start(A, [lineFor(' (A?)')]);
    validateGrid.mockResolvedValue(answer(lineFor('')));

    show(EMPTY);
    await wait();

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(EMPTY));
    expect(result.current.violations).toEqual([lineFor('')]);
  });

  it('letters typed within the wait ask once, with all of them', async () => {
    const { show, validateGrid } = await start();

    show(A);
    await wait(100);
    show(AB);
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(AB));
  });

  it('once the lines are gone, a letter asks nothing', async () => {
    const { result, show, validateGrid } = await start();
    validateGrid.mockResolvedValue(answer());

    show(A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(result.current.violations).toEqual([]);

    show(AB);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);
  });

  it('an older answer for one letter never replaces the answer for the next', async () => {
    const { result, show, validateGrid } = await start();
    const older = d();
    const newer = d();
    validateGrid.mockReturnValueOnce(older.p).mockReturnValueOnce(newer.p);

    show(A);
    await wait();
    show(AB);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);

    await settle(newer, answer(lineFor(' (AB)')));
    await settle(older, answer(lineFor(' (A?)')));
    expect(result.current.violations).toEqual([lineFor(' (AB)')]);
  });

  it('an older answer for a black square never replaces the answer for a letter typed after it', async () => {
    const { result, show, validateGrid } = await start();
    const forSquare = d();
    const forLetter = d();
    validateGrid.mockReturnValueOnce(forSquare.p).mockReturnValueOnce(forLetter.p);

    show(MORE_BLACK);
    await wait();
    show(MORE_BLACK_A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);

    await settle(forLetter, answer(lineFor(' (A?)')));
    await settle(forSquare, answer(lineFor('')));
    expect(result.current.violations).toEqual([lineFor(' (A?)')]);
    expect(result.current.countsOutdated).toBe(false);
    expect(result.current.unverified).toBe(false);
  });

  it('an older answer for a letter never replaces the answer for a black square placed after it', async () => {
    const { result, show, validateGrid } = await start();
    const forLetter = d();
    validateGrid.mockReturnValueOnce(forLetter.p);

    show(A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);
    validateGrid.mockResolvedValue(answer(lineFor(' (A?)'), 'a second line'));
    show(MORE_BLACK_A);
    await wait();

    await settle(forLetter, answer(lineFor(' (A?)')));
    expect(result.current.violations).toEqual([lineFor(' (A?)'), 'a second line']);
    expect(result.current.countsOutdated).toBe(false);
  });

  it('a letter typed while the new numbers are on their way does not lose them', async () => {
    const { result, show, numberGrid, validateGrid } = await start();
    const numbers = d();
    numberGrid.mockReturnValueOnce(numbers.p);

    show(MORE_BLACK);
    await wait();
    show(MORE_BLACK_A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);
    expect(numberGrid).toHaveBeenCalledTimes(2);

    await settle(numbers, { numbering: { '(0,0)': 42 } });
    expect(result.current.numbering).toEqual({ '0,0': 42 });
    expect(result.current.unverified).toBe(false);
  });

  it('a letter typed within the wait of a black square leaves its numbering to be asked', async () => {
    const { result, show, numberGrid, validateGrid } = await start();

    show(MORE_BLACK);
    await wait(50);
    show(MORE_BLACK_A);
    await wait(1000);
    expect(numberGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK_A));
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);

    validateGrid.mockClear();
    show(MORE_BLACK_AB);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(1);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK_AB));
    expect(numberGrid).toHaveBeenCalledTimes(2);
  });

  // An answer nothing should take: other lines and another word count.
  const stale = { ...answer('a stale line'), word_count: 99 };

  it('invalidate() leaves the lines and counts of an answer already asked for untaken', async () => {
    const { result, show, validateGrid } = await start();
    const onItsWay = d();
    validateGrid.mockReturnValueOnce(onItsWay.p);
    show(MORE_BLACK);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.invalidate();
    });
    await settle(onItsWay, stale);

    expect(result.current.violations).toEqual([lineFor('')]);
    expect(result.current.counts.words).toBe(10);
    expect(result.current.countsOutdated).toBe(true);
  });

  it('a black square discards the answer on its way before asking for its own', async () => {
    const { result, show, validateGrid } = await start();
    const onItsWay = d();
    validateGrid.mockReturnValueOnce(onItsWay.p);
    show(A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);

    show(MORE_BLACK_A);
    await wait(50);
    await settle(onItsWay, stale);

    expect(validateGrid).toHaveBeenCalledTimes(2); // its own request has not left
    expect(result.current.violations).toEqual([lineFor('')]);
    expect(result.current.counts.words).toBe(10);
    expect(result.current.countsOutdated).toBe(true);
  });

  it('failures in a row are toasted under one key, so each replaces the last', async () => {
    const { show, validateGrid, pushToast } = await start();
    validateGrid.mockRejectedValue(new Error('down'));

    show(A);
    await wait();
    show(AB);
    await wait();

    expect(pushToast).toHaveBeenCalledTimes(2);
    const [[first], [second]] = pushToast.mock.calls;
    expect([first.message, second.message]).toEqual(['Grid validation failed.', 'Grid validation failed.']);
    expect(first.key).toEqual(expect.stringMatching(/./));
    expect(second.key).toBe(first.key);
  });

  it('muted, nothing is asked: not for a letter still waiting, nor for one typed then', async () => {
    const { show, validateGrid } = await start();
    show(A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);

    show(AB);
    await wait(50);
    show(AB, { enabled: false });
    await wait(1000);
    show(EMPTY, { enabled: false });
    await wait(1000);
    expect(validateGrid).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])('every validation carries the Symmetry switch: %s', async (on) => {
    const more = { symmetryEnabled: on };
    const { show, validateGrid } = await start(EMPTY, [lineFor('')], more);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(EMPTY, on));

    show(MORE_BLACK, more);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK, on));

    show(MORE_BLACK_A, more);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK_A, on));
  });

  it('the switch turned asks for the lines again after the wait, and for no numbering', async () => {
    const { result, show, numberGrid, validateGrid } = await start();
    const again = d();
    validateGrid.mockReturnValueOnce(again.p);

    show(EMPTY, OFF);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);
    await wait(149);
    expect(validateGrid).toHaveBeenCalledTimes(1);
    await wait(1);

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(EMPTY, false));
    expect(numberGrid).toHaveBeenCalledTimes(1);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);

    await settle(again, answer(lineFor(''), 'a second line'));
    expect(result.current.violations).toEqual([lineFor(''), 'a second line']);
    await wait(1000);
    expect(validateGrid).toHaveBeenCalledTimes(2);

    // A letter after the turn still carries it, and turning back asks once more.
    show(A, OFF);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(A, false));
    show(A);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(4);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(A, true));
    expect(numberGrid).toHaveBeenCalledTimes(1);
  });

  it('with no lines, the switch turned asks nothing', async () => {
    const { show, numberGrid, validateGrid } = await start(EMPTY, []);

    show(EMPTY, OFF);
    await wait(1000);
    show(EMPTY);
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(1);
    expect(numberGrid).toHaveBeenCalledTimes(1);
  });

  it('a switch turned with no lines is carried by the next black square, in one request', async () => {
    const { result, show, validateGrid } = await start(EMPTY, []);
    show(EMPTY, OFF);
    await wait(1000);
    validateGrid.mockResolvedValue(answer(lineFor('')));

    show(MORE_BLACK, OFF);
    await wait(1000);

    expect(result.current.violations).toEqual([lineFor('')]);
    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK, false));
  });

  it.each([
    ['the switch first', [[EMPTY, OFF], [A, OFF]]],
    ['the letter first', [[A, {}], [A, OFF]]],
    ['both at once', [[A, OFF]]],
  ])('the switch and a letter in one wait make one request: %s', async (_order, edits) => {
    const { show, numberGrid, validateGrid } = await start();

    for (const [rows, more] of edits) {
      show(rows, more);
      await wait(100);
    }
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(A, false));
    expect(numberGrid).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the switch first', [[EMPTY, OFF], [MORE_BLACK, OFF]]],
    ['the black square first', [[MORE_BLACK, {}], [MORE_BLACK, OFF]]],
    ['both at once', [[MORE_BLACK, OFF]]],
  ])('the switch and a black square in one wait make one request: %s', async (_order, edits) => {
    const { result, show, numberGrid, validateGrid } = await start();

    for (const [rows, more] of edits) {
      show(rows, more);
      await wait(50);
    }
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(2);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(MORE_BLACK, false));
    expect(numberGrid).toHaveBeenCalledTimes(2);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);
  });

  it('muted, the switch asks nothing; heard again, the request carries it', async () => {
    const { show, validateGrid } = await start();

    // Turned, and muted before the wait is over; then turned again and again while muted.
    show(EMPTY, OFF);
    await wait(50);
    show(EMPTY, { ...OFF, enabled: false });
    await wait(1000);
    show(EMPTY, { enabled: false });
    await wait(1000);
    show(EMPTY, { ...OFF, enabled: false });
    await wait(1000);
    expect(validateGrid).toHaveBeenCalledTimes(1);

    show(EMPTY, OFF);
    await wait(1000);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(EMPTY, false));
  });

  it('an older answer for one turn of the switch never replaces the answer for the next', async () => {
    const { result, show, validateGrid } = await start();
    const older = d();
    const newer = d();
    validateGrid.mockReturnValueOnce(older.p).mockReturnValueOnce(newer.p);

    show(EMPTY, OFF);
    await wait();
    show(EMPTY);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);

    await settle(newer, answer('the newer line'));
    await settle(older, answer('the older line'));
    expect(result.current.violations).toEqual(['the newer line']);
  });

  it('an older answer for a black square never replaces the answer for the switch turned after it', async () => {
    const { result, show, validateGrid } = await start();
    const forSquare = d();
    const forSwitch = d();
    validateGrid.mockReturnValueOnce(forSquare.p).mockReturnValueOnce(forSwitch.p);

    show(MORE_BLACK);
    await wait();
    show(MORE_BLACK, OFF);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);

    await settle(forSwitch, answer('the newer line'));
    await settle(forSquare, answer('the older line'));
    expect(result.current.violations).toEqual(['the newer line']);
    expect(result.current.countsOutdated).toBe(false);
  });

  it('an older answer for the switch never replaces the answer for a letter typed after it', async () => {
    const { result, show, validateGrid } = await start();
    const forSwitch = d();
    const forLetter = d();
    validateGrid.mockReturnValueOnce(forSwitch.p).mockReturnValueOnce(forLetter.p);

    show(EMPTY, OFF);
    await wait();
    show(A, OFF);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);

    await settle(forLetter, answer(lineFor(' (A?)')));
    await settle(forSwitch, answer(lineFor('')));
    expect(result.current.violations).toEqual([lineFor(' (A?)')]);
  });

  it('a switch turned while the new numbers are on their way does not lose them', async () => {
    const { result, show, numberGrid, validateGrid } = await start();
    const numbers = d();
    numberGrid.mockReturnValueOnce(numbers.p);

    show(MORE_BLACK);
    await wait();
    show(MORE_BLACK, OFF);
    await wait();
    expect(validateGrid).toHaveBeenCalledTimes(3);
    expect(numberGrid).toHaveBeenCalledTimes(2);

    await settle(numbers, { numbering: { '(0,0)': 42 } });
    expect(result.current.numbering).toEqual({ '0,0': 42 });
    expect(result.current.unverified).toBe(false);
  });

  // The switch turned with no lines in the panel, while the answer that may bring some is still on its way.
  const turnedInFlight = async (edit) => {
    const onItsWay = d();
    let hook;
    if (edit === 'mount') {
      const numberGrid = vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
      const validateGrid = vi.spyOn(api, 'validateGrid').mockResolvedValue(answer(lineFor('')));
      validateGrid.mockReturnValueOnce(onItsWay.p);
      const base = { gridSize: 5, setGrid: vi.fn(), pushToast: vi.fn(), symmetryEnabled: true };
      const rendered = renderHook((props) => useNumbering(props), {
        initialProps: { ...base, grid: gridFromRows(EMPTY) },
      });
      await wait();
      const show = (rows, more = {}) => rendered.rerender({ ...base, ...more, grid: gridFromRows(rows) });
      hook = { ...rendered, show, numberGrid, validateGrid, rows: EMPTY };
    } else {
      const started = await start(EMPTY, []);
      started.validateGrid.mockResolvedValue(answer(lineFor('')));
      started.validateGrid.mockReturnValueOnce(onItsWay.p);
      started.show(MORE_BLACK);
      await wait();
      hook = { ...started, rows: MORE_BLACK };
    }
    const sent = hook.validateGrid.mock.calls.length;
    const numbered = hook.numberGrid.mock.calls.length;

    hook.show(hook.rows, OFF);
    await wait(1000);
    expect(hook.validateGrid).toHaveBeenCalledTimes(sent); // no lines: nothing at once
    return { ...hook, onItsWay, sent, numbered };
  };

  it.each([
    ['the first of all', 'mount'],
    ['that of a black square', 'black'],
  ])('lines that arrive for the old switch are asked once more: %s', async (_n, edit) => {
    const { result, rows, validateGrid, numberGrid, onItsWay, sent, numbered } = await turnedInFlight(edit);
    const again = d();
    validateGrid.mockReturnValueOnce(again.p);

    await settle(onItsWay, answer(lineFor('')));
    await wait(149);
    expect(validateGrid).toHaveBeenCalledTimes(sent);
    await wait(1);

    expect(validateGrid).toHaveBeenCalledTimes(sent + 1);
    expect(validateGrid).toHaveBeenLastCalledWith(asked(rows, false));
    expect(numberGrid).toHaveBeenCalledTimes(numbered);
    expect(result.current.unverified).toBe(false);
    expect(result.current.countsOutdated).toBe(false);

    await settle(again, answer('the line for the switch off'));
    await wait(1000);
    expect(result.current.violations).toEqual(['the line for the switch off']);
    expect(validateGrid).toHaveBeenCalledTimes(sent + 1);
  });

  it.each([
    ['the first of all', 'mount'],
    ['that of a black square', 'black'],
  ])('an answer without lines for the old switch asks nothing more: %s', async (_n, edit) => {
    const { validateGrid, numberGrid, onItsWay, sent, numbered } = await turnedInFlight(edit);

    await settle(onItsWay, answer());
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(sent);
    expect(numberGrid).toHaveBeenCalledTimes(numbered);
  });

  it('the switch turned and turned back within one wait asks nothing', async () => {
    const { show, numberGrid, validateGrid } = await start();

    show(EMPTY, OFF);
    await wait(100);
    show(EMPTY);
    await wait(1000);

    expect(validateGrid).toHaveBeenCalledTimes(1);
    expect(numberGrid).toHaveBeenCalledTimes(1);
  });
});
