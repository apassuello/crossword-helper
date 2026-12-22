/**
 * Tests for useRankedWords (milestone 3 core plan, docs/superpowers/plans/2026-12-17-milestone-3-core.md):
 * the list for the selected entry, of words that were tried (plan 2 of milestone 3), and which answers count.
 *
 * Conventions as in useFillCheck.test.jsx: fake timers, `vi.spyOn(api, ...)`, deferred promises for the
 * out-of-order cases.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRankedWords, RANK_WAIT_MS } from '../useRankedWords';
import { api } from '../../api/client';
import { gridFromRows } from './gridFixtures';

const ROWS = ['...#.', '...#.', '.....', '#....', '.#...'];
const word = (w, score = 50, room = 3) => ({ word: w, score, room });
const list = (words, extra = {}) => ({
  success: true, refuted: false, dead_entry: null, total: 9, words, next: null, left_out: 0, timed_out: false,
  not_tried: 0, ...extra,
});
const DEAD_ENTRY = { row: 2, col: 0, direction: 'across' };

const deferred = () => {
  const d = {};
  d.p = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const at = (row, col, direction = 'across') => ({ row, col, direction });
const props = (overrides = {}) => ({
  grid: gridFromRows(ROWS), gridSize: 5, wordlists: ['comprehensive'], selectedCell: at(0, 1), paused: false, ...overrides,
});
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const start = (overrides) => renderHook((p) => useRankedWords(p), { initialProps: props(overrides) });
const shown = (result) => result.current.words.map((w) => w.word);
/** The questions whose words are tried. The hook may or may not ask the plain one too. */
const trying = (spy) => spy.mock.calls.map((c) => c[0]).filter((q) => q.dropBlocking);

/** rankWords answering `plain`, and `checked` when the words are to be tried. */
const answering = (plain, checked) =>
  vi.spyOn(api, 'rankWords').mockImplementation(async (q) => (q.dropBlocking ? checked : plain));

