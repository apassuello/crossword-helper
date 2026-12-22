/**
 * Milestone 1, Task 3 (milestone-1 spec, section 3, Decisions 6 and 7 and the three owner rulings:
 * a new grid has no theme set; undo and redo leave the set alone), with Task 10's workbench
 * (section 6): the theme set is part of the saved document. Real App, rail, Grid panel, Theme panel,
 * save machine, Undo control, Import and Export panels, and the real storage over the setup file's
 * localStorage mock. Only the network is mocked (msw); the theme panel is driven through its own
 * controls: a file chosen in it adds its lines to the set (Decision 31), "Find placements" asks for
 * suggestions.
 *
 * "The set" is what the Theme panel shows (its rows in the set and its placement suggestions).
 * "Unsaved?" is what the top bar shows (`unsaved changes`). A saved entry is read from the
 * localStorage mock.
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
import { routeReport, routePlacements, askedWords, suggestionsFor, holdFileReads, textsOf } from './themeWorkbench';
import { cells, letters, focusEl, entryOf, saveGrid, undoBtn, redoBtn, DIRTY } from './appClues';
import { importFile } from './appCluesImport';
import { captureDownloads, readBlob, deferred } from './importExportHelpers';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

const THEME = { entries: [{ text: 'TINAFEY' }, { text: 'AMYPOEHLER' }] };
const LIZ = { entries: [{ text: 'LIZLEMON' }] };
const BOTH = ['TINAFEY', 'AMYPOEHLER'];

let store;
const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');
const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify([...stored(), ...entries]));
const savedEntry = (id) => stored().find((e) => e.id === id);

// What the msw theme routes were asked, in order: every report request and every placement request,
// and `routeLog`, the order they arrived in.
let reports;
let placements;
let routeLog;
// The words every placement request asked about.
const suggestCalls = () => placements.map((c) => askedWords(c.body));
// While set, a placement request for a list holding LIZLEMON waits for it.
let holdLiz;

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
  holdLiz = null;
  routeLog = [];
  [toast, toast.success, toast.error, toast.loading].forEach((fn) => fn.mockClear());
  // The report: every entry an orphan (reportFor's default), so the placeable list is the entries'
  // grid forms, in order. One suggestion per word, so what the panel shows says which list it was
  // asked about.
  reports = routeReport(undefined, routeLog);
  placements = routePlacements(async (body) => {
    if (holdLiz && askedWords(body).includes('LIZLEMON')) await holdLiz.promise;
    return { suggestions: suggestionsFor(askedWords(body)) };
  }, routeLog);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- driving the app ----------

const renderApp = () => render(<App />, { wrapper: ToastProvider });
const settle = (ms = 100) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const pagehide = () =>
  act(async () => {
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

/** Boot on an empty store: the blank 15x15 the app starts with. */
const boot = async () => {
  const user = userEvent.setup();
  const view = renderApp();
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  return { user, ...view };
};
/** Boot over a seeded store: the newest entry is restored, with its banner. */
const bootRestored = async (name) => {
  const user = userEvent.setup();
  const view = renderApp();
  await screen.findByText(new RegExp(`^Restored "${name}"`));
  return { user, ...view };
};

const themePanel = () => document.querySelector('.theme-words-panel');
const openThemePanel = async (user) => {
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await waitFor(() => expect(themePanel()).not.toBeNull());
};
const closeThemePanel = (user) => user.click(themePanel().querySelector('.close-btn'));

// The set the panel shows: the texts of its rows in the set, in order; and the words it shows
// placement suggestions for.
const shownSet = () =>
  Array.from(document.querySelectorAll('.theme-words-panel .theme-set .theme-entry-text')).map((el) =>
    el.textContent.trim()
  );
const shownSuggestions = () =>
  Array.from(document.querySelectorAll('.theme-words-panel .word-suggestions h4')).map((el) =>
    el.firstChild.textContent.trim()
  );

const SLOW = { timeout: 4000 }; // a report is debounced 400 ms, and a fetch follows it

/**
 * Add a list through the panel's own flow: choose a file in it (Decision 31: its lines are added to
 * the set); waits for the set to read `expected`.
 */
const addList = async (user, words, expected = words) => {
  await chooseList(user, words);
  await waitFor(() => expect(shownSet()).toEqual(expected), SLOW);
};

