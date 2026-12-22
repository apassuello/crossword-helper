/**
 * Marking and unmarking a whole theme word, wired in App: the key and the button lock or unlock the
 * word as one undo step, and a marked word joins the theme set unless its grid form is there already.
 * The child components are wrapped only to capture the props App hands them, as App.gate.test.jsx does.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const captured = vi.hoisted(() => ({}));
vi.mock('../components/bench/CrosswordGrid', async () => {
  const actual = await vi.importActual('../components/bench/CrosswordGrid');
  const R = await import('react');
  const W = (props) => {
    if (props) captured.grid = props;
    return R.createElement(actual.default, props);
  };
  return { ...actual, default: W };
});
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    if (props) captured.theme = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));
vi.mock('../components/bench/GridPanel', async () => {
  const actual = await vi.importActual('../components/bench/GridPanel');
  const R = await import('react');
  const W = (props) => {
    if (props) captured.gridPanel = props;
    return R.createElement(actual.default, props);
  };
  return { ...actual, default: W };
});

const WORD = 'ABCDEFGHIJKLMNO';
const UNFINISHED = 'Finish the word first, then mark it as a theme word.';
const SHORT = 'A theme word needs three letters or more.';
const HELD = 'Every square here is also in a marked word that crosses it. Right-click a square to unlock it.';
const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const locks = (c) => c.querySelectorAll('path[fill="var(--accent)"]').length;
const letters = (c) => Array.from(c.querySelectorAll('.xw-cell-letter')).map((el) => el.textContent);
const focusEl = (c) => c.querySelector('.xw-grid-focus');
const pressMark = (c, over = {}) => fireEvent.keyDown(focusEl(c), { key: 'l', ctrlKey: true, ...over });
const button = () => screen.getByRole('button', { name: /mark (as )?theme word/i });
const texts = () => (captured.theme.themeSet?.entries || []).map((e) => e.text);
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  global.localStorage.getItem.mockReturnValue(null);
  for (const k of Object.keys(captured)) delete captured[k];
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [] });
  vi.spyOn(storage, 'load').mockResolvedValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  vi.spyOn(storage, 'save').mockResolvedValue({ savedAt: 'x', id: 'x', name: 'n', forked: false });
  vi.spyOn(api, 'themeReport');
});
afterEach(() => vi.restoreAllMocks());

const boot = async () => {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await waitFor(() => expect(captured.theme).toBeDefined());
  return { user, ...view };
};
/** Types `word` from the start of `row` and puts the cursor back on it. */
const typeRow = (container, row, word) => {
  fireEvent.click(cells(container)[row * 15]);
  for (const key of word) fireEvent.keyDown(focusEl(container), { key });
  fireEvent.click(cells(container)[row * 15 + 1]);
};

describe('the grid', () => {
  it('Ctrl+L locks the whole word, again unlocks it; the letters stay; each is one undo step', async () => {
    const { user, container } = await boot();
    typeRow(container, 0, WORD);
    expect(button()).toHaveTextContent('Mark as theme word');
    pressMark(container);
    expect(locks(container)).toBe(15);
    expect(button()).toHaveTextContent('Unmark theme word');
    pressMark(container);
    expect(locks(container)).toBe(0);
    expect(letters(container)).toEqual([...WORD]);
    await flush();
    await user.click(screen.getByRole('button', { name: /^undo/i }));
    expect(locks(container)).toBe(15);
    await user.click(screen.getByRole('button', { name: /^undo/i }));
    expect(locks(container)).toBe(0);
    expect(letters(container)).toEqual([...WORD]);
  });

  it('the button does the same and leaves the keyboard in the grid', async () => {
    const { user, container } = await boot();
    typeRow(container, 0, WORD);
    document.activeElement.blur();
    await user.click(button());
    expect(locks(container)).toBe(15);
    expect(document.activeElement).toBe(focusEl(container));
  });

  it('on an empty square of an unfinished word nothing is marked: a message says to finish it', async () => {
    const { container } = await boot();
    typeRow(container, 0, 'ABC');
    fireEvent.click(cells(container)[5]);
    pressMark(container);
    expect(await screen.findByText(UNFINISHED)).toBeInTheDocument();
    expect(locks(container)).toBe(0);
    await flush();
    expect(texts()).toEqual([]);
  });

  it('a word under three letters: a message, nothing written', async () => {
    const { container } = await boot();
    act(() => captured.grid.onToggleBlack(0, 2));
    typeRow(container, 0, 'AB');
    pressMark(container);
    expect(await screen.findByText(SHORT)).toBeInTheDocument();
    expect(locks(container)).toBe(0);
  });

  it('a word held whole by marked crossings says so, and is no undo step', async () => {
    const { user, container } = await boot();
    // A 3x3 corner between black squares, every square locked.
    act(() => {
      for (const i of [0, 1, 2]) {
        captured.grid.onToggleBlack(i, 3);
        captured.grid.onToggleBlack(3, i);
      }
    });
    act(() => {
      for (const r of [0, 1, 2]) {
        for (const c of [0, 1, 2]) {
          captured.grid.onSetLetter(r, c, 'A');
          captured.grid.onToggleLock(r, c);
        }
      }
    });
    expect(locks(container)).toBe(9);
    act(() => captured.grid.onToggleThemeWord(0, 0, 'across'));
    expect(await screen.findByText(HELD)).toBeInTheDocument();
    expect(locks(container)).toBe(9);
    // Undo takes back the last lock set above, so the refused unmark left no step before it.
    await user.click(screen.getByRole('button', { name: /^undo/i }));
    expect(locks(container)).toBe(8);
  });
});

