/**
 * Tests for useAutofillMachine (Task 11A) — the F3 autofill lifecycle hook.
 *
 * Follows the useNumbering/useSaveMachine hook-test convention: `api` methods
 * are mocked via `vi.spyOn`, and SSE is driven through the global
 * `MockEventSource` already installed by setupTests.js (see
 * `src/__tests__/setupTests.js`) — `api.openProgress` is NOT mocked, it runs
 * for real against the mocked global `EventSource`, so `global.EventSource
 * .sendMessage(...)` / `.sendError(...)` broadcast to whatever instance the
 * hook opened.
 *
 * Fake timers are used only by the Task 5.4 block (submit timeout, watchdog); the rest
 * drive promise microtasks from api.startFill/api.cancelFill. The `flush()` helper below
 * drains those between `act()` calls.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { renderHook, act } from '@testing-library/react';
import {
  useAutofillMachine,
  mergeGridPreserveThemeLocked,
  LIVE_STATES,
  SUBMIT_TIMEOUT_MS,
  WATCHDOG_GRACE_MS,
  isKillError,
  userGridSignature,
} from '../useAutofillMachine';
import { api } from '../../api/client';
import { toCliStrings } from '../../api/gridCodec';
import { gridFromRows } from './gridFixtures';

/** Flush a couple of promise microtask turns inside act() (no timer advance). */
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

const WHITE_4 = ['....', '....', '....', '....'];

const CLI_FULL_4 = [
  ['A', 'B', 'C', 'D'],
  ['E', 'F', 'G', 'H'],
  ['I', 'J', 'K', 'L'],
  ['M', 'N', 'O', 'P'],
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useAutofillMachine', () => {
  it('1. start() -> submitting -> (202) -> running, EventSource opened with the right taskId', async () => {
    const grid = gridFromRows(WHITE_4);
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-1' });
    const openProgress = vi.spyOn(api, 'openProgress');
    const onGridUpdate = vi.fn();

    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({
        algorithm: 'hybrid',
        timeout: 60,
        minScore: 30,
        wordlists: ['comprehensive'],
      });
    });

    expect(result.current.state).toBe('submitting');
    expect(result.current.message).toBe('Starting autofill…');
    expect(result.current.progress).toBe(0);

    // Binding request-shape contract (brief's mapping table).
    expect(startFill).toHaveBeenCalledWith({
      size: 4,
      grid: toCliStrings(grid),
      wordlists: ['comprehensive'],
      timeout: 60,
      min_score: 30,
      algorithm: 'hybrid',
      theme_entries: {},
      locked_cells: [],
      adaptive_mode: undefined,
      max_adaptations: undefined,
      partial_fill: undefined,
      cleanup: undefined,
      resumeTaskId: undefined,
    });

    await flush();

    expect(result.current.state).toBe('running');
    expect(result.current.taskId).toBe('task-1');
    expect(openProgress).toHaveBeenCalledWith(
      'task-1',
      expect.objectContaining({ onEvent: expect.any(Function), onError: expect.any(Function) })
    );
  });

  it('2. running progress events update {progress, message}', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-2' });
    const grid = gridFromRows(WHITE_4);
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({ status: 'running', progress: 42, message: 'Filling grid…' });
    });

    expect(result.current.state).toBe('running');
    expect(result.current.progress).toBe(42);
    expect(result.current.message).toBe('Filling grid…');
  });

  it('3. complete + grid + success:true -> done, onGridUpdate final merge, success message', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-3' });
    const onGridUpdate = vi.fn();
    const grid = gridFromRows(WHITE_4);
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    const cliGrid = [
      ['A', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
      ['M', 'N', 'O', 'P'],
    ];
    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: { grid: cliGrid, success: true, slots_filled: 8, total_slots: 8 },
      });
    });

    expect(result.current.state).toBe('done');
    expect(result.current.message).toBe('Successfully filled 8/8 slots!');
    // Call 1 is Start's clear-red write; call 2 is the final merge.
    expect(onGridUpdate).toHaveBeenCalledTimes(2);
    const updater = onGridUpdate.mock.calls[1][0];
    const nextGrid = updater(grid);
    expect(nextGrid[0][0].letter).toBe('A');
    expect(nextGrid[3][3].letter).toBe('P');
  });

  it('4. complete + grid + success:false, partial fill -> done, "Partial: ..." message', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-4' });
    const onGridUpdate = vi.fn();
    const grid = gridFromRows(WHITE_4);
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    const cliGrid = [
      ['A', 'B', '.', '.'],
      ['.', '.', '.', '.'],
      ['.', '.', '.', '.'],
      ['.', '.', '.', '.'],
    ];
    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: {
          grid: cliGrid,
          success: false,
          slots_filled: 5,
          total_slots: 8,
          fill_percentage: 62,
          suggestions: [{ message: 'try a different wordlist' }],
        },
      });
    });

    expect(result.current.state).toBe('done');
    // Spec 0.2.6 section 2.3: `Partial: X/Y slots (P%)` exactly, no suggestion suffix.
    expect(result.current.message).toBe('Partial: 5/8 slots (62%)');
    // Start's clear-red write + the restore of the Start snapshot.
    expect(onGridUpdate).toHaveBeenCalledTimes(2);
    const restored = onGridUpdate.mock.calls[1][0](grid);
    expect(restored).toEqual(result.current.startSnapshot);
  });

  // 4b/4c guard main's fix, dropped when the inline App.jsx block was ported to
  // this hook: success:false with EVERY slot filled must not be reported as a
  // "Partial" fill with a lower-the-min-score suggestion. The CLI returns
  // success:false whenever entries are flagged problematic, even at 100% fill.
  it('4b. complete + success:false but all slots filled -> done, review message not "Partial"', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-4b' });
    const onGridUpdate = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: {
          grid: CLI_FULL_4,
          success: false,
          slots_filled: 8,
          total_slots: 8,
          fill_percentage: 100,
          problematic_slots_count: 2,
          suggestions: [{ message: 'try lowering the minimum score' }],
        },
      });
    });

    expect(result.current.state).toBe('done');
    expect(result.current.progress).toBe(100);
    expect(result.current.message).toBe(
      'Filled 8/8 slots — 2 entries may be invalid or repeated (use Verify Words to check for invalid ones)'
    );
    expect(result.current.message).not.toContain('Partial');
    expect(result.current.message).not.toContain('minimum score');
  });

  it('4c. complete + success:false, all slots filled, no problematic count -> review message', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-4c' });
    const onGridUpdate = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: {
          grid: CLI_FULL_4,
          success: false,
          slots_filled: 8,
          total_slots: 8,
          fill_percentage: 100,
        },
      });
    });

    expect(result.current.state).toBe('done');
    expect(result.current.message).toBe(
      'Filled 8/8 slots — some entries may need review (use Verify Words to check)'
    );
  });

  it('5. complete with NO data.data.grid -> failed, errorCard "No solution found"', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-5' });
    const onGridUpdate = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({ status: 'complete' });
    });

    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'No solution found' });
    // Start's clear-red write + the restore of the Start snapshot; no merge without a result grid.
    expect(onGridUpdate).toHaveBeenCalledTimes(2);
    expect(onGridUpdate.mock.calls[1][0](gridFromRows(WHITE_4))).toEqual(result.current.startSnapshot);
  });

  it('6. error event -> failed + errorCard content from data.message', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-6' });
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({ status: 'error', message: 'Solver crashed' });
    });

    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'Solver crashed' });
  });

  it('6b. error event restores the Start snapshot (Start clear-red write + one restore)', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-6b' });
    const onGridUpdate = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate })
    );
    act(() => {
      result.current.start({});
    });
    await flush();
    act(() => {
      global.EventSource.sendMessage({ status: 'error', message: 'Solver crashed' });
    });
    expect(onGridUpdate).toHaveBeenCalledTimes(2);
    expect(onGridUpdate.mock.calls[1][0](gridFromRows(WHITE_4))).toEqual(result.current.startSnapshot);
  });

  it('7. cancel() -> api.cancelFill called, stream stays open until the 200, then cancelled (C7)', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-7' });
    const cancelFill = vi.spyOn(api, 'cancelFill').mockResolvedValue({});
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();
    expect(result.current.state).toBe('running');

    act(() => {
      result.current.cancel();
    });

    expect(cancelFill).toHaveBeenCalledWith('task-7');
    expect(result.current.state).toBe('running'); // cancel pending, not yet cancelled
    expect(closeSpy).not.toHaveBeenCalled();
    await flush(); // the 200

    expect(result.current.state).toBe('cancelled');
    expect(result.current.message).toBe('Cancelled by user');
    expect(closeSpy).toHaveBeenCalled();
  });

  it('8. SSE status:"paused" -> paused (taskId retained), stream closed, no toast call', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-8' });
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    act(() => {
      global.EventSource.sendMessage({
        status: 'paused',
        progress: 55,
        message: 'Autofill paused - state saved',
      });
    });

    expect(result.current.state).toBe('paused');
    expect(result.current.taskId).toBe('task-8'); // retained, unlike done/failed/cancelled
    expect(closeSpy).toHaveBeenCalled();
    // The hook has no toast dependency at all — nothing to spy on; this is a
    // design property (no import of a toast module), not a runtime assertion.
  });

  it('9. reset() from each of done/failed/cancelled/paused -> idle, all fields cleared', async () => {
    async function toState(targetState) {
      vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'tid' });
      vi.spyOn(api, 'cancelFill').mockResolvedValue({});
      const { result } = renderHook(() =>
        useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
      );
      act(() => {
        result.current.start({});
      });
      await flush();

      if (targetState === 'done') {
        act(() => {
          global.EventSource.sendMessage({
            status: 'complete',
            data: {
              grid: [
                ['A', '.', '.', '.'],
                ['.', '.', '.', '.'],
                ['.', '.', '.', '.'],
                ['.', '.', '.', '.'],
              ],
              success: true,
              slots_filled: 1,
              total_slots: 1,
            },
          });
        });
      } else if (targetState === 'failed') {
        act(() => {
          global.EventSource.sendMessage({ status: 'error', message: 'boom' });
        });
      } else if (targetState === 'cancelled') {
        act(() => {
          result.current.cancel();
        });
        await flush();
      } else if (targetState === 'paused') {
        act(() => {
          global.EventSource.sendMessage({ status: 'paused', progress: 10 });
        });
      }
      expect(result.current.state).toBe(targetState);

      act(() => {
        result.current.reset();
      });

      expect(result.current.state).toBe('idle');
      expect(result.current.taskId).toBeNull();
      expect(result.current.progress).toBe(0);
      expect(result.current.message).toBe('');
      expect(result.current.errorCard).toBeNull();

      vi.restoreAllMocks();
    }

    await toState('done');
    await toState('failed');
    await toState('cancelled');
    await toState('paused');
  });

  it('10. stray onEvent/onerror AFTER cancel()/reset() is a no-op (ref-discipline state-guard)', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-10' });
    vi.spyOn(api, 'cancelFill').mockResolvedValue({});
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();
    expect(result.current.state).toBe('running');

    act(() => {
      result.current.cancel();
    });
    await flush();
    expect(result.current.state).toBe('cancelled');

    // Stray EventSource onerror arrives after cancel() — must NOT flip to 'failed'.
    act(() => {
      global.EventSource.sendError();
    });
    expect(result.current.state).toBe('cancelled');

    // Stray SSE 'error' status event also must NOT flip to 'failed'.
    act(() => {
      global.EventSource.sendMessage({ status: 'error', message: 'late error' });
    });
    expect(result.current.state).toBe('cancelled');
    expect(result.current.errorCard).toBeNull();

    act(() => {
      result.current.reset();
    });
    expect(result.current.state).toBe('idle');

    // Stray event after reset() must also be a no-op.
    act(() => {
      global.EventSource.sendError();
    });
    expect(result.current.state).toBe('idle');
    act(() => {
      global.EventSource.sendMessage({ status: 'error', message: 'late again' });
    });
    expect(result.current.state).toBe('idle');
  });

  it('11. unmount while running closes the EventSource', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-11' });
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const { result, unmount } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({});
    });
    await flush();
    expect(result.current.state).toBe('running');

    unmount();

    expect(closeSpy).toHaveBeenCalled();
  });

  it('12. onGridUpdate merge never overwrites isThemeLocked cells (running-preview + done-final)', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-12' });
    const onGridUpdate = vi.fn();
    const grid = gridFromRows(WHITE_4);
    grid[0][0] = { ...grid[0][0], letter: 'Z', isThemeLocked: true };

    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate })
    );

    act(() => {
      result.current.start({});
    });
    await flush();

    // Running-preview path: server tries to overwrite (0,0) with 'X'.
    const cliGridRunning = [
      ['X', '.', '.', '.'],
      ['.', '.', '.', '.'],
      ['.', '.', '.', '.'],
      ['.', '.', '.', '.'],
    ];
    act(() => {
      global.EventSource.sendMessage({
        status: 'running',
        progress: 20,
        data: { grid: cliGridRunning },
      });
    });
    let updater = onGridUpdate.mock.calls.at(-1)[0];
    let merged = updater(grid);
    expect(merged[0][0].letter).toBe('Z');
    expect(merged[0][0].isThemeLocked).toBe(true);

    // Done-final path: server tries to overwrite (0,0) with 'Y'.
    const cliGridDone = [
      ['Y', 'B', 'C', 'D'],
      ['E', 'F', 'G', 'H'],
      ['I', 'J', 'K', 'L'],
      ['M', 'N', 'O', 'P'],
    ];
    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: { grid: cliGridDone, success: true, slots_filled: 16, total_slots: 16 },
      });
    });
    updater = onGridUpdate.mock.calls.at(-1)[0];
    merged = updater(grid);
    expect(merged[0][0].letter).toBe('Z'); // still theme-locked, still preserved
    expect(merged[1][1].letter).toBe('F'); // non-locked cells DO get the server fill
  });

  // Bonus (not in the brief's numbered list, added per advisor review): the
  // grid/gridSize ref-discipline claim itself — start() must read the LATEST
  // grid via ref, never a grid closed over at an earlier render.
  it('13. start() reads the latest grid via ref, not a stale closure from an earlier render', async () => {
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-13' });
    const gridA = gridFromRows(WHITE_4);
    const gridB = gridFromRows(['AAAA', '....', '....', '....']);

    const { result, rerender } = renderHook(
      (props) => useAutofillMachine(props),
      { initialProps: { grid: gridA, gridSize: 4, onGridUpdate: vi.fn() } }
    );

    // Grid changes (e.g. a letter typed) AFTER mount, BEFORE start() fires.
    rerender({ grid: gridB, gridSize: 4, onGridUpdate: vi.fn() });

    act(() => {
      result.current.start({});
    });

    expect(startFill).toHaveBeenCalledWith(
      expect.objectContaining({ grid: toCliStrings(gridB) })
    );

    await flush(); // drain the pending startFill resolution inside act()
  });

  it('14. start() while submitting/running/paused is a no-op (re-entrancy guard, F3 fix)', async () => {
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-14' });
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );

    // -- submitting: a second start() before the first resolves is a no-op.
    act(() => {
      result.current.start({});
    });
    expect(result.current.state).toBe('submitting');

    act(() => {
      result.current.start({});
    });
    expect(startFill).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('submitting');

    await flush();
    expect(result.current.state).toBe('running');
    expect(result.current.taskId).toBe('task-14');

    // -- running: start() is a no-op, does not touch state/taskId.
    act(() => {
      result.current.start({});
    });
    expect(startFill).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('running');
    expect(result.current.taskId).toBe('task-14');

    // -- paused: start() is a no-op too (guard is now idle-only, not just
    // submitting/running) — allowing it here would null the taskId and
    // orphan the paused backend state file.
    act(() => {
      global.EventSource.sendMessage({ status: 'paused', progress: 10 });
    });
    expect(result.current.state).toBe('paused');

    act(() => {
      result.current.start({});
    });
    expect(startFill).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('paused');
    expect(result.current.taskId).toBe('task-14');
  });

  it('15. start() forwards themeList verbatim to api.startFill (owner-restored field, additive whitelist entry)', async () => {
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'task-15' });
    const grid = gridFromRows(WHITE_4);
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, onGridUpdate: vi.fn() })
    );

    act(() => {
      result.current.start({ wordlists: ['comprehensive', 'custom/my_theme'], themeList: 'custom/my_theme' });
    });

    expect(startFill).toHaveBeenCalledWith(
      expect.objectContaining({ themeList: 'custom/my_theme' })
    );

    await flush();
  });
});