/**
 * Ask for placements: after any change of the entries the suggestions come only from "Find
 * placements" (Decision 26, ruling D), once a report for the entries has answered. Waits for the
 * suggestions of `expected`, the placeable list.
 */
const findPlacements = async (user, expected) => {
  const find = () => screen.getByRole('button', { name: 'Find placements' });
  await waitFor(() => expect(find()).toBeEnabled(), SLOW);
  await user.click(find());
  await waitFor(() => expect(shownSuggestions()).toEqual(expected), SLOW);
};

/** Add a list and ask for its placements; for a document that held no entry before. */
const loadList = async (user, words) => {
  await addList(user, words);
  await findPlacements(user, words);
};

/** Choose a file in the panel without waiting for anything. */
const chooseList = (user, words) =>
  user.upload(
    themePanel().querySelector('input[type="file"]'),
    new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })
  );
/** Every toast so far: the bench toasts on screen, and every call to the (mocked) react-hot-toast. */
const toastTexts = () => [
  ...Array.from(document.querySelectorAll('.xw-toast-msg')).map((el) => el.textContent),
  ...[toast, toast.success, toast.error, toast.loading].flatMap((fn) =>
    fn.mock.calls.map((call) => String(call[0]))
  ),
];
const notLoadedToasts = () =>
  toastTexts().filter((t) => /not loaded/i.test(t) && /grid changed/i.test(t));
const addedToasts = () => toastTexts().filter((t) => /^Added \d+ entr(y|ies)$/.test(t));

const typeLetter = async (user, container, key = 'A') => {
  await user.click(cells(container)[0]);
  fireEvent.keyDown(focusEl(container), { key });
};
const expectUnsaved = async (yes) => {
  if (yes) await waitFor(() => expect(screen.getByText(DIRTY)).toBeInTheDocument());
  else {
    await settle(50);
    expect(screen.queryByText(DIRTY)).toBeNull();
  }
};
/**
 * The replacement confirm ("Replace the current grid? Unsaved changes are lost."). `asked` says
 * whether the document being replaced has content, so whether the confirm must appear: it is
 * asserted either way. When it appears the test takes Replace, the option that discards.
 */
const answerConfirm = async (user, asked) => {
  const replace = screen.queryByRole('button', { name: 'Replace' });
  if (asked) {
    expect(replace).not.toBeNull();
    await user.click(replace);
  } else {
    expect(replace).toBeNull();
  }
};
const startNewGrid = async (user, asked) => {
  await user.click(screen.getByRole('button', { name: '15×15' }));
  await answerConfirm(user, asked);
};
const openSaved = async (user, name, asked) => {
  await user.click(screen.getByRole('button', { name: 'Open saved' }));
  const row = (await screen.findByText(name)).closest('li');
  await user.click(within(row).getByRole('button', { name: 'Open' }));
  await answerConfirm(user, asked);
};
const importText = (size, extra, cellsAt = { '0,0': 'C' }) =>
  JSON.stringify({
    size,
    grid: Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => cellsAt[`${r},${c}`] ?? '.')
    ),
    ...extra,
  });
const runImport = async (user, text, asked) => {
  await importFile(user, text);
  await answerConfirm(user, asked);
};

// ---------- Normative cases: adoption by the value of `theme` ----------

const ADOPTION = [
  ['key absent', undefined, []],
  ['THEME', THEME, BOTH],
  ['null', null, []],
  ['[]', [], []],
  ['{}', {}, []],
  ['{"entries": "x"}', { entries: 'x' }, []],
  ['{"entries": []}', { entries: [] }, []],
  ['{"entries": [{"text": 3}]}', { entries: [{ text: 3 }] }, []],
  // Decision 7: "each hold a string text" - one bad object makes the whole value no set.
  ['{"entries": [{"text": "TINAFEY"}, {"text": 3}]}', { entries: [{ text: 'TINAFEY' }, { text: 3 }] }, []],
];

describe('a saved entry is adopted whatever its `theme` holds (Decision 7; adoption table)', () => {
  it.each(ADOPTION)('theme %s: the entry opens, and the set is as the table says', async (_n, theme, expected) => {
    seed(
      entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, theme === undefined ? {} : { theme })
    );
    const { user, container } = await bootRestored('Entry');
    expect(letters(container)).toEqual(['F']); // adopted: yes
    await openThemePanel(user);
    if (expected.length) {
      await waitFor(() => expect(shownSet()).toEqual(expected), SLOW);
      await waitFor(() => expect(shownSuggestions()).toEqual(expected), SLOW);
    } else {
      await settle(600); // past the debounce: a set with no entry asks nothing
      expect(shownSet()).toEqual([]);
      expect(shownSuggestions()).toEqual([]);
      expect(suggestCalls()).toEqual([]); // a malformed value is not asked about, as no set
      expect(reports).toHaveLength(0);
    }
  });
});

