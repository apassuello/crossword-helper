/**
 * "Repair moves" in the Grid tool, through the whole app
 * (docs/superpowers/plans/2026-12-22-swap-and-flip.md, "On screen" and point 10). A saved 5x5 is
 * restored on load; what the grid holds is read back from the screen as rows of text: `#` black,
 * `.` empty, and apart from them the theme locks, `*` locked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import storage from '../lib/storage';
import {
  cells,
  entryOf,
  spyApp,
  rail,
  openTool,
  openClues,
  clueInputs,
  undoBtn,
  DIRTY,
} from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

// The Theme panel is a probe: it hands out the callbacks Apply All opens and closes its run with.
const theme = vi.hoisted(() => ({ props: null }));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    if (props) theme.props = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

beforeEach(() => {
  spyApp();
  theme.props = null;
  // The server's numbering never answers, so the numbers on screen are the app's own.
  vi.spyOn(api, 'numberGrid').mockImplementation(() => new Promise(() => {}));
});
afterEach(() => vi.restoreAllMocks());

// ---------- grids ----------

// The plan's example, START and COMET marked.
const START = ['START', '.#...', '.....', '...#.', 'COMET'];
const SWAPPED = ['COMET', '.#...', '.....', '...#.', 'START'];
const FLIPPED = ['COMET', '...#.', '.....', '.#...', 'START'];
const MARKS = ['*****', '.....', '.....', '.....', '*****'];
const UNLOCKED = ['.....', '.....', '.....', '.....', '.....'];

// START down the first column and COMET down the last, both marked.
const SIDES = ['S...C', 'T#..O', 'A...M', 'R..#E', 'T...T'];
const SIDE_MARKS = ['*...*', '*...*', '*...*', '*...*', '*...*'];
const SIDES_FLIPPED = ['C...S', 'O..#T', 'M...A', 'E#..R', 'T...T'];

// Every square typed, no entry a palindrome.
const FULL = ['START', 'A#BCD', 'EFGHI', 'JKL#M', 'COMET'];

const clue = (text, answer) => ({ text, answer });

// ---------- the screen ----------

const squares = (container) => [...cells(container)].map((hit) => hit.parentElement);
const asRows = (chars) => chars.join('').match(/.{1,5}/g);
const screenRows = (container) =>
  asRows(
    squares(container).map((g) => {
      if (g.querySelector('rect[fill="var(--ink)"]')) return '#';
      return g.querySelector('.xw-cell-letter')?.textContent || '.';
    })
  );
const screenLocks = (container) =>
  asRows(squares(container).map((g) => (g.querySelector('path[fill="var(--accent)"]') ? '*' : '.')));

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const pageText = () => document.body.textContent.replace(/\s+/g, ' ');
/** The swap buttons: "WORD (n Across)" or "WORD (n Down)". */
const OFFER = /^[A-Z]+ \(\d+ (Across|Down)\)$/;
const offers = () => screen.queryAllByRole('button', { name: OFFER }).map((b) => b.textContent.trim());
const button = (name) => screen.getByRole('button', { name });
const isOff = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
const HINT = 'To swap two theme words, select a marked one on the grid.';

/** Restores a saved 5x5 and waits until it is on screen, with the Grid tool's new section. */
const load = async (rows, locks = UNLOCKED, clues = {}) => {
  const edits = {};
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      edits[`${r},${c}`] = {
        letter: ch === '#' || ch === '.' ? '' : ch,
        isBlack: ch === '#',
        isThemeLocked: locks[r][c] === '*',
      };
    })
  );
  storage.load.mockResolvedValue(entryOf('R', 'Repair', 5, edits, { clues }));
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(screenRows(view.container)).toEqual(rows));
  expect(screenLocks(view.container)).toEqual(locks);
  expect(screen.getByRole('heading', { name: 'Repair moves' })).toBeInTheDocument();
  return { user, ...view };
};

/** Clicks a square: once selects the entry across, a second time the one down. */
const select = (user, container, row, col) => user.click(cells(container)[row * 5 + col]);

// ---------- the section ----------

