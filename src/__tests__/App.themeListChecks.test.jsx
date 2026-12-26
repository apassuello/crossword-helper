/**
 * The theme list file, `Verify words` and `Clean grid`: they wait for a write of the set and send its
 * list after the ticked ones (docs/superpowers/plans/2026-12-26-theme-list-file.md, "The page").
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import App from '../App';
import { api, ApiError } from '../api/client';
import {
  CAT,
  LIST,
  TICKED_KEY,
  install,
  uninstall,
  store,
  writes,
  sent,
  lastSent,
  holdWrites,
  deferred,
  advance,
  writeDelay,
  letters,
  redLetters,
  press,
  boot,
  themeOp,
  addEntry,
  seed,
  openSaved,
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

const flagged = {
  invalid_words: [{ word: 'CAT', status: 'invalid', cells: [[0, 0], [0, 1], [0, 2]] }],
  invalid_count: 1,
  total_checked: 3,
};
const allValid = { invalid_words: [], invalid_count: 0, total_checked: 3 };
const blanking = ({ grid }) => ({
  grid: grid.map((row) => row.map((x) => ({ ...x, letter: '' }))),
  removed_count: 3,
});
const untouched = ({ grid }) => ({ grid, removed_count: 0 });

let verifySpy;
let cleanSpy;
beforeEach(() => {
  install();
  verifySpy = vi.spyOn(api, 'verifyWords').mockResolvedValue(allValid);
  cleanSpy = vi.spyOn(api, 'cleanGrid').mockImplementation(async (body) => untouched(body));
});
afterEach(uninstall);

const VERIFY = /verify words/i;
const CLEAN = /clean grid/i;
const CHECKS = [
  ['Verify words', VERIFY, () => verifySpy, 'Failed to verify words: '],
  ['Clean grid', CLEAN, () => cleanSpy, 'Failed to clean grid: '],
];
const CONFIRM = 'Clean will remove 3 letters';

const NAMED = { title: 'Thirty Rock', entries: [{ text: 'Tina Fey' }], list: LIST };
const LISTLESS = { title: 'Thirty Rock', entries: [{ text: 'Tina Fey' }] };
/** A saved grid reading CAT, restored at the start; its first write has had time to be sent. */
const restored = async (theme) => {
  seed({ name: 'Thirty Rock', theme, edits: CAT });
  const view = await boot(<App />);
  await writeDelay();
  return view;
};