describe('an imported document replaces the set with the file\'s, or with none (Decision 6; adoption table)', () => {
  it.each(ADOPTION)('theme %s: the grid opens, and the set is as the table says', async (_n, theme, expected) => {
    const { user, container } = await boot();
    await runImport(user, importText(11, theme === undefined ? {} : { theme }), false);
    await waitFor(() => expect(cells(container)).toHaveLength(121), { timeout: 3000 });
    expect(letters(container)).toEqual(['C']); // adopted: yes
    await openThemePanel(user);
    if (expected.length) {
      await waitFor(() => expect(shownSet()).toEqual(expected), SLOW);
      await waitFor(() => expect(shownSuggestions()).toEqual(expected), SLOW);
    } else {
      await settle(600);
      expect(shownSet()).toEqual([]);
      expect(shownSuggestions()).toEqual([]);
      expect(suggestCalls()).toEqual([]);
      expect(reports).toHaveLength(0);
    }
  });

  it.each([
    ['another set', { theme: LIZ }, ['LIZLEMON']],
    ['no set', {}, []],
  ])('over a document with a set, a file holding %s shows that when the panel is opened again', async (_n, extra, expected) => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    // the document's only content is the set: the confirm is asked
    await runImport(user, importText(11, extra), true); // the rail's Import closes the panel
    await waitFor(() => expect(cells(container)).toHaveLength(121), { timeout: 3000 });
    expect(themePanel()).toBeNull();
    await openThemePanel(user);
    if (expected.length) {
      await waitFor(() => expect(shownSet()).toEqual(expected), SLOW);
      await waitFor(() => expect(shownSuggestions()).toEqual(expected), SLOW);
    } else {
      await settle();
      expect(shownSet()).toEqual([]);
      expect(shownSuggestions()).toEqual([]);
    }
  });
});

// ---------- Normative cases: the two sequences ----------

describe('in sequence, from a saved, unchanged document (first table)', () => {
  it('walks load, save, type and undo, a second load and undo, and a new grid', async () => {
    seed(entryOf('base', 'Base entry', 15, {}));
    const { user, container } = await bootRestored('Base entry');
    await openThemePanel(user);
    expect(shownSet()).toEqual([]);
    await expectUnsaved(false);

    // row 1: load a list holding TINAFEY and AMYPOEHLER -> unsaved: yes; set: TINAFEY, AMYPOEHLER
    await addList(user, BOTH);
    await expectUnsaved(true);
    expect(shownSet()).toEqual(BOTH);

    // row 2: save -> unsaved: no; the saved entry's `theme` equals THEME
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    await expectUnsaved(false);
    expect(savedEntry('base')).toHaveProperty('theme');
    expect(savedEntry('base').theme).toStrictEqual(THEME);

    // row 3: type a letter, then undo -> unsaved: no; set: TINAFEY, AMYPOEHLER
    await typeLetter(user, container);
    expect(letters(container)).toEqual(['A']);
    await user.click(undoBtn());
    expect(letters(container)).toEqual([]);
    await screen.findByText(/^saved locally/);
    await expectUnsaved(false);
    expect(shownSet()).toEqual(BOTH);

    // row 4: load a second list holding LIZLEMON, then undo -> unsaved: yes; set: TINAFEY,
    // AMYPOEHLER, LIZLEMON (Decision 31: a file adds to the set)
    await addList(user, ['LIZLEMON'], [...BOTH, 'LIZLEMON']);
    await expectUnsaved(true);
    // The load is not an undo step (owner ruling: "undo covers grid and clues only", Decision 24):
    // the history has nothing to undo, so this press changes nothing and the document stays unsaved
    // with the accumulated set.
    expect(undoBtn()).toBeDisabled();
    await user.click(undoBtn());
    await expectUnsaved(true);
    expect(shownSet()).toEqual([...BOTH, 'LIZLEMON']);

    // row 5: start a new grid -> unsaved: no; set: none. The document is unsaved and its only
    // content is the set (the letter was undone): the confirm is asked; Replace discards.
    await startNewGrid(user, true);
    await expectUnsaved(false);
    expect(shownSet()).toEqual([]);
    expect(shownSuggestions()).toEqual([]);
  });
});

