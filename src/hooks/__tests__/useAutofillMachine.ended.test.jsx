/**
 * What useAutofillMachine says, and offers, when a run completes without filling the grid: the
 * reason from the CLI's `ended`, and a Keep offer only when there is a new letter to keep.
 * Harness as in useAutofillMachine.test.jsx: `api` spied, SSE through the global MockEventSource.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import { useAutofillMachine } from '../useAutofillMachine';
import { api } from '../../api/client';
import { gridFromRows } from './gridFixtures';

const WHITE_4 = ['....', '....', '....', '....'];

const REASONS = {
  timed_out: 'The time limit ran out, which proves nothing: a fill may still exist.',
  gave_up: 'Autofill stopped before its time limit. It does not try every word, so a fill may still exist.',
  no_fill:
    'No fill exists for the grid as it stands, with these word lists at this minimum score: ' +
    'an entry has no word left that fits. ' +
    'Change the grid, lower Min Score or tick another word list.',
};

const cliGrid = (...rows) => rows.map((row) => row.split(''));
// The user typed U at (0,0) before Start.
const NOTHING_NEW = cliGrid('U...', '....', '....', '....');
const ONE_NEW = cliGrid('UB..', '....', '....', '....');
const FULL = cliGrid('UBCD', 'EFGH', 'IJKL', 'MNOP');

const SOME_FILLED = { slots_filled: 11, total_slots: 72, fill_percentage: 15 };
const NONE_FILLED = { slots_filled: 0, total_slots: 63, fill_percentage: 0 };

afterEach(() => {
  vi.restoreAllMocks();
});

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

/** A 4x4 grid holding the user's U at (0,0), with `cells` laid over it. */
function startGrid(cells = {}) {
  const grid = gridFromRows(WHITE_4);
  grid[0][0] = { ...grid[0][0], letter: 'U' };
  Object.entries(cells).forEach(([key, patch]) => {
    const [r, c] = key.split(',').map(Number);
    grid[r][c] = { ...grid[r][c], ...patch };
  });
  return grid;
}

/** The hook over a real grid state, started and `running`. */
async function running(grid = startGrid()) {
  vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-ended' });
  const hook = renderHook(() => {
    const [g, setG] = useState(grid);
    const machine = useAutofillMachine({ grid: g, gridSize: 4, docId: 'd', onGridUpdate: setG });
    return { ...machine, grid: g };
  });
  act(() => {
    hook.result.current.start({}, 'd');
  });
  await flush();
  expect(hook.result.current.state).toBe('running');
  return hook;
}

/** Runs to a `complete` event with `data` and returns the hook. */
async function completed(data, grid) {
  const hook = await running(grid);
  act(() => {
    global.EventSource.sendMessage({
      status: 'complete',
      data: { success: false, stuck_cells: [], ...data },
    });
  });
  return hook;
}

describe('useAutofillMachine: why a run that did not fill the grid ended', () => {
  describe.each(Object.entries(REASONS))('ended: %s', (ended, reason) => {
    it('with slots filled: the partial count, then the reason', async () => {
      const { result } = await completed({ ended, grid: ONE_NEW, ...SOME_FILLED });

      expect(result.current.state).toBe('done');
      expect(result.current.message).toBe(`Partial: 11/72 slots (15%). ${reason}`);
    });

    it('with no slot filled: "Nothing was filled", then the reason', async () => {
      const { result } = await completed({ ended, grid: NOTHING_NEW, ...NONE_FILLED });

      expect(result.current.message).toBe(`Nothing was filled (0/63 slots). ${reason}`);
    });

    it.each([
      ['with slots filled', SOME_FILLED],
      ['with no slot filled', NONE_FILLED],
    ])('with stuck cells, %s: the highlighted letters, then the reason', async (_name, counts) => {
      const { result } = await completed({ ended, grid: NOTHING_NEW, stuck_cells: [[0, 0]], ...counts });

      expect(result.current.message).toBe(
        `Autofill could not fill around the highlighted letters. ${reason}`
      );
      expect(result.current.grid[0][0].isBlocked).toBe(true);
    });
  });

  it.each([
    ['slots filled', ONE_NEW, SOME_FILLED, 'Partial: 11/72 slots (15%)'],
    ['no slot filled', NOTHING_NEW, NONE_FILLED, 'Partial: 0/63 slots (0%)'],
  ])('guard: without `ended`, %s: the text stays, with no full stop', async (_name, grid, counts, text) => {
    const { result } = await completed({ grid, ...counts });

    expect(result.current.message).toBe(text);
  });
});

