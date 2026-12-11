/**
 * Milestone 1, Task 3 (milestone-1 spec, section 3, Decisions 6 and 7 and the three owner rulings:
 * a new grid has no theme set; undo and redo leave the set alone): the theme set is part of the saved
 * document. Real App, rail, Grid panel, Theme panel, save machine, Undo control, Import and Export
 * panels, and the real storage over the setup file's localStorage mock. Only the network is mocked
 * (msw); the theme panel is driven through its own load flow (a file chosen in it).
 *
 * "The set" is what the Theme panel shows (its word chips and placement suggestions). "Unsaved?" is
 * what the top bar shows (`unsaved changes`). A saved entry is read from the localStorage mock.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import toast from 'react-hot-toast';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { server } from './fixtures/apiMocks';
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

// What the msw theme routes were asked: every `theme_words` a suggestion request carried.
let suggestCalls;
// While set, a suggestion request for a list holding LIZLEMON waits for it.
let holdLiz;
// While set, the upload check's reply waits for it; `uploadCalls` counts the requests it has received.
let holdUpload;
let uploadCalls;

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
  suggestCalls = [];
  holdLiz = null;
  holdUpload = null;
  uploadCalls = 0;
  [toast, toast.success, toast.error, toast.loading].forEach((fn) => fn.mockClear());
  server.use(
    // The upload check: the file's whitespace-separated words, refused when the file holds BAD.
    http.post('/api/theme/upload', async ({ request }) => {
      const { content } = await request.json();
      uploadCalls += 1;
      if (holdUpload) await holdUpload.promise;
      const words = content.split(/\s+/).filter(Boolean);
      if (words.includes('BAD')) {
        return HttpResponse.json({
          words: [],
          count: 0,
          validation: { valid: false, errors: ['BAD is not a theme word'], warnings: [] },
        });
      }
      return HttpResponse.json({
        words,
        count: words.length,
        validation: { valid: true, errors: [], warnings: [] },
      });
    }),
    // One suggestion per word, so what the panel shows says which set it was asked about.
    http.post('/api/theme/suggest-placements', async ({ request }) => {
      const body = await request.json();
      suggestCalls.push(body.theme_words);
      if (holdLiz && body.theme_words.includes('LIZLEMON')) await holdLiz.promise;
      return HttpResponse.json({
        suggestions: body.theme_words.map((word) => ({
          word,
          length: word.length,
          suggestions: [
            { word, row: 0, col: 0, direction: 'across', score: 90, reasoning: `Fits ${word}` },
          ],
        })),
      });
    })
  );
});
afterEach(() => {
  vi.useRealTimers();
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

// The set the panel shows: its word chips, in order; and the words it shows placement suggestions for.
const shownSet = () =>
  Array.from(document.querySelectorAll('.theme-words-panel .word-chip')).map((el) =>
    el.firstChild.textContent.trim()
  );
const shownSuggestions = () =>
  Array.from(document.querySelectorAll('.theme-words-panel .word-suggestions h4')).map((el) =>
    el.firstChild.textContent.trim()
  );

/** Load a list through the panel's own flow: choose a file in it; waits for the words and suggestions. */
const loadList = async (user, words) => {
  const input = themePanel().querySelector('input[type="file"]');
  await user.upload(input, new File([words.join('\n')], 'theme.txt', { type: 'text/plain' }));
  await waitFor(() => expect(shownSet()).toEqual(words));
  await waitFor(() => expect(shownSuggestions()).toEqual(words));
};

/** Choose a file in the panel without waiting for anything: the upload check's reply may be held. */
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
const loadedToasts = () => toastTexts().filter((t) => /^Loaded \d+ theme words?/i.test(t));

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
      await waitFor(() => expect(shownSet()).toEqual(expected));
      await waitFor(() => expect(shownSuggestions()).toEqual(expected));
    } else {
      await settle();
      expect(shownSet()).toEqual([]);
      expect(shownSuggestions()).toEqual([]);
      expect(suggestCalls).toEqual([]); // a malformed value is not asked about, as no set
    }
  });
});