describe('in sequence, from a new grid (second table)', () => {
  it('walks load, save, type + load + undo, redo, open an entry without a set + load, and save', async () => {
    const { user, container } = await boot();
    await startNewGrid(user, false); // a blank grid, no clues, no set: no confirm
    await openThemePanel(user);

    // row 1: load a list holding TINAFEY and AMYPOEHLER -> unsaved: yes; set: TINAFEY, AMYPOEHLER
    await addList(user, BOTH);
    await expectUnsaved(true);
    expect(shownSet()).toEqual(BOTH);

    // row 2: save -> unsaved: no; the saved entry's `theme` equals THEME (a first, theme-only save)
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    await expectUnsaved(false);
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toHaveProperty('theme');
    expect(stored()[0].theme).toStrictEqual(THEME);

    // row 3: type a letter, load a list holding LIZLEMON, then undo
    //        -> unsaved: yes; set: TINAFEY, AMYPOEHLER, LIZLEMON (the file added); the letter is gone
    await typeLetter(user, container);
    await addList(user, ['LIZLEMON'], [...BOTH, 'LIZLEMON']);
    await user.click(undoBtn());
    expect(letters(container)).toEqual([]);
    await expectUnsaved(true);
    expect(shownSet()).toEqual([...BOTH, 'LIZLEMON']);

    // row 4: redo -> unsaved: yes; set: TINAFEY, AMYPOEHLER, LIZLEMON; the letter is back
    await user.click(redoBtn());
    expect(letters(container)).toEqual(['A']);
    await expectUnsaved(true);
    expect(shownSet()).toEqual([...BOTH, 'LIZLEMON']);

    // row 5: open a saved entry that has no theme set, then load a list holding LIZLEMON
    //        -> unsaved: yes; set: LIZLEMON. (The document is unsaved when it is replaced; the
    //        test takes the Replace option, which discards, if a confirm is asked.)
    seed(entryOf('plain', 'Plain entry', 15, { '2,2': { letter: 'Z' } }));
    await openSaved(user, 'Plain entry', true); // letter and set: asked; Replace discards
    await waitFor(() => expect(letters(container)).toEqual(['Z']));
    await settle(50);
    expect(shownSet()).toEqual([]);
    await addList(user, ['LIZLEMON']);
    await expectUnsaved(true);
    expect(shownSet()).toEqual(['LIZLEMON']);

    // row 6: save -> unsaved: no; the saved entry's `theme` equals {"entries": [{"text": "LIZLEMON"}]}
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    await expectUnsaved(false);
    expect(savedEntry('plain')).toHaveProperty('theme');
    expect(savedEntry('plain').theme).toStrictEqual({ entries: [{ text: 'LIZLEMON' }] });
  });
});

// ---------- Behavioral criteria not carried by the tables ----------

describe('a file chosen in the theme panel adds its lines to the set', () => {
  it('a file of blank lines only: nothing is added, the set is as saved, the document stays saved', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toHaveProperty('theme');
    expect(stored()[0].theme).toStrictEqual(THEME);

    const input = themePanel().querySelector('input[type="file"]');
    await user.upload(input, new File(['\n  \n\n'], 'blank.txt', { type: 'text/plain' }));
    await waitFor(() => expect(toastTexts()).toContain('No entries in the file'));
    expect(shownSet()).toEqual(BOTH);
    await expectUnsaved(false); // a file with no line is not a change

    // the document still holds the set: a later save carries it
    await typeLetter(user, container);
    await saveGrid(user);
    await waitFor(() => expect(stored()[0].grid[0][0].letter).toBe('A'));
    expect(stored()[0].theme).toStrictEqual(THEME);
  });

  it('a second file adds to the set, and the saved `theme` is the accumulated set', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    await addList(user, ['LIZLEMON'], [...BOTH, 'LIZLEMON']);
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    expect(stored()[0].theme).toStrictEqual({ entries: [...THEME.entries, ...LIZ.entries] });
  });
});