/** Grid with per-cell overrides: edits = { 'r,c': {...cellFields} }. */
function gridWith(rows, edits) {
  const g = gridFromRows(rows);
  for (const [k, v] of Object.entries(edits)) {
    const [r, c] = k.split(',').map(Number);
    g[r][c] = { ...g[r][c], ...v };
  }
  return g;
}

describe('useAutofillMachine Task 5.2: Start, snapshot, lock list, document id, running branch', () => {
  it('S1. start snapshots a red-free copy, sends locked_cells, clears red on the grid, calls onStart once, in order', async () => {
    const grid = gridWith(WHITE_4, {
      '0,0': { letter: 'A', isBlocked: true },
      '0,1': { letter: 'B', isAutofilled: true },
    });
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s1' });
    const onGridUpdate = vi.fn();
    const onStart = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, docId: 'doc-1', onGridUpdate, onStart, onToast: vi.fn() })
    );
    expect(result.current.startSnapshot).toBeNull();

    act(() => {
      result.current.start({}, 'doc-1');
    });

    expect(startFill).toHaveBeenCalledWith(expect.objectContaining({ locked_cells: [[0, 0]] }));
    const snap = result.current.startSnapshot;
    expect(snap).not.toBeNull();
    expect(snap[0][0].isBlocked).toBe(false);
    expect(snap[0][0]).not.toBe(grid[0][0]); // a full copy, every cell a new object
    expect(grid[0][0].isBlocked).toBe(true); // the input is untouched
    expect(startFill.mock.calls[0][0].grid).toEqual(toCliStrings(snap));

    expect(onGridUpdate).toHaveBeenCalledTimes(1);
    const cleared = onGridUpdate.mock.calls[0][0](grid);
    expect(cleared[0][0].isBlocked).toBe(false);
    expect(cleared[0][0].letter).toBe('A');

    expect(onStart).toHaveBeenCalledTimes(1);
    // Order: clear red, then onStart (token bump), then the request.
    expect(onGridUpdate.mock.invocationCallOrder[0]).toBeLessThan(onStart.mock.invocationCallOrder[0]);
    expect(onStart.mock.invocationCallOrder[0]).toBeLessThan(startFill.mock.invocationCallOrder[0]);

    await flush();
  });

  it('S2. every letter autofilled -> locked_cells is present and []', async () => {
    const edits = {};
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) edits[`${r},${c}`] = { letter: 'X', isAutofilled: true };
    }
    const grid = gridWith(WHITE_4, edits);
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s2' });
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, docId: 'd', onGridUpdate: vi.fn(), onStart: vi.fn(), onToast: vi.fn() })
    );
    act(() => {
      result.current.start({}, 'd');
    });
    const req = startFill.mock.calls[0][0];
    expect(Object.prototype.hasOwnProperty.call(req, 'locked_cells')).toBe(true);
    expect(req.locked_cells).toEqual([]);
    await flush();
  });

  it('S3. start while submitting makes no second request and no second onStart', async () => {
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s3' });
    const onStart = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({
        grid: gridFromRows(WHITE_4), gridSize: 4, docId: 'd', onGridUpdate: vi.fn(), onStart, onToast: vi.fn(),
      })
    );
    act(() => {
      result.current.start({}, 'd');
    });
    act(() => {
      result.current.start({}, 'd');
    });
    expect(result.current.state).toBe('submitting');
    expect(startFill).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    await flush();
  });

  it('S4. same document id: a running event with data.grid applies the merge', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s4' });
    const grid = gridFromRows(WHITE_4);
    const onGridUpdate = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, docId: 'doc-1', onGridUpdate, onStart: vi.fn(), onToast: vi.fn() })
    );
    act(() => {
      result.current.start({}, 'doc-1');
    });
    await flush();
    onGridUpdate.mockClear();

    act(() => {
      global.EventSource.sendMessage({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    });
    expect(onGridUpdate).toHaveBeenCalledTimes(1);
    expect(onGridUpdate.mock.calls[0][0](grid)).toEqual(mergeGridPreserveThemeLocked(grid, CLI_FULL_4));
  });

  it('S5. docId changed after Start: running merge, C4 red-mark and complete merge are all dropped', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s5' });
    const grid = gridFromRows(WHITE_4);
    const onGridUpdate = vi.fn();
    const onToast = vi.fn();
    const { result, rerender } = renderHook((props) => useAutofillMachine(props), {
      initialProps: { grid, gridSize: 4, docId: 'doc-1', onGridUpdate, onStart: vi.fn(), onToast },
    });
    act(() => {
      result.current.start({}, 'doc-1');
    });
    await flush();
    rerender({ grid, gridSize: 4, docId: 'doc-2', onGridUpdate, onStart: vi.fn(), onToast });
    onGridUpdate.mockClear();

    act(() => {
      global.EventSource.sendMessage({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    });
    expect(onGridUpdate).not.toHaveBeenCalled();

    act(() => {
      global.EventSource.sendMessage({
        status: 'running',
        progress: 20,
        data: { off_list_cells: [[2, 0]], warning: 'Typed words not in the selected word lists: QZX' },
      });
    });
    expect(onGridUpdate).not.toHaveBeenCalled();

    act(() => {
      global.EventSource.sendMessage({
        status: 'complete',
        data: { grid: CLI_FULL_4, success: true, slots_filled: 8, total_slots: 8 },
      });
    });
    expect(onGridUpdate).not.toHaveBeenCalled();
  });

  it('S6. C4 running event marks the off-list cells red, toasts the warning, run continues', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s6' });
    const grid = gridFromRows(WHITE_4);
    const onGridUpdate = vi.fn();
    const onToast = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, docId: 'd', onGridUpdate, onStart: vi.fn(), onToast })
    );
    act(() => {
      result.current.start({}, 'd');
    });
    await flush();
    onGridUpdate.mockClear();

    const warning = 'Typed words not in the selected word lists: QZX';
    act(() => {
      global.EventSource.sendMessage({
        status: 'running',
        progress: 5,
        data: { off_list_cells: [[2, 0], [2, 1]], warning },
      });
    });
    expect(onGridUpdate).toHaveBeenCalledTimes(1);
    const marked = onGridUpdate.mock.calls[0][0](grid);
    expect(marked[2][0].isBlocked).toBe(true);
    expect(marked[2][1].isBlocked).toBe(true);
    expect(marked[2][2].isBlocked).toBeFalsy();
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalledWith({ kind: 'info', message: warning });
    expect(result.current.state).toBe('running');
  });

  it('S7. an empty off_list_cells list neither marks nor toasts', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s7' });
    const onGridUpdate = vi.fn();
    const onToast = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, docId: 'd', onGridUpdate, onStart: vi.fn(), onToast })
    );
    act(() => {
      result.current.start({}, 'd');
    });
    await flush();
    onGridUpdate.mockClear();
    act(() => {
      global.EventSource.sendMessage({
        status: 'running',
        progress: 5,
        data: { off_list_cells: [], warning: 'w' },
      });
    });
    expect(onGridUpdate).not.toHaveBeenCalled();
    expect(onToast).not.toHaveBeenCalled();
  });

  it('S8. a C4 event without a warning marks red but does not toast', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-s8' });
    const onGridUpdate = vi.fn();
    const onToast = vi.fn();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, docId: 'd', onGridUpdate, onStart: vi.fn(), onToast })
    );
    act(() => {
      result.current.start({}, 'd');
    });
    await flush();
    onGridUpdate.mockClear();
    act(() => {
      global.EventSource.sendMessage({ status: 'running', progress: 5, data: { off_list_cells: [[1, 1]] } });
    });
    expect(onGridUpdate).toHaveBeenCalledTimes(1);
    expect(onToast).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Task 5.3: terminal outcomes, restore, red cells, the Keep offers.
