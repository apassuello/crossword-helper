/**
 * The list shows only words that were tried (plan 2 of milestone 3, "What must be true", points 8 to 11;
 * milestone-3 design, section 7 (a)): the line above the list, `Check more`, what keeps the list and what
 * starts it again, and a request that fails. The real component and hook; only api.rankWords is mocked,
 * under fake timers.
 *
 * A trying question is one with `dropBlocking`. The screen may or may not ask the plain one too: its words
 * were not tried, so the word it answers with, BAD, must never show.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RankedWords from '../RankedWords';
import { RANK_WAIT_MS } from '../../../hooks/useRankedWords';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const UNTRIED = {
  success: true, refuted: false, dead_entry: null, total: 9, next: null, words: [{ word: 'BAD', score: 99, room: 9 }],
};

/** The answer to a trying question at `offset`, with the figures the command would give beside each other. */
const tried = ({ offset = 0, kept = [], blocked = 0, notTried = 0, timedOut = notTried > 0 }) => ({
  success: true,
  refuted: false,
  dead_entry: null,
  total: offset + kept.length + blocked + notTried,
  words: kept.map((word) => ({ word, score: 60, room: 3 })),
  next: notTried > 0 ? offset + kept.length + blocked : null,
  left_out: blocked,
  timed_out: timedOut,
  not_tried: notTried,
});

// Three requests over one entry of six words.
const FIRST = tried({ kept: ['CAB'], blocked: 1, notTried: 4 });
const SECOND = tried({ offset: 2, kept: ['CAT'], blocked: 1, notTried: 2 });
const THIRD = tried({ offset: 4, kept: ['COT'], blocked: 1 });
const AFTER_ONE = '2 tried: 1 kept, 1 would block. 4 not tried yet.';
const AFTER_TWO = '4 tried: 2 kept, 2 would block. 2 not tried yet.';
const FAILED = 'The words could not be checked.';

const FORTY = Array.from({ length: 40 }, (_, i) => `W${String(i).padStart(2, '0')}`);

const onSelectWord = vi.fn();
/** The component; every call builds its grid and lists anew, so equal props are equal by value only. */
const panel = (props) => (
  <RankedWords
    grid={gridFromRows(['...', '...', '...'])}
    gridSize={3}
    wordlists={['comprehensive']}
    selectedCell={{ row: 0, col: 0, direction: 'across' }}
    onSelectWord={onSelectWord}
    {...props}
  />
);

const serve = (answerTo, plain = UNTRIED) =>
  vi.spyOn(api, 'rankWords').mockImplementation(async (q) => (q.dropBlocking ? answerTo(q) : plain));
const pages = () => serve((q) => ({ 0: FIRST, 2: SECOND, 4: THIRD })[q.offset]);
const trying = (spy) => spy.mock.calls.map((c) => c[0]).filter((q) => q.dropBlocking);
const lastTrying = (spy) => trying(spy)[trying(spy).length - 1];

const settle = () => act(() => vi.advanceTimersByTimeAsync(RANK_WAIT_MS));
const line = () => screen.queryByRole('status')?.textContent ?? '';
const words = () => Array.from(document.querySelectorAll('.xw-ranked-text'), (n) => n.textContent);
const button = () => screen.queryByRole('button', { name: 'Check more' });
const checkMore = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Check more' }));
  await settle();
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  onSelectWord.mockReset();
});

