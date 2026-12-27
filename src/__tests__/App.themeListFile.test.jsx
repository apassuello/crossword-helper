/**
 * The theme list file, the page's writes: when `api.writeThemeList` is called, with what, and what
 * becomes of the answer (docs/superpowers/plans/2026-12-26-theme-list-file.md, "The page").
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, act } from '@testing-library/react';
import App from '../App';
import { api, ApiError } from '../api/client';
import { captureDownloads } from './importExportHelpers';
import {
  DIRTY,
  LIST,
  install,
  uninstall,
  writes,
  sent,
  lastSent,
  holdWrites,
  deferred,
  madeName,
  advance,
  writeDelay,
  cells,
  focusEl,
  letters,
  press,
  boot,
  themeOp,
  addEntry,
  shownSet,
  seed,
  CAT,
  stored,
  openSaved,
  saveGrid,
  newGrid,
} from './themeListHarness';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));
vi.mock('../components/ThemeWordsPanel', async () => {
  const { probe } = await import('./themeListHarness');
  return {
    default: (props) => {
      probe.theme = props;
      return <div className="theme-words-panel" />;
    },
    SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
  };
});

beforeEach(install);
afterEach(uninstall);

const THIRTY = {
  title: 'Thirty Rock',
  entries: [
    { text: 'Tina Fey' },
    { text: 'Kenneth', centre: true },
    { text: 'Amy Poehler', aside: true },
  ],
  list: LIST,
};
const LISTLESS = { title: 'Thirty Rock', entries: [{ text: 'Tina Fey' }] };
/** Restored at the start, and its own first write already sent and forgotten. */
const restoredAndWritten = async (theme, name = 'Thirty Rock') => {
  seed({ name, theme });
  const view = await boot(<App />);
  await writeDelay();
  expect(writes).toHaveBeenCalledTimes(1);
  writes.mockClear();
  return view;
};

describe('a change of the set is written about a second later', () => {
  it('nothing is sent for 700 ms; by 1500 ms the set is sent, with save_name null on a grid never saved', async () => {
    await boot(<App />);
    await addEntry('Tina Fey');
    await advance(699);
    expect(writes).not.toHaveBeenCalled();
    await advance(801);
    expect(sent()).toEqual([
      { size: 15, theme: { entries: [{ text: 'Tina Fey' }] }, saveName: null },
    ]);
  });

  it('several changes within the delay give one write, of the last set', async () => {
    await boot(<App />);
    await addEntry('Tina Fey');
    await advance(200);
    await addEntry('Kenneth');
    await advance(200);
    await addEntry('TV');
    await advance(5000);
    expect(sent().map((body) => body.theme.entries)).toEqual([
      [{ text: 'Tina Fey' }, { text: 'Kenneth' }, { text: 'TV' }],
    ]);
  });

  it.each([
    ['removing an entry', (p) => p.onRemoveEntry(0)],
    ['setting an entry aside', (p) => p.onSetEntryAside(0)],
    ['bringing an entry back', (p) => p.onBringEntryBack(2)],
    ['moving the centre mark', (p) => p.onToggleCentre(0)],
    ['marking a revealer', (p) => p.onToggleRevealer(0)],
    ['changing the title', (p) => p.onSetTitle('30 Rock')],
  ])('%s in the Theme tool writes the set as it now is', async (_name, operate) => {
    await restoredAndWritten(THIRTY);
    await themeOp(operate);
    const changed = await shownSet();
    expect(changed).not.toEqual(THIRTY);
    await writeDelay();
    expect(sent()).toEqual([{ size: 15, theme: changed, saveName: 'Thirty Rock' }]);
  });

  it('Mark as theme word writes the set holding the word', async () => {
    const { container } = await boot(<App />);
    fireEvent.click(cells(container)[0]);
    for (const key of 'ABCDEFGHIJKLMNO') fireEvent.keyDown(focusEl(container), { key });
    fireEvent.click(cells(container)[1]);
    fireEvent.keyDown(focusEl(container), { key: 'l', ctrlKey: true });
    await writeDelay();
    expect(sent()).toEqual([
      { size: 15, theme: { entries: [{ text: 'ABCDEFGHIJKLMNO' }] }, saveName: null },
    ]);
  });
});

