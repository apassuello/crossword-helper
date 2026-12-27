/**
 * Shared support for the theme list file's App tests
 * (docs/superpowers/plans/2026-12-26-theme-list-file.md, "The page"). Not a test file.
 *
 * `api.writeThemeList` is installed by assignment, never `vi.spyOn`: a spy on a method that does not
 * exist throws. Time is faked from before the App renders, so nothing here waits for real; the storage
 * is the real one over the setup file's localStorage mock.
 */
import { vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { ToastProvider } from '../components/bench/Toast';

/** Filled by the ThemeWordsPanel mock each test file declares: the props App hands the panel. */
export const probe = { theme: null };

export const DIRTY = 'unsaved changes';
export const LIST = 'custom/theme_thirty_rock';
export const TICKED_KEY = 'crossword_ticked_wordlists';

/** The name the stubbed route answers for a set with none: from the set's title, else its first entry. */
export const madeName = (theme) =>
  `custom/theme_${String(theme.title || theme.entries?.[0]?.text || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')}`;

export let store;
export let writes;
let originalWrite;

export function install() {
  store = new Map();
  probe.theme = null;
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  global.localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  vi.setSystemTime(new Date(2026, 11, 26, 18, 56));
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive Dictionary' },
      { key: LIST, name: 'Theme Thirty Rock' },
    ],
  });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  vi.spyOn(api, 'themeReport').mockResolvedValue({ success: true, entries: [] });
  originalWrite = Object.getOwnPropertyDescriptor(api, 'writeThemeList');
  writes = vi.fn(async ({ theme }) => ({ list: theme.list ?? madeName(theme) }));
  api.writeThemeList = writes;
  vi.spyOn(console, 'error').mockImplementation(() => {});
}

export function uninstall() {
  if (originalWrite) Object.defineProperty(api, 'writeThemeList', originalWrite);
  else delete api.writeThemeList;
  vi.useRealTimers();
  vi.restoreAllMocks();
}

/** What the page asked to have written, in order. */
export const sent = () => writes.mock.calls.map((call) => call[0]);
export const lastSent = () => sent()[sent().length - 1];

/** Every later write waits for the one `release` returned here. */
export function holdWrites() {
  let resolve;
  const held = new Promise((res) => {
    resolve = res;
  });
  writes.mockImplementation(() => held);
  return { release: (answer) => act(async () => resolve(answer)) };
}

export const deferred = () => {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve: (value) => act(async () => resolve(value)) };
};

/** In short steps: React runs an effect when an `act` ends, so one long step would hide what it schedules. */
export async function advance(ms = 0) {
  let left = ms;
  do {
    const step = Math.min(left, 100);
    await act(() => vi.advanceTimersByTimeAsync(step));
    left -= step;
  } while (left > 0);
}
/** Longer than "about a second": whatever a change asked for has been sent. */
export const writeDelay = () => advance(1500);

export const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
export const letters = (c) =>
  Array.from(c.querySelectorAll('text.xw-cell-letter')).map((el) => el.textContent);
export const redLetters = (c) =>
  Array.from(c.querySelectorAll('text.xw-cell-letter')).filter(
    (el) => el.getAttribute('fill') === 'var(--danger)'
  );
export const focusEl = (c) => c.querySelector('.xw-grid-focus');

const button = (name) => screen.getByRole('button', { name });
export const press = async (name) => {
  fireEvent.click(button(name));
  await advance();
};
const pressIfShown = async (name) => {
  const found = screen.queryByRole('button', { name });
  if (found) fireEvent.click(found);
  await advance();
};

export async function boot(ui) {
  const view = render(ui, { wrapper: ToastProvider });
  await advance();
  return view;
}

// ---------- the theme set ----------

const panel = async () => {
  if (!document.querySelector('.theme-words-panel')) await press(/^Theme$/);
  return probe.theme;
};
/** One operation of the Theme tool, on the props App hands it. */
export const themeOp = async (operate) => {
  const props = await panel();
  await act(async () => operate(props));
};
export const addEntry = (text) => themeOp((p) => p.onAddLines(text));
export const shownSet = async () => (await panel()).themeSet;

// ---------- the documents ----------

const blankCells = (size, edits) =>
  Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => ({
      letter: '',
      isBlack: false,
      isThemeLocked: false,
      number: null,
      isError: false,
      isAutofilled: false,
      ...(edits[`${r},${c}`] || {}),
    }))
  );

export const CAT = { '0,0': { letter: 'C' }, '0,1': { letter: 'A' }, '0,2': { letter: 'T' } };

/** Stored saves, newest first: the first is the one restored when the App starts. */
export const seed = (...saves) =>
  store.set(
    SAVE_KEY,
    JSON.stringify(
      saves.map(({ name, size = 15, theme, edits = {}, savedAt = '2026-12-26T10:00:00.000Z' }) => ({
        id: `id-${name}`,
        name,
        savedAt,
        size,
        grid: blankCells(size, edits),
        numbering: {},
        symmetryEnabled: true,
        ...(theme ? { theme } : {}),
      }))
    )
  );
export const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');

export async function openSaved(name) {
  await press('Open saved');
  const row = screen.getByText(name, { selector: 'li *' }).closest('li');
  fireEvent.click(within(row).getByRole('button', { name: 'Open' }));
  await advance();
  await pressIfShown('Replace');
}

export async function saveGrid(name) {
  await press(/save grid/i);
  if (name !== undefined) {
    fireEvent.change(screen.getByRole('textbox', { name: 'Name this grid' }), {
      target: { value: name },
    });
  }
  await press('Save');
}

export async function newGrid() {
  await press('15×15');
  await pressIfShown('Replace');
}
