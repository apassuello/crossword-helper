/**
 * Tests for useAreaFill (plan of 2026-12-18, item B, step 2,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): the alternatives of one area fill
 * arrive one at a time, belong to the grid they were asked for, and Cancel keeps those shown.
 *
 * `vi.spyOn(api, ...)`, `renderHook`/`act`; the stream is the test's own: `emit` hands an event to
 * the handler the hook gave `api.openProgress`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAreaFill } from '../useAreaFill';
import { api } from '../../api/client';
import { gridFromRows } from './gridFixtures';

const ROWS = ['A..', '...', '...'];
const CELLS = [[0, 1], [0, 2]];
const ABC = { word: 'ABC', letters: [{ row: 0, col: 1, letter: 'B' }, { row: 0, col: 2, letter: 'C' }], seconds: 1.2 };
const ADG = { word: 'ADG', letters: [{ row: 0, col: 1, letter: 'D' }, { row: 0, col: 2, letter: 'G' }], seconds: 2.5 };
const ASKED = { cells: CELLS, wordlists: ['comprehensive'], minScore: 40, algorithm: 'repair' };
const found = (alternative) => ({ status: 'running', progress: 25, message: 'Alternative found', data: { alternative } });
const answer = (alternatives, more = {}) => ({
  status: 'complete',
  progress: 100,
  message: 'Complete',
  data: { success: true, refuted: false, entry: null, cells: CELLS, alternatives, tried: alternatives.length, ...more },
});

const deferred = () => {
  let resolve;
  let reject;
  const p = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { p, resolve, reject };
};

let streams;

const emit = (event, stream = streams[streams.length - 1]) => act(() => stream.onEvent(event));
const mount = (overrides = {}) =>
  renderHook((props) => useAreaFill(props), {
    initialProps: { grid: gridFromRows(ROWS), gridSize: 3, enabled: true, ...overrides },
  });
const started = async (view, asked = ASKED) => {
  await act(async () => {
    view.result.current.start(asked);
  });
  return view;
};

describe('useAreaFill', () => {
  beforeEach(() => {
    streams = [];
    vi.spyOn(api, 'startAreaFill').mockResolvedValue({ task_id: 'task-1', progress_url: '/api/progress/task-1' });
    vi.spyOn(api, 'cancelFill').mockResolvedValue({ success: true });
    vi.spyOn(api, 'openProgress').mockImplementation((taskId, handlers) => {
      const stream = { taskId, ...handlers, close: vi.fn() };
      streams.push(stream);
      return stream;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is idle with nothing to show until Fill is asked', () => {
    const { result } = mount();

    expect(result.current.status).toBe('idle');
    expect(result.current.alternatives).toEqual([]);
    expect(result.current.shown).toBeNull();
    expect(result.current.preview.size).toBe(0);
  });

  it('sends the grid as it is, every letter with it, and listens on the task it is given', async () => {
    const { result } = await started(mount());

    expect(api.startAreaFill).toHaveBeenCalledWith({
      grid: [['A', '.', '.'], ['.', '.', '.'], ['.', '.', '.']],
      size: 3,
      cells: CELLS,
      wordlists: ['comprehensive'],
      minScore: 40,
      algorithm: 'repair',
    });
    expect(streams.map((s) => s.taskId)).toEqual(['task-1']);
    expect(result.current.status).toBe('running');
  });

  it('shows the first alternative as soon as it arrives and counts the next ones', async () => {
    const { result } = await started(mount());

    await emit(found(ABC));

    expect(result.current.status).toBe('running');
    expect(result.current.shown).toEqual(ABC);
    expect([...result.current.preview]).toEqual([['0-1', 'B'], ['0-2', 'C']]);

    await emit(found(ADG));

    expect(result.current.alternatives).toEqual([ABC, ADG]);
    expect(result.current.shown).toEqual(ABC);
  });

  it('steps through the alternatives, stopping at both ends, while others still arrive', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));
    act(() => result.current.next());
    expect([result.current.index, result.current.shown]).toEqual([0, ABC]);

    await emit(found(ADG));
    act(() => result.current.next());
    expect([result.current.index, result.current.shown]).toEqual([1, ADG]);
    expect([...result.current.preview]).toEqual([['0-1', 'D'], ['0-2', 'G']]);

    // The answer names every alternative again: the one shown stays shown.
    await emit(answer([ABC, ADG]));
    expect(result.current.shown).toEqual(ADG);

    act(() => result.current.previous());
    act(() => result.current.previous());
    expect([result.current.index, result.current.shown]).toEqual([0, ABC]);
  });

  it('a new Fill starts again from its first alternative', async () => {
    const view = await started(mount());
    await emit(answer([ABC, ADG]));
    act(() => view.result.current.next());

    await started(view);
    await emit(answer([ADG, ABC]));

    expect([view.result.current.index, view.result.current.shown]).toEqual([0, ADG]);
  });

  it('ends with the answer and closes the stream', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));

    await emit(answer([ABC, ADG]));

    expect(result.current.status).toBe('done');
    expect(result.current.alternatives).toEqual([ABC, ADG]);
    expect(streams[0].close).toHaveBeenCalled();
    expect(api.cancelFill).not.toHaveBeenCalled();
  });

  it('says so when the grid was already a dead end', async () => {
    const { result } = await started(mount());

    await emit(answer([], { refuted: true }));

    expect([result.current.status, result.current.refuted, result.current.alternatives]).toEqual(['done', true, []]);
  });

  it('keeps the alternatives shown when the command refuses or fails, with its sentence', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));

    await emit({ status: 'error', progress: 0, message: 'The area has no empty cell' });

    expect([result.current.status, result.current.message]).toEqual(['failed', 'The area has no empty cell']);
    expect(result.current.shown).toEqual(ABC);
    expect(streams[0].close).toHaveBeenCalled();
  });

  it('fails with the reason when the fill cannot be started', async () => {
    api.startAreaFill.mockRejectedValue(new Error("'cells' must be a list of [row, col] pairs of integers"));

    const { result } = await started(mount());

    expect(result.current.status).toBe('failed');
    expect(result.current.message).toBe("'cells' must be a list of [row, col] pairs of integers");
    expect(streams).toEqual([]);
  });

  it('fails when the stream breaks, keeping what was shown', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));

    await act(() => streams[0].onError(new Event('error')));

    expect(result.current.status).toBe('failed');
    expect(result.current.shown).toEqual(ABC);
    expect(streams[0].close).toHaveBeenCalled();
  });

  it('Cancel ends the command and keeps the alternatives already shown', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));

    act(() => result.current.cancel());

    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect(streams[0].close).toHaveBeenCalled();
    expect([result.current.status, result.current.alternatives]).toEqual(['done', [ABC]]);

    // The command's last words after the cancel change nothing.
    await emit({ status: 'error', progress: 0, message: 'CLI Error (code -15)' });
    await emit(found(ADG));

    expect([result.current.status, result.current.alternatives]).toEqual(['done', [ABC]]);
  });

  it('a Cancel before any alternative leaves no result behind: nothing was searched to its end', async () => {
    const { result } = await started(mount());

    act(() => result.current.cancel());

    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect(result.current.status).toBe('idle');
  });

  it('a Cancel before the task is known ends it as soon as it is', async () => {
    const reply = deferred();
    api.startAreaFill.mockReturnValue(reply.p);
    const { result } = await started(mount());

    act(() => result.current.cancel());
    await act(async () => reply.resolve({ task_id: 'task-late' }));

    expect(api.cancelFill).toHaveBeenCalledWith('task-late');
    expect(streams).toEqual([]);
  });

  it('Discard drops the alternatives and ends a command still running', async () => {
    const { result } = await started(mount());
    await emit(found(ABC));

    act(() => result.current.discard());

    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect([result.current.status, result.current.alternatives, result.current.preview.size]).toEqual(['idle', [], 0]);
  });

  it('an edit to the grid discards the alternatives and ends a command still running', async () => {
    const view = await started(mount());
    await emit(found(ABC));

    view.rerender({ grid: gridFromRows(['A..', '.X.', '...']), gridSize: 3, enabled: true });

    expect(view.result.current.status).toBe('idle');
    expect(view.result.current.shown).toBeNull();
    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect(streams[0].close).toHaveBeenCalled();
  });

  it('an edit after the answer discards the alternatives and cancels nothing', async () => {
    const view = await started(mount());
    await emit(answer([ABC]));

    view.rerender({ grid: gridFromRows(['A..', '.X.', '...']), gridSize: 3, enabled: true });

    expect(view.result.current.status).toBe('idle');
    expect(api.cancelFill).not.toHaveBeenCalled();
  });

  it('a rewrite of the grid that changes no letter and no black square keeps them', async () => {
    const view = await started(mount());
    await emit(found(ABC));
    const renumbered = gridFromRows(ROWS).map((row) => row.map((cell) => ({ ...cell, number: 7 })));

    view.rerender({ grid: renumbered, gridSize: 3, enabled: true });

    expect(view.result.current.shown).toEqual(ABC);
    expect(api.cancelFill).not.toHaveBeenCalled();
  });

  it('a second Fill replaces the first and no longer hears it', async () => {
    const view = await started(mount());
    await emit(found(ABC));
    api.startAreaFill.mockResolvedValue({ task_id: 'task-2' });

    await started(view);

    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect(view.result.current.alternatives).toEqual([]);

    await emit(found(ADG), streams[0]);
    expect(view.result.current.alternatives).toEqual([]);

    await emit(found(ADG), streams[1]);
    expect(view.result.current.alternatives).toEqual([ADG]);
  });

  it('asks nothing while it is switched off, and switching it off discards', async () => {
    const off = mount({ enabled: false });
    await started(off);
    expect(api.startAreaFill).not.toHaveBeenCalled();
    expect(off.result.current.status).toBe('idle');

    const view = await started(mount());
    await emit(found(ABC));
    view.rerender({ grid: gridFromRows(ROWS), gridSize: 3, enabled: false });

    expect(view.result.current.status).toBe('idle');
    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
  });

  it('ends a command still running when the screen it belongs to goes away', async () => {
    const view = await started(mount());

    view.unmount();

    expect(api.cancelFill).toHaveBeenCalledWith('task-1');
    expect(streams[0].close).toHaveBeenCalled();
  });
});
