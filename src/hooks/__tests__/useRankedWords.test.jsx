/**
 * Tests for useRankedWords (milestone 3 core plan, docs/superpowers/plans/2026-12-17-milestone-3-core.md):
 * the list for the selected entry, asked for in two steps, and which answers count.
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
  success: true, refuted: false, dead_entry: null, total: 9, words, next: null, ...extra,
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
const checkedOf = (result) => result.current.words.map((w) => [w.word, w.checked]);

/** rankWords answering `plain`, and `checked` for the second step. */
const answering = (plain, checked) =>
  vi.spyOn(api, 'rankWords').mockImplementation(async (q) => (q.dropBlocking ? checked : plain));

describe('useRankedWords', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('asks about the entry from its first cell, then again without the blocking words', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    start({ selectedCell: at(0, 2) });
    await wait(RANK_WAIT_MS - 1);
    expect(spy).not.toHaveBeenCalled();
    await wait(1);
    const [first, second] = spy.mock.calls.map((c) => c[0]);
    expect(first).toMatchObject({ row: 0, col: 0, direction: 'across', size: 5, wordlists: ['comprehensive'], offset: 0 });
    expect(first.grid[0]).toEqual(['.', '.', '.', '#', '.']);
    expect(second).toEqual({ ...first, dropBlocking: true });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('sends the theme set with both questions, and asks again when the set changes', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const themeSet = { entries: [{ text: 'Fog' }] };
    const { rerender } = start({ themeSet });
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.map((c) => c[0].theme)).toEqual([themeSet, themeSet]);
    rerender(props({ themeSet: { entries: [{ text: 'Fog' }, { text: 'Hail' }] } }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it('a change of the title alone asks nothing again, and the title is not sent', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const entries = [{ text: 'Fog' }];
    const { rerender } = start({ themeSet: { title: 'Weather', entries } });
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.map((c) => c[0].theme)).toEqual([{ entries }, { entries }]);
    rerender(props({ themeSet: { title: 'Weathers', entries } }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('sends the minimum score with both questions only when there is one, and asks again when it changes', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const { rerender } = start();
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.some((c) => 'minScore' in c[0])).toBe(false);
    rerender(props({ minScore: 50 }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(4);
    expect(spy.mock.calls.slice(2).map((c) => c[0].minScore)).toEqual([50, 50]);
    rerender(props({ minScore: 60 }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(6);
    rerender(props({ minScore: null }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(8);
    expect('minScore' in spy.mock.calls[6][0]).toBe(false);
  });

  it('sends the short-entry cut-off with both questions only when there is one, and asks again when it changes', async () => {
    const spy = answering(list([word('CAT')]), list([word('CAT')]));
    const { rerender } = start({ minScore: 50 });
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls.some((c) => 'anyScoreUpTo' in c[0])).toBe(false);
    rerender(props({ minScore: 50, anyScoreUpTo: 4 }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(4);
    expect(spy.mock.calls.slice(2).map((c) => c[0].anyScoreUpTo)).toEqual([4, 4]);
    rerender(props({ minScore: 50, anyScoreUpTo: 3 }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(6);
    rerender(props({ minScore: 50, anyScoreUpTo: null }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(8);
    expect('anyScoreUpTo' in spy.mock.calls[6][0]).toBe(false);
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

  it('shows the list at once and takes the blocking words off when the second answer comes', async () => {
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking ? second.p : Promise.resolve(list([word('BAD'), word('CAT')], { next: 2 })));
    const { result } = start();
    expect(result.current.status).toBe('waiting');
    await wait(RANK_WAIT_MS);
    expect(shown(result)).toEqual(['BAD', 'CAT']);
    expect(result.current).toMatchObject({ status: 'list', checking: true, more: null });

    await act(async () => second.resolve(list([word('CAT'), word('COT')], { left_out: 1, timed_out: false, next: 3 })));
    expect(shown(result)).toEqual(['CAT', 'COT']);
    expect(result.current).toMatchObject({ checking: false, leftOut: 1 });
    expect(result.current.more).toBeTypeOf('function');
  });

  it('the list stays when the second question fails, and is marked as not checked', async () => {
    vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.dropBlocking) throw new Error('boom');
      return list([word('CAT')]);
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'list', checking: false, leftOut: 0, timedOut: true });
    expect(shown(result)).toEqual(['CAT']);
  });

  it('a word counts as checked only once the second answer is in', async () => {
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking ? second.p : Promise.resolve(list([word('BAD'), word('CAT')])));
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(checkedOf(result)).toEqual([['BAD', false], ['CAT', false]]);
    await act(async () => second.resolve(list([word('CAT')], { left_out: 1 })));
    expect(checkedOf(result)).toEqual([['CAT', true]]);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('boom'))],
    ['runs out of time', () => Promise.resolve(list([word('CAT')], { timed_out: true }))],
  ])('when the check %s its words are free to click: nothing more is coming', async (_name, second) => {
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking ? second() : Promise.resolve(list([word('CAT')])));
    const { result } = start();
    await wait(RANK_WAIT_MS);
    expect(checkedOf(result)).toEqual([['CAT', true]]);
    expect(result.current.timedOut).toBe(true);
  });

  it('words already checked stay so while the next page is asked for and checked', async () => {
    const plain = deferred();
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) => {
      if (q.offset === 0) return Promise.resolve(list([word('ONE')], { next: 1 }));
      return q.dropBlocking ? second.p : plain.p;
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    act(() => result.current.more());
    expect(checkedOf(result)).toEqual([['ONE', true]]);
    await act(async () => plain.resolve(list([word('TWO')])));
    expect(checkedOf(result)).toEqual([['ONE', true], ['TWO', false]]);
    await act(async () => second.resolve(list([word('TWO')])));
    expect(checkedOf(result)).toEqual([['ONE', true], ['TWO', true]]);
  });

  it('a dead end gives the entry to free, and is not asked about twice', async () => {
    const spy = answering(list([], { refuted: true, dead_entry: DEAD_ENTRY }));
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
    rerender(props({ selectedCell: at(0, 2) }));
    await wait(RANK_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(shown(result)).toEqual(['CAT']);

    rerender(props({ selectedCell: at(0, 2, 'down') }));
    expect(result.current).toMatchObject({ status: 'waiting', words: [] });
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls[2][0]).toMatchObject({ row: 0, col: 2, direction: 'down' });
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

  it('Show more asks from where the checked page ended and adds to the list and the count', async () => {
    const spy = vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.offset === 0) return q.dropBlocking ? list([word('ONE')], { left_out: 1, next: 2 }) : list([word('BAD')], { next: 1 });
      return q.dropBlocking ? list([word('TWO')], { left_out: 2, next: null }) : list([word('BAT')], { next: null });
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    await act(async () => result.current.more());
    expect(spy.mock.calls.map((c) => c[0].offset)).toEqual([0, 0, 2, 2]);
    expect(shown(result)).toEqual(['ONE', 'TWO']);
    expect(result.current).toMatchObject({ leftOut: 3, more: null, checking: false });
  });

  it('a next page that fails leaves the list and can be asked for again', async () => {
    vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (q.offset > 0) throw new Error('boom');
      return list([word('ONE')], { next: 1 });
    });
    const { result } = start();
    await wait(RANK_WAIT_MS);
    await act(async () => result.current.more());
    expect(shown(result)).toEqual(['ONE']);
    expect(result.current.more).toBeTypeOf('function');
  });

  it('while an autofill runs the list stays and nothing is asked; after it the new grid is', async () => {
    const spy = answering(list([word('CAT')], { next: 1 }), list([word('CAT')], { next: 1 }));
    const { result, rerender } = start();
    await wait(RANK_WAIT_MS);
    const during = gridFromRows(['...#.', 'S..#.', ...ROWS.slice(2)]);
    rerender(props({ paused: true, grid: during, selectedCell: at(2, 0) }));
    await wait(RANK_WAIT_MS * 2);
    expect(shown(result)).toEqual(['CAT']);
    expect(result.current).toMatchObject({ entry: { row: 0, col: 0, direction: 'across' }, more: null });
    expect(spy).toHaveBeenCalledTimes(2);

    rerender(props({ paused: false, grid: during, selectedCell: at(2, 0) }));
    await wait(RANK_WAIT_MS);
    expect(spy.mock.calls[2][0]).toMatchObject({ row: 2, col: 0 });
    expect(spy.mock.calls[2][0].grid[1][0]).toBe('S');
  });

  it('says from the first answer on that the command left the theme set out, and why', async () => {
    const second = deferred();
    vi.spyOn(api, 'rankWords').mockImplementation((q) =>
      q.dropBlocking ? second.p : Promise.resolve(list([word('CAT')], { theme_refused: 'Invalid theme: x' })));
    const { result } = start({ themeSet: { entries: [] } });
    await wait(RANK_WAIT_MS);
    expect(result.current).toMatchObject({ status: 'list', checking: true, themeRefused: 'Invalid theme: x' });
    await act(async () => second.resolve(list([word('CAT')], { theme_refused: 'Invalid theme: x' })));
    expect(result.current).toMatchObject({ checking: false, themeRefused: 'Invalid theme: x' });
  });

  it('says so on a dead end too', async () => {
    answering(list([], { refuted: true, dead_entry: DEAD_ENTRY, theme_refused: 'Invalid theme: x' }));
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