// A file read that ends after the document was replaced (Decision 31: when the document open at the
// end of the read is not the one that was open when the file was chosen, by its id, the lines are not
// added and a message says so). The read is held: the global FileReader is replaced by one whose
// read ends when the test says so.
describe('a file read that ends after the document was replaced adds nothing', () => {
  const settleAfterRead = () => settle(150);

  // The lines the held read ends with: what a finished read of a file of these words would deliver.
  const finishRead = async (reads, words = BOTH) => {
    await reads.finish(0, words.join('\n'));
    await settleAfterRead();
  };

  it('chooses a file, then New grid before the read ends: nothing is added, and the message says the grid changed (through the restored-save banner, the panel open)', async () => {
    seed(entryOf('R', 'Banner entry', 15, { '1,1': { letter: 'F' } }));
    const { user, container } = await bootRestored('Banner entry');
    await openThemePanel(user);
    const reads = holdFileReads();
    await chooseList(user, BOTH);
    await waitFor(() => expect(reads.readers).toHaveLength(1)); // the read is out, unfinished

    // replace the document with the panel open: the banner's New grid…, then a size
    await user.click(screen.getByRole('button', { name: 'New grid…' }));
    expect(themePanel()).not.toBeNull();
    await startNewGrid(user, true); // the restored entry has a letter: asked; Replace discards
    expect(letters(container)).toEqual([]);

    await finishRead(reads); // the read for the replaced document ends

    expect(shownSet()).toEqual([]); // the new document has no set
    expect(shownSuggestions()).toEqual([]);
    await expectUnsaved(false); // and the file did not mark it unsaved
    expect(addedToasts()).toEqual([]); // "Added … entries" is not shown
    expect(notLoadedToasts()).toHaveLength(1); // one toast: not loaded, the grid changed
    expect(reports).toHaveLength(0); // no entry, so nothing was asked
  });

  it('chooses a file, then New grid before the read ends: a new grid made with the panel closed adds nothing, and the panel reopens empty', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    const reads = holdFileReads();
    await chooseList(user, BOTH);
    await waitFor(() => expect(reads.readers).toHaveLength(1)); // the read is out, unfinished

    await user.click(screen.getByRole('button', { name: /^Grid$/ })); // the Grid rail tool closes the panel
    expect(themePanel()).toBeNull();
    await startNewGrid(user, false); // blank grid, no clues, no set yet: no confirm

    await finishRead(reads);

    await expectUnsaved(false);
    expect(addedToasts()).toEqual([]);
    expect(notLoadedToasts()).toHaveLength(1);
    await openThemePanel(user);
    await settle(50);
    expect(shownSet()).toEqual([]); // the new document has no set
    expect(shownSuggestions()).toEqual([]);
  });

  it('chooses a file, then closes the panel before the read ends, on the same document: the lines are added', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    const reads = holdFileReads();
    await chooseList(user, BOTH);
    await waitFor(() => expect(reads.readers).toHaveLength(1));

    await closeThemePanel(user); // the x button: same document
    expect(themePanel()).toBeNull();
    await finishRead(reads);

    expect(notLoadedToasts()).toEqual([]);
    await expectUnsaved(true); // the set differs from the saved one
    await openThemePanel(user);
    await waitFor(() => expect(shownSet()).toEqual(BOTH), SLOW);
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    expect(stored()[0].theme).toStrictEqual(THEME);
  });
});

// Decision 7 (milestone-1 spec, section 3): "each hold a string text" and a non-empty `entries`. An
// object that holds no entry is no set, so a save of the document writes no `theme` key.
describe('a `theme` that holds no entry is no set: a later save writes no `theme` key', () => {
  it.each([
    ['{}', {}],
    ['{"entries": []}', { entries: [] }],
  ])('theme %s: the entry opens, a letter is typed, the save is written without `theme`', async (_n, theme) => {
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, { theme }));
    const { user, container } = await bootRestored('Entry');
    expect(letters(container)).toEqual(['F']); // adopted
    await typeLetter(user, container);
    await expectUnsaved(true);
    await saveGrid(user);
    await waitFor(() => expect(savedEntry('E').grid[0][0].letter).toBe('A'));
    expect(savedEntry('E')).not.toHaveProperty('theme');
  });
});

