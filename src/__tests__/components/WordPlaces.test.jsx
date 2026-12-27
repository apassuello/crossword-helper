/**
 * WordPlaces: one word of the user's choice, and the places of the grid it could go, each judged
 * (`POST /api/theme/fit` with `word`). Plan page docs/superpowers/plans/2026-12-25-places-for-a-word.md,
 * items 7 to 11.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import WordPlaces from '../../components/WordPlaces';
import { api, ApiError } from '../../api/client';
import { createEmptyGrid } from '../fixtures/gridFixtures';
import { setOf, deferred, reportFor } from '../themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));

// A 7x7 whose first row is numbered 1 to 7 and whose first column, below it, 8 to 13.
const numbered = () => {
  const grid = createEmptyGrid(7);
  for (let i = 0; i < 7; i += 1) {
    grid[0][i] = { ...grid[0][i], number: i + 1 };
    if (i > 0) grid[i][0] = { ...grid[i][0], number: i + 7 };
  }
  return grid;
};
const GRID = numbered();
const edited = () => {
  const grid = numbered();
  grid[3][3] = { ...grid[3][3], letter: 'A' };
  return grid;
};

const NAMES = ['top left', 'top right', 'bottom left', 'bottom right'];
const ORIGINS = [[0, 0], [0, 4], [4, 0], [4, 4]];
/** The four corner objects, in the command's order, with these states. */
const cornersOf = (...states) =>
  states.map((state, i) => ({ corner: NAMES[i], row: ORIGINS[i][0], col: ORIGINS[i][1], size: 3, state }));
const FULL = cornersOf('full', 'full', 'full', 'full');
const FILL = cornersOf('fill', 'fill', 'fill', 'fill');

const crossing = (col, count, more = {}) => ({ row: 0, col, direction: 'down', count, count_any: count, finished: false, ...more });
const holds = (row, more = {}) => ({
  row,
  col: 0,
  direction: 'across',
  dead_end: false,
  dead_end_any: false,
  room: 41,
  crossings: [crossing(0, 90), crossing(1, 41)],
  corners: FULL,
  ...more,
});
const dead = (row, more = {}) => holds(row, { dead_end: true, dead_end_any: true, room: null, crossings: [], corners: null, ...more });
const untried = (row, more = {}) =>
  holds(row, { dead_end: null, dead_end_any: null, room: null, crossings: [], corners: null, ...more });
// The word finishes 2 Down: with no word at any score, or with a word under the minimum.
const finishedAtZero = (countAny) => ({
  room: 0,
  crossings: [crossing(0, 1, { finished: true }), crossing(1, 0, { finished: true, count_any: countAny })],
});

// `text` is the word as typed and `normalized` as the command reads it: the page goes by the second.
const answerFor = (places, more = {}, word = 'SUNRISE') => ({
  success: true,
  refuted: false,
  refuted_any: false,
  dead_entry: null,
  on_grid: [],
  counts: { words: 0, of: 1, squares: 0 },
  entries: [{ index: 0, text: word.toLowerCase(), normalized: word, length: word.length, places }],
  timed_out: false,
  pattern_in: true,
  corners: FULL,
  corners_timed_out: false,
  ...more,
});
const onGrid = (word, row, col, direction) => ({
  ...answerFor([]),
  entries: [],
  on_grid: [{ index: 0, text: word.toLowerCase(), normalized: word, length: word.length, row, col, direction }],
  counts: { words: 1, of: 1, squares: word.length },
});

const DEAD_END = "Dead end: the grid can't be filled with the word here.";
const DEAD_GRID =
  "The grid can't be filled as it stands: the words run out at 9 Across. Nearly every place below is a dead end for that reason.";
const RUN_OUT = { row: 2, col: 0, direction: 'across', length: 7, pattern: '???????', cells: [] };
const NOT_EVERY = 'Not every place was checked.';
const NO_PATTERN = 'The corners are searched once the black squares are in.';
const RULED_OUT = ' Nearly every place below is ruled out for that reason.';
const help = (place) =>
  `Point at a place, or reach its Place with the Tab key, to see the word on the grid. ${place} "No dead end found" is not a promise that the grid fills.`;
const HELP_MARKS = help('Place writes it and marks it as a theme word; one Undo takes it back.');
const HELP_PLAIN = help('Place writes it; one Undo takes it back.');
const HEADING = /\(\d+ letters\) · /;

const onApply = vi.fn();
const onWrite = vi.fn();
const onPreview = vi.fn();
const section = (props) => (
  <WordPlaces
    grid={GRID}
    gridSize={7}
    themeSet={null}
    wordlists={['one', 'two']}
    docId="doc-1"
    docEpoch={4}
    onApplyPlacement={onApply}
    onWriteWord={onWrite}
    onPreviewPlacement={onPreview}
    {...props}
  />
);