// A stateful harness applies every onGridUpdate updater to a real grid, so the
// rows assert the grid the user would see (restore lands first, red on top).
// ---------------------------------------------------------------------------

const CLI_PART_4 = [
  ['.', 'B', '.', '.'],
  ['.', '.', '.', '.'],
  ['.', '.', '.', '.'],
  ['.', '.', '.', '.'],
];
const CLI_USER_AT_00 = [
  ['U', '.', '.', '.'],
  ['.', '.', '.', '.'],
  ['.', '.', '.', '.'],
  ['.', '.', '.', '.'],
];

function userGrid() {
  return gridWith(WHITE_4, { '0,0': { letter: 'U' } });
}

/** Mounts the hook over a real grid state; start({}, 'doc-1') has been called and the run is `running`. */
async function runningMachine({ docId = 'doc-1', grid = userGrid(), onRunCommitted } = {}) {
  vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-53' });
  vi.spyOn(api, 'cancelFill').mockResolvedValue({});
  const hook = renderHook(
    (props) => {
      const [g, setG] = useState(grid);
      const m = useAutofillMachine({
        grid: g,
        gridSize: 4,
        docId: props.docId,
        onGridUpdate: setG,
        onStart: vi.fn(),
        onToast: vi.fn(),
        onRunCommitted,
      });
      return { ...m, grid: g, setGrid: setG };
    },
    { initialProps: { docId } }
  );
  act(() => {
    hook.result.current.start({}, 'doc-1');
  });
  await flush();
  expect(hook.result.current.state).toBe('running');
  return hook;
}

const send = (msg) =>
  act(() => {
    global.EventSource.sendMessage(msg);
  });
const complete = (data) => send({ status: 'complete', data });
const lettersOf = (g) => g.map((row) => row.map((c) => c.letter).join(''));
const redOf = (g) => {
  const out = [];
  g.forEach((row, r) => row.forEach((c, k) => c.isBlocked && out.push([r, k])));
  return out;
};