describe('the Repair moves section', () => {
  it('has the two flip buttons', async () => {
    await load(START, MARKS);
    expect(isOff(button('Flip top to bottom'))).toBe(false);
    expect(isOff(button('Flip left to right'))).toBe(false);
  });

  it.each([
    ['an entry that is not marked', START, MARKS, [2, 2]],
    ['a marked word with an empty square', ['START', '.#...', '.....', '...#.', 'COM.T'], MARKS, [4, 0]],
    ['a full word that is not marked', START, UNLOCKED, [0, 0]],
  ])('on %s it says to select a marked word, and offers none', async (_name, rows, locks, [r, c]) => {
    const { user, container } = await load(rows, locks);
    await select(user, container, r, c);
    expect(pageText()).toContain(HINT);
    expect(offers()).toEqual([]);
  });

  it('with nothing selected it says to select a marked word, and offers none', async () => {
    await load(START, MARKS);
    expect(pageText()).toContain(HINT);
    expect(offers()).toEqual([]);
  });

  it('a marked word with no partner: the line says so, with its length', async () => {
    // START across and RUM down the fourth column, no other marked word of either length.
    const { user, container } = await load(
      ['START', '.#.U.', '...M.', '...#.', '.....'],
      ['*****', '...*.', '...*.', '.....', '.....']
    );
    await select(user, container, 0, 3);
    expect(pageText()).toContain('No other marked theme word has 5 letters.');
    expect(offers()).toEqual([]);
    await select(user, container, 0, 3);
    expect(pageText()).toContain('No other marked theme word has 3 letters.');
    expect(pageText()).not.toContain('has 5 letters.');
    expect(offers()).toEqual([]);
  });

  it('selecting any square of a marked word names it and offers the other one', async () => {
    const { user, container } = await load(START, MARKS);
    await select(user, container, 0, 2);
    expect(pageText()).toContain('Swap START (1 Across) with:');
    expect(pageText()).not.toContain(HINT);
    expect(offers()).toEqual(['COMET (9 Across)']);
  });

  it('one button for each word offered, in reading order, for the selected direction', async () => {
    const { user, container } = await load(
      ['START', 'A#..O', 'L...A', 'I..#S', 'COMET'],
      ['*****', '*...*', '*...*', '*...*', '*****']
    );
    await select(user, container, 0, 0);
    expect(pageText()).toContain('Swap START (1 Across) with:');
    expect(offers()).toEqual(['SALIC (1 Down)', 'TOAST (4 Down)', 'COMET (9 Across)']);
    await select(user, container, 0, 0);
    expect(pageText()).toContain('Swap SALIC (1 Down) with:');
    expect(offers()).toEqual(['START (1 Across)', 'TOAST (4 Down)', 'COMET (9 Across)']);
  });
});

// ---------- swap ----------