describe('useRankedWords', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('asks about the entry from its first cell, for the words that were tried', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    start({ selectedCell: at(0, 2) });
    await wait(RANK_WAIT_MS - 1);
    expect(spy).not.toHaveBeenCalled();
    await wait(1);
    expect(trying(spy)).toHaveLength(1);
    const [asked] = trying(spy);
    expect(asked).toMatchObject({ row: 0, col: 0, direction: 'across', size: 5, wordlists: ['comprehensive'], offset: 0 });
    expect(asked.grid[0]).toEqual(['.', '.', '.', '#', '.']);
  });

  it('sends the theme set with every question, and asks again when the set changes', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const themeSet = { entries: [{ text: 'Fog' }] };
    const { rerender } = start({ themeSet });
    await wait(RANK_WAIT_MS);
    expect(trying(spy)).toHaveLength(1);
    expect(spy.mock.calls.every((c) => JSON.stringify(c[0].theme) === JSON.stringify(themeSet))).toBe(true);
    rerender(props({ themeSet: { entries: [{ text: 'Fog' }, { text: 'Hail' }] } }));
    await wait(RANK_WAIT_MS);
    expect(trying(spy)).toHaveLength(2);
  });

  it('a change of the title alone asks nothing again, and the title is not sent', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const entries = [{ text: 'Fog' }];
    const { rerender } = start({ themeSet: { title: 'Weather', entries } });
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.map((c) => c[0].theme)).toEqual(spy.mock.calls.map(() => ({ entries })));
    const asked = spy.mock.calls.length;
    rerender(props({ themeSet: { title: 'Weathers', entries } }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(asked);
    expect(trying(spy)).toHaveLength(1);
  });

  it.each([
    ['the minimum score', 'minScore', {}, [50, 60]],
    ['the short-entry cut-off', 'anyScoreUpTo', { minScore: 50 }, [4, 3]],
  ])('sends %s with every question only when there is one, and asks again when it changes', async (_name, key, base, figures) => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const { rerender } = start(base);
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.some((c) => key in c[0])).toBe(false);
    for (const figure of [...figures, null]) {
      const asked = spy.mock.calls.length;
      const tries = trying(spy).length;
      rerender(props({ ...base, [key]: figure }));
      await wait(RANK_WAIT_MS);
      expect(trying(spy)).toHaveLength(tries + 1);
      const sent = spy.mock.calls.slice(asked).map((c) => (key in c[0] ? c[0][key] : null));
      expect(sent).toEqual(sent.map(() => figure));
    }
  });

  it('says how long the selected entry is, so the screen can tell whether the cut-off covers it', async () => {
    answering(list([word('CAT')]), list([word('CAT')]));
    const { result, rerender } = start();
    expect(result.current.entryLength).toBe(3);
    rerender(props({ selectedCell: at(2, 0) }));
    expect(result.current.entryLength).toBe(5);
    rerender(props({ selectedCell: null }));
    expect(result.current.entryLength).toBeNull();
  });

  it('sends no theme when there is no set', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    start();
    await wait(RANK_WAIT_MS);
    expect('theme' in spy.mock.calls[0][0]).toBe(false);
  });

  it('shows no word until the answer with the tried words is in', async () => {
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking ? second.p : Promise.resolve(list([word('BAD'), word('CAT')], { next: 2, not_tried: 7 })));
    const { result } = start();
    expect(result.current.status).toBe('waiting');
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'waiting', words: [], more: null });

    await act(async () =>
      second.resolve(list([word('CAT'), word('COT')], { left_out: 1, next: 3, not_tried: 6 })));
    expect(shown(result)).toEqual(['CAT', 'COT']);
    expect(result.current).toMatchObject({ status: 'list', leftOut: 1 });
    expect(result.current.more).toBeTypeOf('function');
  });

  it('when the words cannot be tried, none is shown', async () => {
    vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.dropBlocking) throw new Error('boom');
      return list([word('BAD')]);
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(result.current.words).toEqual([]);
  });

  it('the words shown stay while the next ones are tried, and no untried one joins them', async () => {
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) => {
      if (q.offset === 0) return Promise.resolve(list([word('ONE')], { next: 1, not_tried: 8 }));
      return q.dropBlocking ? second.p : Promise.resolve(list([word('BAD')]));
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    await act(async () => result.current.more());
    expect(shown(result)).toEqual(['ONE']);
    await act(async () => second.resolve(list([word('TWO')])));
    expect(shown(result)).toEqual(['ONE', 'TWO']);
  });

  it('a dead end gives the entry to free, and is not asked about twice', async () => {
    const dead = list([], { refuted: true, dead_entry: DEAD_ENTRY });
    const spy = answering(dead, dead);
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'dead', deadEntry: DEAD_ENTRY, words: [] });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a failure says why', async () => {
    vi.spyOn(api, 'rankWords').mockRejectedValue(new Error('Unknown wordlist(s): x'));
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'failed', message: 'Unknown wordlist(s): x' });
  });

  it.each([
    ['nothing selected', { selectedCell: null }, 'none'],
    ['a black square', { selectedCell: at(0, 3) }, 'none'],
    ['a run of one', { selectedCell: at(0, 4) }, 'short'],
    ['a full entry', { grid: gridFromRows(['CAT#.', ...ROWS.slice(1)]) }, 'full'],
  ])('%s asks nothing', async (_name, overrides, status) => {
    const spy = answering(list([]));
    const { result } = start(overrides);
    await wait(RANK_WAIT_MS * 2);
    expect(result.current.status).toBe(status);
    expect(spy).not.toHaveBeenCalled();
  });

  it('moving inside the entry asks nothing; turning to the crossing entry does', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    const asked = spy.mock.calls.length;
    rerender(props({ selectedCell: at(0, 2) }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(asked);
    expect(shown(result)).toEqual(['CAT']);

    rerender(props({ selectedCell: at(0, 2, 'down') }));
    expect(result.current).toMatchObject({ status: 'waiting', words: [] });
    await wait(RANK_WAIT_MS);
    expect(trying(spy)[1]).toMatchObject({ row: 0, col: 2, direction: 'down' });
  });

  it.each([
    ['the entry', { selectedCell: at(1, 0) }],
    ['the grid', { grid: gridFromRows([...ROWS.slice(0, 4), '.#..S']) }],
    ['the ticked lists', { wordlists: ['custom/mine'] }],
  ])('an answer that lands after %s changed is dropped', async (_name, change) => {
    const late = deferred();
    const spy = vi.spyOn(api, 'rankWords').mockReturnValueOnce(late.p);
    spy.mockImplementation(async () => list([word('NEW')]));
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    rerender(props(change));
    await act(async () => late.resolve(list([word('OLD')])));
    expect(result.current.status).toBe('waiting');
    await wait(RANK_WAIT_MS);
    expect(shown(result)).toEqual(['NEW']);
  });

  it('an answer that lands after leaving the entry and coming back is dropped: it is asked again', async () => {
    const late = deferred();
    const spy = vi.spyOn(api, 'rankWords').mockReturnValueOnce(late.p);
    spy.mockImplementation(async () => list([word('NEW')]));
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    rerender(props({ selectedCell: at(1, 0) }));
    rerender(props());
    await act(async () => late.resolve(list([word('OLD')])));
    expect(result.current).toMatchObject({ status: 'waiting', words: [] });
    await wait(RANK_WAIT_MS);
    expect(shown(result)).toEqual(['NEW']);
  });

  it('an answer that lands after the next list is shown does not take that list away', async () => {
    const late = deferred();
    const spy = vi.spyOn(api, 'rankWords').mockReturnValueOnce(late.p);
    spy.mockImplementation(async () => list([word('NEW')]));
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    rerender(props({ selectedCell: at(1, 0) }));
    await wait(RANK_WAIT_MS);
    expect(shown(result)).toEqual(['NEW']);
    await act(async () => late.resolve(list([word('OLD')])));
    expect(shown(result)).toEqual(['NEW']);
  });

  it('asking for more starts from where the trials stopped and adds to the list and the count', async () => {
    const spy = vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.offset === 0) {
        return q.dropBlocking ? list([word('ONE')], { left_out: 1, next: 2, not_tried: 7 }) : list([word('BAD')], { next: 1 });
      }
      return q.dropBlocking ? list([word('TWO')], { left_out: 2, next: null }) : list([word('BAT')], { next: null });
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    await act(async () => result.current.more());
    expect(trying(spy).map((q) => q.offset)).toEqual([0, 2]);
    expect(shown(result)).toEqual(['ONE', 'TWO']);
    expect(result.current).toMatchObject({ leftOut: 3, more: null });
  });

  it('a next page that fails leaves the list and can be asked for again', async () => {
    vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.offset > 0) throw new Error('boom');
      return list([word('ONE')], { next: 1, not_tried: 8 });
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    await act(async () => result.current.more());
    expect(shown(result)).toEqual(['ONE']);
    expect(result.current.more).toBeTypeOf('function');
  });

  it('while an autofill runs the list stays and nothing is asked; after it the new grid is', async () => {
    const partial = list([word('CAT')], { next: 1, not_tried: 8 });
    const spy = answering(partial, partial);
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    const asked = spy.mock.calls.length;
    const during = gridFromRows(['...#.', 'S..#.', ...ROWS.slice(2)]);
    rerender(props({ paused: true, grid: during, selectedCell: at(2, 0) }));
    await wait(RANK_WAIT_MS * 2);
    expect(shown(result)).toEqual(['CAT']);
    expect(result.current).toMatchObject({ entry: { row: 0, col: 0, direction: 'across' }, more: null });
    expect(spy).toHaveBeenCalledTimes(asked);

    rerender(props({ paused: false, grid: during, selectedCell: at(2, 0) }));
    await wait(RANK_WAIT_MS);
    expect(trying(spy)[1]).toMatchObject({ row: 2, col: 0 });
    expect(trying(spy)[1].grid[1][0]).toBe('S');
  });

  // Plan 2, point 10: not for one render, the one before the effects run included.
  it.each([
    ['the selected entry', { selectedCell: at(1, 0) }],
    ['the ticked lists', { wordlists: ['custom/mine'] }],
  ])('on no render after %s changes does a word from before show', async (_name, change) => {
    let changed = false;
    vi.spyOn(api, 'rankWords').mockImplementation(async () => list([word(changed ? 'NEW' : 'OLD')]));
    const renders = [];
    const { rerender } = renderHook(
      (p) => {
        const ranked = useRankedWords(p);
        renders.push(ranked.words.map((w) => w.word));
        return ranked;
      },
      { initialProps: props() }
    );
    await wait(RANK_WAIT_MS);
    expect(renders[renders.length - 1]).toEqual(['OLD']);

    changed = true;
    renders.length = 0;
    rerender(props(change));
    await wait(RANK_WAIT_MS);
    expect(renders[renders.length - 1]).toEqual(['NEW']);
    expect(renders.filter((words) => words.includes('OLD'))).toEqual([]);
  });

  it('offers no second request while one for more words is out, and offers one again after its answer or failure', async () => {
    const out = [];
    vi.spyOn(api, 'rankWords').mockImplementation((q) => {
      if (q.offset === 0) return Promise.resolve(list([word('ONE')], { next: 1, not_tried: 8 }));
      out.push(deferred());
      return out[out.length - 1].p;
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(result.current.more).toBeTypeOf('function');

    act(() => result.current.more());
    expect(result.current.more).toBeNull();
    await act(async () => out[0].resolve(list([word('TWO')], { next: 2, not_tried: 7 })));
    expect(result.current.more).toBeTypeOf('function');

    act(() => result.current.more());
    expect(result.current.more).toBeNull();
    await act(async () => out[1].reject(new Error('boom')));
    expect(result.current.more).toBeTypeOf('function');
    expect(shown(result)).toEqual(['ONE', 'TWO']);
  });

  it('says that the command left the theme set out, and why', async () => {
    const refused = list([word('CAT')], { theme_refused: 'Invalid theme: x' });
    answering(refused, refused);
    const { result } = start({ themeSet: { entries: [] } });
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'list', themeRefused: 'Invalid theme: x' });
  });

  it('says so on a dead end too', async () => {
    const dead = list([], { refuted: true, dead_entry: DEAD_ENTRY, theme_refused: 'Invalid theme: x' });
    answering(dead, dead);
    const { result } = start({ themeSet: { entries: [] } });
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'dead', themeRefused: 'Invalid theme: x' });
  });

  it('says when the set\'s trials ran out of time', async () => {
    answering(list([word('CAT')], { theme_timed_out: true }), list([word('CAT')], { theme_timed_out: true }));
    const { result } = start({ themeSet: { entries: [{ text: 'Fog' }] } });
    await wait(RANK_WAIT_MS);
    expect(result.current.themeTimedOut).toBe(true);
  });

  it('says nothing about the set when the command used it in time', async () => {
    answering(list([word('CAT')]), list([word('CAT')]));
    const { result } = start({ themeSet: { entries: [{ text: 'Fog' }] } });
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ themeRefused: '', themeTimedOut: false });
  });
});