const box = () => screen.getByLabelText('A word to place');
const findButton = () => screen.getByRole('button', { name: 'Find places' });
const rows = () => document.querySelectorAll('.theme-fit-place');
const rowOf = (label) => screen.getByText(label).closest('.theme-fit-place');
const verdictOf = (label) => rowOf(label).querySelector('.theme-fit-verdict').textContent;
const placeButton = (label) => within(rowOf(label)).getByRole('button', { name: 'Place' });
const waitLine = () => screen.queryByText('Looking for places…');
const settle = () => act(async () => {});
const follows = (first, then) => Boolean(first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING);

async function ask(word = 'sunrise') {
  const user = userEvent.setup();
  await user.type(box(), word);
  await user.click(findButton());
  return user;
}

async function shown(answer, props, word) {
  vi.spyOn(api, 'themeFit').mockResolvedValue(answer);
  const view = render(section(props));
  const user = await ask(word);
  await screen.findByRole('heading', { name: HEADING });
  return { ...view, user };
}

beforeEach(() => {
  vi.clearAllMocks();
  onApply.mockImplementation(() => ({ applied: true, addedBlackSquares: 0 }));
  // The CLI's grid forms of a set's entries, should the section ask for them.
  vi.spyOn(api, 'themeReport').mockImplementation(async (body) => reportFor(body));
});
afterEach(() => vi.restoreAllMocks());

describe('the section', () => {
  it('has its heading, a labelled box, and a button that is off while the box is empty', () => {
    vi.spyOn(api, 'themeFit');
    render(section());
    expect(screen.getByRole('heading', { name: 'Where does a word fit?' })).toBeInTheDocument();
    expect(box()).toHaveValue('');
    expect(findButton()).toBeDisabled();
    expect(api.themeFit).not.toHaveBeenCalled();
  });

  it('keeps the button off over spaces alone, and turns it on with a letter', async () => {
    const user = userEvent.setup();
    render(section());
    await user.type(box(), '   ');
    expect(findButton()).toBeDisabled();
    await user.type(box(), 'a');
    expect(findButton()).toBeEnabled();
  });

  it('asks nothing on Enter in an empty box, or in one of spaces', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'themeFit').mockResolvedValue(answerFor([]));
    render(section());
    await user.type(box(), '{Enter}');
    await user.type(box(), '   {Enter}');
    expect(api.themeFit).not.toHaveBeenCalled();
  });

  it('asks once on a click, and nothing while the word is typed', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'themeFit').mockResolvedValue(answerFor([holds(1)]));
    render(section());
    await user.type(box(), 'sunrise');
    expect(api.themeFit).not.toHaveBeenCalled();
    await user.click(findButton());
    await screen.findByRole('heading', { name: HEADING });
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('asks once on Enter in the box, as the button does', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'themeFit').mockResolvedValue(answerFor([holds(1)]));
    render(section());
    await user.type(box(), 'sunrise{Enter}');
    await screen.findByRole('heading', { name: HEADING });
    expect(api.themeFit).toHaveBeenCalledTimes(1);
    expect(api.themeFit.mock.calls[0][0].word).toBe('sunrise');
  });
});

describe('the question', () => {
  it('is the word as typed and trimmed, the grid as the commands read it, the size and the ticked lists', async () => {
    const grid = numbered();
    grid[2][3] = { ...grid[2][3], letter: 'q' };
    grid[6][6] = { ...grid[6][6], isBlack: true };
    await shown(answerFor([holds(1)], {}, 'TINAFEY'), { grid }, '  Tina Fey ');
    const sent = api.themeFit.mock.calls[0][0];
    expect(sent.grid[2]).toEqual(['.', '.', '.', 'Q', '.', '.', '.']);
    expect(sent.grid[6]).toEqual(['.', '.', '.', '.', '.', '.', '#']);
    expect({ ...sent, grid: null }).toEqual({ grid: null, size: 7, word: 'Tina Fey', wordlists: ['one', 'two'] });
  });

  it('has no theme key, also when the set has entries', async () => {
    await shown(answerFor([holds(1)]), { themeSet: { title: 'Sky', ...setOf('Sunrise', 'Cloud') } });
    expect('theme' in api.themeFit.mock.calls[0][0]).toBe(false);
  });

  it('carries the minimum score and the short-entry cut-off, when there are', async () => {
    await shown(answerFor([holds(1)]), { minScore: 50, anyScoreUpTo: 3 });
    const sent = api.themeFit.mock.calls[0][0];
    expect(sent.minScore).toBe(50);
    expect(sent.anyScoreUpTo).toBe(3);
  });
});