describe('the line above the list (plan 2, point 8)', () => {
  it('says it is trying the words until the first answer', async () => {
    const spy = serve(() => new Promise(() => {}));
    render(panel());
    expect(line()).toBe('Trying the words…');
    await settle();
    expect(trying(spy).length).toBeGreaterThan(0);
    expect(line()).toBe('Trying the words…');
  });

  it('shows no word of the lists before it was tried', async () => {
    serve(() => new Promise(() => {}));
    render(panel());
    await settle();
    expect(words()).toEqual([]);
    expect(button()).toBeNull();
  });

  it.each([
    [
      'some words not tried yet, some kept',
      { kept: ['CAT'], blocked: 80, notTried: 3098 },
      '81 tried: 1 kept, 80 would block. 3,098 not tried yet.',
    ],
    [
      'some words not tried yet, a page of 40 kept',
      { kept: FORTY, blocked: 80, notTried: 1500, timedOut: false },
      '120 tried: 40 kept, 80 would block. 1,500 not tried yet.',
    ],
    [
      'some words not tried yet, none kept',
      { blocked: 74, notTried: 2139 },
      '74 tried, all would block. 2,139 not tried yet.',
    ],
    ['every word tried, some left out', { kept: ['CAT'], blocked: 3 }, '3 words left out: they would block the grid.'],
    ['every word tried, one left out', { kept: ['CAT'], blocked: 1 }, '1 word left out: it would block the grid.'],
    ['every word tried, none left out', { kept: ['CAT', 'COT'] }, ''],
    ['every word tried, none kept', { blocked: 3 }, 'Every word that fits would block the grid.'],
  ])('%s', async (_name, figures, text) => {
    serve(() => tried(figures));
    render(panel());
    await settle();
    expect(words()).toEqual(figures.kept ?? []);
    expect(line()).toBe(text);
    // Point 9: the button goes by the words not tried, whether or not the time ran out.
    expect(button() !== null).toBe((figures.notTried ?? 0) > 0);
  });

  it('no word fits the entry', async () => {
    serve(() => tried({}), tried({}));
    render(panel());
    await settle();
    expect(line()).toBe('No word fits this entry.');
    expect(button()).toBeNull();
  });
});