describe('opening and importing a grid write its set', () => {
  it('an opened save is written with its size, its whole theme object and its name', async () => {
    const theme = {
      title: 'Thirty Rock',
      entries: [{ text: 'TV', aside: true }, { text: 'Kenneth', centre: true, note: 'page' }],
      list: LIST,
      source: 'invented',
    };
    seed({ name: 'Blank' }, { name: 'Thirty Rock v2', size: 13, theme });
    await boot(<App />);
    await openSaved('Thirty Rock v2');
    await writeDelay();
    expect(sent()).toEqual([{ size: 13, theme, saveName: 'Thirty Rock v2' }]);
  });

  it('a save under its automatic name sends that name', async () => {
    seed({ name: '15×15 2026-12-26 18:56', theme: THIRTY });
    await boot(<App />);
    await writeDelay();
    expect(sent()).toEqual([{ size: 15, theme: THIRTY, saveName: '15×15 2026-12-26 18:56' }]);
  });

  it('a grid saved for the first time sends the save name with its next change', async () => {
    await boot(<App />);
    await addEntry('Tina Fey');
    await writeDelay();
    await saveGrid();
    const [entry] = stored();
    await addEntry('Kenneth');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    expect(lastSent().saveName).toBe(entry.name);
    expect(entry.name).toBe('15×15 2026-12-26 18:56');
  });

  const importGrid = async (theme) => {
    const grid = Array.from({ length: 13 }, () => Array(13).fill('.'));
    vi.spyOn(api, 'importGrid').mockResolvedValue({ size: 13, grid, theme });
    await press(/^import$/i);
    await press(/paste json/i);
    fireEvent.change(screen.getByLabelText(/paste json data/i), {
      target: { value: JSON.stringify({ size: 13, grid, theme }) },
    });
    await press(/validate json/i);
    await press(/import grid/i);
    const replace = screen.queryByRole('button', { name: 'Replace' });
    if (replace) fireEvent.click(replace);
    await advance(400);
  };

  it.each([
    ['without a list name', LISTLESS],
    ['with the file’s own list name', { ...LISTLESS, list: 'custom/theme_from_file' }],
  ])('an imported set %s is written as it is, with no save name', async (_name, theme) => {
    seed({ name: 'Blank' });
    await boot(<App />);
    await importGrid(theme);
    await writeDelay();
    expect(sent()).toEqual([{ size: 13, theme, saveName: null }]);
  });
});