describe('an imported document replaces the set with the file\'s, or with none (Decision 6; adoption table)', () => {
  it.each(ADOPTION)('theme %s: the grid opens, and the set is as the table says', async (_n, theme, expected) => {
    const { user, container } = await boot();
    await runImport(user, importText(5, theme === undefined ? {} : { theme }), false);
    await waitFor(() => expect(cells(container)).toHaveLength(25), { timeout: 3000 });
    expect(letters(container)).toEqual(['C']); // adopted: yes
    await openThemePanel(user);
    if (expected.length) {
      await waitFor(() => expect(shownSet()).toEqual(expected));
      await waitFor(() => expect(shownSuggestions()).toEqual(expected));
    } else {
      await settle();
      expect(shownSet()).toEqual([]);
      expect(shownSuggestions()).toEqual([]);
      expect(suggestCalls).toEqual([]);
    }
  });

  it.each([
    ['another set', { theme: LIZ }, ['LIZLEMON']],
    ['no set', {}, []],
  ])('over a document with a set, a file holding %s shows that when the panel is opened again', async (_n, extra, expected) => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    // the document's only content is the set: the confirm is asked
    await runImport(user, importText(5, extra), true); // the rail's Import closes the panel
    await waitFor(() => expect(cells(container)).toHaveLength(25), { timeout: 3000 });
    expect(themePanel()).toBeNull();
    await openThemePanel(user);
    if (expected.length) {
      await waitFor(() => expect(shownSet()).toEqual(expected));
      await waitFor(() => expect(shownSuggestions()).toEqual(expected));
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
    await loadList(user, BOTH);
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

    // row 4: load a second list holding LIZLEMON, then undo -> unsaved: yes; set: LIZLEMON
    await loadList(user, ['LIZLEMON']);
    await expectUnsaved(true);
    // The load is not an undo step (owner ruling): the history has nothing to undo, so this
    // press changes nothing and the document stays unsaved with the new set.
    expect(undoBtn()).toBeDisabled();
    await user.click(undoBtn());
    await expectUnsaved(true);
    expect(shownSet()).toEqual(['LIZLEMON']);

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
    await loadList(user, BOTH);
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
    //        -> unsaved: yes; set: LIZLEMON; the letter is gone
    await typeLetter(user, container);
    await loadList(user, ['LIZLEMON']);
    await user.click(undoBtn());
    expect(letters(container)).toEqual([]);
    await expectUnsaved(true);
    expect(shownSet()).toEqual(['LIZLEMON']);

    // row 4: redo -> unsaved: yes; set: LIZLEMON; the letter is back
    await user.click(redoBtn());
    expect(letters(container)).toEqual(['A']);
    await expectUnsaved(true);
    expect(shownSet()).toEqual(['LIZLEMON']);

    // row 5: open a saved entry that has no theme set, then load a list holding LIZLEMON
    //        -> unsaved: yes; set: LIZLEMON. (The document is unsaved when it is replaced; the
    //        test takes the Replace option, which discards, if a confirm is asked.)
    seed(entryOf('plain', 'Plain entry', 15, { '2,2': { letter: 'Z' } }));
    await openSaved(user, 'Plain entry', true); // letter and set: asked; Replace discards
    await waitFor(() => expect(letters(container)).toEqual(['Z']));
    await settle(50);
    expect(shownSet()).toEqual([]);
    await loadList(user, ['LIZLEMON']);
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

describe('a list loaded in the theme panel becomes the set; a refused one leaves it', () => {
  it('a list the upload check refuses leaves the set showing, saved, and unchanged in the document', async () => {
    const { user, container } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    await saveGrid(user);
    await screen.findByText(/^saved locally/);
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toHaveProperty('theme');
    expect(stored()[0].theme).toStrictEqual(THEME);

    const input = themePanel().querySelector('input[type="file"]');
    await user.upload(input, new File(['BAD'], 'bad.txt', { type: 'text/plain' }));
    expect(await screen.findByText('BAD is not a theme word')).toBeInTheDocument(); // refused
    expect(shownSet()).toEqual(BOTH);
    await expectUnsaved(false); // a refused load is not a change

    // the document still holds the set: a later save carries it
    await typeLetter(user, container);
    await saveGrid(user);
    await waitFor(() => expect(stored()[0].grid[0][0].letter).toBe('A'));
    expect(stored()[0].theme).toStrictEqual(THEME);
  });
});

// A list load that answers after the document was replaced (plan, Task 3, "A list load that answers
// after the document was replaced"). The upload check's reply is held in msw until the test releases it.
describe('a list load that answers after the document was replaced is dropped', () => {
  const releaseAndSettle = async () => {
    await act(async () => {
      holdUpload.resolve();
    });
    await settle(150);
  };

  it('a new grid made through the restored-save banner, the panel open: the late list is not loaded', async () => {
    seed(entryOf('R', 'Banner entry', 15, { '1,1': { letter: 'F' } }));
    const { user, container } = await bootRestored('Banner entry');
    await openThemePanel(user);
    holdUpload = deferred();
    await chooseList(user, BOTH);
    await waitFor(() => expect(uploadCalls).toBe(1)); // the load is out, unanswered

    // replace the document with the panel open: the banner's New grid…, then a size
    await user.click(screen.getByRole('button', { name: 'New grid…' }));
    expect(themePanel()).not.toBeNull();
    await startNewGrid(user, true); // the restored entry has a letter: asked; Replace discards
    expect(letters(container)).toEqual([]);

    await releaseAndSettle(); // the reply for the replaced document arrives

    expect(shownSet()).toEqual([]); // the new document has no set
    expect(shownSuggestions()).toEqual([]);
    await expectUnsaved(false); // and the load did not mark it unsaved
    expect(loadedToasts()).toEqual([]); // "Loaded … theme words" is not shown
    expect(notLoadedToasts()).toHaveLength(1); // one toast: not loaded, the grid changed
  });

  it('a new grid made with the panel closed: the late list is not loaded, and the panel reopens empty', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    holdUpload = deferred();
    await chooseList(user, BOTH);
    await waitFor(() => expect(uploadCalls).toBe(1)); // the load is out, unanswered

    await user.click(screen.getByRole('button', { name: /^Grid$/ })); // the Grid rail tool closes the panel
    expect(themePanel()).toBeNull();
    await startNewGrid(user, false); // blank grid, no clues, no set yet: no confirm

    await releaseAndSettle();

    await expectUnsaved(false);
    expect(loadedToasts()).toEqual([]);
    expect(notLoadedToasts()).toHaveLength(1);
    await openThemePanel(user);
    await settle(50);
    expect(shownSet()).toEqual([]); // the new document has no set
    expect(shownSuggestions()).toEqual([]);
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
    await loadList(user, BOTH);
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
    await waitFor(() => expect(shownSet()).toEqual(BOTH));
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH));
    expect(suggestCalls).toEqual([BOTH]);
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
    await waitFor(() => expect(shownSet()).toEqual(BOTH));
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH));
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
    await waitFor(() => expect(shownSuggestions()).toEqual(['LIZLEMON']));
  });

  it('a panel closed and opened again shows the document\'s set with its suggestions', async () => {
    const { user } = await boot();
    await openThemePanel(user);
    await loadList(user, BOTH);
    await closeThemePanel(user);
    expect(themePanel()).toBeNull();
    await openThemePanel(user);
    await waitFor(() => expect(shownSet()).toEqual(BOTH));
    await waitFor(() => expect(shownSuggestions()).toEqual(BOTH));
  });
});

describe('a change of the set alone does not close the restored-save banner', () => {
  it('loading a list leaves the banner; typing a letter closes it', async () => {
    seed(entryOf('R', 'Banner entry', 15, {}));
    const { user, container } = await bootRestored('Banner entry');
    await openThemePanel(user);
    await loadList(user, BOTH); // the set changed, so this is not a no-op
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
    await loadList(user, BOTH);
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
    await loadList(user, BOTH);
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
    await loadList(user, BOTH);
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
    await loadList(user, BOTH);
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
    await loadList(user, BOTH);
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
    await loadList(user, BOTH);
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