// Decision 6 and spec 0.2.9 Q1: after forget() a document that is already unsaved arms its autosave on
// the next change of its content signature. A change of the set alone is such a change.
describe('after forget(), a change of the theme set alone re-arms autosave', () => {
  it('a document dirty by a letter, its entry deleted, then a list loaded: the autosave writes the set under the same id', async () => {
    seed(entryOf('G', 'Gee', 15, { '1,1': { letter: 'F' } }));
    const { user, container } = await bootRestored('Gee');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const advance = (ms) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    // dirty by a letter, autosave not yet fired
    await user.click(cells(container)[3 * 15 + 3]);
    fireEvent.keyDown(focusEl(container), { key: 'B' });
    await expectUnsaved(true);
    // delete the open document's own entry: forget()
    await user.click(screen.getByRole('button', { name: 'Open saved' }));
    const row = (await screen.findByText('Gee')).closest('li');
    await user.click(within(row).getByRole('button', { name: 'Delete' }));
    await user.click(
      within(screen.getByRole('group', { name: /^Delete "/ })).getByRole('button', { name: 'Delete' })
    );
    await waitFor(() => expect(stored()).toEqual([]));
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await advance(60000);
    expect(stored()).toEqual([]); // forgotten: nothing armed

    // the only change from here is the set
    await openThemePanel(user);
    await addList(user, BOTH);
    await advance(30000);
    await waitFor(() => expect(stored()).toHaveLength(1));
    expect(stored()[0].id).toBe('G');
    expect(stored()[0].theme).toStrictEqual(THEME);
  });
});

describe('opening a saved entry that holds a set shows it with its suggestions, without a file', () => {
  it('on restore: the panel, opened, shows the words and the suggestions for THEME', async () => {
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, { theme: THEME }));
    const { user } = await bootRestored('Entry');
    await openThemePanel(user);
    await waitFor(() => expect(shownSet()).toEqual(BOTH), SLOW);
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH), SLOW);
    expect(suggestCalls()).toEqual([BOTH]);
    expect(themePanel().querySelector('input[type="file"]').files).toHaveLength(0);
  });

  it('through Open saved, the panel closed: opening the panel then shows them', async () => {
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, { theme: THEME }));
    const { user, container } = await bootRestored('Entry');
    // the restore adopted it; replace that document, so that Open is what adopts it again
    await startNewGrid(user, true); // the restored entry has a letter: asked; Replace discards
    expect(letters(container)).toEqual([]);
    await openSaved(user, 'Entry', false); // blank grid, no clues, no set: no confirm
    await waitFor(() => expect(letters(container)).toEqual(['F']));
    await openThemePanel(user);
    await waitFor(() => expect(shownSet()).toEqual(BOTH), SLOW);
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH), SLOW);
  });
});

// Decision 26 and spec 0.4.1: what is asked, and in what order, when the set arrives, is saved or is typed.
describe('what the workbench asks of the server (Decisions 25 and 26)', () => {
  const inPanel = () => within(themePanel());
  const asked = () => ({ reports: reports.length, placements: placements.length });

  it('opens a saved document that holds a set, panel open: one report request, then one placement request, unasked, with no toast', async () => {
    const { user, container } = await boot();
    await openThemePanel(user); // a blank document: nothing is asked
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, { theme: THEME }));
    await openSaved(user, 'Entry', false); // blank grid, no clues, no set: no confirm
    await waitFor(() => expect(letters(container)).toEqual(['F']));
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH), SLOW);
    expect(shownSet()).toEqual(BOTH);
    expect(routeLog).toEqual(['report', 'placement']);
    expect(textsOf(reports[0].body)).toEqual(BOTH);
    expect(reports[0].body.size).toBe(15);
    expect(suggestCalls()).toEqual([BOTH]);
    await settle(700);
    expect(asked()).toEqual({ reports: 1, placements: 1 });
    expect(toastTexts().filter((x) => /placement/i.test(x))).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('saves under a new id with the panel open: no new placement request, and the suggestions stay', async () => {
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }, { theme: THEME }));
    const { user } = await bootRestored('Entry');
    await openThemePanel(user);
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH), SLOW);
    // The document is changed by its title alone, which is no change of the grid or of the entries.
    await user.type(inPanel().getByRole('textbox', { name: 'Title' }), 'Late Night');
    await expectUnsaved(true);
    await settle(700);
    const before = asked();
    // Another writer has changed the stored entry since this tab last saw it: the next save forks (S4).
    store.set(SAVE_KEY, JSON.stringify(stored().map((e) => ({ ...e, savedAt: '2030-01-01T00:00:00.000Z' }))));
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    expect(stored().map((e) => e.id)).toContain('E');
    expect(stored()).toHaveLength(2); // the original, and the fork under a new id
    const fork = stored().find((e) => e.id !== 'E');
    expect(fork.theme.title).toBe('Late Night');
    await settle(700); // past the debounce
    expect(asked().placements).toBe(before.placements);
    expect(shownSuggestions()).toEqual(BOTH);
  });

  it('types two entries into a new, empty grid with the panel open: reports are asked, and no placement request until Find placements is pressed', async () => {
    const { user } = await boot();
    await startNewGrid(user, false); // a blank grid, no clues, no set: no confirm
    await openThemePanel(user);
    for (const entry of BOTH) {
      await user.type(inPanel().getByRole('textbox', { name: 'Add entries' }), entry);
      await user.click(inPanel().getByRole('button', { name: 'Add' }));
    }
    expect(shownSet()).toEqual(BOTH);
    await waitFor(() => expect(reports.length).toBeGreaterThan(0), SLOW);
    await waitFor(() => expect(textsOf(reports[reports.length - 1].body)).toEqual(BOTH), SLOW);
    await settle(700);
    expect(placements).toHaveLength(0);
    expect(shownSuggestions()).toEqual([]);
    await findPlacements(user, BOTH);
    expect(placements).toHaveLength(1);
    expect(suggestCalls()).toEqual([BOTH]);
  });
});