describe('useAutofillMachine Task 5.3: terminal outcomes (spec 0.2.6 section 2.3 table)', () => {
  it('row 1. success merges onto the current grid; the user letter stays; no offer', async () => {
    const { result } = await runningMachine();
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    expect(result.current.state).toBe('done');
    expect(result.current.message).toBe('Successfully filled 8/8 slots!');
    expect(result.current.offer).toBeNull();
    expect(result.current.grid[0][0].letter).toBe('U');
    expect(result.current.grid[0][0].isAutofilled).toBeFalsy();
    expect(result.current.grid[0][1].letter).toBe('B');
    expect(result.current.grid[0][1].isAutofilled).toBe(true);
  });

  it('row 2. every slot filled, success:false: snapshot restored, keepFill offer, counted message', async () => {
    const { result } = await runningMachine();
    complete({ success: false, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8, problematic_slots_count: 2 });
    expect(result.current.state).toBe('done');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toMatchObject({ kind: 'keepFill' });
    expect(result.current.message).toBe(
      'Filled 8/8 slots — 2 entries may be invalid or repeated (use Verify Words to check for invalid ones)'
    );
  });

  it('row 2b. as row 2 without problematic_slots_count: the no-count text (PD-5G)', async () => {
    const { result } = await runningMachine();
    complete({ success: false, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    expect(result.current.offer).toMatchObject({ kind: 'keepFill' });
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.message).toBe(
      'Filled 8/8 slots — some entries may need review (use Verify Words to check)'
    );
  });

  it('row 2c. counts say 8/8 but the grid has empty cells: the grid decides -> partial offer', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 8, total_slots: 8, fill_percentage: 100,
    });
    expect(result.current.state).toBe('done');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: 8, totalSlots: 8 });
    expect(result.current.message).toBe('Partial: 8/8 slots (100%)');
  });

  it('row 3. partial: snapshot restored, keepPartialFill offer with counts, suggestion suffix dropped', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
      stuck_cells: [], suggestions: [{ message: 'x' }],
    });
    expect(result.current.state).toBe('done');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: 5, totalSlots: 8 });
    expect(result.current.message).toBe('Partial: 5/8 slots (62%)');
  });

  it('row 4. stuck_cells non-empty: stuck message, those cells red on the restored grid', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
      stuck_cells: [[0, 0]], suggestions: [{ message: 'x' }],
    });
    expect(result.current.message).toBe('Autofill could not fill around the highlighted letters.');
    expect(result.current.grid[0][0].isBlocked).toBe(true);
    expect(redOf(result.current.grid)).toEqual([[0, 0]]);
    expect(lettersOf(result.current.grid)).toEqual(lettersOf(result.current.startSnapshot));
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: 5, totalSlots: 8 });
  });

  it('row 4 (sources). red is the union of blocked_cells, stuck_cells and off_list_cells', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
      blocked_cells: [[1, 1]], stuck_cells: [[0, 0]], off_list_cells: [[2, 2]],
    });
    expect(redOf(result.current.grid)).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  it('row 5. blocked no_word_fits: failed + error card, snapshot restored, red cells, no offer (PD-5C)', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, blocked: true, reason: 'no_word_fits', blocked_cells: [[0, 0]],
      blocked_slots: [{ row: 0, col: 0, direction: 'across', length: 4, pattern: 'U???' }],
      off_list_cells: [], stuck_cells: [], grid: CLI_USER_AT_00,
    });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'No word fits the highlighted letters.' });
    expect(result.current.grid[0][0].isBlocked).toBe(true);
    expect(lettersOf(result.current.grid)).toEqual(lettersOf(result.current.startSnapshot));
    expect(result.current.offer).toBeNull();
  });

  it('row 5 (B3). blocked is checked before success: blocked:true wins over success:true', async () => {
    const { result } = await runningMachine();
    complete({
      success: true, blocked: true, reason: 'no_word_fits', blocked_cells: [[0, 0]],
      blocked_slots: [], grid: CLI_FULL_4, slots_filled: 8, total_slots: 8,
    });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'No word fits the highlighted letters.' });
    expect(lettersOf(result.current.grid)).toEqual(lettersOf(result.current.startSnapshot));
  });

  it('row 6. blocked no_word_of_length: length message, no red', async () => {
    const { result } = await runningMachine();
    complete({
      success: false, blocked: true, reason: 'no_word_of_length', blocked_cells: [],
      blocked_slots: [{ row: 0, col: 0, direction: 'across', length: 4, pattern: 'U???' }],
      off_list_cells: [], stuck_cells: [], grid: CLI_USER_AT_00,
    });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'The selected word lists have no words of length 4.' });
    expect(redOf(result.current.grid)).toEqual([]);
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toBeNull();
  });

  it('row 6 (PD-5F). several lengths: distinct, ascending, joined by ", "', async () => {
    const { result } = await runningMachine();
    const slot = (length) => ({ row: 0, col: 0, direction: 'across', length, pattern: '?' });
    complete({
      success: false, blocked: true, reason: 'no_word_of_length', blocked_cells: [],
      blocked_slots: [slot(5), slot(4), slot(5), slot(10)], grid: CLI_USER_AT_00,
    });
    // Numeric ascending (10 after 5), duplicates removed.
    expect(result.current.errorCard).toEqual({
      message: 'The selected word lists have no words of length 4, 5, 10.',
    });
  });

  it('row 7. complete without a grid: failed, snapshot restored, no offer', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    send({ status: 'complete' });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'No solution found' });
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toBeNull();
  });

  it('row 8. progress grid filled a cell, then cancel: restored, keepPartialFill without counts', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    expect(result.current.grid[0][1].letter).toBe('B'); // the running merge landed
    act(() => {
      result.current.cancel();
    });
    await flush();
    expect(result.current.state).toBe('cancelled');
    expect(result.current.message).toBe('Cancelled by user');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: null, totalSlots: null });
  });

  it('row 8 (predicate). a progress grid that fills no cell makes no offer', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_USER_AT_00 } });
    act(() => {
      result.current.cancel();
    });
    await flush();
    expect(result.current.offer).toBeNull();
  });

  it('row 8b. cancelled with no progress grid: restored, no offer', async () => {
    const { result } = await runningMachine();
    act(() => {
      result.current.cancel();
    });
    await flush();
    expect(result.current.state).toBe('cancelled');
    expect(result.current.message).toBe('Cancelled by user');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toBeNull();
  });

  it('row 9. paused with data.grid: paused, taskId kept, restored, offer, fixed text', async () => {
    const { result } = await runningMachine();
    send({ status: 'paused', progress: 30, data: { grid: CLI_PART_4 } });
    expect(result.current.state).toBe('paused');
    expect(result.current.taskId).toBe('t-53');
    expect(result.current.message).toBe('Autofill was paused outside the app.');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: null, totalSlots: null });
  });

  it('row 10. error after a progress grid: failed with the error text, restored, offer', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    send({ status: 'error', message: 'CLI Error (code 1): boom' });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: 'CLI Error (code 1): boom' });
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual({ kind: 'keepPartialFill', slotsFilled: null, totalSlots: null });
  });

  // Row 11 (lost contact, `Lost contact with the autofill run.`) is pinned in the Task 5.4 block.

  it('row 12. success with off_list_cells: merged, those cells red, user letter intact', async () => {
    const { result } = await runningMachine();
    complete({
      success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8, off_list_cells: [[0, 0]],
    });
    expect(result.current.state).toBe('done');
    expect(result.current.grid[0][0].isBlocked).toBe(true);
    expect(result.current.grid[0][0].letter).toBe('U');
    expect(result.current.grid[0][1].letter).toBe('B');
    expect(result.current.offer).toBeNull();
  });

  it('order. restore and red are ONE updater: red lands on the restored grid', async () => {
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-ord' });
    const onGridUpdate = vi.fn();
    const grid = userGrid();
    const { result } = renderHook(() =>
      useAutofillMachine({ grid, gridSize: 4, docId: 'doc-1', onGridUpdate, onStart: vi.fn(), onToast: vi.fn() })
    );
    act(() => {
      result.current.start({}, 'doc-1');
    });
    await flush();
    onGridUpdate.mockClear();
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
      stuck_cells: [[0, 0]],
    });
    expect(onGridUpdate).toHaveBeenCalledTimes(1);
    // Applied to a grid that has diverged (a merged cell), the single updater still yields snapshot + red.
    const dirty = mergeGridPreserveThemeLocked(grid, CLI_PART_4);
    const out = onGridUpdate.mock.calls[0][0](dirty);
    expect(lettersOf(out)).toEqual(lettersOf(result.current.startSnapshot));
    expect(out[0][0].isBlocked).toBe(true);
  });

  it('PD-5D. docId changed since Start: restore and red are skipped, state still terminal, offer null', async () => {
    const { result, rerender } = await runningMachine();
    rerender({ docId: 'doc-2' });
    const before = result.current.grid;
    complete({
      success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
      stuck_cells: [[0, 0]],
    });
    expect(result.current.state).toBe('done');
    expect(result.current.grid).toBe(before);
    expect(result.current.offer).toBeNull();
  });
});

describe('useAutofillMachine Task 5.3: keepFill, reset, discardRun', () => {
  const partial = {
    success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
  };

  it('keepFill(docId) merges the last grid onto the current grid and clears the offer; state unchanged', async () => {
    const { result } = await runningMachine();
    complete(partial);
    expect(result.current.grid[0][1].letter).toBe('');
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(result.current.grid[0][1].letter).toBe('B');
    expect(result.current.grid[0][1].isAutofilled).toBe(true);
    expect(result.current.grid[0][0].letter).toBe('U');
    expect(result.current.offer).toBeNull();
    expect(result.current.state).toBe('done');
  });

  it('keepFill uses the LAST grid received on any event (a paused grid)', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 1, data: { grid: CLI_USER_AT_00 } });
    send({ status: 'paused', progress: 2, data: { grid: CLI_PART_4 } });
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(result.current.grid[0][1].letter).toBe('B');
  });

  it('a letter typed into an empty cell after the run survives keepFill', async () => {
    const { result } = await runningMachine();
    complete(partial);
    // The user types 'Q' into (0,1), which the kept grid would fill with 'B'.
    act(() => {
      result.current.setGrid((g) =>
        g.map((row, r) => row.map((c, k) => (r === 0 && k === 1 ? { ...c, letter: 'Q' } : c)))
      );
    });
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(result.current.grid[0][1].letter).toBe('Q');
    expect(result.current.grid[0][2].letter).toBe(''); // sanity: merge ran, only (0,1) is user-held
    expect(result.current.offer).toBeNull();
  });

  it('docId changed: offer is null and keepFill is a no-op', async () => {
    const { result, rerender } = await runningMachine();
    complete(partial);
    expect(result.current.offer).not.toBeNull();
    rerender({ docId: 'doc-2' });
    expect(result.current.offer).toBeNull();
    const before = result.current.grid;
    act(() => {
      result.current.keepFill('doc-2');
    });
    expect(result.current.grid).toBe(before);
    // And back on the original document the offer returns (derived, not consumed).
    rerender({ docId: 'doc-1' });
    expect(result.current.offer).not.toBeNull();
  });

  it('keepFill with a docId other than the start id is a no-op', async () => {
    const { result } = await runningMachine();
    complete(partial);
    const before = result.current.grid;
    act(() => {
      result.current.keepFill('doc-9');
    });
    expect(result.current.grid).toBe(before);
    expect(result.current.offer).not.toBeNull();
  });

  it('keepFill with no offer showing is a no-op', async () => {
    const { result } = await runningMachine();
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    const before = result.current.grid;
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(result.current.grid).toBe(before);
  });

  it('reset(): idle, offer null, startSnapshot kept', async () => {
    const { result } = await runningMachine();
    complete(partial);
    const snap = result.current.startSnapshot;
    act(() => {
      result.current.reset();
    });
    expect(result.current.state).toBe('idle');
    expect(result.current.offer).toBeNull();
    expect(result.current.startSnapshot).toBe(snap);
    expect(snap).not.toBeNull();
  });

  it('discardRun(): idle, offer null, startSnapshot null, and keepFill can no longer apply', async () => {
    const { result } = await runningMachine();
    complete(partial);
    act(() => {
      result.current.discardRun();
    });
    expect(result.current.state).toBe('idle');
    expect(result.current.taskId).toBeNull();
    expect(result.current.progress).toBe(0);
    expect(result.current.message).toBe('');
    expect(result.current.errorCard).toBeNull();
    expect(result.current.offer).toBeNull();
    expect(result.current.startSnapshot).toBeNull();
    const before = result.current.grid;
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(result.current.grid).toBe(before);
  });

  it('discardRun() while running (or submitting) changes nothing', async () => {
    const { result } = await runningMachine();
    expect(LIVE_STATES.has(result.current.state)).toBe(true);
    const snap = result.current.startSnapshot;
    act(() => {
      result.current.discardRun();
    });
    expect(result.current.state).toBe('running');
    expect(result.current.taskId).toBe('t-53');
    expect(result.current.startSnapshot).toBe(snap);
  });
});

