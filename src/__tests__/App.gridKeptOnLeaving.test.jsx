/**
 * novice-readiness spec 0.2.40 §3.4: when the page is left, a grid that holds something and that no
 * saved grid holds is saved, edited or not. Covered: what is stored and shown at the next start, the
 * top bar's label, and what is never saved or rewritten. Real App, save machine and storage.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const REPLACE_QUESTION = 'Replace the current grid? Unsaved changes are lost.';
const UNSAVED = 'unsaved changes';

/** size x size rows ('#' black, '.' empty), the given top rows padded with empty squares. */
const sheet = (size, ...top) => Array.from({ length: size }, (_, r) => (top[r] ?? '').padEnd(size, '.'));
const IMPORTED = sheet(15, 'CAT');
const TYPED = sheet(15, 'CATS');
const SECOND = sheet(15, 'DOG');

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
const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify(entries));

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
// Synchronous on purpose: a page being left may not live to run anything after its pagehide handlers.
const leave = () => { act(() => { window.dispatchEvent(new Event('pagehide')); }); };
const reopen = async (page) => {
  page.unmount();
  return start();
};

/** Paste `rows` into Import and press Import Grid; a Replace question, if any, is left open. */
const askImport = async (user, rows, extra = {}) => {
  await user.click(button(/^import$/i));
  await user.click(button(/paste json/i));
  fireEvent.change(screen.getByLabelText(/paste json data/i), {
    target: { value: JSON.stringify({ size: rows.length, grid: rows.map((row) => [...row]), ...extra }) },
  });
  await user.click(button(/validate json/i));
  await user.click(await screen.findByRole('button', { name: /import grid/i }));
};
const importGrid = async (user, rows, extra) => {
  await askImport(user, rows, extra);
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
const undo = async (page) => {
  await page.user.click(button('Undo'));
  await advance(0);
};

/** The document holds something: New grid asks before replacing it. The question is then cancelled. */
const expectContent = async (user) => {
  await user.click(button('15×15'));
  expect(screen.getAllByText(REPLACE_QUESTION)).toHaveLength(1);
  await user.click(button('Cancel'));
};

describe('the page is left and opened again', () => {
  it('1: import, no edit, reload at once: the imported grid is kept', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    leave();

    expect.soft(storedRows()).toEqual([IMPORTED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });

  it('2: import, no edit, 45 seconds, reload: the imported grid is kept', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    await advance(45000);
    leave();

    expect.soft(storedRows()).toEqual([IMPORTED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });

  it('3: import, Save grid, reload: that one save is kept as it was made', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    expect(storedRows()).toEqual([IMPORTED]);
    const made = raw();
    await advance(1000); // a rewrite from here on would carry another savedAt
    leave();

    expect.soft(raw()).toBe(made);
    const next = await reopen(page);
    expect.soft(letters(next.container)).toEqual(['C', 'A', 'T']);
    expect(raw()).toBe(made);
  });

  it('4: save, delete that save without an edit, leave: the grid is kept', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    await deleteSave(page.user, 'Mine');
    expect(stored()).toEqual([]);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    expect(label(page.container)).toBe(UNSAVED);
    leave();

    expect.soft(storedRows()).toEqual([IMPORTED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });

  it('5: save, type a letter, delete that save, leave: the grid is kept with the letter', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    await typeAt(page, 0, 3, 'S');
    await deleteSave(page.user, 'Mine');
    expect(stored()).toEqual([]);
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S']);
    leave();

    expect.soft(storedRows()).toEqual([TYPED]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T', 'S']);
  });
});

describe('an imported grid that no saved grid holds', () => {
  it('a: the top bar reads "unsaved changes" after an import', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    expect(label(page.container)).toBe(UNSAVED);
  });

  it('a: and after an import over a grid that was just saved', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    expect(label(page.container)).toMatch(/^saved locally/);
    await importGrid(page.user, SECOND);
    expect(letters(page.container)).toEqual(['D', 'O', 'G']);
    expect(label(page.container)).toBe(UNSAVED);
  });

  it('b: nobody edits it: not saved by itself, and replacing it asks the one question', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const page = await start();
    await importGrid(page.user, IMPORTED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    await advance(90000);
    expect(stored()).toEqual([]);

    await askImport(page.user, SECOND);
    expect(screen.getAllByText(REPLACE_QUESTION)).toHaveLength(1);
    await page.user.click(button('Replace'));
    await advance(500);
    expect(screen.queryByText(REPLACE_QUESTION)).toBeNull();
    expect(letters(page.container)).toEqual(['D', 'O', 'G']);

    await page.user.click(button('15×15'));
    expect(screen.getAllByText(REPLACE_QUESTION)).toHaveLength(1);
    await page.user.click(button('Replace'));
    expect(screen.queryByText(REPLACE_QUESTION)).toBeNull();
    expect(letters(page.container)).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('e: imported while a full save exists: the full save is unchanged, the import stored beside it', async () => {
    const full = entry('F', 'Full', Array(15).fill('A'.repeat(15)));
    seed(full);
    const page = await start();
    expect(letters(page.container)).toHaveLength(225);
    await importGrid(page.user, IMPORTED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    leave();

    expect.soft(stored().find((e) => e.id === 'F')).toEqual(full);
    expect(storedRows()).toEqual([IMPORTED, rowsOf(full.grid)]);
  });

  it('g: a letter typed then undone: still unsaved, not saved by itself, saved on leaving', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await typeAt(page, 0, 3, 'S');
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S']);
    await advance(5000);
    await undo(page);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);

    expect.soft(label(page.container)).toBe(UNSAVED);
    await advance(60000);
    expect.soft(stored()).toEqual([]);
    leave();
    expect(storedRows()).toEqual([IMPORTED]);
  });

  it('h: the same after its save was deleted: still unsaved, saved on leaving', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await saveGrid(page.user, 'Mine');
    await deleteSave(page.user, 'Mine');
    await typeAt(page, 0, 3, 'S');
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'S']);
    await advance(5000);
    await undo(page);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);

    expect.soft(label(page.container)).toBe(UNSAVED);
    await advance(60000);
    expect.soft(stored()).toEqual([]);
    leave();
    expect(storedRows()).toEqual([IMPORTED]);
  });

  it('k: black squares alone are saved on leaving', async () => {
    const blacks = sheet(13, '....#', '', '', '', '', '', '', '', '', '', '', '', '........#');
    const page = await start();
    await importGrid(page.user, blacks);
    expect(cells(page.container)).toHaveLength(169);
    expect(letters(page.container)).toEqual([]);
    await expectContent(page.user);
    leave();

    expect(storedRows()).toEqual([blacks]);
  });

  it('k: a theme set alone is saved on leaving', async () => {
    const theme = { entries: [{ text: 'Tina Fey' }] };
    const page = await start();
    await importGrid(page.user, sheet(13), { theme });
    expect(cells(page.container)).toHaveLength(169);
    expect(letters(page.container)).toEqual([]);
    await expectContent(page.user);
    leave();

    expect(stored().map((e) => e.theme?.entries)).toEqual([theme.entries]);
  });

  it('l: left during an Autofill run: saved as it was at Start, without the merged letters', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await page.user.click(button(/^autofill$/i));
    await page.user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(fill).toBeTruthy());
    const merged = sheet(15, 'CAT', 'DOG').map((row) => [...row]);
    act(() => fill.onEvent({ status: 'running', progress: 10, data: { grid: merged } }));
    expect(letters(page.container)).toEqual(['C', 'A', 'T', 'D', 'O', 'G']);
    leave();

    expect(storedRows()).toEqual([IMPORTED]);
  });

  it('l: a new blank grid left during a run stores nothing: at Start it held nothing', async () => {
    const page = await start();
    expect(letters(page.container)).toEqual([]);
    await page.user.click(button(/^autofill$/i));
    await page.user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(fill).toBeTruthy());
    const merged = sheet(15, 'CAT').map((row) => [...row]);
    act(() => fill.onEvent({ status: 'running', progress: 10, data: { grid: merged } }));
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    leave();
    await advance(0);

    expect(stored()).toEqual([]);
  });
});