describe.each(CHECKS)('%s with a theme set', (_title, button, spy, failure) => {
  it.each([
    ['the ticked list, then the theme list', undefined, ['comprehensive', LIST]],
    ['the default list, then the theme list, when nothing is ticked', [], ['comprehensive', LIST]],
    ['each name once when the theme list is ticked too', ['comprehensive', LIST], ['comprehensive', LIST]],
  ])('sends %s', async (_name, ticked, expected) => {
    if (ticked) store.set(TICKED_KEY, JSON.stringify(ticked));
    await restored(NAMED);
    await press(button);
    await writeDelay();
    expect(writes).toHaveBeenCalled();
    expect(spy()).toHaveBeenCalledTimes(1);
    expect(spy().mock.calls[0][0].wordlists).toEqual(expected);
  });

  it('pressed before the delay is over, waits for the write and sends the name it answers', async () => {
    const write = holdWrites();
    await boot(<App />);
    await addEntry('Tina Fey');
    await press(button);
    await advance(3000);
    expect(writes).toHaveBeenCalled();
    expect(lastSent().theme.entries).toEqual([{ text: 'Tina Fey' }]);
    expect(spy()).not.toHaveBeenCalled();
    await write.release({ list: LIST });
    await writeDelay();
    expect(spy()).toHaveBeenCalledTimes(1);
    expect(spy().mock.calls[0][0].wordlists).toEqual(['comprehensive', LIST]);
  });

  it('just after a change of a set already named, waits for a write of the set as it is', async () => {
    await restored(NAMED);
    const write = holdWrites();
    await addEntry('Kenneth');
    await press(button);
    await advance(3000);
    expect(spy()).not.toHaveBeenCalled();
    expect(lastSent().theme.entries).toEqual([{ text: 'Tina Fey' }, { text: 'Kenneth' }]);
    await write.release({ list: LIST });
    await writeDelay();
    expect(spy()).toHaveBeenCalledTimes(1);
  });

  it('is not sent when the write fails, and the message says why', async () => {
    writes.mockRejectedValue(
      new ApiError({ status: 409, code: 'THEME_LIST_NAME_TAKEN', message: 'Name is taken' })
    );
    await restored(NAMED);
    await press(button);
    await writeDelay();
    expect(screen.getByText(`${failure}Name is taken`)).toBeInTheDocument();
    expect(spy()).not.toHaveBeenCalled();
  });

  it('after a failed background write, writes again before the check', async () => {
    writes.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'CANNOT_WRITE', message: 'Disk is full' })
    );
    await restored(LISTLESS);
    expect(writes).toHaveBeenCalledTimes(1);
    await press(button);
    await writeDelay();
    expect(writes.mock.calls.length).toBeGreaterThan(1);
    expect(spy()).toHaveBeenCalledTimes(1);
    expect(spy().mock.calls[0][0].wordlists).toEqual(['comprehensive', 'custom/theme_thirty_rock']);
  });

  it('pressed while an older set is being written, waits for a write of the new one', async () => {
    await restored(NAMED);
    const older = deferred();
    const newer = deferred();
    writes.mockReturnValue(newer.promise).mockReturnValueOnce(older.promise);
    await addEntry('Kenneth');
    await writeDelay();
    await addEntry('TV');
    await press(button);
    await older.resolve({ list: LIST });
    await writeDelay();
    expect(spy()).not.toHaveBeenCalled();
    expect(lastSent().theme.entries.map((e) => e.text)).toEqual(['Tina Fey', 'Kenneth', 'TV']);
    await newer.resolve({ list: LIST });
    await writeDelay();
    expect(spy()).toHaveBeenCalledTimes(1);
  });

  it('pressed on another grid while the first grid is being written, sends its own list', async () => {
    const other = { title: 'Puzzle B', entries: [{ text: 'Jenna' }], list: 'custom/theme_puzzle_b' };
    seed({ name: 'Save A', theme: LISTLESS }, { name: 'Save B', theme: other, edits: CAT });
    const first = deferred();
    writes.mockReturnValueOnce(first.promise);
    await boot(<App />);
    await writeDelay();
    expect(writes).toHaveBeenCalledTimes(1);
    await openSaved('Save B');
    await press(button);
    await first.resolve({ list: 'custom/theme_puzzle_a' });
    await writeDelay();
    expect(spy()).toHaveBeenCalledTimes(1);
    expect(spy().mock.calls[0][0].wordlists).toEqual(['comprehensive', 'custom/theme_puzzle_b']);
    sent()
      .slice(1)
      .forEach((body) => expect(body).toEqual({ size: 15, theme: other, saveName: 'Save B' }));
  });

  it('on a set that was removed sends the ticked lists alone', async () => {
    await restored({ entries: [{ text: 'Tina Fey' }], list: LIST });
    expect(writes).toHaveBeenCalledTimes(1);
    await themeOp((p) => p.onRemoveEntry(0));
    await press(button);
    await writeDelay();
    expect(spy()).toHaveBeenCalledTimes(1);
    expect(spy().mock.calls[0][0].wordlists).toEqual(['comprehensive']);
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('on a grid with no set sends what it sends today, and nothing is written', async () => {
    seed({ name: 'Plain', edits: CAT });
    await boot(<App />);
    await press(button);
    await writeDelay();
    const [body] = spy().mock.calls[0];
    expect(Object.keys(body).sort()).toEqual(['grid', 'size', 'wordlists']);
    expect(body.wordlists).toEqual(['comprehensive']);
    expect(writes).not.toHaveBeenCalled();
  });
});