describe('which sets are written', () => {
  it('a set with a list name and no entry left is still written', async () => {
    await restoredAndWritten({ ...LISTLESS, list: LIST });
    await themeOp((p) => p.onRemoveEntry(0));
    await writeDelay();
    expect(sent().map((body) => body.theme)).toEqual([
      { title: 'Thirty Rock', entries: [], list: LIST },
    ]);
  });

  it('a set whose only entry is set aside is written', async () => {
    seed({ name: 'Aside', theme: { entries: [{ text: 'Tina Fey', aside: true }] } });
    await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('a grid with no set is not written; its first entry is', async () => {
    await boot(<App />);
    await advance(5000);
    expect(writes).not.toHaveBeenCalled();
    await addEntry('Tina Fey');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('removing the whole set writes nothing more', async () => {
    await restoredAndWritten({ entries: [{ text: 'Tina Fey' }], list: LIST });
    await themeOp((p) => p.onRemoveEntry(0));
    await advance(5000);
    expect(writes).not.toHaveBeenCalled();
  });

  it('a title alone, with no list name, asks for no write until there is an entry', async () => {
    await boot(<App />);
    await themeOp((p) => p.onSetTitle('Thirty Rock'));
    await advance(5000);
    expect(writes).not.toHaveBeenCalled();
    await addEntry('Tina Fey');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
  });
});

describe('the list name answered', () => {
  it('is stored in the set and sent with the next write', async () => {
    await boot(<App />);
    await addEntry('Tina Fey');
    await writeDelay();
    expect((await shownSet()).list).toBe('custom/theme_tina_fey');
    await addEntry('Kenneth');
    await writeDelay();
    expect(lastSent().theme.list).toBe('custom/theme_tina_fey');
  });

  it('asks for no second write by being stored', async () => {
    await boot(<App />);
    await addEntry('Tina Fey');
    await advance(10000);
    expect((await shownSet()).list).toBe('custom/theme_tina_fey');
    expect(writes).toHaveBeenCalledTimes(1);
  });

  /** The list name the stubbed route answers for LISTLESS. */
  const NAMED = 'custom/theme_thirty_rock';
  /** Longer than the autosave's 30 s. */
  const pastAutosave = () => advance(31000);
  const leavePage = () =>
    act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
  const typeFirstCell = async (container, key) => {
    fireEvent.click(cells(container)[0]);
    fireEvent.keyDown(focusEl(container), { key });
    await advance();
  };
  /** An old save without a list name, restored at the start and since answered. */
  const namedOnRestore = async () => {
    seed({ name: 'Thirty Rock', theme: LISTLESS });
    const view = await boot(<App />);
    await writeDelay();
    expect((await shownSet()).list).toBe(NAMED);
    return view;
  };

  it('alone never makes the document unsaved: an old save restored is not autosaved over', async () => {
    seed({ name: 'Thirty Rock', theme: LISTLESS });
    const seeded = stored();
    await boot(<App />);
    await writeDelay();
    expect((await shownSet()).list).toBe(NAMED);
    expect.soft(screen.queryByText(DIRTY)).toBeNull();
    await pastAutosave();
    expect(stored()).toEqual(seeded);
  });

  it('does not make an older save opened only to look the one the next start restores', async () => {
    seed(
      { name: 'Newer', edits: CAT, savedAt: '2026-12-26T12:00:00.000Z' },
      {
        name: 'Older',
        theme: LISTLESS,
        edits: { '1,0': { letter: 'D' }, '1,1': { letter: 'O' }, '1,2': { letter: 'G' } },
        savedAt: '2026-12-20T10:00:00.000Z',
      }
    );
    const seeded = stored();
    const view = await boot(<App />);
    await openSaved('Older');
    await writeDelay();
    expect((await shownSet()).list).toBe(NAMED);
    expect.soft(screen.queryByText(DIRTY)).toBeNull();
    await pastAutosave();
    view.unmount();
    const nextStart = await boot(<App />);
    expect.soft(letters(nextStart.container)).toEqual(['C', 'A', 'T']);
    expect(stored()).toEqual(seeded);
  });

  it('is not written by leaving the page, and goes with the save a later change makes', async () => {
    seed({ name: 'Thirty Rock', theme: LISTLESS });
    const seeded = stored();
    await boot(<App />);
    await writeDelay();
    expect((await shownSet()).list).toBe(NAMED);
    await leavePage();
    expect(stored()).toEqual(seeded);
    await addEntry('Kenneth');
    await leavePage();
    expect(stored()[0].theme).toEqual({
      ...LISTLESS,
      entries: [{ text: 'Tina Fey' }, { text: 'Kenneth' }],
      list: NAMED,
    });
  });

  it('that the set lacked is saved with a later set change', async () => {
    await namedOnRestore();
    await addEntry('Kenneth');
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await pastAutosave();
    expect(stored()[0].theme).toEqual({
      ...LISTLESS,
      entries: [{ text: 'Tina Fey' }, { text: 'Kenneth' }],
      list: NAMED,
    });
  });

  it('that the set lacked is saved with a later grid letter', async () => {
    const { container } = await namedOnRestore();
    await typeFirstCell(container, 'A');
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await pastAutosave();
    expect(stored()[0].grid[0][0].letter).toBe('A');
    expect(stored()[0].theme).toEqual({ ...LISTLESS, list: NAMED });
  });

  it('that the set lacked is saved by the Save button with no change', async () => {
    await namedOnRestore();
    await saveGrid();
    await advance(5000);
    expect(stored()[0].theme).toEqual({ ...LISTLESS, list: NAMED });
    expect(screen.queryByText(DIRTY)).toBeNull();
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('arriving on a document already unsaved leaves it unsaved, and its save carries it', async () => {
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    seed({ name: 'Thirty Rock', theme: LISTLESS });
    const { container } = await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    await typeFirstCell(container, 'A');
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await first.resolve({ list: NAMED });
    await advance();
    expect((await shownSet()).list).toBe(NAMED);
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await pastAutosave();
    expect(stored()[0].grid[0][0].letter).toBe('A');
    expect(stored()[0].theme).toEqual({ ...LISTLESS, list: NAMED });
  });

  it('does not count when a set change is put back: the document reads as saved again', async () => {
    await namedOnRestore();
    await themeOp((p) => p.onSetEntryAside(0));
    expect((await shownSet()).entries).toEqual([{ text: 'Tina Fey', aside: true }]);
    expect(screen.getByText(DIRTY)).toBeInTheDocument();
    await themeOp((p) => p.onBringEntryBack(0));
    expect(await shownSet()).toEqual({ ...LISTLESS, list: NAMED });
    expect(screen.queryByText(DIRTY)).toBeNull();
  });

  it('that the set already has leaves the document saved', async () => {
    await restoredAndWritten(THIRTY);
    expect(screen.queryByText(DIRTY)).toBeNull();
  });

  it('that differs from the set’s replaces it, with no further write, and stays saved', async () => {
    writes.mockResolvedValue({ list: `${LIST}_2` });
    seed({ name: 'Thirty Rock', theme: THIRTY });
    await boot(<App />);
    await advance(10000);
    expect(await shownSet()).toEqual({ ...THIRTY, list: `${LIST}_2` });
    expect(screen.queryByText(DIRTY)).toBeNull();
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('is carried by an export', async () => {
    const downloads = captureDownloads();
    const exportSpy = vi.spyOn(api, 'exportGrid').mockResolvedValue({ content: '{}' });
    await boot(<App />);
    await addEntry('Tina Fey');
    await writeDelay();
    await press(/^export$/i);
    fireEvent.click(document.querySelector('.export-panel .export-btn'));
    await advance();
    expect(exportSpy.mock.calls[0][0].theme.list).toBe('custom/theme_tina_fey');
    downloads.restore();
  });

  it('is kept by a save under a new name, which the next write sends', async () => {
    await restoredAndWritten(THIRTY, 'Thirty Rock v1');
    await saveGrid('Thirty Rock v2');
    await addEntry('TV');
    await writeDelay();
    expect(lastSent().saveName).toBe('Thirty Rock v2');
    expect(lastSent().theme.list).toBe(LIST);
  });

  it('is dropped when the set has changed since it was asked for', async () => {
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    await boot(<App />);
    await addEntry('Tina Fey');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    await addEntry('Kenneth');
    await first.resolve({ list: 'custom/theme_stale' });
    await advance();
    expect((await shownSet()).list).toBeUndefined();
    await writeDelay();
    expect(lastSent().theme).toEqual({ entries: [{ text: 'Tina Fey' }, { text: 'Kenneth' }] });
    expect((await shownSet()).list).not.toBe('custom/theme_stale');
  });
});

describe('another grid opened while a write is waiting or in flight', () => {
  const A = { title: 'Puzzle A', entries: [{ text: 'Tina Fey' }] };
  const B = { title: 'Puzzle B', entries: [{ text: 'Liz Lemon' }, { text: 'Jenna' }] };
  const seedBoth = (listA, listB) => {
    seed(
      { name: 'Save A', theme: { ...A, ...listA } },
      { name: 'Save B', size: 13, theme: { ...B, ...listB } }
    );
  };

  it('each body pairs one grid’s words with its own size, list name and save name', async () => {
    const listA = { list: 'custom/theme_puzzle_a' };
    const listB = { list: 'custom/theme_puzzle_b' };
    seedBoth(listA, listB);
    await boot(<App />);
    await advance(300);
    await openSaved('Save B');
    await advance(5000);
    const bodyA = { size: 15, theme: { ...A, ...listA }, saveName: 'Save A' };
    const bodyB = { size: 13, theme: { ...B, ...listB }, saveName: 'Save B' };
    sent().forEach((body) => expect([bodyA, bodyB]).toContainEqual(body));
    expect(lastSent()).toEqual(bodyB);
  });

  it('A’s answer arriving before B is written is not stored in B', async () => {
    seedBoth({}, {});
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    await openSaved('Save B');
    await first.resolve({ list: madeName(A) });
    await advance();
    expect(await shownSet()).toEqual(B);
    expect(screen.queryByText(DIRTY)).toBeNull();
    await writeDelay();
    expect(lastSent()).toEqual({ size: 13, theme: B, saveName: 'Save B' });
    expect((await shownSet()).list).toBe(madeName(B));
  });

  it('A’s answer arriving after B’s leaves B’s list name', async () => {
    const listB = { list: 'custom/theme_puzzle_b' };
    seedBoth({}, listB);
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    await boot(<App />);
    await writeDelay();
    await openSaved('Save B');
    await writeDelay();
    expect(lastSent()).toEqual({ size: 13, theme: { ...B, ...listB }, saveName: 'Save B' });
    await first.resolve({ list: madeName(A) });
    await advance(5000);
    expect(await shownSet()).toEqual({ ...B, ...listB });
    expect(screen.queryByText(DIRTY)).toBeNull();
  });

  it('an answer for another grid holding the same set is not stored in this one', async () => {
    seed({ name: 'Save A', theme: A }, { name: 'Copy of A', theme: A });
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    await boot(<App />);
    await writeDelay();
    await openSaved('Copy of A');
    await first.resolve({ list: 'custom/theme_from_save_a' });
    await advance();
    expect(await shownSet()).toEqual(A);
    await writeDelay();
    expect(lastSent()).toEqual({ size: 15, theme: A, saveName: 'Copy of A' });
  });

  it('a New grid then takes none of the old set’s words or names', async () => {
    seed({ name: 'Save A', theme: A });
    await boot(<App />);
    await advance(300);
    await newGrid();
    await advance(5000);
    writes.mockClear();
    await addEntry('Jenna');
    await writeDelay();
    expect(sent()).toEqual([{ size: 15, theme: { entries: [{ text: 'Jenna' }] }, saveName: null }]);
  });
});

describe('a background write that fails', () => {
  it('stores nothing, leaves the page usable, and a later change writes again', async () => {
    writes.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'CANNOT_WRITE', message: 'Disk is full' })
    );
    seed({ name: 'Thirty Rock', theme: LISTLESS });
    await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(await shownSet()).toEqual(LISTLESS);
    expect(screen.queryByText(DIRTY)).toBeNull();
    await addEntry('Kenneth');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    expect((await shownSet()).list).toBe('custom/theme_thirty_rock');
  });
});

describe('the writes of one document go one after the other', () => {
  /** The first write stays unanswered until the test answers or fails it. */
  const holdFirst = () => {
    const first = {};
    const held = new Promise((resolve, reject) => {
      first.answer = () => act(async () => resolve({ list: LIST }));
      first.fail = () =>
        act(async () =>
          reject(new ApiError({ status: 500, code: 'CANNOT_WRITE', message: 'Disk is full' }))
        );
    });
    writes.mockReturnValueOnce(held);
    return first;
  };

  it.each([
    ['answered', (first) => first.answer()],
    ['failed', (first) => first.fail()],
  ])('a further change waits until the first is %s, then the newest set is sent', async (_n, end) => {
    const first = holdFirst();
    await boot(<App />);
    await addEntry('Tina Fey');
    await writeDelay();
    await addEntry('Kenneth');
    await writeDelay();
    await addEntry('TV');
    await advance(5000);
    expect(writes).toHaveBeenCalledTimes(1);
    await end(first);
    await advance(5000);
    expect(writes.mock.calls.length).toBeGreaterThan(1);
    expect(lastSent().theme.entries.map((e) => e.text)).toEqual(['Tina Fey', 'Kenneth', 'TV']);
  });

  it('another grid opened meanwhile is written without waiting', async () => {
    const other = { title: 'Puzzle B', entries: [{ text: 'Jenna' }] };
    holdFirst();
    seed({ name: 'Save A', theme: LISTLESS }, { name: 'Save B', theme: other });
    await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    await openSaved('Save B');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    expect(lastSent()).toEqual({ size: 15, theme: other, saveName: 'Save B' });
  });
});

describe('two documents sharing one list file: it ends at the open grid’s set', () => {
  const SAVED = { ...LISTLESS, list: LIST };
  const OPENED = ['Tina Fey'];
  const EDITED = ['Tina Fey', 'Kenneth'];

  /**
   * The route and its files: `file[list]` holds the words of the write answered last, which is the
   * one that landed last. `hold(words)` leaves the next write of exactly those words unanswered
   * until `release`, which stays unset while no such write has been sent.
   */
  const route = () => {
    const file = {};
    const holds = [];
    writes.mockImplementation(({ theme }) => {
      const words = theme.entries.map((e) => e.text);
      const land = (list = theme.list) => {
        file[list] = words;
        return { list };
      };
      const at = holds.findIndex((h) => h.words === words.join());
      if (at < 0) return Promise.resolve(land());
      const [held] = holds.splice(at, 1);
      return new Promise((resolve) => {
        held.release = (list) => act(async () => resolve(land(list)));
      });
    });
    const hold = (words) => {
      const held = { words: words.join() };
      holds.push(held);
      return held;
    };
    return { file, hold };
  };

  const openAgain = async () => {
    await openSaved('Thirty Rock');
    expect(await shownSet()).toEqual(SAVED);
    await writeDelay();
  };

  /** A save with a list: an edit's write is on its way when the save is opened again. */
  const reopenedOverASlowWrite = async () => {
    const { file, hold } = route();
    seed({ name: 'Thirty Rock', theme: SAVED });
    await boot(<App />);
    await writeDelay();
    const running = hold(EDITED);
    await addEntry('Kenneth');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    await openAgain();
    expect(writes).toHaveBeenCalledTimes(3);
    expect(file[LIST]).toEqual(OPENED);
    return { file, running };
  };

  it('a save opened again over a write on its way and one waiting its turn', async () => {
    const QUEUED = [...EDITED, 'TV'];
    const { file, hold } = route();
    seed({ name: 'Thirty Rock', theme: SAVED });
    await boot(<App />);
    await writeDelay();
    const running = hold(EDITED);
    const waiting = hold(QUEUED);
    await addEntry('Kenneth');
    await writeDelay();
    await addEntry('TV');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    await openAgain();
    expect(writes).toHaveBeenCalledTimes(3);
    expect(file[LIST]).toEqual(OPENED);
    await running.release();
    await advance(5000);
    // Answered well after the first: what was written again for that one is already in the file.
    await waiting.release?.();
    await advance(5000);
    expect(file[LIST]).toEqual(OPENED);
  });

  it('a save opened again over a write on its way, with nothing waiting', async () => {
    const { file, running } = await reopenedOverASlowWrite();
    await running.release();
    await advance(5000);
    expect(file[LIST]).toEqual(OPENED);
  });

  it('the second of two saves of one title, opened while the first’s write is on its way', async () => {
    const { file, hold } = route();
    seed(
      { name: 'Save 1', theme: SAVED },
      { name: 'Save 2', theme: { ...SAVED, entries: [{ text: 'Jenna' }] } }
    );
    const first = hold(OPENED);
    await boot(<App />);
    await writeDelay();
    await openSaved('Save 2');
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(2);
    expect(file[LIST]).toEqual(['Jenna']);
    await first.release();
    await advance(5000);
    expect(file[LIST]).toEqual(['Jenna']);
  });

  it('a replaced document’s write answered with another list asks for no further write', async () => {
    const { hold } = route();
    seed(
      { name: 'Save 1', theme: SAVED },
      { name: 'Save 2', theme: { ...SAVED, entries: [{ text: 'Jenna' }] } }
    );
    const first = hold(OPENED);
    await boot(<App />);
    await writeDelay();
    await openSaved('Save 2');
    await writeDelay();
    // Asked for under the open grid's list, written under the next free name.
    await first.release(`${LIST}_2`);
    await advance(10000);
    expect(writes).toHaveBeenCalledTimes(2);
    expect((await shownSet()).list).toBe(LIST);
  });

  it('the open grid’s set is written again once, not endlessly', async () => {
    const { running } = await reopenedOverASlowWrite();
    await running.release();
    await advance(120000);
    expect(writes).toHaveBeenCalledTimes(4);
    expect(lastSent()).toEqual({ size: 15, theme: SAVED, saveName: 'Thirty Rock' });
  });

  it('a replaced write answered during an autofill run is made good after the run', async () => {
    let run;
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
    vi.spyOn(api, 'openProgress').mockImplementation((_id, handlers) => {
      run = handlers;
      return { close() {} };
    });
    const { file, running } = await reopenedOverASlowWrite();
    await press(/^autofill$/i);
    await press(/start autofill/i);
    expect(run).toBeTruthy();
    await running.release();
    await advance(5000);
    expect(writes).toHaveBeenCalledTimes(3);
    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    await act(async () =>
      run.onEvent({
        status: 'complete',
        data: { success: true, grid, slots_filled: 1, total_slots: 1 },
      })
    );
    await writeDelay();
    expect(file[LIST]).toEqual(OPENED);
  });
});

describe('while an autofill run holds the editing', () => {
  it('no write starts; the one a change asked for is made when the run is over', async () => {
    let run;
    vi.spyOn(api, 'startFill').mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
    vi.spyOn(api, 'openProgress').mockImplementation((_id, handlers) => {
      run = handlers;
      return { close() {} };
    });
    await boot(<App />);
    await addEntry('Tina Fey');
    await advance(300);
    await press(/^autofill$/i);
    await press(/start autofill/i);
    expect(run).toBeTruthy();
    await advance(5000);
    expect(writes).not.toHaveBeenCalled();
    const grid = Array.from({ length: 15 }, () => Array(15).fill('.'));
    await act(async () =>
      run.onEvent({
        status: 'complete',
        data: { success: true, grid, slots_filled: 1, total_slots: 1 },
      })
    );
    await writeDelay();
    expect(sent()).toEqual([
      { size: 15, theme: { entries: [{ text: 'Tina Fey' }] }, saveName: null },
    ]);
  });
});