describe('Check more (plan 2, point 9)', () => {
  it('shows while words are not tried', async () => {
    pages();
    render(panel());
    await settle();
    expect(button()).not.toBeNull();
  });

  it('does not show once every word is tried', async () => {
    serve(() => tried({ kept: ['CAT'], blocked: 3 }));
    render(panel());
    await settle();
    expect(words()).toEqual(['CAT']);
    expect(button()).toBeNull();
  });

  it('asks from next, adds the kept words to those shown and adds up the figures', async () => {
    const spy = pages();
    render(panel());
    await settle();
    expect([words(), line()]).toEqual([['CAB'], AFTER_ONE]);

    await checkMore();
    expect(lastTrying(spy)).toMatchObject({ offset: 2, row: 0, col: 0, direction: 'across' });
    expect([words(), line()]).toEqual([['CAB', 'CAT'], AFTER_TWO]);

    await checkMore();
    expect(lastTrying(spy).offset).toBe(4);
    expect([words(), line()]).toEqual([['CAB', 'CAT', 'COT'], '3 words left out: they would block the grid.']);
    expect(button()).toBeNull();

    // Each word shown was tried, so each can be written.
    for (const word of ['CAB', 'CAT', 'COT']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${word}`) }));
    expect(onSelectWord.mock.calls.map((c) => c[0])).toEqual(['CAB', 'CAT', 'COT']);
  });

  it('keeps the words shown while the next ones are being tried', async () => {
    let finish;
    serve((q) => (q.offset === 0 ? FIRST : new Promise((resolve) => { finish = resolve; })));
    render(panel());
    await settle();
    await checkMore();
    expect(words()).toEqual(['CAB']);
    await act(async () => finish(SECOND));
    expect(words()).toEqual(['CAB', 'CAT']);
  });

  it('adds up figures in the thousands, the words not tried being the latest answer\'s', async () => {
    serve((q) =>
      q.offset === 0
        ? tried({ kept: ['CAB'], blocked: 80, notTried: 3098 })
        : tried({ offset: 81, kept: ['CAT'], blocked: 9, notTried: 3088 }));
    render(panel());
    await settle();
    await checkMore();
    expect(line()).toBe('91 tried: 2 kept, 89 would block. 3,088 not tried yet.');
  });

  it('adds up answers that kept none', async () => {
    serve((q) =>
      q.offset === 0 ? tried({ blocked: 74, notTried: 2139 }) : tried({ offset: 74, blocked: 74, notTried: 2065 }));
    render(panel());
    await settle();
    await checkMore();
    expect(line()).toBe('148 tried, all would block. 2,065 not tried yet.');
    expect(words()).toEqual([]);
    expect(button()).not.toBeNull();
  });
});

describe('what keeps the list and what starts it again (plan 2, point 10)', () => {
  const SET = { entries: [{ text: 'Fog' }] };

  it('moving inside the entry, or the same things given anew, keeps what is shown and asks nothing', async () => {
    const spy = pages();
    const props = () => ({ themeSet: { entries: [{ text: 'Fog' }] }, minScore: 50, anyScoreUpTo: 2 });
    const { rerender } = render(panel(props()));
    await settle();
    await checkMore();
    const asked = spy.mock.calls.length;

    rerender(panel({ ...props(), selectedCell: { row: 0, col: 2, direction: 'across' } }));
    await settle();
    expect([words(), line()]).toEqual([['CAB', 'CAT'], AFTER_TWO]);
    expect(spy).toHaveBeenCalledTimes(asked);
  });

  it.each([
    ['the entry', {}, { selectedCell: { row: 1, col: 0, direction: 'across' } }],
    ['the grid', {}, { grid: gridFromRows(['...', '...', '..S']) }],
    ['the ticked lists', {}, { wordlists: ['custom/mine'] }],
    ['the Min Score box', {}, { minScore: 50 }],
    ['the short-entry cut-off', { minScore: 50 }, { minScore: 50, anyScoreUpTo: 4 }],
    ['the theme set', {}, { themeSet: SET }],
  ])('a change to %s starts the list again from the first word', async (_name, before, after) => {
    let changed = false;
    const spy = serve((q) => {
      if (changed) return tried({ kept: ['DOG'], blocked: 2, notTried: 5 });
      return q.offset === 0 ? FIRST : SECOND;
    });
    const { rerender } = render(panel(before));
    await settle();
    await checkMore();
    expect(words()).toEqual(['CAB', 'CAT']);

    changed = true;
    rerender(panel(after));
    expect([words(), line()]).toEqual([[], 'Trying the words…']);
    await settle();
    expect(lastTrying(spy).offset).toBe(0);
    expect([words(), line()]).toEqual([['DOG'], '3 tried: 1 kept, 2 would block. 5 not tried yet.']);
  });

  it('an answer to Check more that lands after a change is dropped', async () => {
    let finish;
    let changed = false;
    serve((q) => {
      if (changed) return tried({ kept: ['DOG'] });
      return q.offset === 0 ? FIRST : new Promise((resolve) => { finish = resolve; });
    });
    const { rerender } = render(panel());
    await settle();
    await checkMore();

    changed = true;
    rerender(panel({ wordlists: ['custom/mine'] }));
    await act(async () => finish(SECOND));
    expect(words()).toEqual([]);
    await settle();
    expect(words()).toEqual(['DOG']);
  });
});

describe('a request that fails (plan 2, point 11)', () => {
  const WAYS = [
    ['the trying question fails', (q) => Boolean(q.dropBlocking)],
    ['every question fails', () => true],
  ];
  /** Answers as `pages` does, except that `fails` throws while `broken.now`. */
  const breaking = (broken, fails) =>
    vi.spyOn(api, 'rankWords').mockImplementation(async (q) => {
      if (broken.now && fails(q)) throw new Error('boom');
      return q.dropBlocking ? { 0: FIRST, 2: SECOND }[q.offset] : UNTRIED;
    });

  it.each(WAYS)('the first one: no word is shown, and it says so (%s)', async (_name, fails) => {
    breaking({ now: true }, fails);
    render(panel());
    await settle();
    expect(line()).toBe(FAILED);
    expect(words()).toEqual([]);
  });

  it('the first one: Check more asks again', async () => {
    const broken = { now: true };
    const spy = breaking(broken, (q) => Boolean(q.dropBlocking));
    render(panel());
    await settle();

    broken.now = false;
    await checkMore();
    expect(lastTrying(spy).offset).toBe(0);
    expect([words(), line()]).toEqual([['CAB'], AFTER_ONE]);
  });

  it.each(WAYS)('a later one: the words shown stay under the same line, and Check more asks again (%s)', async (_name, fails) => {
    const broken = { now: true };
    const spy = breaking(broken, (q) => q.offset > 0 && fails(q));
    render(panel());
    await settle();
    await checkMore();
    expect([words(), line()]).toEqual([['CAB'], FAILED]);
    expect(screen.getByRole('button', { name: /^CAB/ })).not.toHaveAttribute('aria-disabled');

    broken.now = false;
    await checkMore();
    expect(lastTrying(spy).offset).toBe(2);
    expect([words(), line()]).toEqual([['CAB', 'CAT'], AFTER_TWO]);
  });
});