// ---------------------------------------------------------------------------
// Task 5.4: the panel never strands (spec 0.2.7 section 2.4: submit timeout, watchdog,
// C8 lost stream, C7 cancel-then-200, early Cancel). Fake timers; Start is t = 0.
// ---------------------------------------------------------------------------

const LOST = 'Lost contact with the autofill run.';
const OFFER_PARTIAL = { kind: 'keepPartialFill', slotsFilled: null, totalSlots: null };
const DEADLINE_70 = 70 * 1000 + WATCHDOG_GRACE_MS; // 100 000 ms

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const advance = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

/** Mounts over a real grid; start() called, startFill pending on `submit` (a deferred). */
function submittingMachine() {
  vi.useFakeTimers();
  const submit = deferred();
  vi.spyOn(api, 'startFill').mockReturnValue(submit.promise);
  const cancelFill = vi.spyOn(api, 'cancelFill').mockResolvedValue({});
  const hook = renderHook(
    (props) => {
      const [g, setG] = useState(userGrid());
      const m = useAutofillMachine({
        grid: g,
        gridSize: 4,
        docId: props.docId,
        onGridUpdate: setG,
        onStart: vi.fn(),
        onToast: vi.fn(),
      });
      return { ...m, grid: g };
    },
    { initialProps: { docId: 'doc-1' } }
  );
  act(() => {
    hook.result.current.start({}, 'doc-1');
  });
  const accept = async (value) => {
    await act(async () => {
      submit.resolve(value);
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  return { ...hook, submit, accept, cancelFill };
}

async function runningWithCeiling(ceiling = 70, taskId = 't') {
  const m = submittingMachine();
  await m.accept({ task_id: taskId, ceiling_seconds: ceiling });
  expect(m.result.current.state).toBe('running');
  return m;
}

/** Timers left once the mock EventSource's own setTimeout(0) onopen has run. */
const timersLeft = async () => {
  await advance(0);
  return vi.getTimerCount();
};

const err = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

describe('useAutofillMachine Task 5.4: constants and isKillError', () => {
  it('exports the pinned timer values', () => {
    expect(SUBMIT_TIMEOUT_MS).toBe(30000);
    expect(WATCHDOG_GRACE_MS).toBe(30000);
  });

  it('isKillError: a signal-killed child (code -N) only (PD-3-KILL)', () => {
    expect(isKillError('CLI Error (code -9): killed')).toBe(true);
    expect(isKillError('CLI Error (code -15)')).toBe(true);
    expect(isKillError('CLI Error (code 1): boom')).toBe(false);
    expect(isKillError('Autofill changed a locked letter; nothing was written.')).toBe(false);
    expect(isKillError('')).toBe(false);
    expect(isKillError(undefined)).toBe(false);
  });
});

describe('useAutofillMachine Task 5.4: watchdog (B4, P4)', () => {
  it('W1. ceiling 70 s: still running at 99 999 ms, cancelFill not called', async () => {
    const { result, cancelFill } = await runningWithCeiling();
    await advance(DEADLINE_70 - 1);
    expect(result.current.state).toBe('running');
    expect(cancelFill).not.toHaveBeenCalled();
  });

  it('W2. at 100 000 ms: failed, lost contact, cancelFill(t) once, stream closed, grid restored', async () => {
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const { result, cancelFill } = await runningWithCeiling();
    await advance(DEADLINE_70);
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: LOST });
    expect(cancelFill).toHaveBeenCalledTimes(1);
    expect(cancelFill).toHaveBeenCalledWith('t');
    expect(closeSpy).toHaveBeenCalled();
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('W3. a 202 at t = 5 000 still fires at t = 100 000 (keyed to Start, not to the 202)', async () => {
    const m = submittingMachine();
    await advance(5000);
    await m.accept({ task_id: 't', ceiling_seconds: 70 });
    expect(m.result.current.state).toBe('running');
    await advance(DEADLINE_70 - 5000 - 1); // t = 99 999
    expect(m.result.current.state).toBe('running');
    await advance(1); // t = 100 000
    expect(m.result.current.state).toBe('failed');
    expect(m.cancelFill).toHaveBeenCalledTimes(1);
  });

  it('W4. row 1 complete at t = 10 000: done, and the watchdog never fires (no timers left)', async () => {
    const { result, cancelFill } = await runningWithCeiling();
    await advance(10000);
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    expect(result.current.state).toBe('done');
    expect(vi.getTimerCount()).toBe(0);
    await advance(DEADLINE_70 * 2);
    expect(result.current.state).toBe('done');
    expect(cancelFill).not.toHaveBeenCalled();
  });

  it('W5. unmount while running: no timer survives, cancelFill never called', async () => {
    const { unmount, cancelFill } = await runningWithCeiling();
    unmount();
    expect(await timersLeft()).toBe(0);
    await advance(DEADLINE_70 * 2);
    expect(cancelFill).not.toHaveBeenCalled();
  });

  it('W6. a cancelFill rejection on firing is swallowed; the panel still ends failed', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockRejectedValue(err(500));
    await advance(DEADLINE_70);
    expect(m.result.current.state).toBe('failed');
  });

  it('row 11. lost contact after a progress grid: failed, grid S restored, offer as row 8', async () => {
    const { result } = await runningWithCeiling();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    expect(result.current.grid[0][1].letter).toBe('B');
    await advance(DEADLINE_70);
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: LOST });
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(result.current.offer).toEqual(OFFER_PARTIAL);
  });
});