describe('the theme panel shows the document\'s set (Decision 6; criteria on the panel)', () => {
  it('a new grid replaces the panel\'s words at once, and no suggestion for the old set stays', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    await startNewGrid(user, true); // blank grid, but the set is content: asked; Replace discards
    // at once: read straight after the click, no waiting
    expect(shownSet()).toEqual([]);
    expect(shownSuggestions()).toEqual([]);
    expect(document.querySelector('.theme-words-panel .suggestions-section')).toBeNull();
  });

  it('an opened entry (from the Grid panel) replaces the words at once; the old set\'s suggestions do not stay', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    seed(entryOf('liz', 'Liz entry', 15, { '1,1': { letter: 'F' } }, { theme: LIZ }));
    holdLiz = deferred(); // the new set's suggestions are still being fetched
    await openSaved(user, 'Liz entry', true); // blank grid, but the set is content: asked; Replace discards
    await waitFor(() => expect(letters(container)).toEqual(['F']));
    // The old set is gone from the panel, words and suggestions alike, while the new one's
    // suggestions are still pending.
    expect(shownSet()).toEqual(['LIZLEMON']);
    expect(shownSuggestions()).toEqual([]);
    holdLiz.resolve();
    await waitFor(() => expect(shownSuggestions()).toEqual(['LIZLEMON']), SLOW);
  });

  it('a panel closed and opened again shows the document\'s set with its suggestions', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    await closeThemePanel(user);
    expect(themePanel()).toBeNull();
    await openThemePanel(user);
    await waitFor(() => expect(shownSet()).toEqual(BOTH), SLOW);
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH), SLOW);
  });
});

describe('a change of the set alone does not close the restored-save banner', () => {
  it('loading a list leaves the banner; typing a letter closes it', async () => {
    seed(entryOf('R', 'Banner entry', 15, {}));
    const { user, container } = await bootRestored('Banner entry');
    await openThemePanel(user);
    await addList(user, BOTH); // the set changed, so this is not a no-op
    expect(screen.getByText(/^Restored "Banner entry"/)).toBeInTheDocument();
    await typeLetter(user, container);
    await waitFor(() => expect(screen.queryByText(/^Restored "Banner entry"/)).toBeNull());
  });
});

describe('the JSON export carries the set (Decision 6)', () => {
  const exportJson = async (user) => {
    const downloads = captureDownloads();
    try {
      await user.click(screen.getByRole('button', { name: /^Export$/ }));
      const panel = document.querySelector('.export-panel');
      await user.click(within(panel).getByRole('button', { name: /^export$/i }));
      await waitFor(() => expect(downloads.blobs).toHaveLength(1));
      return JSON.parse(await readBlob(downloads.blobs[0]));
    } finally {
      downloads.restore();
    }
  };

  it('a document with a set exports `theme` equal to it', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    const file = await exportJson(user);
    expect(file).toHaveProperty('theme');
    expect(file.theme).toStrictEqual(THEME);
  });

  it('a document with no set exports no `theme` key', async () => {
    const { user } = await boot();
    const file = await exportJson(user);
    expect('theme' in file).toBe(false);
  });
});

