/**
 * ThemeFitList: the theme words that are not on the grid, each with the places it could go
 * (`POST /api/theme/fit`). A button asks; any change of the grid, the set's entries or the ticked lists drops
 * the list, and the button brings it back.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemeFitList, { placeText } from '../../components/ThemeFitList';
import { api } from '../../api/client';
import { createEmptyGrid } from '../fixtures/gridFixtures';
import { setOf, deferred } from '../themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));

// A 5x5 whose first row and first column carry numbers, as useNumbering would have written them.
const numbered = () => {
  const grid = createEmptyGrid(5);
  for (let i = 0; i < 5; i += 1) {
    grid[0][i] = { ...grid[0][i], number: i + 1 };
    if (i > 0) grid[i][0] = { ...grid[i][0], number: i + 5 };
  }
  return grid;
};
const GRID = numbered();
const THEME = setOf('Rain', 'Cloud', 'Sunshine');

const crossing = (col, count, more = {}) => ({ row: 0, col, direction: 'down', count, count_any: count, finished: false, ...more });
const holds = (row, counts, more = {}) => ({
  row,
  col: 0,
  direction: 'across',
  dead_end: false,
  dead_end_any: false,
  room: Math.min(...counts),
  crossings: counts.map((count, col) => crossing(col, count)),
  ...more,
});
const dead = (row) => ({ row, col: 0, direction: 'across', dead_end: true, dead_end_any: true, room: null, crossings: [] });
const untried = (row) => ({ row, col: 0, direction: 'across', dead_end: null, dead_end_any: null, room: null, crossings: [] });

const ANSWER = {
  success: true,
  refuted: false,
  refuted_any: false,
  dead_entry: null,
  on_grid: [{ index: 3, text: 'Storm', normalized: 'STORM', length: 5, row: 4, col: 0, direction: 'across' }],
  counts: { words: 1, of: 4, squares: 5 },
  entries: [
    { index: 0, text: 'Rain', normalized: 'RAIN', length: 4, places: [] },
    { index: 1, text: 'Cloud', normalized: 'CLOUD', length: 5, places: [holds(1, [12, 7, 30, 9, 4]), untried(2), dead(3)] },
  ],
  timed_out: true,
};

const onPreview = vi.fn();
const onApply = vi.fn(() => ({ applied: true, addedBlackSquares: 0 }));
const list = (props) => (
  <ThemeFitList
    grid={GRID}
    gridSize={5}
    themeSet={THEME}
    wordlists={['one', 'two']}
    docId="doc-1"
    docEpoch={4}
    onApplyPlacement={onApply}
    onPreviewPlacement={onPreview}
    {...props}
  />
);
const askButton = () => screen.getByRole('button', { name: 'List where they fit' });
const rowOf = (label) => screen.getByText(label).closest('.theme-fit-place');

async function shown(answer = ANSWER, props) {
  vi.spyOn(api, 'themeFit').mockResolvedValue(answer);
  const view = render(list(props));
  await userEvent.click(askButton());
  await waitFor(() => expect(document.querySelector('.theme-fit-counts')).not.toBeNull());
  return view;
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('asking for the list', () => {
  it('sends the grid as the commands read it, the size, the set and the ticked lists', async () => {
    await shown();
    expect(api.themeFit).toHaveBeenCalledTimes(1);
    const sent = api.themeFit.mock.calls[0][0];
    expect(sent.grid[0]).toEqual(['.', '.', '.', '.', '.']);
    expect({ ...sent, grid: null }).toEqual({ grid: null, size: 5, theme: THEME, wordlists: ['one', 'two'] });
  });

  it('sends the minimum score and the short-entry cut-off the checks are asked with, when there are', async () => {
    await shown(ANSWER, { minScore: 50, anyScoreUpTo: 3 });
    const sent = api.themeFit.mock.calls[0][0];
    expect(sent.minScore).toBe(50);
    expect(sent.anyScoreUpTo).toBe(3);
  });

  it('asks nothing until the button is pressed, and the button is off without an entry in the set', () => {
    vi.spyOn(api, 'themeFit');
    render(list({ themeSet: setOf() }));
    expect(api.themeFit).not.toHaveBeenCalled();
    expect(askButton().disabled).toBe(true);
  });

  it('says how many words are on the grid, and lists each other word with its places', async () => {
    await shown();
    expect(document.querySelector('.theme-fit-counts').textContent).toBe('On the grid: 1 of 4 · 5 squares');
    const words = [...document.querySelectorAll('.theme-fit-word h4')].map((h) => h.textContent);
    expect(words).toEqual(['RAIN (4 letters) · no place', 'CLOUD (5 letters) · 3 places']);
    expect(screen.getByText('No open entry of the grid takes it as the grid stands.')).toBeTruthy();
    expect(screen.getByText('Not every place was checked.')).toBeTruthy();
  });

  it('names the words it counted when it counted at a minimum, as the line under the grid does', async () => {
    await shown(ANSWER, { minScore: 50, anyScoreUpTo: 3 });
    expect(document.querySelector('.theme-fit-score').textContent).toBe(
      'Counted with words of 50 or more (any score in entries of up to 3 letters).'
    );
  });

  it('says nothing of a score when it counted every word', async () => {
    await shown();
    expect(document.querySelector('.theme-fit-score')).toBeNull();
  });

  it('a request that fails is a line with its message, and the button stays', async () => {
    vi.spyOn(api, 'themeFit').mockRejectedValue(new Error('Unknown wordlist(s): two'));
    render(list());
    await userEvent.click(askButton());
    await waitFor(() => expect(screen.getByText('Unknown wordlist(s): two')).toBeTruthy());
    expect(askButton().disabled).toBe(false);
  });
});

describe('a word with no place on a full grid', () => {
  const FULL = 'The grid is full. Empty the fill to open places for it.';
  const OLD = 'No open entry of the grid takes it as the grid stands.';
  const filled = () => GRID.map((row) => row.map((cell) => ({ ...cell, letter: 'A' })));
  const NONE = { ...ANSWER, entries: [ANSWER.entries[0]] };

  it('says that emptying the fill opens places for it', async () => {
    const grid = filled();
    grid[4][4] = { ...grid[4][4], letter: '', isBlack: true };
    await shown(NONE, { grid });
    expect(screen.getByText(FULL)).toBeInTheDocument();
  });

  it('keeps the old sentence while one square is empty', async () => {
    const grid = filled();
    grid[2][2] = { ...grid[2][2], letter: '' };
    await shown(NONE, { grid });
    expect(screen.getByText(OLD)).toBeInTheDocument();
    expect(screen.queryByText(FULL)).toBeNull();
  });
});

describe('a place', () => {
  it('is named as the entry it is, and gives every crossing entry its count', async () => {
    await shown();
    const row = rowOf('6 Across');
    expect(row.querySelector('.theme-fit-figures').textContent).toBe(
      '1 Down 12 · 2 Down 7 · 3 Down 30 · 4 Down 9 · 5 Down 4'
    );
    expect(row.querySelector('.theme-fit-verdict').textContent).toBe('No dead end found. Tightest crossing: 4 words.');
  });

  it('keeps each crossing entry and its count in one piece, so a narrow panel breaks the line between them', async () => {
    await shown();
    const pieces = [...rowOf('6 Across').querySelectorAll('.theme-fit-figure')].map((piece) => piece.textContent);
    expect(pieces).toEqual(['1 Down 12', '2 Down 7', '3 Down 30', '4 Down 9', '5 Down 4']);
  });

  it('the proof refutes is said to be a dead end, in the words of the line under the grid', async () => {
    await shown();
    expect(rowOf('8 Across').querySelector('.theme-fit-verdict').textContent).toBe(
      "Dead end: the grid can't be filled with the word here."
    );
    expect(rowOf('8 Across').dataset.verdict).toBe('dead');
  });

  it('that was not tried says so', async () => {
    await shown();
    expect(rowOf('7 Across').querySelector('.theme-fit-verdict').textContent).toBe('Not checked.');
  });

  it('gives the two figures of a crossing where they differ', () => {
    const place = holds(1, [6, 3]);
    place.crossings[0].count_any = 212;
    expect(placeText(place, GRID).figures).toEqual(['1 Down 6 (212 at any score)', '2 Down 3']);
  });

  it('that finishes a crossing entry into letters no list holds says that, not "no dead end"', () => {
    const place = holds(1, [1, 0], { room: 0 });
    place.crossings.forEach((c) => Object.assign(c, { finished: true }));
    expect(placeText(place, GRID).verdict).toBe('Would finish 2 Down as letters that are in none of the lists.');
  });

  it('that finishes a crossing entry as a word of the lists under the minimum says that, not "in none of the lists"', () => {
    // `theme fit` at a minimum: the finished entry counts 0 at the minimum and 1 at any score.
    const place = holds(1, [1, 0], { room: 0 });
    place.crossings.forEach((c) => Object.assign(c, { finished: true }));
    place.crossings[1].count_any = 1;
    const text = placeText(place, GRID);
    expect(text.kind).toBe('under');
    expect(text.verdict).toBe('Would finish 2 Down as a word under the minimum score.');
  });

  it('that is a dead end at the minimum score and holds at any score says both', () => {
    const place = { ...dead(1), dead_end_any: false, crossings: [crossing(0, null, { count_any: 2 })] };
    const text = placeText(place, GRID);
    expect(text.verdict).toBe("Dead end: the grid can't be filled with the word here. It holds with words of any score.");
    expect(text.figures).toEqual(['1 Down 2 at any score']);
  });
});

describe('a grid that is already a dead end', () => {
  it('is said once above the list, naming the entry to free', async () => {
    const entry = { row: 2, col: 0, direction: 'across', length: 5, pattern: '?????', cells: [] };
    await shown({ ...ANSWER, refuted: true, refuted_any: true, dead_entry: entry });
    expect(document.querySelector('.theme-fit-refuted').textContent).toBe(
      "The grid can't be filled as it stands: the words run out at 7 Across. Nearly every place below is a dead end for that reason."
    );
  });
});

describe('what drops the list', () => {
  it('a change of the grid: the list goes and the button is back', async () => {
    const view = await shown();
    const edited = numbered();
    edited[2][2] = { ...edited[2][2], letter: 'A' };
    view.rerender(list({ grid: edited }));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
    expect(askButton()).toBeTruthy();
  });

  it('a change of the set, and a change of the ticked lists', async () => {
    const view = await shown();
    view.rerender(list({ themeSet: setOf('Rain', 'Cloud') }));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
    view.rerender(list());
    expect(document.querySelector('.theme-fit-counts')).not.toBeNull();
    view.rerender(list({ wordlists: ['one'] }));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
  });

  it('a change of the minimum score, and a change of the short-entry cut-off', async () => {
    const view = await shown(ANSWER, { minScore: 50, anyScoreUpTo: null });
    view.rerender(list({ minScore: 60, anyScoreUpTo: null }));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
    view.rerender(list({ minScore: 50, anyScoreUpTo: null }));
    expect(document.querySelector('.theme-fit-counts')).not.toBeNull();
    view.rerender(list({ minScore: 50, anyScoreUpTo: 3 }));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
  });

  it('a change of the title alone keeps the list: the command does not read it, and it is not sent', async () => {
    const titled = { title: 'Weather', ...THEME };
    const view = await shown(ANSWER, { themeSet: titled });
    expect('title' in api.themeFit.mock.calls[0][0].theme).toBe(false);
    view.rerender(list({ themeSet: { ...titled, title: 'Weathers' } }));
    expect(document.querySelector('.theme-fit-counts')).not.toBeNull();
  });

  it('an answer that arrives after the grid changed is not shown', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    const view = render(list());
    await userEvent.click(askButton());
    const edited = numbered();
    edited[2][2] = { ...edited[2][2], letter: 'A' };
    view.rerender(list({ grid: edited }));
    await act(async () => answer.resolve(ANSWER));
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
  });
});

describe('a change while a request runs', () => {
  const edited = () => {
    const grid = numbered();
    grid[2][2] = { ...grid[2][2], letter: 'A' };
    return grid;
  };
  const waitLine = () => screen.queryByText(/Looking for places/);

  it('frees the button at once for the question as it now stands', async () => {
    const answer = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValue(answer.promise);
    const view = render(list());
    await userEvent.click(askButton());
    expect(askButton().disabled).toBe(true);
    view.rerender(list({ grid: edited() }));
    expect(askButton().disabled).toBe(false);
    expect(waitLine()).toBeNull();
    await act(async () => answer.resolve(ANSWER));
  });

  it('a new request is waited for, and the old one ending neither shows its answer nor ends the wait', async () => {
    const first = deferred();
    const second = deferred();
    vi.spyOn(api, 'themeFit').mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = render(list());
    await userEvent.click(askButton());
    view.rerender(list({ grid: edited() }));
    await userEvent.click(askButton());
    expect(api.themeFit).toHaveBeenCalledTimes(2);
    await act(async () => first.resolve(ANSWER));
    expect(waitLine()).not.toBeNull();
    expect(document.querySelector('.theme-fit-counts')).toBeNull();
    await act(async () => second.resolve(ANSWER));
    expect(waitLine()).toBeNull();
    expect(document.querySelector('.theme-fit-counts')).not.toBeNull();
  });

  it('an answer to a question left before it arrived does not take the place of the list shown', async () => {
    const view = await shown();
    const answer = deferred();
    api.themeFit.mockReturnValue(answer.promise);
    view.rerender(list({ grid: edited() }));
    await userEvent.click(askButton());
    view.rerender(list());
    expect(document.querySelector('.theme-fit-counts')).not.toBeNull();
    await act(async () => answer.resolve({ ...ANSWER, counts: { words: 0, of: 4, squares: 0 } }));
    expect(document.querySelector('.theme-fit-counts').textContent).toContain('On the grid: 1 of 4');
  });
});

describe('pointing at a place and placing the word', () => {
  it('shows the word on the grid while the pointer is on the place', async () => {
    const user = userEvent.setup();
    await shown();
    await user.hover(rowOf('6 Across'));
    expect(onPreview).toHaveBeenLastCalledWith({ word: 'CLOUD', row: 1, col: 0, direction: 'across', added_black_squares: [] });
    await user.unhover(rowOf('6 Across'));
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('a Place clicked with the mouse leaves nothing shown once the pointer is gone, even when it gets the focus back', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: [['#']], added_black_squares: [] });
    await shown();
    const button = rowOf('6 Across').querySelector('button');
    await user.click(button);
    await user.unhover(rowOf('6 Across'));
    expect(onPreview).toHaveBeenLastCalledWith(null);
    // As when the window comes back: the focus returns to the button the mouse last pressed.
    act(() => button.blur());
    act(() => button.focus());
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('Place writes the word through the apply route and hands App its grid', async () => {
    const applied = { grid: [['#']], added_black_squares: [] };
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue(applied);
    await shown();
    await userEvent.click(rowOf('6 Across').querySelector('button'));
    const placement = { word: 'CLOUD', row: 1, col: 0, direction: 'across' };
    expect(api.themeApplyPlacement).toHaveBeenCalledWith({ grid: GRID, placement });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(applied.grid, placement, { sentGrid: GRID, docEpoch: 4, addedBlackSquares: [] });
  });

  it('a dead end can still be placed: nothing is hidden or refused', async () => {
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: [['#']], added_black_squares: [] });
    await shown();
    await userEvent.click(rowOf('8 Across').querySelector('button'));
    expect(api.themeApplyPlacement).toHaveBeenCalledTimes(1);
  });

  it('no word is placed while editing is paused', async () => {
    await shown(ANSWER, { editingPaused: true });
    expect(rowOf('6 Across').querySelector('button').disabled).toBe(true);
  });
});

describe('reaching a place from the keyboard', () => {
  const at = (row) => ({ word: 'CLOUD', row, col: 0, direction: 'across', added_black_squares: [] });
  const placeButton = (label) => rowOf(label).querySelector('button');

  it('shows the place whose Place has the focus, and none when the focus moves on', async () => {
    const user = userEvent.setup();
    await shown();
    await user.tab();
    expect(placeButton('6 Across')).toHaveFocus();
    expect(onPreview).toHaveBeenLastCalledWith(at(1));
    await user.tab();
    expect(placeButton('7 Across')).toHaveFocus();
    expect(onPreview).toHaveBeenLastCalledWith(at(2));
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(placeButton('6 Across')).not.toHaveFocus();
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('leaves the place under the pointer showing when the focus leaves another one', async () => {
    const user = userEvent.setup();
    await shown();
    await user.tab();
    await user.hover(rowOf('8 Across'));
    act(() => placeButton('6 Across').blur());
    expect(onPreview).toHaveBeenLastCalledWith(at(3));
  });
});
