/**
 * "From file" reads the app's own files, and "Remove all" (milestone-1 spec, Decisions 35 and 36;
 * docs/superpowers/plans/2026-12-27-theme-from-file.md), with the real App, Theme panel, Grid panel,
 * Import panel, Undo control and storage over the setup file's localStorage mock. Only the network is
 * mocked (msw).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import {
  deferred,
  routeReport,
  routePlacements,
  routeImport,
  importAnswer,
  holdFileReads,
} from './themeWorkbench';
import { cells, letters, focusEl, entryOf, saveGrid, undoBtn, DIRTY } from './appClues';
import { importFile, fileOf } from './appCluesImport';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

let store;
const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');
const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify([...stored(), ...entries]));
const savedEntry = (id) => stored().find((e) => e.id === id);

beforeEach(() => {
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  global.localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive' }],
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  [toast, toast.success, toast.error, toast.loading].forEach((fn) => fn.mockClear());
  routeReport();
  routePlacements();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- driving the app ----------

const SLOW = { timeout: 4000 };
const settle = (ms = 150) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

/** Boot on an empty store: the blank 15x15 the app starts with. */
const boot = async () => {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  return { user, ...view };
};
/** Boot over a seeded store: the newest entry is restored, with its banner. */
const bootRestored = async (name) => {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await screen.findByText(new RegExp(`^Restored "${name}"`));
  return { user, ...view };
};

const themePanel = () => document.querySelector('.theme-words-panel');
const openTheme = async (user) => {
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await waitFor(() => expect(themePanel()).not.toBeNull());
};
const closeTheme = async (user) => {
  await user.click(themePanel().querySelector('.close-btn'));
  expect(themePanel()).toBeNull();
};
const texts = (selector) =>
  Array.from(document.querySelectorAll(`.theme-words-panel ${selector} .theme-entry-text`)).map(
    (el) => el.textContent
  );
const inSet = () => texts('.theme-set');
const aside = () => texts('.theme-aside');
const titleBox = () => screen.getByRole('textbox', { name: 'Title' });
const themeMarks = (container) => container.querySelectorAll('path[fill="var(--accent)"]').length;

const chooseFile = (user, content, name = 'blorp.txt') =>
  user.upload(themePanel().querySelector('input[type="file"]'), new File([content], name));

const toastTexts = () => [
  ...Array.from(document.querySelectorAll('.xw-toast-msg')).map((el) => el.textContent),
  ...[toast, toast.success, toast.error, toast.loading].flatMap((fn) =>
    fn.mock.calls.map((call) => String(call[0]))
  ),
];
const addedToasts = () => toastTexts().filter((t) => /^Added \d+ entr(y|ies)$/.test(t));
const notLoadedToasts = () => toastTexts().filter((t) => /not loaded/i.test(t) && /grid changed/i.test(t));

const putBack = () => screen.queryByRole('button', { name: 'Put them back' });
const removedLine = () => screen.queryByText(/^Removed \d+ entr(y|ies)$/);
const removeAll = async (user) => {
  await user.click(screen.getByRole('button', { name: 'Remove all' }));
  await user.click(screen.getByRole('button', { name: 'Remove all entries' }));
};

const ENTRIES = [
  { text: 'TINAFEY', centre: true },
  { text: 'AMYPOEHLER', aside: true },
  { text: 'LIZLEMON', revealer: true, must: true },
];
const SET = { title: 'Mine', entries: ENTRIES };
const seedCurrent = (over = {}, edits = { '1,1': { letter: 'F' } }) =>
  seed(entryOf('C', 'Current', 15, edits, { theme: SET, ...over }));

/**
 * A saved set, restored, its panel open, and every entry removed. `older` are further saved entries:
 * the store lists the newest first, and that one is restored.
 */
const bootRemoved = async (over, edits, older = []) => {
  seedCurrent(over, edits);
  older.forEach((entry) => seed(entry));
  const view = await bootRestored('Current');
  await openTheme(view.user);
  await removeAll(view.user);
  expect(removedLine()).not.toBeNull();
  return view;
};

// ---------- From file: a JSON file ----------