describe('a swap', () => {
  it('writes the two words, says so, and the line reads the grid as it now is', async () => {
    const { user, container } = await load(START, MARKS);
    await select(user, container, 0, 0);
    await user.click(button('COMET (9 Across)'));
    expect(await screen.findByText('Swapped START and COMET.')).toBeInTheDocument();
    expect(screenRows(container)).toEqual(SWAPPED);
    expect(screenLocks(container)).toEqual(MARKS);
    // A square of the bottom word, which is START now.
    await select(user, container, 4, 2);
    expect(pageText()).toContain('Swap START (9 Across) with:');
    expect(offers()).toEqual(['COMET (1 Across)']);
  });

  it('names the selected word first, here the second in reading order', async () => {
    const { user, container } = await load(START, MARKS);
    await select(user, container, 4, 0);
    await user.click(button('START (1 Across)'));
    expect(await screen.findByText('Swapped COMET and START.')).toBeInTheDocument();
    expect(screenRows(container)).toEqual(SWAPPED);
  });

  it('is one Undo step, grid and clues together (point 10)', async () => {
    const { user, container } = await load(START, MARKS, {
      '0,0,across': clue('Opening', 'START'),
      '4,0,across': clue('Closing', 'COMET'),
    });
    expect(undoBtn()).toBeDisabled();
    await select(user, container, 0, 0);
    await user.click(button('COMET (9 Across)'));
    await flush();
    await openClues(user);
    // Across rows first: input 0 is 1 Across, input 4 is 9 Across.
    expect(clueInputs()[0]).toHaveValue('Closing');
    expect(clueInputs()[4]).toHaveValue('Opening');
    expect(screen.queryByRole('button', { name: 'Keep' })).toBeNull(); // neither is stale

    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(START);
    expect(screenLocks(container)).toEqual(MARKS);
    expect(clueInputs()[0]).toHaveValue('Opening');
    expect(clueInputs()[4]).toHaveValue('Closing');
    expect(undoBtn()).toBeDisabled();
  });

  it.each([
    [
      'one name',
      ['START', 'A#...', '.....', '...#.', 'COMET'],
      'COMET (9 Across)',
      "Not swapped: it would change a letter in 1 Down. Clear that word's other letters first (unmark it if it is a theme word).",
    ],
    [
      'two names',
      ['START', 'A#.A.', '.....', '...#.', 'COMET'],
      'COMET (9 Across)',
      "Not swapped: it would change a letter in 1 Down and 3 Down. Clear those words' other letters first (unmark them if they are theme words).",
    ],
    [
      'three names',
      ['START', 'A#AA.', '.....', '...#.', 'COMET'],
      'COMET (9 Across)',
      "Not swapped: it would change a letter in 1 Down, 2 Down and 3 Down. Clear those words' other letters first (unmark them if they are theme words).",
    ],
    [
      // Five entries are in the way.
      'more than three names',
      ['START', 'A#AAA', '.....', '.A.#.', 'COMIC'],
      'COMIC (9 Across)',
      "Not swapped: it would change a letter in 1 Down, 2 Down, 3 Down and 2 more. Clear those words' other letters first (unmark them if they are theme words).",
    ],
  ])('refused, %s: says which, changes nothing, adds no Undo step', async (_n, rows, offer, toast) => {
    const { user, container } = await load(rows, MARKS);
    await select(user, container, 0, 0);
    await user.click(button(offer));
    expect(await screen.findByText(toast)).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(rows);
    expect(screenLocks(container)).toEqual(MARKS);
    expect(undoBtn()).toBeDisabled();
    expect(screen.queryByText(DIRTY)).toBeNull();
    expect(screen.queryByText(/^Swapped /)).toBeNull();
  });
});

describe('following the advice of a refused swap', () => {
  // SALIC down the first column crosses both theme words.
  const ROWS = ['START', 'A#...', 'L....', 'I..#.', 'COMET'];
  const ADVICE =
    "Not swapped: it would change a letter in 1 Down. Clear that word's other letters first (unmark it if it is a theme word).";

  const trySwap = async (user, container) => {
    await user.click(button('COMET (9 Across)'));
    expect(await screen.findByText(ADVICE)).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(ROWS);
  };
  /** The three letters of 1 Down that are in neither theme word. */
  const eraseOthers = async (user, container) => {
    for (const row of [1, 2, 3]) {
      await select(user, container, row, 0);
      await user.keyboard('{Delete}');
    }
    expect(screenRows(container)).toEqual(START);
  };
  const swapsNow = async (user, container) => {
    await user.click(button('COMET (9 Across)'));
    expect(await screen.findByText('Swapped START and COMET.')).toBeInTheDocument();
    expect(screenRows(container)).toEqual(SWAPPED);
    expect(screenLocks(container)).toEqual(MARKS);
  };

  it('a typed crossing word: clear its other letters, and the swap goes through', async () => {
    const { user, container } = await load(ROWS, MARKS);
    await select(user, container, 0, 0);
    await trySwap(user, container);
    await eraseOthers(user, container);
    await select(user, container, 0, 0);
    await swapsNow(user, container);
  });

  it('a marked crossing word: unmarking alone is not enough, its letters must go too', async () => {
    const locks = ['*****', '*....', '*....', '*....', '*****'];
    const { user, container } = await load(ROWS, locks);
    await select(user, container, 0, 0);
    await trySwap(user, container);
    for (const b of screen.queryAllByRole('button', { name: 'Dismiss' })) await user.click(b);

    // A second click on the same square selects the entry down.
    await select(user, container, 2, 0);
    await select(user, container, 2, 0);
    await user.click(button('Unmark theme word'));
    await flush();
    expect(screenLocks(container)).toEqual(MARKS);
    expect(screenRows(container)).toEqual(ROWS);

    // Back to the across word: the first click moves, the second turns the direction.
    await select(user, container, 0, 0);
    await select(user, container, 0, 0);
    expect(pageText()).toContain('Swap START (1 Across) with:');
    await trySwap(user, container);
    await eraseOthers(user, container);
    await select(user, container, 0, 0);
    await swapsNow(user, container);
  });
});