describe('the theme set', () => {
  it('with no set, the word starts one and nothing is asked', async () => {
    const { container } = await boot();
    typeRow(container, 0, WORD);
    pressMark(container);
    await flush();
    expect(texts()).toEqual([WORD]);
    expect(api.themeReport).not.toHaveBeenCalled();
  });

  it('unmarking leaves the word in the set, and marking again adds no second one', async () => {
    const { container } = await boot();
    typeRow(container, 0, WORD);
    pressMark(container);
    pressMark(container);
    expect(locks(container)).toBe(0);
    expect(texts()).toEqual([WORD]);
    pressMark(container);
    await waitFor(() => expect(api.themeReport).toHaveBeenCalledTimes(1));
    await flush();
    expect(texts()).toEqual([WORD]);
  });

  it('an entry with the same grid form is the word, by the report of the command line', async () => {
    const { container } = await boot();
    act(() => { captured.theme.onAddLines('Abcdefg hijklmno'); });
    typeRow(container, 0, WORD);
    const d = deferred();
    api.themeReport.mockReturnValue(d.promise);
    pressMark(container);
    expect(locks(container)).toBe(15); // the lock does not wait for the answer
    expect(api.themeReport).toHaveBeenCalledWith({
      size: 15,
      theme: { entries: [{ text: 'Abcdefg hijklmno' }] },
    });
    await act(async () => d.resolve({ entries: [{ text: 'Abcdefg hijklmno', normalized: WORD }] }));
    expect(texts()).toEqual(['Abcdefg hijklmno']);
  });

  it.each([
    ['fails', (d) => d.reject(new Error('down'))],
    ['has no entries', (d) => d.resolve({ success: true })],
  ])('when the report %s the word is added', async (_name, land) => {
    const { container } = await boot();
    act(() => { captured.theme.onAddLines('OTHER'); });
    typeRow(container, 0, WORD);
    const d = deferred();
    api.themeReport.mockReturnValue(d.promise);
    pressMark(container);
    expect(texts()).toEqual(['OTHER']);
    await act(async () => land(d));
    await flush();
    expect(texts()).toEqual(['OTHER', WORD]);
  });

  it('a word added to the set while the report is out stays', async () => {
    const { container } = await boot();
    act(() => { captured.theme.onAddLines('OTHER'); });
    typeRow(container, 0, WORD);
    const d = deferred();
    api.themeReport.mockReturnValue(d.promise);
    pressMark(container);
    act(() => { captured.theme.onAddLines('LATER'); });
    await act(async () => d.resolve({ entries: [{ text: 'OTHER', normalized: 'OTHER' }] }));
    expect(texts()).toEqual(['OTHER', 'LATER', WORD]);
  });

  it('an answer for a document that was replaced is dropped', async () => {
    const { container } = await boot();
    act(() => { captured.theme.onAddLines('OTHER'); });
    typeRow(container, 0, WORD);
    const d = deferred();
    api.themeReport.mockReturnValue(d.promise);
    pressMark(container);
    act(() => captured.gridPanel.onNewGrid(15));
    expect(texts()).toEqual([]);
    await act(async () => d.resolve({ entries: [{ text: 'OTHER', normalized: 'OTHER' }] }));
    await flush();
    expect(texts()).toEqual([]);
  });
});

describe('while Apply All runs', () => {
  it('the key and the button are off, and back on when it ends', async () => {
    const { user, container } = await boot();
    typeRow(container, 0, WORD);
    let token;
    act(() => { token = captured.theme.onBatchBegin(); });
    expect(button()).toHaveAttribute('aria-disabled', 'true');
    pressMark(container);
    await user.click(button());
    expect(locks(container)).toBe(0);
    act(() => captured.theme.onBatchEnd(token));
    expect(button()).not.toHaveAttribute('aria-disabled');
    pressMark(container);
    expect(locks(container)).toBe(15);
  });
});
