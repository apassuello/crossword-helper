/**
 * novice-readiness spec 0.2.41 §3.4, Leaving the page: the save made on `pagehide` is made on
 * `beforeunload` too, since a browser closing the last tab may end the script before `pagehide` has
 * written. Covered: what `beforeunload` alone stores, what it leaves alone, that it asks no question,
 * and that the two events together write once. Real App, save machine and storage.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { Q15, openClues, clueInputs } from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const UNSAVED = 'unsaved changes';

/** size x size rows ('#' black, '.' empty), the given top rows padded with empty squares. */
const sheet = (size, ...top) => Array.from({ length: size }, (_, r) => (top[r] ?? '').padEnd(size, '.'));
const IMPORTED = sheet(15, 'CAT');
const TYPED = sheet(15, 'CATS');
const LATER = sheet(15, 'CATSZ');
const SECOND = sheet(15, 'DOG');
const FULL = Array(15).fill('A'.repeat(15));
const EMPTIER = FULL.map((row, r) => (r === 1 ? `A.${row.slice(2)}` : row));

const cellsFrom = (rows) =>
  rows.map((row) =>
    [...row].map((ch) => ({
      letter: ch === '#' || ch === '.' ? '' : ch,
      isBlack: ch === '#',
      isThemeLocked: false,
      number: null,
      isError: false,
      isAutofilled: false,
    }))
  );
const rowsOf = (grid) => grid.map((row) => row.map((c) => (c.isBlack ? '#' : c.letter || '.')).join(''));
const entry = (id, name, rows) => ({
  id, name, savedAt: '2026-10-22T09:30:00.000Z', size: rows.length, grid: cellsFrom(rows),
  numbering: {}, symmetryEnabled: true,
});

let store;
let fill; // the handlers of the autofill progress stream
const raw = () => store.get(SAVE_KEY);
const stored = () => JSON.parse(raw() ?? '[]');
const storedRows = () => stored().map((e) => rowsOf(e.grid));
const copies = () => stored().filter((e) => e.name.includes('(copy)'));
const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify(entries));
/** How many times the saved-grids key has been written, or tried to be. */
const writes = () => global.localStorage.setItem.mock.calls.filter(([k]) => k === SAVE_KEY).length;

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const letters = (c) => Array.from(c.querySelectorAll('.xw-cell-letter')).map((el) => el.textContent);
const label = (c) => c.querySelector('.xw-saved-meta')?.textContent ?? '';
const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  store = new Map();
  fill = null;
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive' }] });
  vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
  vi.spyOn(api, 'openProgress').mockImplementation((id, h) => { fill = h; return { close() {} }; });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A page start on the stored data, with the restore landed. */
const start = async () => {
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container).length).toBeGreaterThan(0));
  await advance(500);
  return { ...view, user };
};
const reopen = async (page) => {
  page.unmount();
  return start();
};

const fire = (type) => {
  // Here `window.event` keeps the last click, so React gives a settled save's updates a click's priority and the
  // handler's `flushSync` renders them. For `beforeunload`, `pagehide` or no event, React's priority is the default.
  window.event = undefined;
  return window.dispatchEvent(new Event(type, { cancelable: true }));
};
// Synchronous on purpose: a page being closed may not live to run anything after its handlers.
const unload = () => { act(() => { fire('beforeunload'); }); };
const leave = () => { act(() => { fire('pagehide'); }); };
/** `beforeunload` then `pagehide`, with `turns` microtask turns between; `first` counts beforeunload's own writes. */
const bothEvents = async (turns) => {
  const before = writes();
  const seen = { first: null, total: () => writes() - before };
  const first = () => {
    fire('beforeunload');
    seen.first = seen.total();
  };
  if (turns === 0) {
    act(() => {
      first();
      fire('pagehide');
    });
  } else {
    await act(async () => {
      first();
      for (let i = 0; i < turns; i += 1) await Promise.resolve();
      fire('pagehide');
    });
  }
  return seen;
};
const TIMINGS = [
  ['in the same act, nothing between', 0],
  ['with microtask turns between', 5],
];

const importGrid = async (user, rows) => {
  await user.click(button(/^import$/i));
  await user.click(button(/paste json/i));
  fireEvent.change(screen.getByLabelText(/paste json data/i), {
    target: { value: JSON.stringify({ size: rows.length, grid: rows.map((row) => [...row]) }) },
  });
  await user.click(button(/validate json/i));
  await user.click(await screen.findByRole('button', { name: /import grid/i }));
  const replace = screen.queryByRole('button', { name: 'Replace' });
  if (replace) await user.click(replace);
  await advance(500);
};