describe('a swap of two words that cross', () => {
  // START across the top and a word down the last column.
  const LOCKS = ['*****', '....*', '....*', '....*', '....*'];
  const DISAGREE = ['START', '.#..R', '....U', '...#S', '....T'];
  const CROSSED =
    'Not swapped: START (1 Across) and TRUST (4 Down) cross, and the square they share would need two different letters.';

  it.each([
    ['START selected', [0, 0], 1, 'TRUST (4 Down)'],
    // A second click on the same square selects the entry down.
    ['TRUST selected', [2, 4], 2, 'START (1 Across)'],
  ])('refused with its own text, %s', async (_name, [r, c], clicks, offer) => {
    const { user, container } = await load(DISAGREE, LOCKS);
    for (let i = 0; i < clicks; i++) await select(user, container, r, c);
    await user.click(button(offer));
    expect(await screen.findByText(CROSSED)).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(DISAGREE);
    expect(screenLocks(container)).toEqual(LOCKS);
    expect(undoBtn()).toBeDisabled();
    expect(screen.queryByText(/it would change a letter/)).toBeNull();
  });

  it('words that agree, refused for a third entry, get the usual text', async () => {
    // TIMES agrees with START; the typed Q is in the way.
    const rows = ['START', '.#..I', '..Q.M', '...#E', '....S'];
    const { user, container } = await load(rows, LOCKS);
    await select(user, container, 0, 0);
    await user.click(button('TIMES (4 Down)'));
    expect(
      await screen.findByText(
        "Not swapped: it would change a letter in 2 Down and 6 Across. Clear those words' other letters first (unmark them if they are theme words)."
      )
    ).toBeInTheDocument();
    expect(screenRows(container)).toEqual(rows);
  });
});

// ---------- flip ----------

