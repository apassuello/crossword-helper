/**
 * `Empty the fill`, `Empty the fill and black squares` and `Empty the area` in the real App
 * (docs/superpowers/plans/2026-12-28-empty-the-fill.md). The API and storage are stubbed; the grid
 * is read from the document handed to `storage.save`. The Theme panel is a probe, to change the set
 * and to open an Apply All batch.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api, ApiError } from '../api/client';
import storage, { SAVE_KEY } from '../lib/storage';
import { server } from './fixtures/apiMocks';
import {
  cells, entryOf, focusEl, openClues, saveGrid, savedDoc, spyApp, undoBtn, waitForBlank15,
} from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const probe = vi.hoisted(() => ({ props: null }));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    probe.props = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

const FILL = 'Empty the fill';
const BLACKS = 'Empty the fill and black squares';
const AREA = 'Empty the area';
const NOTHING = 'Nothing to empty: every letter is part of a theme word.';
const FAILED = 'Nothing was emptied: could not find the theme words on the grid.';

// '#' black, '.' empty, a capital an unlocked letter, a small letter a locked one.
const SEED = ['cat#DOG', 'AXE..#.', 'HAIL#..', '...#...', '..#....', '.#.....', '...#...'];
const FILL_ASKS = 'Empty 6 squares? 2 theme words stay. Kept though not marked: HAIL.';
const FILL_LEAVES = ['cat#...', '.....#.', 'HAIL#..', '...#...', '..#....', '.#.....', '...#...'];
const BLACKS_ASKS =
  'Empty 6 squares and open 3 black squares? 2 theme words stay, and 4 black squares. Kept though not marked: HAIL.';
const BLACKS_LEAVES = ['cat#...', '.......', 'HAIL#..', '.......', '..#....', '.......', '...#...'];
// Rows 1 to 3, columns 1 and 2.
const AREA_ASKS = 'Empty 2 squares? 2 theme words stay. Kept though not marked: HAIL.';
const AREA_LEAVES = ['cat#DOG', '..E..#.', 'HAIL#..', '...#...', '..#....', '.#.....', '...#...'];

const PLACES = {
  CAT: { row: 0, col: 0, direction: 'across', length: 3 },
  DOG: { row: 0, col: 4, direction: 'across', length: 3 },
  HAIL: { row: 2, col: 0, direction: 'across', length: 4 },
};
/** What `theme placed` answers for the set it is sent. */
const placedAnswer = ({ theme }) => {
  const places = theme.entries.flatMap(({ text }, index) => {
    const place = PLACES[text.toUpperCase()];
    return place ? [{ index, ...place }] : [];
  });
  return { success: true, on_grid: places.map((p) => p.index), places };
};

const editsOf = (rows) =>
  Object.fromEntries(
    rows.flatMap((row, r) =>
      Array.from(row, (ch, c) => [
        `${r},${c}`,
        { letter: ch === '#' || ch === '.' ? '' : ch.toUpperCase(), isBlack: ch === '#', isThemeLocked: /[a-z]/.test(ch) },
      ])
    )
  );
const rowsOf = (grid) =>
  grid.map((row) =>
    row
      .map((c) => {
        if (c.isBlack) return '#';
        if (!c.letter) return '.';
        return c.isThemeLocked ? c.letter.toLowerCase() : c.letter;
      })
      .join('')
  );

let themePlaced;
beforeEach(() => {
  probe.props = null;
  spyApp();
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  themePlaced = vi.spyOn(api, 'themePlaced').mockImplementation(async (body) => placedAnswer(body));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A saved 7x7 restored at the start; `words` null is a document without a theme set. */
async function open({ rows = SEED, words = ['Cat', 'Hail'], clues } = {}) {
  const theme = words && { entries: words.map((w) => (typeof w === 'string' ? { text: w } : w)) };
  storage.load.mockResolvedValue(
    entryOf('S', 'Seed', 7, editsOf(rows), { ...(theme ? { theme } : {}), ...(clues ? { clues } : {}) })
  );
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(container)).toHaveLength(49));
  return { user, container };
}

const button = (name) => screen.getByRole('button', { name });
const noButton = (name) => expect(screen.queryByRole('button', { name })).toBeNull();
const question = (text) => screen.findByRole('group', { name: text });
const anyQuestion = () => screen.queryByRole('group', { name: /^(Empty|Open) \d+/ });
const yes = async (user, text) => user.click(within(await question(text)).getByRole('button', { name: 'Empty' }));
const toastOf = async (message, role = 'status') => {
  const found = await screen.findByText(message);
  expect(found.closest(`[role="${role}"]`), `"${message}" in a toast of role ${role}`).not.toBeNull();
};
const rowsNow = async (user) => {
  await saveGrid(user);
  return rowsOf(savedDoc(storage.save.mock.calls.length - 1).grid);
};
const typeAt = async (user, container, row, col, key) => {
  await user.click(cells(container)[row * 7 + col]);
  fireEvent.keyDown(focusEl(container), { key });
};