const saveGrid = async (user, name) => {
  await user.click(button(/save grid/i));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Name this grid' }), { target: { value: name } });
  await user.click(button('Save'));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Name this grid' })).toBeNull());
};
const rowOfSave = async (user, name) => {
  await user.click(button('Open saved'));
  return (await screen.findByText(name, { selector: 'li *' })).closest('li');
};
const openSave = async (user, name) => {
  await user.click(within(await rowOfSave(user, name)).getByRole('button', { name: 'Open' }));
  const replace = screen.queryByRole('button', { name: 'Replace' });
  if (replace) await user.click(replace);
  await advance(500);
};
const deleteSave = async (user, name) => {
  await user.click(within(await rowOfSave(user, name)).getByRole('button', { name: 'Delete' }));
  const question = screen.getByRole('group', { name: /^Delete "/ });
  await user.click(within(question).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(stored().map((e) => e.name)).not.toContain(name));
  await advance(0);
};

const typeAt = async (page, row, col, key) => {
  await page.user.click(cells(page.container)[row * 15 + col]);
  fireEvent.keyDown(page.container.querySelector('.xw-grid-focus'), { key });
};

/** The newest saved grid restored, then a letter typed: unsaved changes to a document that has an entry. */
const restoredAndEdited = async () => {
  seed(entry('G', 'Gee', IMPORTED));
  const page = await start();
  await typeAt(page, 0, 3, 'S');
  expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S']);
  expect(label(page.container)).toBe(UNSAVED);
  expect(storedRows()).toEqual([IMPORTED]);
  return page;
};
/** A full saved grid restored, then one letter removed. */
const fullWithALetterRemoved = async () => {
  const full = entry('F', 'Full', FULL);
  seed(full);
  const page = await start();
  expect(letters(page.container)).toHaveLength(225);
  await typeAt(page, 1, 1, 'Backspace');
  expect(letters(page.container)).toHaveLength(224);
  expect(stored()).toEqual([full]);
  return { page, full };
};
/** A grid imported and not edited: no saved grid holds it. */
const importedOnly = async () => {
  const page = await start();
  await importGrid(page.user, IMPORTED);
  expect(letters(page.container)).toEqual(['C', 'A', 'T']);
  expect(label(page.container)).toBe(UNSAVED);
  expect(stored()).toEqual([]);
  return page;
};

describe('beforeunload alone, which is all a closing last tab may get', () => {
  it('1: a letter typed since the last save is stored, and is there at the next start', async () => {
    const page = await restoredAndEdited();
    unload();

    expect.soft(storedRows()).toEqual([TYPED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T', 'S']);
  });

  it('2: an import never edited is stored', async () => {
    const page = await importedOnly();
    unload();

    expect.soft(storedRows()).toEqual([IMPORTED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });

  it('3: a clue half typed, the field never left, is stored with its text', async () => {
    const page = await start();
    await openClues(page.user);
    await page.user.click(clueInputs()[0]);
    await page.user.keyboard('Alpha');
    expect(clueInputs()[0]).toHaveFocus();
    expect(clueInputs()[0]).toHaveValue('Alpha');
    expect(stored()).toEqual([]);
    unload();

    expect(stored().map((e) => e.clues)).toEqual([{ '0,0,across': { text: 'Alpha', answer: Q15 } }]);
  });

  it('4: a new blank grid stores nothing', async () => {
    const page = await start();
    await page.user.click(button('11×11'));
    expect(cells(page.container)).toHaveLength(121);
    expect(letters(page.container)).toEqual([]);
    unload();

    expect(stored()).toEqual([]);
    await advance(0);
    expect(writes()).toBe(0);
  });

  it('5: a save opened only to look is not rewritten', async () => {
    seed(entry('N', 'Newer', IMPORTED), entry('O', 'Older', SECOND));
    const page = await start();
    await openSave(page.user, 'Older');
    expect(letters(page.container)).toEqual(['D', 'O', 'G']);
    expect(label(page.container)).not.toBe(UNSAVED);
    await advance(5000); // a rewrite from here on would carry another savedAt
    const before = raw();
    unload();

    expect(raw()).toBe(before);
    await advance(0);
    expect(raw()).toBe(before);
  });

  it('6: a full save with a letter removed is unchanged, and one more entry holds the emptier grid', async () => {
    const { full } = await fullWithALetterRemoved();
    unload();

    expect.soft(stored().find((e) => e.id === 'F')).toEqual(full);
    expect(storedRows()).toEqual([EMPTIER, FULL]);
  });

  it('7: during a run, the grid as it was at Start is stored, not the merged one', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    await typeAt(page, 0, 3, 'S');
    expect(label(page.container)).toBe(UNSAVED);
    await page.user.click(button(/^autofill$/i));
    await page.user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(fill).toBeTruthy());
    const merged = sheet(15, 'CATS', 'DOG').map((row) => [...row]);
    act(() => fill.onEvent({ status: 'running', progress: 10, data: { grid: merged } }));
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S', 'D', 'O', 'G']);
    expect(storedRows()).toEqual([IMPORTED]);
    unload();

    expect(storedRows()).toEqual([TYPED]);
  });

  it.each([
    ['a document with unsaved changes', restoredAndEdited],
    ['an import never edited', importedOnly],
  ])('8: %s: the browser is not asked to question the leaving', async (_, arrange) => {
    await arrange();
    const prevented = vi.spyOn(Event.prototype, 'preventDefault');
    const event = new Event('beforeunload', { cancelable: true });
    // jsdom leaves defaultPrevented false for `returnValue = 'text'`, which a browser takes as the question.
    const returnValueSet = vi.fn();
    Object.defineProperty(event, 'returnValue', { get: () => true, set: returnValueSet });
    act(() => { window.dispatchEvent(event); });

    expect.soft(event.defaultPrevented).toBe(false);
    expect.soft(prevented.mock.instances).not.toContain(event);
    expect.soft(returnValueSet).not.toHaveBeenCalled();
    // A browser also asks when an `onbeforeunload` handler returns a value.
    expect(window.onbeforeunload?.(new Event('beforeunload')) ?? null).toBeNull();
  });

  it('14: storage full: nothing is shown or thrown, and pagehide stores the grid once there is room', async () => {
    await restoredAndEdited();
    const { setItem } = global.localStorage;
    const working = setItem.getMockImplementation();
    setItem.mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    // dispatchEvent never throws: a listener's throw is reported as a window `error` event.
    const thrown = vi.fn((e) => e.preventDefault());
    window.addEventListener('error', thrown);
    const alerted = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const before = writes();
    unload();
    window.removeEventListener('error', thrown);

    expect(writes() - before).toBe(1);
    await advance(0);
    expect.soft(thrown).not.toHaveBeenCalled();
    expect.soft(document.querySelectorAll('.xw-toast')).toHaveLength(0);
    expect.soft(screen.queryByRole('alert')).toBeNull();
    expect.soft(alerted).not.toHaveBeenCalled();
    setItem.mockImplementation(working);
    leave();

    expect(storedRows()).toEqual([TYPED]);
  });
});

describe.each(TIMINGS)('beforeunload then pagehide, %s', (_, turns) => {
  it('9: an edit is written once, into one entry', async () => {
    await restoredAndEdited();
    const seen = await bothEvents(turns);

    expect.soft(seen.first).toBe(1);
    expect.soft(seen.total()).toBe(1);
    expect.soft(storedRows()).toEqual([TYPED]);
    await advance(0);
    expect(seen.total()).toBe(1);
  });

  it('10: a full save with a letter removed: it is unchanged, with exactly one more entry and no copy', async () => {
    const { full } = await fullWithALetterRemoved();
    const seen = await bothEvents(turns);

    expect.soft(seen.first).toBe(1);
    expect.soft(seen.total()).toBe(1);
    expect.soft(stored().find((e) => e.id === 'F')).toEqual(full);
    expect.soft(copies()).toEqual([]);
    expect.soft(storedRows()).toEqual([EMPTIER, FULL]);
    await advance(0);
    expect(seen.total()).toBe(1);
  });

  it('11: an import never edited is written once, into one entry', async () => {
    await importedOnly();
    const seen = await bothEvents(turns);

    expect.soft(seen.first).toBe(1);
    expect.soft(seen.total()).toBe(1);
    expect.soft(storedRows()).toEqual([IMPORTED]);
    await advance(0);
    expect(seen.total()).toBe(1);
  });
});

describe('the page is still there after beforeunload (a navigation cancelled or failed)', () => {
  it('12: a letter typed afterwards is stored on pagehide, still in one entry', async () => {
    const page = await restoredAndEdited();
    unload();
    expect(storedRows()).toEqual([TYPED]);
    await advance(500);
    await typeAt(page, 0, 4, 'Z');
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S', 'Z']);
    expect(storedRows()).toEqual([TYPED]);
    leave();

    expect(storedRows()).toEqual([LATER]);
  });

  it('13: the entry it made for an import, then deleted in Open saved, is made again on pagehide', async () => {
    const page = await importedOnly();
    unload();
    expect(storedRows()).toEqual([IMPORTED]);
    await advance(500);
    await deleteSave(page.user, stored()[0].name);
    expect(stored()).toEqual([]);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    leave();

    expect(storedRows()).toEqual([IMPORTED]);
  });
});