describe('a flip', () => {
  it('top to bottom: the squares, the toast, and one Undo step for grid and clues', async () => {
    const { user, container } = await load(START, MARKS, {
      '0,0,across': clue('Opening', 'START'),
      '2,1,down': clue('Short column', '??O'),
    });
    await user.click(button('Flip top to bottom'));
    expect(await screen.findByText('Flipped top to bottom.')).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(FLIPPED);
    expect(screenLocks(container)).toEqual(MARKS);
    await openClues(user);
    // Five Across rows, then Down: input 4 is 9 Across, input 6 the down entry at row 1, column 2.
    expect(clueInputs()[4]).toHaveValue('Opening');
    expect(clueInputs()[6]).toHaveValue('Short column');
    expect(clueInputs()[0]).toHaveValue('');
    expect(clueInputs()[9]).toHaveValue('');

    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(START);
    expect(screenLocks(container)).toEqual(MARKS);
    expect(clueInputs()[0]).toHaveValue('Opening');
    expect(clueInputs()[9]).toHaveValue('Short column');
    expect(undoBtn()).toBeDisabled();
  });

  it('left to right: the squares, the toast, and one Undo step for grid and clues', async () => {
    const { user, container } = await load(SIDES, SIDE_MARKS, {
      '0,0,down': clue('Opening', 'START'),
      '0,4,down': clue('Closing', 'COMET'),
    });
    await user.click(button('Flip left to right'));
    expect(await screen.findByText('Flipped left to right.')).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(SIDES_FLIPPED);
    expect(screenLocks(container)).toEqual(SIDE_MARKS);
    await openClues(user);
    // Five Across rows, then Down: input 5 is 1 Down, input 8 is 4 Down.
    expect(clueInputs()[5]).toHaveValue('Closing');
    expect(clueInputs()[8]).toHaveValue('Opening');

    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(SIDES);
    expect(clueInputs()[5]).toHaveValue('Opening');
    expect(clueInputs()[8]).toHaveValue('Closing');
    expect(undoBtn()).toBeDisabled();
  });

  it('a clue on an unfinished entry that is turned round shows as stale', async () => {
    const { user } = await load(START, MARKS, {
      '0,0,across': clue('Opening', 'START'),
      '2,1,down': clue('Short column', '??O'),
    });
    const keeps = () => screen.queryAllByRole('button', { name: 'Keep' });
    await openClues(user);
    expect(keeps()).toHaveLength(0);
    await openTool(user, 'Grid');
    await user.click(button('Flip top to bottom'));
    await flush();
    await openClues(user);
    // The down entry reads O?? now; START, moved to the bottom, reads as it did.
    expect(keeps()).toHaveLength(1);
    expect(clueInputs()[6]).toHaveValue('Short column');
  });

  const LR = 'Flip left to right';
  const TB = 'Flip top to bottom';
  const DOWN_ONLY = 'would read backwards. Left to right keeps Down words only.';
  const ACROSS_ONLY = 'would read backwards. Top to bottom keeps Across words only.';

  it.each([
    [
      LR,
      'one name',
      ['START', '.#...', '.....', '...#.', '.....'],
      `Not flipped: START (1 Across) ${DOWN_ONLY}`,
    ],
    [LR, 'two names', START, `Not flipped: START (1 Across) and COMET (9 Across) ${DOWN_ONLY}`],
    [
      LR,
      'three names',
      ['START', '.#BCD', '.....', '...#.', 'COMET'],
      `Not flipped: START (1 Across), BCD (5 Across) and COMET (9 Across) ${DOWN_ONLY}`,
    ],
    [
      LR,
      'more than three names',
      FULL,
      `Not flipped: START (1 Across), BCD (5 Across), EFGHI (6 Across) and 2 more ${DOWN_ONLY}`,
    ],
    [
      TB,
      'one name',
      ['S....', 'A#...', 'L....', 'I..#.', 'C....'],
      `Not flipped: SALIC (1 Down) ${ACROSS_ONLY}`,
    ],
    [
      TB,
      'two names',
      ['S...T', 'A#..O', 'L...A', 'I..#S', 'C...T'],
      `Not flipped: SALIC (1 Down) and TOAST (4 Down) ${ACROSS_ONLY}`,
    ],
    [
      TB,
      'three names',
      ['S..RT', 'A#.AO', 'L..MA', 'I..#S', 'C...T'],
      `Not flipped: SALIC (1 Down), RAM (3 Down) and TOAST (4 Down) ${ACROSS_ONLY}`,
    ],
    [
      TB,
      'more than three names',
      FULL,
      `Not flipped: SAEJC (1 Down), ABGLM (2 Down), RCH (3 Down) and 2 more ${ACROSS_ONLY}`,
    ],
  ])('%s refused, %s: says which, changes nothing, adds no Undo step', async (name, _n, rows, toast) => {
    const { user, container } = await load(rows);
    await user.click(button(name));
    expect(await screen.findByText(toast)).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(rows);
    expect(undoBtn()).toBeDisabled();
    expect(screen.queryByText(DIRTY)).toBeNull();
    expect(screen.queryByText(/^Flipped /)).toBeNull();
  });

  it('a refused flip after a done one leaves one Undo step, the done one', async () => {
    const { user, container } = await load(START, MARKS);
    await user.click(button(TB));
    await flush();
    await user.click(button(LR));
    // Numbered as the grid stands now, with COMET on top.
    expect(
      await screen.findByText(`Not flipped: COMET (1 Across) and START (9 Across) ${DOWN_ONLY}`)
    ).toBeInTheDocument();
    await flush();
    expect(screenRows(container)).toEqual(FLIPPED);
    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(START);
    expect(undoBtn()).toBeDisabled();
  });
});

// ---------- point 10: paused ----------

const MOVES = ['Flip top to bottom', 'Flip left to right', 'COMET (9 Across)'];

/** Every button of the section is off, and pressing it does nothing. */
const expectAllOff = async (user, container) => {
  for (const name of MOVES) {
    expect(isOff(button(name))).toBe(true);
    await user.click(button(name));
  }
  await flush();
  expect(screenRows(container)).toEqual(START);
  expect(screen.queryByText(/^(Swapped|Flipped|Not swapped|Not flipped)/)).toBeNull();
};