// The 7x7 is drawn 290 wide: a margin of 12 and cells of 38.
function drag(container, [fromRow, fromCol], [toRow, toCol]) {
  const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 290, height: 290 });
  const sheet = container.querySelector('[data-area-sheet]');
  fireEvent.pointerDown(sheet, { clientX: 31 + 38 * fromCol, clientY: 31 + 38 * fromRow, pointerId: 1 });
  fireEvent.pointerUp(sheet, { clientX: 31 + 38 * toCol, clientY: 31 + 38 * toRow, pointerId: 1 });
  box.mockRestore();
}
const outline = (container) => container.querySelector('[data-area-outline]');
// By title: the Search tool has a button of its own named Search.
const openTool = (user, tool) => user.click(screen.getByTitle(tool));
const markArea = async (user, container, tool = 'Search', from = [0, 0], to = [2, 1]) => {
  await openTool(user, tool);
  await user.click(await screen.findByRole('button', { name: 'Choose an area' }));
  drag(container, from, to);
};

const BUTTONS = [
  [FILL, async () => {}, FILL_ASKS],
  [BLACKS, async () => {}, BLACKS_ASKS],
  [AREA, markArea, AREA_ASKS],
];

describe('Empty the fill', () => {
  it('stands with the black squares button under a heading of its own in the Grid tool', async () => {
    await open();
    expect(screen.getByRole('heading', { name: 'Empty' })).toBeInTheDocument();
    expect(button(FILL)).toBeEnabled();
    expect(button(BLACKS)).toBeEnabled();
    noButton(AREA);
  });

  it.each([
    [FILL, FILL_ASKS, FILL_LEAVES, 'Emptied 6 squares.'],
    [BLACKS, BLACKS_ASKS, BLACKS_LEAVES, 'Emptied 6 squares and opened 3 black squares.'],
  ])('%s: asks above the grid, writes on Empty, and one Undo brings all of it back', async (name, asks, leaves, said) => {
    const { user } = await open();
    await user.click(button(name));

    const asked = await question(asks);
    const grid = screen.getByRole('grid');
    expect(asked.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(asked).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(await rowsNow(user)).toEqual(SEED);
    expect(undoBtn()).toBeDisabled();

    await yes(user, asks);
    await toastOf(said);
    expect(anyQuestion()).toBeNull();
    expect(await rowsNow(user)).toEqual(leaves);

    await user.click(undoBtn());
    expect(await rowsNow(user)).toEqual(SEED);
    expect(undoBtn()).toBeDisabled();
  });

  it('follows Symmetry when it is off', async () => {
    const { user } = await open();
    await user.click(button('Symmetry'));
    await user.click(button(BLACKS));
    await yes(
      user,
      'Empty 6 squares and open 5 black squares? 2 theme words stay, and 2 black squares. Kept though not marked: HAIL.'
    );
    expect(await rowsNow(user)).toEqual(['cat#...', '.......', 'HAIL#..', '.......', '.......', '.......', '.......']);
  });

  it('says so when only black squares go', async () => {
    const rows = ['cat#...', '.....#.', '....#..', '...#...', '..#....', '.#.....', '...#...'];
    const { user } = await open({ rows, words: null });
    expect(button(FILL)).toBeDisabled();
    await user.click(button(BLACKS));
    await yes(user, 'Open 5 black squares? 1 theme word stays, and 2 black squares.');
    await toastOf('Opened 5 black squares.');
  });

  it('says one square and one black square', async () => {
    const rows = ['cat#Q..', '.......', '.......', '...#...', '.......', '.......', '...#...'];
    const { user } = await open({ rows, words: null });
    await user.click(button(BLACKS));
    await yes(user, 'Empty 1 square and open 1 black square? 1 theme word stays, and 2 black squares.');
    await toastOf('Emptied 1 square and opened 1 black square.');
  });
});

describe('Empty the area', () => {
  it.each([
    ['Search', 'Search'],
    ['Autofill', 'Autofill'],
  ])('in %s: empties inside the rectangle only, with one Undo step, and leaves the area marked', async (_name, tool) => {
    const { user, container } = await open();
    await markArea(user, container, tool, [0, 0], [2, 1]);
    await user.click(button(AREA));

    expect(await question(AREA_ASKS)).toBeInTheDocument();
    await yes(user, AREA_ASKS);
    await toastOf('Emptied 2 squares.');
    expect(outline(container)).not.toBeNull();
    expect(button(AREA)).toBeInTheDocument();
    expect(await rowsNow(user)).toEqual(AREA_LEAVES);

    await user.click(undoBtn());
    expect(await rowsNow(user)).toEqual(SEED);
    expect(undoBtn()).toBeDisabled();
  });

  it('names no theme word for an area that has none', async () => {
    const { user, container } = await open();
    await markArea(user, container, 'Search', [0, 4], [0, 6]);
    await user.click(button(AREA));
    await yes(user, 'Empty 3 squares?');
    expect((await rowsNow(user))[0]).toBe('cat#...');
  });

  it('shows only while an area is marked and none is being chosen', async () => {
    const { user, container } = await open();
    await openTool(user, 'Search');
    noButton(AREA);
    await markArea(user, container);
    expect(button(AREA)).toBeEnabled();

    await user.click(button('Choose another'));
    noButton(AREA);
    await user.click(button('Cancel'));
    expect(button(AREA)).toBeInTheDocument();
    await user.click(button('Clear the area'));
    noButton(AREA);
  });

  it('is not in the Assistant, where an area can be marked too', async () => {
    // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
    vi.stubGlobal('AbortController', function () {
      return transferableAbortController();
    });
    const commands = [{ id: 'fill-area', label: 'Fill this area', needs: 'area' }];
    server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands })));
    const { user, container } = await open();
    await markArea(user, container);
    expect(button(AREA)).toBeInTheDocument();

    await openTool(user, 'Grid');
    await user.click(button('Assistant'));
    await screen.findByRole('button', { name: 'Choose another' });
    expect(outline(container)).not.toBeNull();
    noButton(AREA);
  });
});