describe('while it waits, and a refusal', () => {
  it('says it is looking until the answer is in, with the button off and Enter asking nothing more', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    render(section());
    expect(waitLine()).toBeNull();
    const user = await ask();
    expect(waitLine()).toBeInTheDocument();
    expect(findButton()).toBeDisabled();
    await user.type(box(), '{Enter}');
    expect(api.themeFit).toHaveBeenCalledTimes(1);
    await act(async () => answer.resolve(answerFor([holds(1)])));
    expect(waitLine()).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it("shows the command's message for a refusal, and the word and the button stay", async () => {
    const message = 'The word needs three letters or more';
    vi.spyOn(api, 'themeFit').mockRejectedValue(new ApiError({ status: 400, code: 'INVALID_WORD', message }));
    render(section());
    await ask('ab');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(waitLine()).toBeNull();
    expect(box()).toHaveValue('ab');
    expect(findButton()).toBeEnabled();
  });
});

describe('the result', () => {
  it('is headed by the word as the command reads it, its length and the number of its places', async () => {
    await shown(answerFor([holds(1), holds(2)], {}, 'TINAFEY'), {}, 'Tina Fey');
    expect(screen.getByRole('heading', { name: 'TINAFEY (7 letters) · 2 places' })).toBeInTheDocument();
  });

  it('counts one place as one', async () => {
    await shown(answerFor([holds(1)]));
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · 1 place' })).toBeInTheDocument();
  });

  it('says so when no entry takes the word', async () => {
    await shown(answerFor([]));
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · no place' })).toBeInTheDocument();
    expect(screen.getByText('No open entry of the grid takes it as the grid stands.')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);
  });

  const FULL_HINT = 'The grid is full. Empty the fill to open places for it.';
  const filled = () => {
    const grid = numbered().map((row) => row.map((cell) => ({ ...cell, letter: 'A' })));
    grid[6][6] = { ...grid[6][6], letter: '', isBlack: true };
    return grid;
  };

  it('says on a full grid that emptying the fill opens places for a word with none', async () => {
    await shown(answerFor([]), { grid: filled() });
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · no place' })).toBeInTheDocument();
    expect(screen.getByText(FULL_HINT)).toBeInTheDocument();
  });

  it('keeps the old sentence while one square is empty', async () => {
    const grid = filled();
    grid[3][3] = { ...grid[3][3], letter: '' };
    await shown(answerFor([]), { grid });
    expect(screen.getByText('No open entry of the grid takes it as the grid stands.')).toBeInTheDocument();
    expect(screen.queryByText(FULL_HINT)).toBeNull();
  });

  it('says where the word stands when it is on the grid already, and lists no place', async () => {
    vi.spyOn(api, 'themeFit').mockResolvedValue(onGrid('TINAFEY', 0, 2, 'down'));
    render(section());
    await ask('Tina Fey');
    expect(await screen.findByText('TINAFEY is on the grid, at 3 Down.')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByText('No open entry of the grid takes it as the grid stands.')).toBeNull();
  });

  it('names each place as its entry and gives every crossing entry its count', async () => {
    await shown(answerFor([holds(1)]));
    expect(rowOf('8 Across').querySelector('.theme-fit-figures').textContent).toBe('1 Down 90 · 2 Down 41');
  });
});

describe("a place's verdict", () => {
  const lead = 'No dead end found.';
  const tight = ' Tightest crossing: 41 words.';
  const cannot = (which) => `The ${which} can't be filled with the word here.`;
  const unlisted = 'Would finish 2 Down as letters that are in none of the lists.';
  const underScore = 'Would finish 2 Down as a word under the minimum score.';
  const deadCorner = cornersOf('fill', 'fill', 'fill', 'no_fill');

  it.each([
    ['not tried', untried(1), 'untried', 'Not checked.'],
    [
      'not tried, whatever its corners and crossings say',
      untried(1, { ...finishedAtZero(0), corners: deadCorner }),
      'untried',
      'Not checked.',
    ],
    ['a dead end', dead(1), 'dead', DEAD_END],
    ['a dead end that holds at any score', dead(1, { dead_end_any: false }), 'dead', `${DEAD_END} It holds with words of any score.`],
    ['a dead end with a corner that has no fill', dead(1, { corners: deadCorner }), 'dead', DEAD_END],
    ['one corner with no fill', holds(1, { corners: deadCorner }), 'corner', cannot('bottom right corner')],
    [
      'two corners with no fill',
      holds(1, { corners: cornersOf('no_fill', 'full', 'fill', 'no_fill') }),
      'corner',
      cannot('top left and bottom right corners'),
    ],
    [
      'three corners with no fill',
      holds(1, { corners: cornersOf('no_fill', 'no_fill', 'no_fill', 'fill') }),
      'corner',
      cannot('top left, top right and bottom left corners'),
    ],
    [
      'a corner with no fill and one not settled',
      holds(1, { corners: cornersOf('not_settled', 'fill', 'full', 'no_fill') }),
      'corner',
      cannot('bottom right corner'),
    ],
    [
      'a corner with no fill over a crossing finished into no word',
      holds(1, { ...finishedAtZero(0), corners: deadCorner }),
      'corner',
      cannot('bottom right corner'),
    ],
    [
      'a corner with no fill over a crossing finished under the minimum',
      holds(1, { ...finishedAtZero(1), corners: deadCorner }),
      'corner',
      cannot('bottom right corner'),
    ],
    [
      'a crossing finished into no word, the corners not searched',
      holds(1, { ...finishedAtZero(0), corners: null }),
      'nonword',
      unlisted,
    ],
    ['a crossing finished under the minimum, the corners filled', holds(1, { ...finishedAtZero(1), corners: FILL }), 'under', underScore],
    [
      'one corner not settled',
      holds(1, { corners: cornersOf('not_settled', 'full', 'full', 'full') }),
      'holds',
      `${lead} The top left corner was not settled.${tight}`,
    ],
    [
      'two corners not settled',
      holds(1, { corners: cornersOf('not_settled', 'not_settled', 'full', 'full') }),
      'holds',
      `${lead} The top left and top right corners were not settled.${tight}`,
    ],
    [
      'a corner not settled beside filled ones',
      holds(1, { corners: cornersOf('fill', 'fill', 'not_settled', 'fill') }),
      'holds',
      `${lead} The bottom left corner was not settled.${tight}`,
    ],
    ['every corner filled', holds(1, { corners: FILL }), 'holds', `${lead} Each corner has a fill of its own.${tight}`],
    [
      'one corner filled and the rest full',
      holds(1, { corners: cornersOf('full', 'full', 'full', 'fill') }),
      'holds',
      `${lead} Each corner has a fill of its own.${tight}`,
    ],
    ['the corners not searched', holds(1, { corners: null }), 'holds', `${lead} Corners not searched.${tight}`],
    ['every corner full', holds(1, { corners: FULL }), 'holds', `${lead}${tight}`],
    [
      'no figure for the tightest crossing',
      holds(1, { corners: FILL, room: null, crossings: [] }),
      'holds',
      `${lead} Each corner has a fill of its own.`,
    ],
  ])('for %s', async (_name, place, kind, text) => {
    await shown(answerFor([place]));
    expect(verdictOf('8 Across')).toBe(text);
    expect(rowOf('8 Across').dataset.verdict).toBe(kind);
  });

  it('says nothing of the corners while the black squares are not in', async () => {
    await shown(answerFor([holds(1, { corners: null })], { pattern_in: false, corners: null }));
    expect(verdictOf('8 Across')).toBe(`${lead}${tight}`);
    expect(rowOf('8 Across').dataset.verdict).toBe('holds');
  });
});

describe('the lines above the places', () => {
  const deadBefore = cornersOf('fill', 'fill', 'fill', 'no_fill');

  it('has none of them when none applies, a corner not settled included', async () => {
    await shown(answerFor([holds(1)], { corners: cornersOf('not_settled', 'fill', 'full', 'full') }));
    expect(screen.queryAllByText(/Counted with|can't be filled|Not every place was checked|The corners are searched/)).toEqual([]);
  });

  it('does not say it of a corner that only the word, written in, leaves without a fill', async () => {
    await shown(answerFor([holds(1, { corners: deadBefore })], { corners: FILL }));
    expect(screen.queryByText(/Nearly every place below/)).toBeNull();
    expect(screen.queryByText(/as the grid stands/)).toBeNull();
  });

  it.each([
    ['left out', {}],
    ['null', { minScore: null, anyScoreUpTo: null }],
  ])('says nothing of a score when the minimum is %s', async (_name, props) => {
    await shown(answerFor([holds(1)]), props);
    expect(screen.queryByText(/Counted with/)).toBeNull();
  });

  it.each([
    [{ minScore: 50 }, 'Counted with words of 50 or more.'],
    [{ minScore: 0 }, 'Counted with words of 0 or more.'],
    [{ minScore: 50, anyScoreUpTo: 3 }, 'Counted with words of 50 or more (any score in entries of up to 3 letters).'],
  ])('names the words it counted: %o', async (props, line) => {
    await shown(answerFor([holds(1)]), props);
    expect(follows(screen.getByText(line), rows()[0])).toBe(true);
  });

  it.each([
    ['a grid that is already a dead end', { refuted: true, refuted_any: true, dead_entry: RUN_OUT, corners: null }, DEAD_GRID],
    ['places the time left out', { timed_out: true }, NOT_EVERY],
    ['black squares that are not in', { pattern_in: false, corners: null }, NO_PATTERN],
  ])('says %s, above the places', async (_name, more, line) => {
    const place = more.corners === null ? holds(1, { corners: null }) : holds(1);
    await shown(answerFor([place], more));
    expect(follows(screen.getByText(line), rows()[0])).toBe(true);
  });

  it.each([
    [{}, deadBefore, "The bottom right corner can't be filled as the grid stands."],
    [{ minScore: 50 }, deadBefore, "The bottom right corner can't be filled with words of 50 or more."],
    [
      { minScore: 50, anyScoreUpTo: 3 },
      deadBefore,
      "The bottom right corner can't be filled with words of 50 or more (any score in entries of up to 3 letters).",
    ],
    [
      {},
      cornersOf('no_fill', 'full', 'fill', 'no_fill'),
      "The top left and bottom right corners can't be filled as the grid stands.",
    ],
  ])('says a corner has no fill before the word: %o', async (props, corners, sentence) => {
    await shown(answerFor([holds(1, { corners })], { corners }), props);
    expect(follows(screen.getByText(`${sentence}${RULED_OUT}`), rows()[0])).toBe(true);
  });

  it('puts the score, the dead grid, the time and the black squares in that order', async () => {
    const more = { refuted: true, refuted_any: true, dead_entry: RUN_OUT, timed_out: true, pattern_in: false, corners: null };
    await shown(answerFor([dead(1)], more), { minScore: 50 });
    const lines = ['Counted with words of 50 or more.', DEAD_GRID, NOT_EVERY, NO_PATTERN].map((text) => screen.getByText(text));
    [...lines.slice(1), rows()[0]].forEach((next, i) => expect(follows(lines[i], next)).toBe(true));
  });

  it('puts the score, the time and the corner with no fill in that order', async () => {
    await shown(answerFor([holds(1, { corners: deadBefore })], { timed_out: true, corners: deadBefore }), { minScore: 50 });
    const lines = [
      'Counted with words of 50 or more.',
      NOT_EVERY,
      `The bottom right corner can't be filled with words of 50 or more.${RULED_OUT}`,
    ].map((text) => screen.getByText(text));
    [...lines.slice(1), rows()[0]].forEach((next, i) => expect(follows(lines[i], next)).toBe(true));
  });
});

describe('Place', () => {
  const across = holds(1);
  const down = holds(0, { col: 2, direction: 'down' });
  const found = (place) => answerFor([place], {}, 'TINAFEY');
  const placement = { word: 'TINAFEY', row: 1, col: 0, direction: 'across' };

  async function ofTheSet(props) {
    const view = await shown(found(across), { themeSet: setOf('Rain', 'Tina Fey'), ...props }, 'tinafey');
    await screen.findByText(HELP_MARKS);
    return view;
  }

  it('writes a word of the set through the apply route and hands App its grid', async () => {
    const applied = { grid: [['#']], added_black_squares: [[6, 6]] };
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue(applied);
    const { user } = await ofTheSet();
    await user.click(placeButton('8 Across'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Placed TINAFEY at 8 Across'));
    expect(api.themeApplyPlacement).toHaveBeenCalledTimes(1);
    expect(api.themeApplyPlacement).toHaveBeenCalledWith({ grid: GRID, placement });
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(applied.grid, placement, {
      sentGrid: GRID,
      docEpoch: 4,
      addedBlackSquares: [[6, 6]],
    });
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('takes the apply route when an entry in use has the word, one set aside beside it', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: [['#']], added_black_squares: [] });
    const themeSet = { entries: [{ text: 'TINAFEY', aside: true }, { text: 'Tina Fey' }] };
    const { user } = await ofTheSet({ themeSet });
    await user.click(placeButton('8 Across'));
    expect(api.themeApplyPlacement).toHaveBeenCalledTimes(1);
    expect(onWrite).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no set', null],
    ['the set is empty', setOf()],
    ['the set does not hold the word', setOf('Rain', 'Tina')],
    ['the only entry with the word is set aside', { entries: [{ text: 'Rain' }, { text: 'Tina Fey', aside: true }] }],
  ])('writes the word as a click on a listed word does when %s', async (_name, themeSet) => {
    vi.spyOn(api, 'themeApplyPlacement');
    const { user } = await shown(found(down), { themeSet }, 'tinafey');
    await settle();
    expect(screen.getByText(HELP_PLAIN)).toBeInTheDocument();
    expect(screen.queryByText(HELP_MARKS)).toBeNull();
    await user.click(placeButton('3 Down'));
    expect(onWrite).toHaveBeenCalledTimes(1);
    expect(onWrite).toHaveBeenCalledWith('TINAFEY', { row: 0, col: 2, direction: 'down' });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Placed TINAFEY at 3 Down'));
    expect(api.themeApplyPlacement).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('keeps the list when the set changes, and goes by the set as it then stands', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: [['#']], added_black_squares: [] });
    const { user, rerender } = await shown(found(across), { themeSet: setOf('Rain') }, 'tinafey');
    await settle();
    expect(screen.getByText(HELP_PLAIN)).toBeInTheDocument();
    rerender(section({ themeSet: setOf('Rain', 'Tina Fey') }));
    expect(await screen.findByText(HELP_MARKS)).toBeInTheDocument();
    expect(screen.queryByText(HELP_PLAIN)).toBeNull();
    await user.click(placeButton('8 Across'));
    expect(api.themeApplyPlacement).toHaveBeenCalledTimes(1);
    expect(onWrite).not.toHaveBeenCalled();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('says nothing was placed when App drops the reply', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: [['#']], added_black_squares: [] });
    onApply.mockReturnValueOnce(false);
    const { user } = await ofTheSet();
    await user.click(placeButton('8 Across'));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    await settle();
    expect(toast.success).not.toHaveBeenCalled();
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('shows why the apply route refused, and writes nothing', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockRejectedValue(
      new ApiError({ status: 400, code: 'CONFLICT', message: 'Failed', details: ['A letter is in the way'] })
    );
    const { user } = await ofTheSet();
    await user.click(placeButton('8 Across'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A letter is in the way'));
    expect(onApply).not.toHaveBeenCalled();
    expect(onWrite).not.toHaveBeenCalled();
  });

  it.each([
    ['of the set', setOf('Tina Fey')],
    ['not of the set', null],
  ])('is off while editing is paused, for a word %s', async (_name, themeSet) => {
    await shown(found(across), { themeSet, editingPaused: true }, 'tinafey');
    expect(placeButton('8 Across')).toBeDisabled();
  });
});

describe('what drops the list', () => {
  it.each([
    ['the grid', {}, { grid: edited() }],
    ['the ticked lists', {}, { wordlists: ['one'] }],
    ['a minimum score where there was none', {}, { minScore: 50 }],
    ['the minimum score', { minScore: 50 }, { minScore: 60 }],
    ['the short-entry cut-off', { minScore: 50 }, { minScore: 50, anyScoreUpTo: 3 }],
  ])('a change of %s; the word stays in the box', async (_name, before, after) => {
    const { rerender } = await shown(answerFor([holds(1)]), before);
    rerender(section(after));
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: HEADING })).toBeNull();
    expect(box()).toHaveValue('sunrise');
    expect(findButton()).toBeEnabled();
  });

  it('typing in the box, which asks nothing by itself', async () => {
    const { user } = await shown(answerFor([holds(1)]));
    await user.type(box(), 's');
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: HEADING })).toBeNull();
    expect(box()).toHaveValue('sunrises');
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('a change of the word takes the sentence of a word on the grid with it', async () => {
    vi.spyOn(api, 'themeFit').mockResolvedValue(onGrid('SUNRISE', 2, 0, 'across'));
    render(section());
    const user = await ask();
    expect(await screen.findByText('SUNRISE is on the grid, at 9 Across.')).toBeInTheDocument();
    await user.type(box(), 's');
    expect(screen.queryByText(/is on the grid/)).toBeNull();
  });
});

describe('an answer that arrives after the question changed', () => {
  it.each([
    ['the grid', { grid: edited() }],
    ['the ticked lists', { wordlists: ['one'] }],
    ['the minimum score', { minScore: 50 }],
  ])('is not shown after a change of %s, and the button is free at once', async (_name, after) => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    const { rerender } = render(section());
    await ask();
    rerender(section(after));
    expect(waitLine()).toBeNull();
    expect(findButton()).toBeEnabled();
    await act(async () => answer.resolve(answerFor([holds(1)])));
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: HEADING })).toBeNull();
  });

  it('is not shown after the word changed', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    render(section());
    const user = await ask();
    await user.type(box(), 's');
    expect(waitLine()).toBeNull();
    await act(async () => answer.resolve(answerFor([holds(1)])));
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: HEADING })).toBeNull();
  });

  it('is not shown when it is a refusal either', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    render(section());
    const user = await ask('ab');
    await user.type(box(), 'c');
    await act(async () => answer.reject(new Error('The word needs three letters or more')));
    expect(screen.queryByText('The word needs three letters or more')).toBeNull();
  });

  it('neither ends the wait for the newer question nor takes the place of its answer', async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    vi.spyOn(api, 'themeFit')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    render(section());
    const user = await ask();
    await user.type(box(), 's');
    await user.click(findButton());
    expect(api.themeFit).toHaveBeenCalledTimes(2);
    await act(async () => first.resolve(answerFor([holds(1)])));
    expect(waitLine()).toBeInTheDocument();
    expect(rows()).toHaveLength(0);

    await user.type(box(), 'x');
    await user.click(findButton());
    await act(async () => third.resolve(answerFor([holds(1)], {}, 'SUNRISESX')));
    await act(async () => second.resolve(answerFor([holds(2)], {}, 'SUNRISES')));
    expect(screen.getByRole('heading', { name: 'SUNRISESX (9 letters) · 1 place' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^SUNRISES \(/ })).toBeNull();
  });
});