describe('a JSON file under From file', () => {
  const CLUES = { '0,0,across': { text: 'My clue', answer: '?'.repeat(15) } };
  const theirs = () => {
    const grid = Array.from({ length: 5 }, () => Array(5).fill('.'));
    grid[0][0] = 'Q';
    grid[0][1] = 'U';
    grid[2][2] = '#';
    return importAnswer({
      size: 5,
      grid,
      clues: { '0,0,across': { text: 'Their clue', answer: 'QU???' } },
      theme: { title: 'Theirs', entries: [{ text: 'Fenza' }, { text: 'Blorp', aside: true }] },
      theme_cells: [[0, 0], [0, 1]],
    });
  };

  it('adds the entries and leaves the grid, the clues, the title and the theme marks alone, with no question', async () => {
    const imports = routeImport(theirs);
    seedCurrent({ clues: CLUES, theme: { title: 'Mine', entries: [{ text: 'TINAFEY' }] } });
    const { user, container } = await bootRestored('Current');
    await openTheme(user);
    await chooseFile(user, '{"size": 5}', 'theirs.json');
    await waitFor(() => expect(addedToasts()).toEqual(['Added 2 entries']), SLOW);
    expect(imports.map((c) => c.body)).toEqual([{ text: '{"size": 5}' }]);
    await settle();
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    expect(inSet()).toEqual(['TINAFEY', 'Fenza']);
    expect(aside()).toEqual(['Blorp']);
    expect(titleBox()).toHaveValue('Mine');
    expect(cells(container)).toHaveLength(225);
    expect(letters(container)).toEqual(['F']);
    expect(themeMarks(container)).toBe(0);
    await saveGrid(user);
    await waitFor(() => expect(savedEntry('C').theme.entries).toHaveLength(3), SLOW);
    expect(savedEntry('C').clues).toStrictEqual(CLUES);
    expect(savedEntry('C').theme.title).toBe('Mine');
    expect(savedEntry('C').size).toBe(15);
  });

  it('gives a set with no title none from the file', async () => {
    routeImport(theirs);
    const { user } = await boot();
    await openTheme(user);
    await chooseFile(user, '{"size": 5}', 'theirs.json');
    await waitFor(() => expect(inSet()).toEqual(['Fenza']), SLOW);
    expect(titleBox()).toHaveValue('');
  });

  it('adds nothing and says so when the document is replaced while the check runs', async () => {
    const gate = deferred();
    const imports = routeImport(async () => {
      await gate.promise;
      return theirs();
    });
    seed(entryOf('R', 'Banner entry', 15, { '1,1': { letter: 'F' } }));
    const { user, container } = await bootRestored('Banner entry');
    await openTheme(user);
    await chooseFile(user, '{"size": 5}', 'theirs.json');
    await waitFor(() => expect(imports).toHaveLength(1), SLOW); // the check is out
    await user.click(screen.getByRole('button', { name: 'New grid…' }));
    await user.click(screen.getByRole('button', { name: '15×15' }));
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    expect(letters(container)).toEqual([]);

    await act(async () => gate.resolve());
    await waitFor(() => expect(notLoadedToasts()).toHaveLength(1), SLOW);
    await settle();
    expect(addedToasts()).toEqual([]);
    expect(inSet()).toEqual([]);
    expect(aside()).toEqual([]);
    expect(screen.queryByText(DIRTY)).toBeNull();
  });

  it('adds nothing and says so when the document is replaced while the file is read', async () => {
    routeImport(theirs);
    seed(entryOf('R', 'Banner entry', 15, { '1,1': { letter: 'F' } }));
    const { user } = await bootRestored('Banner entry');
    await openTheme(user);
    const reads = holdFileReads();
    await chooseFile(user, '{"size": 5}', 'theirs.json');
    await waitFor(() => expect(reads.readers).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'New grid…' }));
    await user.click(screen.getByRole('button', { name: '15×15' }));
    await user.click(screen.getByRole('button', { name: 'Replace' }));

    await reads.finish(0, '{"size": 5}');
    await waitFor(() => expect(notLoadedToasts()).toHaveLength(1), SLOW);
    await settle();
    expect(addedToasts()).toEqual([]);
    expect(inSet()).toEqual([]);
    expect(screen.queryByText(DIRTY)).toBeNull();
  });

  it('adds the entries when the panel is closed while the check runs, on the same document', async () => {
    const gate = deferred();
    const imports = routeImport(async () => {
      await gate.promise;
      return theirs();
    });
    const { user } = await boot();
    await openTheme(user);
    await chooseFile(user, '{"size": 5}', 'theirs.json');
    await waitFor(() => expect(imports).toHaveLength(1), SLOW);
    await closeTheme(user);
    await act(async () => gate.resolve());
    await settle(300);
    await openTheme(user);
    await waitFor(() => expect(inSet()).toEqual(['Fenza']), SLOW);
    expect(notLoadedToasts()).toEqual([]);
  });
});

// ---------- Remove all and Put them back ----------