describe('Cancel', () => {
  it.each(BUTTONS)('%s: changes nothing and records no step', async (name, prepare, asks) => {
    const { user, container } = await open();
    await prepare(user, container);
    await user.click(button(name));
    await user.click(within(await question(asks)).getByRole('button', { name: 'Cancel' }));

    expect(anyQuestion()).toBeNull();
    expect(undoBtn()).toBeDisabled();
    expect(await rowsNow(user)).toEqual(SEED);
  });
});

describe('the theme words', () => {
  it('keeps a word of the set that is on the grid unmarked and names it, but not one set aside', async () => {
    const { user } = await open({ words: ['Cat', { text: 'Hail', aside: true }, 'Dog'] });
    await user.click(button(FILL));
    await yes(user, 'Empty 7 squares? 2 theme words stay. Kept though not marked: DOG.');
    expect(themePlaced).toHaveBeenCalledTimes(1);
    expect(await rowsNow(user)).toEqual(['cat#DOG', '.....#.', '....#..', '...#...', '..#....', '.#.....', '...#...']);
  });

  it('asks the server nothing without a theme set', async () => {
    const { user } = await open({ words: null });
    await user.click(button(FILL));
    expect(await question('Empty 10 squares? 1 theme word stays.')).toBeInTheDocument();
    expect(themePlaced).not.toHaveBeenCalled();
  });

  it('says there is nothing to empty when the answer leaves nothing, and asks nothing', async () => {
    const rows = ['cat#...', '.......', 'HAIL#..', '.......', '.......', '.......', '.......'];
    const { user } = await open({ rows, words: ['Hail'] });
    await user.click(button(FILL));
    await toastOf(NOTHING);
    expect(anyQuestion()).toBeNull();
    expect(undoBtn()).toBeDisabled();
    expect(await rowsNow(user)).toEqual(rows);
  });

  it.each(BUTTONS)('%s: a failing question gives an error message and empties nothing', async (name, prepare) => {
    themePlaced.mockRejectedValue(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'boom' }));
    const { user, container } = await open();
    await prepare(user, container);
    await user.click(button(name));

    await toastOf(FAILED, 'alert');
    expect(anyQuestion()).toBeNull();
    expect(undoBtn()).toBeDisabled();
    expect(await rowsNow(user)).toEqual(SEED);
  });

  /** One confirm opens and is cancelled; the next question is left out, to be answered by the test. */
  async function asked(user) {
    await user.click(button(FILL));
    await user.click(within(await question(FILL_ASKS)).getByRole('button', { name: 'Cancel' }));
    let answer;
    themePlaced.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await user.click(button(FILL));
    expect(themePlaced).toHaveBeenCalledTimes(2);
    return () => act(async () => answer(placedAnswer(themePlaced.mock.calls[1][0])));
  }

  it('opens no confirm when the answer lands after the grid changed', async () => {
    const { user, container } = await open();
    const land = await asked(user);
    await typeAt(user, container, 6, 0, 'z');
    await land();

    expect(anyQuestion()).toBeNull();
    expect((await rowsNow(user))[6]).toBe('Z..#...');
  });

  it('opens no confirm when the answer lands after New grid', async () => {
    const { user } = await open();
    const land = await asked(user);
    await user.click(button('15×15'));
    await user.click(button('Replace'));
    await land();

    expect(anyQuestion()).toBeNull();
    expect(screen.queryByText(NOTHING)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

describe('the confirm', () => {
  const opened = async (options) => {
    const view = await open(options);
    await view.user.click(button(FILL));
    await question(options?.words === null ? 'Empty 10 squares? 1 theme word stays.' : FILL_ASKS);
    return view;
  };
  const gone = () => waitFor(() => expect(anyQuestion()).toBeNull());

  it('goes away when a letter is typed', async () => {
    const { user, container } = await opened();
    await typeAt(user, container, 6, 0, 'z');
    await gone();
  });

  it('goes away when the theme set changes', async () => {
    const { user } = await opened();
    await user.click(screen.getByRole('button', { name: /^Theme$/ }));
    expect(anyQuestion()).not.toBeNull();
    act(() => probe.props.onAddLines('Snow'));
    await gone();
  });

  it('goes away when Symmetry is switched', async () => {
    const { user } = await opened();
    await user.click(button('Symmetry'));
    await gone();
  });

  it('goes away when a run starts', async () => {
    const { user } = await opened();
    await openTool(user, 'Autofill');
    expect(anyQuestion()).not.toBeNull();
    await user.click(button(/start autofill/i));
    await gone();
  });

  it('goes away when New grid replaces the document', async () => {
    const { user } = await opened();
    await user.click(button('15×15'));
    await user.click(button('Replace'));
    await gone();
  });

  it('goes away when Open saved replaces the document with the same squares and theme set', async () => {
    const { user } = await opened();
    storage.list.mockResolvedValue([await storage.load.mock.results[0].value]);
    await user.click(button('Open saved'));
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    await user.click(button('Replace'));
    await gone();
    expect(await rowsNow(user)).toEqual(SEED);
  });

  it('gives way to the other button’s', async () => {
    const { user } = await opened();
    await user.click(button(BLACKS));
    await question(BLACKS_ASKS);
    expect(screen.queryByRole('group', { name: FILL_ASKS })).toBeNull();
    await user.click(button(FILL));
    await question(FILL_ASKS);
    expect(screen.queryByRole('group', { name: BLACKS_ASKS })).toBeNull();
  });

  const CLEAN_ASKS = 'Clean will remove 3 letters';
  const cleanRemovesDog = () =>
    vi.spyOn(api, 'cleanGrid').mockImplementation(async ({ grid }) => ({
      grid: grid.map((row, r) => row.map((x, c) => (r === 0 && c > 3 ? { ...x, letter: '' } : x))),
      removed_count: 3,
    }));

  it('gives way to Clean’s', async () => {
    cleanRemovesDog();
    const { user } = await opened({ words: null });
    await user.click(button(/clean grid/i));
    await question(CLEAN_ASKS);
    expect(anyQuestion()).toBeNull();
  });

  it('takes the place of Clean’s', async () => {
    cleanRemovesDog();
    const { user } = await open({ words: null });
    await user.click(button(/clean grid/i));
    await question(CLEAN_ASKS);
    await user.click(button(FILL));
    await question('Empty 10 squares? 1 theme word stays.');
    expect(screen.queryByRole('group', { name: CLEAN_ASKS })).toBeNull();
  });
});

describe('disabled', () => {
  const EMPTY_ROWS = Array(6).fill('.......');

  it('on a blank grid', async () => {
    spyApp();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitForBlank15(container);
    expect(button(FILL)).toBeDisabled();
    expect(button(BLACKS)).toBeDisabled();
  });

  it('both, with locked letters only and no black square', async () => {
    await open({ rows: ['cat....', ...EMPTY_ROWS], words: null });
    expect(button(FILL)).toBeDisabled();
    expect(button(BLACKS)).toBeDisabled();
  });

  it('the fill alone, with black squares and no letter', async () => {
    await open({ rows: ['...#...', ...EMPTY_ROWS], words: null });
    expect(button(FILL)).toBeDisabled();
    expect(button(BLACKS)).toBeEnabled();
  });

  it('the area, when it has no letter that would go', async () => {
    const { user, container } = await open();
    await markArea(user, container, 'Search', [0, 0], [0, 2]);
    expect(button(AREA)).toBeDisabled();
  });

  it('during a run', async () => {
    const { user, container } = await open();
    await markArea(user, container);
    expect(button(AREA)).toBeEnabled();
    await openTool(user, 'Autofill');
    await user.click(button(/start autofill/i));
    await openTool(user, 'Search');
    expect(button(AREA)).toBeDisabled();
    await openTool(user, 'Grid');
    expect(button(FILL)).toBeDisabled();
    expect(button(BLACKS)).toBeDisabled();
  });

  it('during Apply All, and no longer after it', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: /^Theme$/ }));
    expect(button(FILL)).toBeEnabled();
    let token;
    act(() => {
      token = probe.props.onBatchBegin();
    });
    expect(button(FILL)).toBeDisabled();
    expect(button(BLACKS)).toBeDisabled();
    act(() => probe.props.onBatchEnd(token));
    expect(button(FILL)).toBeEnabled();
    expect(button(BLACKS)).toBeEnabled();
  });
});