describe('useAutofillMachine: the Keep offer of a run that did not fill the grid', () => {
  it.each(Object.keys(REASONS))('guard: a new letter is offered with its counts (%s)', async (ended) => {
    const { result } = await completed({ ended, grid: ONE_NEW, ...SOME_FILLED });

    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: 11, totalSlots: 72 });
  });

  it('guard: a new letter is offered even when no slot was filled', async () => {
    const { result } = await completed({ ended: 'timed_out', grid: ONE_NEW, ...NONE_FILLED });

    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: 0, totalSlots: 63 });
  });

  it.each([
    ['nothing filled', { ended: 'no_fill', ...NONE_FILLED }],
    // Repair counts the entries the user had typed in full.
    ['slots counted as filled', { ended: 'timed_out', ...SOME_FILLED }],
    ['no `ended`', SOME_FILLED],
    ['stuck cells', { ended: 'gave_up', stuck_cells: [[0, 0]], ...NONE_FILLED }],
  ])('no new letter, %s: no offer; Keep does nothing and Reset still works', async (_name, data) => {
    const { result } = await completed({ grid: NOTHING_NEW, ...data });

    expect(result.current.state).toBe('done');
    expect(result.current.offer).toBeNull();
    const before = result.current.grid;
    act(() => {
      result.current.keepFill('d');
    });
    expect(result.current.grid).toBe(before);
    act(() => {
      result.current.reset();
    });
    expect(result.current.state).toBe('idle');
  });

  it('a letter only in a square already lettered at Start is not a new letter: no offer', async () => {
    const grid = startGrid({ '0,1': { letter: 'B', isAutofilled: true } });
    const { result } = await completed(
      { ended: 'gave_up', grid: cliGrid('UC..', '....', '....', '....'), ...SOME_FILLED },
      grid
    );

    expect(result.current.offer).toBeNull();
  });

  it('a progress grid that had new letters does not make an offer when the result has none', async () => {
    const hook = await running();
    act(() => {
      global.EventSource.sendMessage({ status: 'running', progress: 50, data: { grid: ONE_NEW } });
    });
    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: { success: false, ended: 'timed_out', grid: NOTHING_NEW, ...NONE_FILLED },
      });
    });

    expect(hook.result.current.offer).toBeNull();
    expect(hook.result.current.grid).toEqual(hook.result.current.startSnapshot);
  });
});

describe('useAutofillMachine: the other endings are unchanged by `ended`', () => {
  it('guard: success', async () => {
    const { result } = await completed({
      success: true, ended: 'filled', grid: FULL, slots_filled: 8, total_slots: 8,
    });

    expect(result.current.message).toBe('Successfully filled 8/8 slots!');
    expect(result.current.offer).toBeNull();
  });

  it('guard: a full grid with doubtful entries keeps its text and "Keep fill"', async () => {
    const { result } = await completed({
      ended: 'gave_up', grid: FULL, slots_filled: 8, total_slots: 8, problematic_slots_count: 2,
    });

    expect(result.current.message).toBe(
      'Filled 8/8 slots — 2 entries may be invalid or repeated (use Verify Words to check for invalid ones)'
    );
    expect(result.current.offer).toEqual({ kind: 'keepFill', slotsFilled: null, totalSlots: null });
  });

  it('guard: a blocked run', async () => {
    const { result } = await completed({
      blocked: true, reason: 'no_word_fits', blocked_cells: [[0, 0]], grid: NOTHING_NEW,
    });

    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'No word fits the highlighted letters.' });
    expect(result.current.offer).toBeNull();
  });
});