describe('what the rows keep from the list of the theme words', () => {
  const six = () => answerFor([1, 2, 3, 4, 5, 6].map((row) => holds(row)));
  const at = (row) => ({ word: 'SUNRISE', row, col: 0, direction: 'across', added_black_squares: [] });

  it('shows the first five places, and all of them after Show all', async () => {
    const { user } = await shown(six());
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · 6 places' })).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
    expect(screen.queryByText('13 Across')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show all 6' }));
    expect(rows()).toHaveLength(6);
    expect(screen.getByText('13 Across')).toBeInTheDocument();
  });

  it('starts at five again for the next answer', async () => {
    const { user } = await shown(six());
    await user.click(screen.getByRole('button', { name: 'Show all 6' }));
    await user.type(box(), 's');
    await user.click(findButton());
    await screen.findByRole('heading', { name: HEADING });
    expect(rows()).toHaveLength(5);
  });

  it('shows the word on the grid while the pointer is on a place', async () => {
    const { user } = await shown(six());
    await user.hover(rowOf('9 Across'));
    expect(onPreview).toHaveBeenLastCalledWith(at(2));
    await user.unhover(rowOf('9 Across'));
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('shows the place whose Place is reached with the Tab key', async () => {
    const { user } = await shown(six());
    const button = placeButton('8 Across');
    for (let i = 0; i < 6 && document.activeElement !== button; i += 1) await user.tab();
    expect(button).toHaveFocus();
    expect(onPreview).toHaveBeenLastCalledWith(at(1));
    await user.tab();
    expect(onPreview).toHaveBeenLastCalledWith(at(2));
  });

  it('ends the preview when the list goes from under the pointer', async () => {
    const { user, rerender } = await shown(six());
    await user.hover(rowOf('9 Across'));
    expect(onPreview).toHaveBeenLastCalledWith(at(2));
    rerender(section({ grid: edited() }));
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('shows no preview while editing is paused', async () => {
    const { user } = await shown(six(), { editingPaused: true });
    await user.hover(rowOf('9 Across'));
    expect(onPreview).not.toHaveBeenCalled();
  });
});

// Item 8: the five lines stand above places, so a word with none of them has none of the lines. Each fixture is
// one in which the line applies: `the lines above the places` shows the same ones over a word with a place.
describe.each([
  ['a word with no place', (more) => answerFor([], more), 'No open entry of the grid takes it as the grid stands.'],
  [
    'a word on the grid already',
    (more) => ({ ...onGrid('SUNRISE', 2, 0, 'across'), ...more }),
    'SUNRISE is on the grid, at 9 Across.',
  ],
])('the lines above the places, for %s', (_name, answer, sentence) => {
  const corners = cornersOf('fill', 'fill', 'fill', 'no_fill');

  it.each([
    ['of the words counted', {}, { minScore: 50 }, 'Counted with words of 50 or more.'],
    ['of a grid that is already a dead end', { refuted: true, refuted_any: true, dead_entry: RUN_OUT, corners: null }, {}, DEAD_GRID],
    ['of places the time left out', { timed_out: true }, {}, NOT_EVERY],
    ['of a corner with no fill', { corners }, {}, `The bottom right corner can't be filled as the grid stands.${RULED_OUT}`],
    ['of black squares that are not in', { pattern_in: false, corners: null }, {}, NO_PATTERN],
  ])('has no line %s', async (_line, more, props, line) => {
    vi.spyOn(api, 'themeFit').mockResolvedValue(answer(more));
    render(section(props));
    await ask();
    expect(await screen.findByText(sentence)).toBeInTheDocument();
    expect(screen.queryByText(line)).toBeNull();
  });
});

const gone = () => {
  expect(rows()).toHaveLength(0);
  expect(screen.queryByRole('heading', { name: HEADING })).toBeNull();
};

describe('a change of My verdicts', () => {
  it('drops the list and asks nothing by itself; the word stays in the box', async () => {
    const { rerender } = await shown(answerFor([holds(1)]), { verdictsEpoch: 0 });
    rerender(section({ verdictsEpoch: 1 }));
    await settle();
    gone();
    expect(box()).toHaveValue('sunrise');
    expect(findButton()).toBeEnabled();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('is not part of what is sent, before or after', async () => {
    const { user, rerender } = await shown(answerFor([holds(1)]), { verdictsEpoch: 3 });
    rerender(section({ verdictsEpoch: 4 }));
    await user.click(findButton());
    expect(api.themeFit).toHaveBeenCalledTimes(2);
    for (const [sent] of api.themeFit.mock.calls) {
      expect({ ...sent, grid: null }).toEqual({ grid: null, size: 7, word: 'sunrise', wordlists: ['one', 'two'] });
    }
  });

  it('asks again only on Find places, and shows nothing of the old answer meanwhile', async () => {
    const second = deferred();
    vi.spyOn(api, 'themeFit').mockResolvedValueOnce(answerFor([holds(1)])).mockReturnValueOnce(second.promise);
    const { rerender } = render(section({ verdictsEpoch: 0 }));
    const user = await ask();
    await screen.findByRole('heading', { name: HEADING });
    rerender(section({ verdictsEpoch: 1 }));
    await settle();
    gone();
    await user.click(findButton());
    expect(api.themeFit).toHaveBeenCalledTimes(2);
    expect(waitLine()).toBeInTheDocument();
    gone();
    await act(async () => second.resolve(answerFor([holds(2)])));
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('9 Across')).toBeInTheDocument();
    expect(screen.queryByText('8 Across')).toBeNull();
  });

  const otherGrid = async ({ rerender }, verdictsEpoch) => rerender(section({ grid: edited(), verdictsEpoch }));
  const gridBack = async ({ rerender }, verdictsEpoch) => rerender(section({ verdictsEpoch }));
  const otherWord = async ({ user }) => user.type(box(), 's');
  const wordBack = async ({ user }) => user.type(box(), '{Backspace}');

  it.each([
    ['the grid, changed and changed back', otherGrid, gridBack],
    ['the word, retyped', otherWord, wordBack],
  ])('drops the list for good: it does not come back with %s', async (_name, away, back) => {
    const view = await shown(answerFor([holds(1)]), { verdictsEpoch: 0 });
    view.rerender(section({ verdictsEpoch: 1 }));
    await away(view, 1);
    await back(view, 1);
    await settle();
    gone();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the grid was another', otherGrid, gridBack],
    ['the word was another', otherWord, wordBack],
  ])('drops an earlier list that is not on screen, the verdicts changing while %s', async (_name, away, back) => {
    const view = await shown(answerFor([holds(1)]), { verdictsEpoch: 0 });
    await away(view, 0);
    gone();
    // The box keeps what was typed: a rerender changes only the props.
    view.rerender(section({ verdictsEpoch: 1, ...(away === otherGrid && { grid: edited() }) }));
    await back(view, 1);
    await settle();
    gone();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('keeps out an answer that was asked before the change', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    const { rerender } = render(section({ verdictsEpoch: 0 }));
    await ask();
    rerender(section({ verdictsEpoch: 1 }));
    await act(async () => answer.resolve(answerFor([holds(1)])));
    gone();
    expect(waitLine()).toBeNull();
    expect(findButton()).toBeEnabled();
  });
});

describe('a question that comes back, My verdicts unchanged', () => {
  it('shows the earlier list again after the grid was changed and changed back, without asking', async () => {
    const { rerender } = await shown(answerFor([holds(1)]), { verdictsEpoch: 2 });
    rerender(section({ grid: edited(), verdictsEpoch: 2 }));
    gone();
    rerender(section({ verdictsEpoch: 2 }));
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · 1 place' })).toBeInTheDocument();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });

  it('shows the earlier list again when the same word is typed again, without asking', async () => {
    const { user } = await shown(answerFor([holds(1)]), { verdictsEpoch: 2 });
    await user.clear(box());
    gone();
    await user.type(box(), 'sunrise');
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'SUNRISE (7 letters) · 1 place' })).toBeInTheDocument();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
  });
});