describe('what leaving the page does not save or rewrite', () => {
  it('c: a new blank grid left at once stores nothing', async () => {
    const page = await start();
    await page.user.click(button('11×11'));
    expect(cells(page.container)).toHaveLength(121);
    expect(letters(page.container)).toEqual([]);
    leave();
    await advance(0);

    expect(stored()).toEqual([]);
  });

  it('c: an imported file with nothing in it is not "unsaved" and stores nothing', async () => {
    const page = await start();
    await importGrid(page.user, sheet(5));
    expect(cells(page.container)).toHaveLength(25);
    expect(letters(page.container)).toEqual([]);
    expect(label(page.container)).not.toBe(UNSAVED);
    leave();
    await advance(0);

    expect(stored()).toEqual([]);
  });

  it('d: a saved grid restored at the start and left untouched', async () => {
    seed(entry('G', 'Gee', IMPORTED));
    const before = raw();
    const page = await start();
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    expect(stored()).toHaveLength(1);
    await advance(5000);
    leave();
    await advance(0);

    expect(raw()).toBe(before);
  });

  it('d: an older saved grid opened only to look is not rewritten', async () => {
    seed(entry('N', 'Newer', IMPORTED), entry('O', 'Older', SECOND));
    const before = raw();
    const page = await start();
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    await openSave(page.user, 'Older');
    expect(letters(page.container)).toEqual(['D', 'O', 'G']);
    expect(stored()).toHaveLength(2);
    await advance(5000);
    leave();
    await advance(0);

    expect.soft(raw()).toBe(before);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });

  it('e: a full save with a letter erased: unchanged, and the emptier grid stored as a second one', async () => {
    const rows = Array(15).fill('A'.repeat(15));
    const full = entry('F', 'Full', rows);
    seed(full);
    const page = await start();
    expect(letters(page.container)).toHaveLength(225);
    await typeAt(page, 1, 1, 'Backspace');
    expect(letters(page.container)).toHaveLength(224);
    leave();
    await advance(0);

    expect.soft(stored().find((e) => e.id === 'F')).toEqual(full);
    const emptier = rows.map((row, r) => (r === 1 ? `A.${row.slice(2)}` : row));
    expect(storedRows()).toEqual([emptier, rows]);
  });

  it('f: import then a typed letter: saved by itself at 30 s, and leaving adds no second save', async () => {
    const page = await start();
    await importGrid(page.user, IMPORTED);
    await typeAt(page, 0, 3, 'S');
    await advance(30000);
    expect(storedRows()).toEqual([TYPED]);
    const made = raw();
    await advance(1000);
    leave();
    await advance(0);

    expect(raw()).toBe(made);
  });

  it('i: the open save deleted, another opened, then left: the deleted one does not come back', async () => {
    seed(entry('G', 'Gee', IMPORTED), entry('H', 'Aitch', SECOND));
    const page = await start();
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    await deleteSave(page.user, 'Gee');
    expect(label(page.container)).toBe(UNSAVED);
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    await openSave(page.user, 'Aitch');
    expect(letters(page.container)).toEqual(['D', 'O', 'G']);
    expect(stored().map((e) => e.id)).toEqual(['H']);
    const before = raw();
    await advance(5000);
    leave();
    await advance(0);

    expect(raw()).toBe(before);
  });
});

describe('the save of the grid open here is deleted in another tab', () => {
  it('j: leaving saves the grid', async () => {
    const other = entry('H', 'Aitch', SECOND);
    seed(entry('G', 'Gee', IMPORTED), other);
    const page = await start();
    expect(letters(page.container)).toEqual(['C', 'A', 'T']);
    seed(other);
    leave();

    expect.soft(storedRows()).toEqual([IMPORTED, SECOND]);
    const next = await reopen(page);
    expect(letters(next.container)).toEqual(['C', 'A', 'T']);
  });
});