describe('a write given up for want of an answer', () => {
  it('Verify words says so, and a later press writes again and sends the check', async () => {
    writes.mockRejectedValue(
      new ApiError({ status: 0, code: 'TIMEOUT', message: 'No answer after 65 seconds' })
    );
    await restored(LISTLESS);
    await press(VERIFY);
    await writeDelay();
    expect(screen.getByText('Failed to verify words: No answer after 65 seconds')).toBeInTheDocument();
    expect(verifySpy).not.toHaveBeenCalled();
    writes.mockReset();
    writes.mockResolvedValue({ list: LIST });
    await press(VERIFY);
    await writeDelay();
    expect(writes).toHaveBeenCalled();
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(verifySpy.mock.calls[0][0].wordlists).toEqual(['comprehensive', LIST]);
  });
});

describe('a check on a set that gets its name while being asked', () => {
  it('Verify words applies its answer', async () => {
    verifySpy.mockResolvedValue(flagged);
    seed({ name: 'Thirty Rock', theme: LISTLESS, edits: CAT });
    const { container } = await boot(<App />);
    await press(VERIFY);
    await writeDelay();
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(verifySpy.mock.calls[0][0].wordlists).toContain('custom/theme_thirty_rock');
    expect(redLetters(container)).toHaveLength(3);
    expect(screen.getByText(/1 of 3 words flagged/)).toBeInTheDocument();
  });

  it('Clean grid opens its confirmation and keeps it open', async () => {
    cleanSpy.mockImplementation(async (body) => blanking(body));
    seed({ name: 'Thirty Rock', theme: LISTLESS, edits: CAT });
    await boot(<App />);
    await press(CLEAN);
    await advance(3000);
    expect(cleanSpy).toHaveBeenCalledTimes(1);
    expect(cleanSpy.mock.calls[0][0].wordlists).toContain('custom/theme_thirty_rock');
    expect(screen.getByText(CONFIRM)).toBeInTheDocument();
  });
});

describe('a change of the set or the grid drops what a check would apply', () => {
  const sentWithTheList = (spy) =>
    expect(spy.mock.calls[0][0].wordlists).toEqual(['comprehensive', LIST]);

  it('Verify words: an answer landing after the set changed flags nothing and says nothing', async () => {
    const answer = deferred();
    verifySpy.mockReturnValue(answer.promise);
    const { container } = await restored(NAMED);
    await press(VERIFY);
    await writeDelay();
    sentWithTheList(verifySpy);
    await addEntry('Kenneth');
    await answer.resolve(flagged);
    await advance();
    expect(redLetters(container)).toHaveLength(0);
    expect(screen.queryByText(/words flagged/)).toBeNull();
  });

  it('Clean grid: an answer landing after the set changed opens no confirmation', async () => {
    const answer = deferred();
    cleanSpy.mockReturnValue(answer.promise);
    const { container } = await restored(NAMED);
    await press(CLEAN);
    await writeDelay();
    sentWithTheList(cleanSpy);
    await addEntry('Kenneth');
    await answer.resolve(blanking(cleanSpy.mock.calls[0][0]));
    await advance();
    expect(screen.queryByText(/Clean will remove/)).toBeNull();
    expect(letters(container)).toEqual(['C', 'A', 'T']);
  });

  it('an open Clean confirmation is closed by a change of the set, and applies nothing', async () => {
    cleanSpy.mockImplementation(async (body) => blanking(body));
    const { container } = await restored(NAMED);
    await press(CLEAN);
    await writeDelay();
    sentWithTheList(cleanSpy);
    expect(screen.getByText(CONFIRM)).toBeInTheDocument();
    await addEntry('Kenneth');
    await advance();
    expect(screen.queryByText(/Clean will remove/)).toBeNull();
    expect(letters(container)).toEqual(['C', 'A', 'T']);
  });

  it('Verify words waiting for the write applies nothing to a New grid', async () => {
    verifySpy.mockResolvedValue(flagged);
    const write = holdWrites();
    seed({ name: 'Thirty Rock', theme: NAMED, edits: CAT });
    await boot(<App />);
    await press(VERIFY);
    expect(verifySpy).not.toHaveBeenCalled();
    await newGrid();
    await write.release({ list: LIST });
    await writeDelay();
    expect(screen.queryByText(/words flagged/)).toBeNull();
  });
});
