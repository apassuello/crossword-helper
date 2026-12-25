/**
 * The live fill check in the real App (milestone 2 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-2-core.md): typing asks, a dead end lights its entry
 * amber and writes the line under the grid, the switch and a running autofill turn it off.
 * Real App, real hook, real timers; only the API client is spied.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const amber = (c) => c.querySelectorAll('[data-dead-end="true"]');
const line = (c) => c.querySelector('p.xw-fill-check');
const PAUSED = 'Editing is paused while autofill runs.';
const SLOW = { timeout: 3000 };

const FIRST_ACROSS = {
  row: 0,
  col: 0,
  direction: 'across',
  length: 15,
  pattern: 'Q??????????????',
  cells: Array.from({ length: 15 }, (_, c) => [0, c]),
};
const FIRST_DOWN = {
  row: 0,
  col: 0,
  direction: 'down',
  length: 15,
  pattern: 'Q??????????????',
  cells: Array.from({ length: 15 }, (_, r) => [r, 0]),
};
const DEAD = { success: true, refuted: true, entry: FIRST_ACROSS };
const CLEAR = { success: true, refuted: false, entry: null };

let store;
let checkSpy;
let takeBackWords;

beforeEach(() => {
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [
      { key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' },
      { key: 'custom/demo_words', name: 'Demo Words', category: 'custom' },
    ],
  });
  // The server's numbering wins over the local pass: give the first cell its number.
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1 } });
  // A grid with a letter typed in is a dead end; an empty one is not. Asked for the words to take
  // back, the answer has none unless a test says otherwise.
  takeBackWords = [];
  checkSpy = vi.spyOn(api, 'checkFill').mockImplementation(async ({ grid, takeBack }) => {
    if (!grid.flat().some((ch) => /[A-Z]/.test(ch))) return CLEAR;
    return takeBack ? { ...DEAD, take_back: takeBackWords, take_back_timed_out: false } : DEAD;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function setup() {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  // The blank grid is checked once, and nothing is found.
  await waitFor(() => expect(line(view.container).textContent).toBe('No dead end found.'), SLOW);
  return { user, ...view };
}

async function typeQ(user, container) {
  await user.click(cells(container)[0]);
  await user.keyboard('Q');
}

describe('the live fill check in the App', () => {
  it('typing a letter asks about the grid as it is, against the default list; a dead end is amber and named', async () => {
    const { user, container } = await setup();
    expect(amber(container)).toHaveLength(0);
    const before = checkSpy.mock.calls.length;

    await typeQ(user, container);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    expect(line(container).textContent).toBe("This grid can't be filled as it stands: the words run out at 1 Across.");

    // One edit, two questions: the check, then the words to take back and the square written, for the same grid.
    await waitFor(() => expect(checkSpy.mock.calls.length).toBe(before + 2), SLOW);
    const [asked, again] = checkSpy.mock.calls.slice(before).map((call) => call[0]);
    expect(asked.grid[0][0]).toBe('Q');
    expect(asked.size).toBe(15);
    expect(asked.wordlists).toEqual(['comprehensive']);
    expect('takeBack' in asked).toBe(false);
    expect(again).toEqual({ ...asked, takeBack: true, freeSquares: true, written: [[0, 0, '']] });
    expect(line(container).textContent).toBe("This grid can't be filled as it stands: the words run out at 1 Across.");
  });

  it('the line names the words to take back once they are in', async () => {
    takeBackWords = [FIRST_DOWN];
    const { user, container } = await setup();
    await typeQ(user, container);
    await waitFor(
      () =>
        expect(line(container).textContent).toBe(
          "This grid can't be filled as it stands: the words run out at 1 Across. Taking back 1 Down would free it."
        ),
      SLOW
    );
    expect(amber(container)).toHaveLength(15);
  });

  it('the line under it gives the letters of the selected empty square, and none at a dead end', async () => {
    checkSpy.mockImplementation(async ({ grid, lettersAt }) => {
      if (grid[0][0] === 'Q') return DEAD;
      return lettersAt ? { ...CLEAR, letters: lettersAt[1] === 3 ? 'AEO' : '', letters_timed_out: false } : CLEAR;
    });
    const { user, container } = await setup();
    const letters = () => container.querySelector('p.xw-square-letters').textContent;
    expect(letters()).toBe('');

    await user.click(cells(container)[3]);
    await waitFor(() => expect(letters()).toBe('This square can hold: A E O'), SLOW);
    expect(checkSpy.mock.calls.at(-1)[0].lettersAt).toEqual([0, 3]);
    await user.click(cells(container)[4]);
    expect(letters()).toBe('');
    await waitFor(() => expect(letters()).toBe('No letter fits here.'), SLOW);

    await typeQ(user, container); // in the first square; the second is then selected
    await waitFor(() => expect(letters()).toBe('Letters are not shown while a dead end stands.'), SLOW);
    await user.click(cells(container)[0]);
    expect(letters()).toBe('');
    await user.click(cells(container)[20]);
    expect(letters()).toBe('Letters are not shown while a dead end stands.');
    await user.keyboard('.'); // black, and still selected
    await waitFor(() => expect(amber(container).length).toBeGreaterThan(0), SLOW);
    expect(letters()).toBe('');
  });

  it('taking the letter back clears the amber and the line with it', async () => {
    const { user, container } = await setup();
    await typeQ(user, container);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);

    await user.click(cells(container)[0]);
    await user.keyboard('{Backspace}');
    // At once: the answer on screen was about another grid.
    expect(amber(container)).toHaveLength(0);
    expect(line(container).textContent).toBe('');
    await waitFor(() => expect(line(container).textContent).toBe('No dead end found.'), SLOW);
  });

  it('the lists ticked in Autofill are the ones it asks about', async () => {
    const { user, container } = await setup();
    await user.click(screen.getByRole('button', { name: /^Autofill$/ }));
    await user.click(await screen.findByLabelText('Demo Words'));
    await waitFor(
      () => expect(checkSpy.mock.calls.at(-1)[0].wordlists).toEqual(['comprehensive', 'custom/demo_words']),
      SLOW
    );
    expect(line(container)).not.toBeNull();
  });

  it('the Fill check switch turns it off, is remembered, and turns it back on', async () => {
    const { user, container } = await setup();
    await typeQ(user, container);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    const asked = checkSpy.mock.calls.length;

    await user.click(screen.getByRole('button', { name: /fill check/i }));
    expect(amber(container)).toHaveLength(0);
    expect(line(container)).toBeNull();
    expect(store.get('crossword_fill_check_enabled')).toBe('false');
    await user.click(cells(container)[1]);
    await user.keyboard('Z');
    await new Promise((r) => setTimeout(r, 700));
    expect(checkSpy.mock.calls.length).toBe(asked);

    await user.click(screen.getByRole('button', { name: /fill check/i }));
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    expect(checkSpy.mock.calls.at(-1)[0].grid[0].slice(0, 2)).toEqual(['Q', 'Z']);
  });

  it('a stored "off" is honoured from the start', async () => {
    store.set('crossword_fill_check_enabled', 'false');
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(cells(container)).toHaveLength(225));
    await typeQ(user, container);
    await new Promise((r) => setTimeout(r, 700));
    expect(checkSpy).not.toHaveBeenCalled();
    expect(line(container)).toBeNull();
  });

  it('it is off while an autofill runs: the amber goes and nothing is asked', async () => {
    vi.spyOn(api, 'startFill').mockImplementation(() => new Promise(() => {}));
    const { user, container } = await setup();
    await typeQ(user, container);
    await waitFor(() => expect(amber(container)).toHaveLength(15), SLOW);
    const asked = checkSpy.mock.calls.length;

    await user.click(screen.getByRole('button', { name: /^autofill$/i }));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await waitFor(() => expect(screen.getByText(PAUSED)).toBeInTheDocument());
    expect(amber(container)).toHaveLength(0);
    expect(line(container)).toBeNull();
    await new Promise((r) => setTimeout(r, 700));
    expect(checkSpy.mock.calls.length).toBe(asked);
  });
});

// docs/superpowers/plans/2026-12-25-corner-check.md: the corners of a grid with no dead end are searched too.
describe('the corners in the App', () => {
  const corner = (name, row, col, state) => ({ corner: name, row, col, size: 7, state });
  const CORNERS = [
    corner('top left', 0, 0, 'fill'),
    corner('top right', 0, 8, 'fill'),
    corner('bottom left', 8, 0, 'not_settled'),
    corner('bottom right', 8, 8, 'no_fill'),
  ];
  const ONE_DEAD = "The bottom right corner can't be filled as the grid stands.";
  const TIGHTEST = { row: 0, col: 0, direction: 'across', count: 7 };
  const COUNTED = { ...CLEAR, counts: [TIGHTEST], tightest: TIGHTEST };

  /** No check finds a dead end, and the bottom right corner of the 15x15 has no fill. */
  async function openApp() {
    checkSpy.mockImplementation(async ({ corners, lettersAt }) => {
      if (corners) return { ...COUNTED, corners: CORNERS };
      return lettersAt ? { ...COUNTED, letters: 'AEO', letters_timed_out: false } : COUNTED;
    });
    const user = userEvent.setup();
    const view = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(cells(view.container)).toHaveLength(225));
    await waitFor(() => expect(line(view.container).textContent).toBe(ONE_DEAD), SLOW);
    return { user, ...view };
  }

  it('names the corner, draws its empty squares amber, and keeps the counts and the letters', async () => {
    const { user, container } = await openApp();
    expect(line(container).getAttribute('data-status')).toBe('dead');
    expect(amber(container)).toHaveLength(49);
    expect(screen.getByRole('button', { name: 'Tightest entry: 1 Across, 7 words' })).toBeInTheDocument();

    await user.click(cells(container)[3]);
    await waitFor(() => expect(container.querySelector('p.xw-square-letters').textContent).toBe('This square can hold: A E O'), SLOW);
    expect(line(container).textContent).toBe(ONE_DEAD);
  });

  it('takes the amber off with an edit, and leaves a square that holds a letter unlit', async () => {
    const { user, container } = await openApp();
    await user.click(cells(container)[8 * 15 + 8]);
    await user.keyboard('Q');
    expect(amber(container)).toHaveLength(0);
    expect(line(container).textContent).toBe('');

    await waitFor(() => expect(line(container).textContent).toBe(ONE_DEAD), SLOW);
    expect(amber(container)).toHaveLength(48);
  });
});