describe('useAutofillMachine Task 5.4: submit timeout (PD-5H)', () => {
  it('T1. startFill never resolves: failed at SUBMIT_TIMEOUT_MS, not before, grid restored', async () => {
    const { result } = submittingMachine();
    await advance(SUBMIT_TIMEOUT_MS - 1);
    expect(result.current.state).toBe('submitting');
    await advance(1);
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: LOST });
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('T2. a 202 arriving after the timeout: stays failed, no stream, task cancelled once, no watchdog', async () => {
    const m = submittingMachine();
    await advance(SUBMIT_TIMEOUT_MS);
    expect(m.result.current.state).toBe('failed');
    await m.accept({ task_id: 't3', ceiling_seconds: 70 });
    expect(m.result.current.state).toBe('failed');
    expect(global.EventSource.instances).toHaveLength(0);
    expect(m.cancelFill).toHaveBeenCalledTimes(1);
    expect(m.cancelFill).toHaveBeenCalledWith('t3');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('T3. the late task cancel is best effort: its rejection is swallowed', async () => {
    const m = submittingMachine();
    m.cancelFill.mockRejectedValue(err(404));
    await advance(SUBMIT_TIMEOUT_MS);
    await m.accept({ task_id: 't3', ceiling_seconds: 70 });
    expect(m.cancelFill).toHaveBeenCalledWith('t3');
    expect(m.result.current.state).toBe('failed');
  });

  it('T4. a 202 inside the window clears the submit timer', async () => {
    const m = submittingMachine();
    await advance(1000);
    await m.accept({ task_id: 't', ceiling_seconds: 600 });
    expect(await timersLeft()).toBe(1); // the watchdog only; the submit timer is gone
    await advance(SUBMIT_TIMEOUT_MS * 2);
    expect(m.result.current.state).toBe('running');
  });

  it('T5. a late 202 of an abandoned run does not hijack a later run', async () => {
    const m = submittingMachine();
    await advance(SUBMIT_TIMEOUT_MS);
    act(() => {
      m.result.current.reset();
    });
    const second = deferred();
    api.startFill.mockReturnValue(second.promise);
    act(() => {
      m.result.current.start({}, 'doc-1');
    });
    expect(m.result.current.state).toBe('submitting');
    await m.accept({ task_id: 'old', ceiling_seconds: 70 }); // the FIRST request's 202
    expect(m.result.current.state).toBe('submitting');
    expect(m.cancelFill).toHaveBeenCalledWith('old');
    expect(global.EventSource.instances).toHaveLength(0);
  });
});

describe('useAutofillMachine Task 5.4: C8 lost stream', () => {
  it('C8a. a stream error while running: failed, lost contact, stream closed, cancelFill(taskId) once, restored', async () => {
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const { result, cancelFill } = await runningWithCeiling();
    act(() => {
      global.EventSource.sendError();
    });
    expect(result.current.state).toBe('failed');
    expect(result.current.errorCard).toEqual({ message: LOST });
    expect(closeSpy).toHaveBeenCalled();
    expect(cancelFill).toHaveBeenCalledTimes(1);
    expect(cancelFill).toHaveBeenCalledWith('t');
    expect(result.current.grid).toEqual(result.current.startSnapshot);
    expect(await timersLeft()).toBe(0);
  });

  it('C8b. after a progress grid the offer is as row 8; a cancelFill rejection is swallowed', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockRejectedValue(err(404));
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    act(() => {
      global.EventSource.sendError();
    });
    await flush();
    expect(m.result.current.state).toBe('failed');
    expect(m.result.current.offer).toEqual(OFFER_PARTIAL);
  });

  it('C8c. a stream error after done changes nothing and cancels nothing', async () => {
    const { result, cancelFill } = await runningWithCeiling();
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    const before = result.current.message;
    act(() => {
      global.EventSource.sendError();
    });
    expect(result.current.state).toBe('done');
    expect(result.current.message).toBe(before);
    expect(result.current.errorCard).toBeNull();
    expect(cancelFill).not.toHaveBeenCalled();
  });

  it('C8d. in submitting no stream exists, and a stream error changes nothing', async () => {
    const m = submittingMachine();
    expect(global.EventSource.instances).toHaveLength(0);
    act(() => {
      global.EventSource.sendError();
    });
    expect(m.result.current.state).toBe('submitting');
    expect(m.cancelFill).not.toHaveBeenCalled();
  });
});

describe('useAutofillMachine Task 5.4: C7 cancel then 200', () => {
  const partial53 = {
    success: false,
    grid: CLI_PART_4,
    slots_filled: 5,
    total_slots: 8,
    fill_percentage: 62,
  };

  it('C7a. cancel() in running: cancelFill(t), still running, stream open, progress still updates', async () => {
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    expect(m.cancelFill).toHaveBeenCalledWith('t');
    expect(m.result.current.state).toBe('running');
    expect(closeSpy).not.toHaveBeenCalled();
    send({ status: 'running', progress: 33, message: 'Still going' });
    expect(m.result.current.progress).toBe(33);
  });

  it('C7b. ...then the 200: cancelled, Cancelled by user, restored, closed', async () => {
    const closeSpy = vi.spyOn(global.EventSource.prototype, 'close');
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    act(() => {
      m.result.current.cancel();
    });
    await act(async () => {
      pending.resolve({});
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('cancelled');
    expect(m.result.current.message).toBe('Cancelled by user');
    expect(m.result.current.grid).toEqual(m.result.current.startSnapshot);
    expect(m.result.current.offer).toEqual(OFFER_PARTIAL);
    expect(closeSpy).toHaveBeenCalled();
    expect(await timersLeft()).toBe(0);
  });

  it('C7c. a 404 rejection, then a complete row-3 event: done, Partial: 5/8 slots (62%)', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockRejectedValue(err(404));
    act(() => {
      m.result.current.cancel();
    });
    await flush();
    expect(m.result.current.state).toBe('running'); // keeps waiting on the stream
    complete(partial53);
    expect(m.result.current.state).toBe('done');
    expect(m.result.current.message).toBe('Partial: 5/8 slots (62%)');
  });

  it('C7d. a 404 rejection and no event: the watchdog decides (failed, lost contact)', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockRejectedValue(err(404));
    act(() => {
      m.result.current.cancel();
    });
    await flush();
    expect(m.result.current.state).toBe('running');
    await advance(DEADLINE_70);
    expect(m.result.current.state).toBe('failed');
    expect(m.result.current.errorCard).toEqual({ message: LOST });
  });

  it('C7e. any other rejection status behaves as 404 (PD-5J): keep waiting', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockRejectedValue(err(500));
    act(() => {
      m.result.current.cancel();
    });
    await flush();
    expect(m.result.current.state).toBe('running');
    complete(partial53);
    expect(m.result.current.state).toBe('done');
  });

  it('C7f. error event CLI Error (code -9) before the 200: cancelled (PD-3-KILL); the later 200 is a no-op', async () => {
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    send({ status: 'error', message: 'CLI Error (code -9): killed' });
    expect(m.result.current.state).toBe('cancelled');
    expect(m.result.current.message).toBe('Cancelled by user');
    expect(m.result.current.errorCard).toBeNull();
    await act(async () => {
      pending.resolve({});
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('cancelled');
  });

  it.each([
    ['CLI Error (code 1): boom'],
    ['Autofill changed a locked letter; nothing was written.'],
  ])('C7g. a pending cancel then error %j: failed with that text, not Cancelled by user', async (text) => {
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(new Promise(() => {}));
    act(() => {
      m.result.current.cancel();
    });
    send({ status: 'error', message: text });
    expect(m.result.current.state).toBe('failed');
    expect(m.result.current.errorCard).toEqual({ message: text });
  });

  it('C7h. a pending cancel then paused: shown as paused; a later 200 is a no-op', async () => {
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    send({ status: 'paused', progress: 30, data: { grid: CLI_PART_4 } });
    expect(m.result.current.state).toBe('paused');
    await act(async () => {
      pending.resolve({});
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('paused');
  });

  it('C7i. a pending cancel then complete: shown as done; a later 200 is a no-op', async () => {
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    complete(partial53);
    expect(m.result.current.state).toBe('done');
    await act(async () => {
      pending.resolve({});
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('done');
    expect(m.result.current.message).toBe('Partial: 5/8 slots (62%)');
  });

  it('C7j. a second cancel() while one is pending posts nothing more', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(new Promise(() => {}));
    act(() => {
      m.result.current.cancel();
      m.result.current.cancel();
    });
    expect(m.cancelFill).toHaveBeenCalledTimes(1);
  });
});

describe('useAutofillMachine Task 5.4: early Cancel (PD-5I)', () => {
  it('E1. cancel() in submitting, then a 202: stream opened, cancelFill(t2), a 200 then gives cancelled', async () => {
    const m = submittingMachine();
    act(() => {
      m.result.current.cancel();
    });
    expect(m.result.current.state).toBe('submitting');
    expect(m.cancelFill).not.toHaveBeenCalled();
    await m.accept({ task_id: 't2', ceiling_seconds: 70 });
    expect(m.cancelFill).toHaveBeenCalledTimes(1);
    expect(m.cancelFill).toHaveBeenCalledWith('t2');
    expect(global.EventSource.instances).toHaveLength(1);
    await flush();
    expect(m.result.current.state).toBe('cancelled');
    expect(m.result.current.message).toBe('Cancelled by user');
    expect(m.result.current.grid).toEqual(m.result.current.startSnapshot);
  });

  it('E2. an early Cancel is forgotten if the start is rejected: the next run is not cancelled', async () => {
    const m = submittingMachine();
    act(() => {
      m.result.current.cancel();
    });
    await act(async () => {
      m.submit.reject(Object.assign(new Error('nope'), { code: 'X' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('failed');
    act(() => {
      m.result.current.reset();
    });
    api.startFill.mockResolvedValue({ task_id: 't9', ceiling_seconds: 70 });
    act(() => {
      m.result.current.start({}, 'doc-1');
    });
    await flush();
    expect(m.result.current.state).toBe('running');
    expect(m.cancelFill).not.toHaveBeenCalled();
  });
});

describe('useAutofillMachine Task 5.5: cancelPending is state (spec 0.2.7 section 2.4 C7)', () => {
  it('P1. false before any cancel', async () => {
    const m = await runningWithCeiling();
    expect(m.result.current.cancelPending).toBe(false);
  });

  it('P2. cancel() in running: true while the post is pending; false after the 200 (cancelled)', async () => {
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    expect(m.result.current.state).toBe('running');
    expect(m.result.current.cancelPending).toBe(true);
    await act(async () => {
      pending.resolve({});
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('cancelled');
    expect(m.result.current.cancelPending).toBe(false);
  });

  it('P3. a 404 rejection: false again, still running', async () => {
    const pending = deferred();
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(pending.promise);
    act(() => {
      m.result.current.cancel();
    });
    expect(m.result.current.cancelPending).toBe(true);
    await act(async () => {
      pending.reject(err(404));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('running');
    expect(m.result.current.cancelPending).toBe(false);
  });

  it('P4. a terminal event while the cancel is pending: false', async () => {
    const m = await runningWithCeiling();
    m.cancelFill.mockReturnValue(new Promise(() => {}));
    act(() => {
      m.result.current.cancel();
    });
    expect(m.result.current.cancelPending).toBe(true);
    send({ status: 'paused', progress: 10 });
    expect(m.result.current.state).toBe('paused');
    expect(m.result.current.cancelPending).toBe(false);
  });

  it('P5. an early Cancel in submitting: true at once; false after the replayed post gets its 200', async () => {
    const m = submittingMachine();
    act(() => {
      m.result.current.cancel();
    });
    expect(m.result.current.state).toBe('submitting');
    expect(m.result.current.cancelPending).toBe(true);
    await m.accept({ task_id: 't2', ceiling_seconds: 70 });
    await flush();
    expect(m.result.current.state).toBe('cancelled');
    expect(m.result.current.cancelPending).toBe(false);
  });

  it('P6. an early Cancel on a rejected start: false (non-live state)', async () => {
    const m = submittingMachine();
    act(() => {
      m.result.current.cancel();
    });
    await act(async () => {
      m.submit.reject(Object.assign(new Error('nope'), { code: 'X' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(m.result.current.state).toBe('failed');
    expect(m.result.current.cancelPending).toBe(false);
  });
});

describe('useAutofillMachine Task 6.17: adoptForkedDocId (novice-readiness spec 0.2.8 §2.3 (F2))', () => {
  it('adopting the Start id then rerendering with the new id: a merge still applies', async () => {
    const { result, rerender } = await runningMachine();
    act(() => result.current.adoptForkedDocId('doc-1', 'doc-2'));
    rerender({ docId: 'doc-2' });
    send({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    expect(lettersOf(result.current.grid)[1]).toBe('EFGH');
  });

  it('adopting with a different oldId is a no-op: the new id still drops the merge', async () => {
    const { result, rerender } = await runningMachine();
    act(() => result.current.adoptForkedDocId('some-other-doc', 'doc-2'));
    rerender({ docId: 'doc-2' });
    send({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    expect(lettersOf(result.current.grid)[1]).toBe('');
  });

  it('a replaced document (no adopt) still drops a late merge', async () => {
    const { result, rerender } = await runningMachine();
    rerender({ docId: 'doc-2' });
    send({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    expect(lettersOf(result.current.grid)[1]).toBe('');
  });

  // M4 (Phase 6R final review): `onForked` runs in a promise callback, so App's setDocId commits
  // a render later; an event in that window must already read as the same document.
  it('M4: a success `complete` between adopt and the re-render is applied, not dropped', async () => {
    const { result } = await runningMachine();
    act(() => result.current.adoptForkedDocId('doc-1', 'doc-2')); // no re-render yet
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8, fill_percentage: 100 });
    expect(lettersOf(result.current.grid)[1]).toBe('EFGH');
    expect(result.current.state).toBe('done');
  });

  it('M4: an error event between adopt and the re-render restores the Start grid', async () => {
    const { result } = await runningMachine();
    send({ status: 'running', progress: 10, data: { grid: CLI_FULL_4 } });
    expect(lettersOf(result.current.grid)[1]).toBe('EFGH');
    act(() => result.current.adoptForkedDocId('doc-1', 'doc-2')); // no re-render yet
    send({ status: 'error', message: 'Solver crashed' });
    expect(result.current.state).toBe('failed');
    expect(lettersOf(result.current.grid)[1]).toBe('');
  });

  it('adopt then a partial result: the Keep offer shows for the new id', async () => {
    const { result, rerender } = await runningMachine();
    act(() => result.current.adoptForkedDocId('doc-1', 'doc-2'));
    rerender({ docId: 'doc-2' });
    complete({ success: false, grid: CLI_FULL_4, slots_filled: 4, total_slots: 8, fill_percentage: 50 });
    expect(result.current.offer).not.toBeNull();
  });
});

describe('useAutofillMachine U.2: onRunCommitted (spec 0.2.11 section 3.9, Autofill)', () => {
  const partial = {
    success: false, grid: CLI_PART_4, slots_filled: 5, total_slots: 8, fill_percentage: 62,
  };

  it('a successful run reports one commit whose snapshot is the Start snapshot', async () => {
    const onRunCommitted = vi.fn();
    const { result } = await runningMachine({ onRunCommitted });
    send({ status: 'running', progress: 1, data: { grid: CLI_PART_4 } }); // a merge: records nothing
    expect(onRunCommitted).not.toHaveBeenCalled();
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    expect(onRunCommitted).toHaveBeenCalledTimes(1);
    expect(onRunCommitted.mock.calls[0][0]).toBe(result.current.startSnapshot);
  });

  it('a successful run for a replaced document reports nothing', async () => {
    const onRunCommitted = vi.fn();
    const { rerender } = await runningMachine({ onRunCommitted });
    rerender({ docId: 'doc-2' });
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    expect(onRunCommitted).not.toHaveBeenCalled();
  });

  it('an outcome that restores the Start snapshot reports nothing', async () => {
    const onRunCommitted = vi.fn();
    await runningMachine({ onRunCommitted });
    complete(partial);
    expect(onRunCommitted).not.toHaveBeenCalled();
  });

  it('keepFill reports one commit whose snapshot is the grid as it is when clicked', async () => {
    const onRunCommitted = vi.fn();
    const { result } = await runningMachine({ onRunCommitted });
    complete(partial);
    act(() => {
      result.current.setGrid((g) =>
        g.map((row, r) => row.map((c, k) => (r === 0 && k === 1 ? { ...c, letter: 'Q' } : c)))
      );
    });
    const asClicked = result.current.grid;
    expect(asClicked).not.toBe(result.current.startSnapshot);
    act(() => {
      result.current.keepFill('doc-1');
    });
    expect(onRunCommitted).toHaveBeenCalledTimes(1);
    expect(onRunCommitted.mock.calls[0][0]).toBe(asClicked);
    expect(onRunCommitted.mock.calls[0][0]).not.toBe(result.current.startSnapshot);
  });

  it('a keepFill that is a no-op (no offer, wrong document) reports nothing', async () => {
    const onRunCommitted = vi.fn();
    const { result } = await runningMachine({ onRunCommitted });
    complete({ success: true, grid: CLI_FULL_4, slots_filled: 8, total_slots: 8 });
    onRunCommitted.mockClear();
    act(() => {
      result.current.keepFill('doc-1'); // no offer after a success
    });
    expect(onRunCommitted).not.toHaveBeenCalled();
  });
});

describe('useAutofillMachine #52: pause and resume from the panel', () => {
  const pausedEvent = (data = { slots_filled: 3, total_slots: 16, task_id: 'cli-9' }) =>
    send({ status: 'paused', progress: 40, data });

  async function pausedMachine() {
    vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const hook = await runningMachine();
    act(() => {
      hook.result.current.pause();
    });
    await flush();
    pausedEvent();
    expect(hook.result.current.state).toBe('paused');
    return hook;
  }

  it('P1. pause() posts pauseFill, stays running with pausePending, then the paused event lands it', async () => {
    const pauseFill = vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const { result } = await runningMachine();

    act(() => {
      result.current.pause();
    });
    expect(pauseFill).toHaveBeenCalledWith('t-53');
    expect(result.current.state).toBe('running');
    expect(result.current.pausePending).toBe(true);
    await flush();

    pausedEvent();
    expect(result.current.state).toBe('paused');
    expect(result.current.message).toBe('Paused at 3/16 slots.');
    expect(result.current.taskId).toBe('cli-9'); // the CLI's id keys the saved state
    expect(result.current.pausePending).toBe(false);
    expect(result.current.gridChangedSincePause).toBe(false);
  });

  it('P2. a pause requested without counts or task id: plain message, the run id kept', async () => {
    vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const { result } = await runningMachine();
    act(() => {
      result.current.pause();
    });
    await flush();
    send({ status: 'paused', progress: 40 });
    expect(result.current.message).toBe('Paused.');
    expect(result.current.taskId).toBe('t-53');
  });

  it('P3. a pause nobody asked for keeps the outside-the-app message', async () => {
    const { result } = await runningMachine();
    pausedEvent();
    expect(result.current.message).toBe('Autofill was paused outside the app.');
  });

  it('P4. pause() is a no-op unless running, and while a pause or cancel is pending', async () => {
    const pauseFill = vi.spyOn(api, 'pauseFill').mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );
    act(() => {
      result.current.pause(); // idle
    });
    expect(pauseFill).not.toHaveBeenCalled();

    const hook = await runningMachine();
    act(() => {
      hook.result.current.pause();
      hook.result.current.pause();
    });
    expect(pauseFill).toHaveBeenCalledTimes(1);
  });

  it('P5. pause() while a cancel is pending is a no-op', async () => {
    const pauseFill = vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const { result } = await runningMachine();
    vi.spyOn(api, 'cancelFill').mockReturnValue(new Promise(() => {}));
    act(() => {
      result.current.cancel();
    });
    act(() => {
      result.current.pause();
    });
    expect(pauseFill).not.toHaveBeenCalled();
  });

  it('P6. a 404 (the run already ended) clears pausePending quietly; another error warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(api, 'pauseFill').mockRejectedValueOnce({ status: 404 }).mockRejectedValueOnce({ status: 500 });
    const { result } = await runningMachine();

    act(() => {
      result.current.pause();
    });
    await flush();
    expect(result.current.pausePending).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    act(() => {
      result.current.pause();
    });
    await flush();
    expect(result.current.pausePending).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('P7. resume() starts a run on the paused task id with the given options', async () => {
    const { result } = await pausedMachine();
    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'resume-1' });

    act(() => {
      result.current.resume({ algorithm: 'trie', minScore: 40 }, 'doc-1');
    });
    expect(startFill).toHaveBeenCalledTimes(1);
    expect(startFill.mock.calls[0][0]).toMatchObject({ resumeTaskId: 'cli-9', algorithm: 'trie', min_score: 40 });
    await flush();
    expect(result.current.state).toBe('running');
    expect(result.current.taskId).toBe('resume-1');
  });

  it('P8. a user edit after the pause flags the grid and refuses resume()', async () => {
    const hook = await pausedMachine();
    const startFill = vi.spyOn(api, 'startFill');

    act(() => {
      hook.result.current.setGrid((g) => g.map((row, r) => row.map((c, k) => (r === 3 && k === 3 ? { ...c, letter: 'Z' } : c))));
    });
    expect(hook.result.current.gridChangedSincePause).toBe(true);
    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    expect(startFill).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('paused');
  });

  it('P9. resume() outside paused is a no-op', async () => {
    const { result } = await runningMachine();
    const startFill = api.startFill;
    startFill.mockClear();
    act(() => {
      result.current.resume({}, 'doc-1');
    });
    expect(startFill).not.toHaveBeenCalled();
  });

  it('P10. Discard (reset) and discardRun from paused delete the saved state; reset elsewhere does not', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await pausedMachine();
    act(() => {
      hook.result.current.reset();
    });
    expect(del).toHaveBeenCalledWith('cli-9');
    expect(hook.result.current.state).toBe('idle');

    const again = await pausedMachine();
    del.mockClear();
    act(() => {
      again.result.current.discardRun();
    });
    expect(del).toHaveBeenCalledWith('cli-9');

    const done = await runningMachine();
    del.mockClear();
    complete({ success: true, grid: CLI_FULL_4 });
    act(() => {
      done.result.current.reset();
    });
    expect(del).not.toHaveBeenCalled();
  });

  it('P11. a failed state delete only warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(api, 'deleteFillState').mockRejectedValue(new Error('gone'));
    const hook = await pausedMachine();
    act(() => {
      hook.result.current.reset();
    });
    await flush();
    expect(warn).toHaveBeenCalledWith('Failed to delete paused state:', expect.any(Error));
  });
});

describe('useAutofillMachine #52: review fixes (adaptive, failed resume, old state, signature)', () => {
  const pausedEvent = () => send({ status: 'paused', progress: 40, data: { task_id: 'cli-9' } });

  async function pausedAfterRequest(hook) {
    vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    act(() => {
      hook.result.current.pause();
    });
    await flush();
    pausedEvent();
    expect(hook.result.current.state).toBe('paused');
    return hook;
  }

  it('R1. an adaptive run is not pausable; any other run is', async () => {
    const hook = await runningMachine();
    expect(hook.result.current.pausable).toBe(true);

    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't-ad' });
    const { result } = renderHook(() =>
      useAutofillMachine({ grid: gridFromRows(WHITE_4), gridSize: 4, onGridUpdate: vi.fn() })
    );
    act(() => {
      result.current.start({ adaptiveMode: true });
    });
    await flush();
    expect(result.current.state).toBe('running');
    expect(result.current.pausable).toBe(false);
  });

  it('R2. a resume whose start is rejected returns to paused on the same state, and can resume again', async () => {
    const hook = await pausedAfterRequest(await runningMachine());
    const startFill = vi
      .spyOn(api, 'startFill')
      .mockRejectedValueOnce({ status: 503, code: 'NETWORK', message: 'Network error.' })
      .mockResolvedValueOnce({ task_id: 'resume-2' });

    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.taskId).toBe('cli-9');
    expect(hook.result.current.message).toBe('Resume did not start: Network error. The paused run is still saved.');
    expect(hook.result.current.errorCard).toBeNull();

    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(startFill).toHaveBeenCalledTimes(2);
    expect(startFill.mock.calls[1][0].resumeTaskId).toBe('cli-9');
    expect(hook.result.current.state).toBe('running');
  });

  it('R3. a resume rejected with 404 (the state is gone) fails like any start', async () => {
    const hook = await pausedAfterRequest(await runningMachine());
    vi.spyOn(api, 'startFill').mockRejectedValueOnce({ status: 404, code: 'TASK_NOT_FOUND', message: 'No saved state' });

    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(hook.result.current.state).toBe('failed');
    expect(hook.result.current.errorCard).toEqual({ message: 'No saved state' });
  });

  it('R4. a resumed run deletes the paused state when it ends; an ordinary run deletes nothing', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await pausedAfterRequest(await runningMachine());
    expect(del).not.toHaveBeenCalled();

    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'resume-3' });
    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(del).not.toHaveBeenCalled(); // still being read while the run starts
    complete({ success: true, grid: CLI_FULL_4 });
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('cli-9');
  });

  it('R5. erasing a letter a previous fill left (autofilled) counts as a change', async () => {
    const start = gridWith(WHITE_4, { '1,1': { letter: 'K', isAutofilled: true } });
    const hook = await pausedAfterRequest(await runningMachine({ grid: start }));
    expect(hook.result.current.gridChangedSincePause).toBe(false);

    act(() => {
      hook.result.current.setGrid((g) =>
        g.map((row, r) => row.map((c, k) => (r === 1 && k === 1 ? { ...c, letter: '', isAutofilled: false } : c)))
      );
    });
    expect(hook.result.current.gridChangedSincePause).toBe(true);
  });

  it('R6. Keep partial fill while paused is not an edit: Resume stays available', async () => {
    const hook = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    await pausedAfterRequest(hook);
    expect(hook.result.current.offer).not.toBeNull();

    act(() => {
      hook.result.current.keepFill('doc-1');
    });
    expect(hook.result.current.grid[0][1].letter).toBe('B');
    expect(hook.result.current.gridChangedSincePause).toBe(false);
  });
});

describe('userGridSignature (#52)', () => {
  it('keeps black squares and every letter, autofilled ones included; blanks empty cells', () => {
    const g = gridWith(['..#.', '....', '....', '....'], {
      '0,0': { letter: 'U' },
      '0,1': { letter: 'A', isAutofilled: true },
    });
    expect(userGridSignature(g)).toBe('UA#./..../..../....');
  });

  it('is empty for no grid', () => {
    expect(userGridSignature(null)).toBe('');
  });
});

describe('useAutofillMachine #52: 2026-12-12 review fixes', () => {
  /** Paused on 'cli-9' after a progress grid (CLI_PART_4), so a Keep offer is showing. */
  async function pausedWithOffer() {
    vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const hook = await runningMachine();
    send({ status: 'running', progress: 5, data: { grid: CLI_PART_4 } });
    act(() => {
      hook.result.current.pause();
    });
    await flush();
    send({ status: 'paused', progress: 40, data: { task_id: 'cli-9' } });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.offer).not.toBeNull();
    return hook;
  }

  /** pausedWithOffer, then Resume, now `running` on 'resume-1'. */
  async function resumedRun() {
    const hook = await pausedWithOffer();
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'resume-1' });
    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(hook.result.current.state).toBe('running');
    expect(hook.result.current.taskId).toBe('resume-1');
    return hook;
  }

  it('F1a. a resumed run that loses its stream keeps the paused state and returns to paused on it', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await resumedRun();
    // The resumed run's own progress grid, which the old saved state knows nothing of.
    send({ status: 'running', progress: 60, data: { grid: CLI_FULL_4 } });

    act(() => {
      global.EventSource.sendError();
    });

    expect(del).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.taskId).toBe('cli-9');
    expect(hook.result.current.errorCard).toBeNull();
    expect(hook.result.current.message).toBe(
      'Resume failed: Lost contact with the autofill run. The paused run is still saved.'
    );
    expect(hook.result.current.gridChangedSincePause).toBe(false);

    // Keep offers the saved state's grid, not the dead resumed run's.
    act(() => {
      hook.result.current.keepFill('doc-1');
    });
    expect(hook.result.current.grid[0][1].letter).toBe('B');
    expect(hook.result.current.grid[1][0].letter).toBe('');
    expect(hook.result.current.gridChangedSincePause).toBe(false);

    const startFill = vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 'resume-2' });
    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    expect(startFill.mock.calls[0][0].resumeTaskId).toBe('cli-9');
  });

  it('F1b. a resumed run that ends in an error event keeps the paused state', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await resumedRun();
    send({ status: 'error', message: 'CLI Error: boom' });

    expect(del).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.taskId).toBe('cli-9');
    expect(hook.result.current.message).toBe('Resume failed: CLI Error: boom. The paused run is still saved.');
  });

  it('F1c. a cancelled resumed run keeps the paused state', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await resumedRun();
    act(() => {
      hook.result.current.cancel();
    });
    await flush();

    expect(del).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.taskId).toBe('cli-9');
    expect(hook.result.current.message).toBe('Resume cancelled. The paused run is still saved.');
  });

  it('F1d. a resumed run that pauses again deletes the old state and pauses on its own', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await resumedRun();
    act(() => {
      hook.result.current.pause();
    });
    await flush();
    send({ status: 'paused', progress: 70, data: { task_id: 'cli-10' } });

    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('cli-9');
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.taskId).toBe('cli-10');
  });

  it('F1e. a resumed run that ends partial (done) deletes the old state', async () => {
    const del = vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
    const hook = await resumedRun();
    complete({ success: false, grid: CLI_PART_4, slots_filled: 1, total_slots: 8, fill_percentage: 12 });

    expect(del).toHaveBeenCalledWith('cli-9');
    expect(hook.result.current.state).toBe('done');
  });

  it('F5. cancel() while a pause is pending is a no-op, so Pause then Cancel cannot orphan a saved state', async () => {
    vi.spyOn(api, 'pauseFill').mockResolvedValue({});
    const hook = await runningMachine();
    const cancelFill = api.cancelFill;
    cancelFill.mockClear();
    act(() => {
      hook.result.current.pause();
    });
    await flush();
    act(() => {
      hook.result.current.cancel();
    });
    await flush();

    expect(cancelFill).not.toHaveBeenCalled();
    expect(hook.result.current.cancelPending).toBe(false);
    expect(hook.result.current.state).toBe('running');
  });

  it('F8. a resume rejected with a message lacking a full stop still reads as two sentences', async () => {
    const hook = await pausedWithOffer();
    vi.spyOn(api, 'startFill').mockRejectedValueOnce({ status: 503, code: 'NETWORK', message: 'Network error' });
    act(() => {
      hook.result.current.resume({}, 'doc-1');
    });
    await flush();
    expect(hook.result.current.message).toBe('Resume did not start: Network error. The paused run is still saved.');
  });
});