describe('no saved entry gains `theme` when the document has no set', () => {
  it('a new document, edited and saved, is written without a `theme` key', async () => {
    const { user, container } = await boot();
    await typeLetter(user, container);
    await saveGrid(user);
    await waitFor(() => expect(stored()).toHaveLength(1));
    expect(stored()[0]).not.toHaveProperty('theme');
  });

  it('an entry without a set, opened, edited and saved, is written without a `theme` key', async () => {
    seed(entryOf('E', 'Entry', 15, { '1,1': { letter: 'F' } }));
    const { user, container } = await bootRestored('Entry');
    await typeLetter(user, container);
    await saveGrid(user);
    await waitFor(() => expect(savedEntry('E').grid[0][0].letter).toBe('A'));
    expect(savedEntry('E')).not.toHaveProperty('theme');
  });

  it('the pagehide save carries the set when there is one, and no key when there is not', async () => {
    const { user, container } = await boot();
    await typeLetter(user, container);
    await pagehide();
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).not.toHaveProperty('theme');

    await openThemePanel(user);
    await addList(user, BOTH);
    await pagehide();
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toHaveProperty('theme');
    expect(stored()[0].theme).toStrictEqual(THEME);
  });
});

// ---------- A theme set counts as content for the replacement confirm ----------
// The document: a blank grid, no clues. With a loaded set it is unsaved work, so New grid, Open
// saved and Import ask before replacing it; without a set (the control) none of them asks.

describe('a theme set counts as content for the replacement confirm', () => {
  const PLAIN = () => entryOf('plain', 'Plain entry', 15, { '2,2': { letter: 'Z' } });

  it('New grid asks over a blank grid holding a set; Replace discards the set', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    await user.click(screen.getByRole('button', { name: '15×15' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeNull(); // asked
    expect(shownSet()).toEqual(BOTH); // nothing replaced yet
    await user.click(screen.getByRole('button', { name: 'Replace' })); // the discarding option
    expect(shownSet()).toEqual([]);
    expect(letters(container)).toEqual([]);
    await expectUnsaved(false);
  });

  it('New grid: Cancel keeps the document and its set', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    await user.click(screen.getByRole('button', { name: '15×15' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeNull(); // asked
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(shownSet()).toEqual(BOTH);
    await expectUnsaved(true);
  });

  it('New grid asks nothing over a blank grid with no set (control)', async () => {
    const { user } = await boot();
    await user.click(screen.getByRole('button', { name: '15×15' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
  });

  it('Open saved asks over a blank grid holding a set; Replace opens the entry and drops the set', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    seed(PLAIN());
    await user.click(screen.getByRole('button', { name: 'Open saved' }));
    const row = (await screen.findByText('Plain entry')).closest('li');
    await user.click(within(row).getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeNull(); // asked
    expect(letters(container)).toEqual([]); // nothing opened yet
    await user.click(screen.getByRole('button', { name: 'Replace' })); // the discarding option
    await waitFor(() => expect(letters(container)).toEqual(['Z']));
    await settle(50);
    expect(shownSet()).toEqual([]);
    await expectUnsaved(false);
  });

  it('Open saved asks nothing over a blank grid with no set (control)', async () => {
    const { user, container } = await boot();
    seed(PLAIN());
    await user.click(screen.getByRole('button', { name: 'Open saved' }));
    const row = (await screen.findByText('Plain entry')).closest('li');
    await user.click(within(row).getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    await waitFor(() => expect(letters(container)).toEqual(['Z']));
  });

  it('Import asks over a blank grid holding a set; Replace imports the file and drops the set', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await addList(user, BOTH);
    await importFile(user, importText(5, {}));
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeNull(); // asked
    expect(cells(container)).toHaveLength(225); // nothing imported yet
    await user.click(screen.getByRole('button', { name: 'Replace' })); // the discarding option
    await waitFor(() => expect(cells(container)).toHaveLength(25), { timeout: 3000 });
    expect(letters(container)).toEqual(['C']);
    await openThemePanel(user);
    await settle(50);
    expect(shownSet()).toEqual([]);
  });

  it('Import asks nothing over a blank grid with no set (control)', async () => {
    const { user, container } = await boot();
    await importFile(user, importText(5, {}));
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
    await waitFor(() => expect(cells(container)).toHaveLength(25), { timeout: 3000 });
  });
});