describe('the buttons are off (point 10)', () => {
  it('while an autofill runs', async () => {
    const { user, container } = await load(START, MARKS);
    await user.click(screen.getByRole('button', { name: /^autofill$/i }));
    await user.click(await screen.findByRole('button', { name: /start autofill/i }));
    await screen.findByText('Editing is paused while autofill runs.');
    expect(api.startFill).toHaveBeenCalledTimes(1);
    await openTool(user, 'Grid');
    await select(user, container, 0, 0);
    await expectAllOff(user, container);
  });

  it('while Apply All places words, and on again when it ends', async () => {
    const { user, container } = await load(START, MARKS);
    await openTool(user, 'Theme');
    await waitFor(() => expect(theme.props).not.toBeNull());
    const { onBatchBegin, onBatchEnd } = theme.props;
    let token;
    act(() => {
      token = onBatchBegin();
    });
    await user.click(rail('Grid'));
    await select(user, container, 0, 0);
    await expectAllOff(user, container);

    act(() => onBatchEnd(token));
    for (const name of MOVES) expect(isOff(button(name))).toBe(false);
    await user.click(button('Flip top to bottom'));
    await flush();
    expect(screenRows(container)).toEqual(FLIPPED);
  });
});

// ---------- point 11: the offer of an autofill that ended or is paused ----------

// What a run hands back: some squares of the plan's grid filled, or all of them.
const SOME = ['START', '.#...', 'QZ...', '...#.', 'COMET'];
const ALL = ['START', 'A#BCD', 'EFGHI', 'JKL#M', 'COMET'];

const cliGrid = (rows) => rows.map((row) => row.split(''));
const keep = () => screen.queryByRole('button', { name: /^Keep (partial )?fill/ });

/** Starts an autofill from the panel; returns what the run's progress stream is fed through. */
const startRun = async (user) => {
  let stream;
  api.startFill.mockResolvedValue({ task_id: 't1', ceiling_seconds: 300 });
  api.openProgress.mockImplementation((_id, handlers) => {
    stream = handlers;
    return { close() {} };
  });
  await openTool(user, 'Autofill');
  await user.click(await screen.findByRole('button', { name: /start autofill/i }));
  await waitFor(() => expect(stream).toBeDefined());
  return (event) => act(() => stream.onEvent(event));
};

const progressed = (emit) => emit({ status: 'running', progress: 40, data: { grid: cliGrid(SOME) } });

const ENDINGS = {
  'a partial fill': (emit) =>
    emit({
      status: 'complete',
      data: { success: false, grid: cliGrid(SOME), slots_filled: 3, total_slots: 9, fill_percentage: 33 },
    }),
  'a full fill with doubtful entries': (emit) =>
    emit({
      status: 'complete',
      data: { success: false, grid: cliGrid(ALL), slots_filled: 9, total_slots: 9, problematic_slots_count: 2 },
    }),
  'an error part way': (emit) => {
    progressed(emit);
    emit({ status: 'error', message: 'The solver stopped' });
  },
  'a cancel part way': async (emit, user) => {
    vi.spyOn(api, 'cancelFill').mockResolvedValue({});
    progressed(emit);
    await user.click(button('Cancel'));
  },
};

/** Runs an autofill to `ending` and checks that its offer is on screen, over the grid as it was. */
const endedRun = async (user, container, rows, ending = 'a partial fill') => {
  const emit = await startRun(user);
  await ENDINGS[ending](emit, user);
  await waitFor(() => expect(keep()).not.toBeNull());
  expect(screenRows(container)).toEqual(rows);
};

/** Pauses an autofill from the panel; its saved state is `cli-9`. */
const pausedRun = async (user, container, rows) => {
  vi.spyOn(api, 'pauseFill').mockResolvedValue({});
  vi.spyOn(api, 'deleteFillState').mockResolvedValue({});
  const emit = await startRun(user);
  progressed(emit);
  await user.click(button('Pause'));
  emit({ status: 'paused', data: { grid: cliGrid(SOME), task_id: 'cli-9', slots_filled: 3, total_slots: 9 } });
  await waitFor(() => expect(keep()).not.toBeNull());
  expect(button('Resume')).toBeEnabled();
  expect(screenRows(container)).toEqual(rows);
};

/** Back to the Autofill tool, with its panel on screen. */
const toAutofill = async (user) => {
  await openTool(user, 'Autofill');
  expect(screen.getByRole('heading', { name: /^Autofill/ })).toBeInTheDocument();
};