describe('Remove all and Put them back in the app', () => {
  it('keeps the offer through closing and opening the Theme tool and a change of the title', async () => {
    const { user } = await bootRemoved();
    expect(screen.getByText('Removed 3 entries')).toBeInTheDocument();
    await closeTheme(user);
    await openTheme(user);
    expect(screen.getByText('Removed 3 entries')).toBeInTheDocument();
    fireEvent.change(titleBox(), { target: { value: 'Renamed' } });
    expect(putBack()).not.toBeNull();
    await closeTheme(user);
    await openTheme(user);
    await user.click(screen.getByRole('button', { name: 'Put them back' }));
    expect(inSet()).toEqual(['TINAFEY', 'LIZLEMON']);
    expect(aside()).toEqual(['AMYPOEHLER']);
    expect(titleBox()).toHaveValue('Renamed');
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
    await closeTheme(user);
    await openTheme(user);
    expect(putBack()).toBeNull(); // used
  });

  it('brings back the marks and the set\'s other keys, and no title that was cleared meanwhile', async () => {
    const { user } = await bootRemoved({ theme: { ...SET, note: 'keep me' } });
    fireEvent.change(titleBox(), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Put them back' }));
    await saveGrid(user);
    await waitFor(() => expect(savedEntry('C').theme?.entries).toHaveLength(3), SLOW);
    expect(savedEntry('C').theme).toEqual({ entries: ENTRIES, note: 'keep me' });
  });

  it('is a change of the document: the removal is unsaved, and saves as no entry', async () => {
    const { user } = await bootRemoved();
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await saveGrid(user);
    await waitFor(() => expect(savedEntry('C').theme?.entries).toEqual([]), SLOW);
    expect(savedEntry('C').theme.title).toBe('Mine');
  });

  it('puts nothing in the undo history', async () => {
    seed(entryOf('C', 'Current', 15, {}, { theme: SET }));
    const { user } = await bootRestored('Current');
    await openTheme(user);
    expect(undoBtn()).toBeDisabled();
    await removeAll(user);
    expect(removedLine()).not.toBeNull();
    expect(undoBtn()).toBeDisabled();
  });

  it('Undo takes back the letter typed before, and not the removal', async () => {
    seed(entryOf('C', 'Current', 15, {}, { theme: SET }));
    const { user, container } = await bootRestored('Current');
    await user.click(cells(container)[0]);
    fireEvent.keyDown(focusEl(container), { key: 'A' });
    expect(letters(container)).toEqual(['A']);
    await openTheme(user);
    await removeAll(user);
    await user.click(undoBtn());
    expect(letters(container)).toEqual([]);
    expect(inSet()).toEqual([]);
    expect(aside()).toEqual([]);
    expect(putBack()).not.toBeNull();
  });

  const addTyped = async (user) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Add entries' }), { target: { value: 'Fenza' } });
    await user.click(screen.getByRole('button', { name: 'Add' }));
  };

  it.each([
    ['typed in the Add box', addTyped, 'Fenza'],
    ['read from a text file', (user) => chooseFile(user, 'Fenza'), 'Fenza'],
    [
      'read from a JSON file',
      async (user) => {
        routeImport(() => importAnswer({ theme: { entries: [{ text: 'Fenza' }] } }));
        await chooseFile(user, '{"size": 3}', 'theirs.json');
      },
      'Fenza',
    ],
    [
      'marked as a theme word on the grid',
      async (_user, container) => {
        fireEvent.click(cells(container)[0]);
        for (const key of 'ABCDEFGHIJKLMNO') fireEvent.keyDown(focusEl(container), { key });
        fireEvent.click(cells(container)[1]);
        fireEvent.keyDown(focusEl(container), { key: 'l', ctrlKey: true });
      },
      'ABCDEFGHIJKLMNO',
    ],
  ])('ends the offer when an entry is added, %s, and it does not come back', async (_label, add, text) => {
    const { user, container } = await bootRemoved({}, {});
    await add(user, container);
    await waitFor(() => expect(inSet()).toEqual([text]), SLOW);
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
    await user.click(within(themePanel()).getByRole('button', { name: 'Remove' }));
    expect(inSet()).toEqual([]);
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
  });

  it('keeps the offer after a file that adds nothing', async () => {
    const { user } = await bootRemoved();
    await chooseFile(user, '# nothing here\n');
    await waitFor(() => expect(toastTexts()).toContain('No entries in the file'), SLOW);
    routeImport(() => importAnswer());
    await chooseFile(user, '{"size": 3}', 'theirs.json');
    await waitFor(() => expect(toastTexts()).toContain('No theme entries in the file'), SLOW);
    expect(screen.getByText('Removed 3 entries')).toBeInTheDocument();
    expect(putBack()).not.toBeNull();
  });

  const replaceIfAsked = async (user) => {
    const replace = screen.queryByRole('button', { name: 'Replace' });
    if (replace) await user.click(replace);
  };

  it.each([
    [
      'New grid',
      async (user) => {
        await user.click(screen.getByRole('button', { name: '15×15' }));
        await replaceIfAsked(user);
      },
    ],
    [
      'Open saved',
      async (user) => {
        await user.click(screen.getByRole('button', { name: 'Open saved' }));
        const row = (await screen.findByText('Other')).closest('li');
        await user.click(within(row).getByRole('button', { name: 'Open' }));
        await replaceIfAsked(user);
      },
    ],
    [
      'Import',
      async (user) => {
        await importFile(user, fileOf(5));
        await replaceIfAsked(user);
      },
    ],
  ])('ends the offer when another document opens: %s', async (_label, open) => {
    const other = entryOf('O', 'Other', 15, {}, { savedAt: '2026-01-01T00:00:00.000Z' });
    const { user, container } = await bootRemoved({}, undefined, [other]);
    await closeTheme(user);
    await open(user);
    await waitFor(() => expect(letters(container)).toEqual([]), SLOW); // the other document is up
    await openTheme(user);
    await settle(50);
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
    expect(inSet()).toEqual([]);
  });
});