describe('the red marks of Verify words', () => {
  const underlines = (container) => container.querySelectorAll('line[stroke="var(--danger)"]');
  const WORDS = [
    { word: 'DOG', status: 'invalid', cells: [[0, 4], [0, 5], [0, 6]] },
    { word: 'AXE', status: 'invalid', cells: [[1, 0], [1, 1], [1, 2]] },
    { word: 'HAIL', status: 'invalid', cells: [[2, 0], [2, 1], [2, 2], [2, 3]] },
  ];

  it('go with the letters Empty the fill takes, and Undo brings the letters back', async () => {
    vi.spyOn(api, 'verifyWords').mockResolvedValue({ invalid_words: WORDS, invalid_count: 3, total_checked: 9 });
    const { user, container } = await open({ words: null });
    await user.click(button(/verify words/i));
    await waitFor(() => expect(underlines(container)).toHaveLength(10));

    await user.click(button(FILL));
    await yes(user, 'Empty 10 squares? 1 theme word stays.');
    expect(underlines(container)).toHaveLength(0);

    await user.click(undoBtn());
    expect(await rowsNow(user)).toEqual(SEED);
  });
});

describe('the confirm and an automatic save that makes a new saved grid', () => {
  const FULL_ROWS = ['cat#AAA', ...Array(6).fill('AAAAAAA')];
  const ASKS = 'Empty 44 squares? 1 theme word stays.';
  let store;
  const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');

  // The real storage: it is what keeps a full grid and writes the emptier one as another.
  beforeEach(() => {
    for (const name of ['load', 'list', 'save', 'saveSync', 'remove']) storage[name].mockRestore();
    store = new Map([[SAVE_KEY, JSON.stringify([entryOf('G', 'First version', 7, editsOf(FULL_ROWS))])]]);
    global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
    global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
    global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  });
  afterEach(() => vi.useRealTimers());

  it('stays, and Empty still empties', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    const { container } = render(<App />, { wrapper: ToastProvider });
    const letters = () => container.querySelectorAll('.xw-cell-letter');
    await waitFor(() => expect(letters()).toHaveLength(48));
    await typeAt(user, container, 1, 1, 'Backspace');
    await user.click(button(FILL));
    await question(ASKS);
    expect(stored(), 'no save yet').toHaveLength(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(stored().map((e) => e.name)).toEqual(['First version (2)', 'First version']);

    await yes(user, ASKS);
    await toastOf('Emptied 44 squares.');
    expect(letters()).toHaveLength(3);
  });
});

describe('the clues', () => {
  const clues = {
    '0,4,across': { text: 'Best friend', answer: 'DOG' },
    '3,4,across': { text: 'Right of the middle', answer: '???' },
  };

  it('stay, and those whose entry is gone show under Orphaned', async () => {
    const { user } = await open({ clues });
    await user.click(button(BLACKS));
    await yes(user, BLACKS_ASKS);
    await saveGrid(user);
    expect(savedDoc(0).clues).toEqual(clues);

    await openClues(user);
    expect(screen.getByText('Orphaned')).toBeInTheDocument();
    expect(screen.getByText('Right of the middle')).toBeInTheDocument();
  });
});