const flipIt = async (user) => {
  await openTool(user, 'Grid');
  await user.click(button('Flip top to bottom'));
  expect(await screen.findByText('Flipped top to bottom.')).toBeInTheDocument();
  await flush();
};

const swapIt = async (user, container) => {
  await openTool(user, 'Grid');
  await select(user, container, 0, 0);
  await user.click(button('COMET (9 Across)'));
  expect(await screen.findByText('Swapped START and COMET.')).toBeInTheDocument();
  await flush();
};

const refuseFlip = async (user) => {
  await openTool(user, 'Grid');
  await user.click(button('Flip left to right'));
  expect(await screen.findByText(/^Not flipped:/)).toBeInTheDocument();
  await flush();
};

const refuseSwap = async (user, container) => {
  await openTool(user, 'Grid');
  await select(user, container, 0, 0);
  await user.click(button('COMET (9 Across)'));
  expect(await screen.findByText(/^Not swapped:/)).toBeInTheDocument();
  await flush();
};

describe('the offer of an autofill after a move (point 11)', () => {
  it.each(Object.keys(ENDINGS))('a done flip withdraws it: %s', async (ending) => {
    const { user, container } = await load(START, MARKS);
    await endedRun(user, container, START, ending);
    await flipIt(user);
    await toAutofill(user);
    expect(screenRows(container)).toEqual(FLIPPED);
    expect(keep()).toBeNull();
  });

  it('a done swap withdraws it', async () => {
    const { user, container } = await load(START, MARKS);
    await endedRun(user, container, START);
    await swapIt(user, container);
    await toAutofill(user);
    expect(screenRows(container)).toEqual(SWAPPED);
    expect(keep()).toBeNull();
  });

  it('Undo of the move brings the grid back, not the offer', async () => {
    const { user, container } = await load(START, MARKS);
    await endedRun(user, container, START);
    await flipIt(user);
    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(START);
    await toAutofill(user);
    expect(keep()).toBeNull();
  });

  it.each([
    ['flip', START, SOME, refuseFlip],
    [
      'swap',
      ['START', 'A#...', '.....', '...#.', 'COMET'],
      ['START', 'A#...', 'QZ...', '...#.', 'COMET'],
      refuseSwap,
    ],
  ])('a refused %s leaves it, and it still works', async (_name, rows, kept, refuse) => {
    const { user, container } = await load(rows, MARKS);
    await endedRun(user, container, rows);
    await refuse(user, container);
    await toAutofill(user);
    await user.click(keep());
    await flush();
    expect(screenRows(container)).toEqual(kept);
  });

  it.each([
    ['flip', flipIt, FLIPPED],
    ['swap', swapIt, SWAPPED],
  ])('a paused run after a done %s: no Keep, still saved, Resume and Discard as after an edit', async (_name, move, moved) => {
    const { user, container } = await load(START, MARKS);
    await pausedRun(user, container, START);
    await move(user, container);
    await toAutofill(user);
    expect(screenRows(container)).toEqual(moved);
    expect(keep()).toBeNull();
    expect(screen.getByText(/You changed the grid since the pause\./)).toBeInTheDocument();
    expect(button('Resume')).toBeDisabled();
    expect(api.deleteFillState).not.toHaveBeenCalled();
    await user.click(button('Discard'));
    expect(api.deleteFillState).toHaveBeenCalledWith('cli-9');
  });

  it('a paused run after Undo of the move: Resume goes on from the saved state, still no Keep', async () => {
    const { user, container } = await load(START, MARKS);
    await pausedRun(user, container, START);
    await flipIt(user);
    await user.click(undoBtn());
    await flush();
    expect(screenRows(container)).toEqual(START);
    await toAutofill(user);
    expect(keep()).toBeNull();
    await user.click(button('Resume'));
    expect(api.startFill).toHaveBeenLastCalledWith(expect.objectContaining({ resumeTaskId: 'cli-9' }));
  });

  it('a refused move leaves a paused run its Keep and its Resume', async () => {
    const { user, container } = await load(START, MARKS);
    await pausedRun(user, container, START);
    await refuseFlip(user);
    await toAutofill(user);
    expect(button('Resume')).toBeEnabled();
    await user.click(keep());
    await flush();
    expect(screenRows(container)).toEqual(SOME);
    expect(api.deleteFillState).not.toHaveBeenCalled();
  });
});
