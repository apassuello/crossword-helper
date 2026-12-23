/**
 * The places the assistant tried, as cards under its answer (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md,
 * section C, points 6 to 8, 19 to 24, 26 and 27). Rows and columns of a tool's result count from 1, those the view
 * hands to the app count from 0.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const statusIs = (missing, commands = []) =>
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: missing.length === 0, missing, commands }))
  );
const chat = (over = {}) => ({ turns: [], running: false, draft: '', setDraft: vi.fn(), send: vi.fn(), sendCommand: vi.fn(), stop: vi.fn(), startOver: vi.fn(), ...over });
const text = (words) => ({ type: 'text', text: words });
const turnOf = (message, parts, over = {}) => ({ message, setLength: 1, parts, failure: null, ...over });
const SET = { themeSet: { entries: [{ text: 'Moon River' }] }, onAdd: () => {}, addDisabled: false };
const input = () => screen.findByRole('textbox', { name: 'Message' });

/** A 15x15 with `letters` ([row, col, letter] from 0) and black squares at `blacks`. */
const gridWith = (letters = [], blacks = []) => {
  const rows = Array.from({ length: 15 }, () => Array(15).fill('.'));
  letters.forEach(([row, col, letter]) => (rows[row][col] = letter));
  blacks.forEach(([row, col]) => (rows[row][col] = '#'));
  return fromCliStrings(rows);
};
const BLANK = gridWith();
const ROWS = Array(15).fill('.'.repeat(15));
const AS_SENT = { wordlists: ['comprehensive'], minScore: 50, anyScoreUpTo: null };
const OTHER_GRID = gridWith([[0, 0, 'Q']]);

// What a turn was sent with and what is in force now: the grid, the lists, the minimum score, the cut-off.
const CHANGES = [
  ['the grid', { grid: OTHER_GRID }],
  ['the ticked lists', { now: { wordlists: ['comprehensive', 'mine'] } }],
  ['the minimum score', { now: { minScore: 30 } }],
  ['the short-entry cut-off', { now: { anyScoreUpTo: 3 } }],
];

const view = (parts, { turn = {}, now = {}, running = false, grid = BLANK, turns, ...props } = {}) => (
  <AssistantView
    {...SET}
    {...props}
    grid={grid}
    chat={chat({ ...AS_SENT, ...now, running, turns: turns ?? [turnOf('Where?', parts, { rows: ROWS, ...AS_SENT, ...turn })] })}
  />
);
const show = async (parts, options) => {
  statusIs([]);
  const shown = render(view(parts, options));
  await input();
  return shown;
};

const crossing = (number, count, countAny = count, finished = false, direction = 'across') => ({
  number,
  row: 1,
  col: 1,
  direction,
  length: 5,
  count,
  count_any: countAny,
  finished,
});
const placeAt = (word, number, row, col, direction, over = {}) => ({
  word,
  number,
  row,
  col,
  direction,
  length: word.length,
  black_squares: [],
  edge_to_edge: 0,
  crossings: [],
  ...over,
});
// HAIL runs down from row 3, column 6; its black squares are the one after it and that one's mirror square.
const HAIL = placeAt('HAIL', 23, 3, 6, 'down', { black_squares: [[7, 6], [9, 10]] });
const FOG = placeAt('FOG', 4, 11, 2, 'across');
const SNOW = placeAt('SNOW', 31, 13, 8, 'across');
const HAIL_LETTERS = ['2,5,H', '3,5,A', '4,5,I', '5,5,L'];
const HAIL_BLACKS = ['6,5', '8,9'];
const FOG_LETTERS = ['10,1,F', '10,2,O', '10,3,G'];
const HAIL_FROM_0 = { word: 'HAIL', row: 2, col: 5, direction: 'down', black_squares: [[6, 5], [8, 9]] };
const FOG_FROM_0 = { word: 'FOG', row: 10, col: 1, direction: 'across', black_squares: [] };

const deadEntry = (number, direction) => ({ number, row: 1, col: 1, direction, length: 5, pattern: '?????' });
const tried = (places, over = {}) => ({
  type: 'tool',
  name: 'try_places',
  summary: `Tried ${places.map((p) => `${p.word} at ${p.number} ${p.direction}`).join(', ')}`,
  failed: false,
  result: {
    success: true,
    places,
    dead_end: false,
    dead_end_any: false,
    dead_entry: null,
    before: { dead_end: false, dead_end_any: false, dead_entry: null },
    counted: 'words of 50 or more',
    ...over,
  },
});
const TRIED_NONE = { type: 'tool', name: 'try_places', summary: 'Tried no place', failed: false, result: { places: [] } };
const REFUSED = {
  type: 'tool',
  name: 'try_places',
  summary: 'RAIN cannot go down from row 1, column 1: it does not fit.',
  failed: true,
  result: { success: false, code: 'PLACEMENT_CONFLICT', error: 'RAIN cannot go down from row 1, column 1: it does not fit.', refused: [] },
};

const theList = () => screen.getByRole('list', { name: 'Places tried' });
const noList = () => expect(screen.queryByRole('list', { name: 'Places tried' })).toBeNull();
const cards = () => within(theList()).getAllByRole('listitem').filter((item) => item.parentElement === theList());
/** The elements that hold `sentence` and nothing else: a part that stands in a line of its own. */
const linesIn = (scope, sentence) => within(scope).queryAllByText((_, element) => element.textContent.trim() === sentence);
const expectLine = (scope, sentence) => expect(linesIn(scope, sentence), `the line "${sentence}"`).not.toHaveLength(0);
const expectNoLine = (scope, sentence) => expect(linesIn(scope, sentence), `the line "${sentence}"`).toHaveLength(0);
const placeButton = () => screen.queryByRole('button', { name: /^Place( all)?$/ });
const follows = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the cards of the places tried', () => {
  it('are those of the last try that was not refused, one for each place in the order tried', async () => {
    const onPlaceWords = vi.fn();
    const parts = [tried([SNOW]), tried([HAIL, FOG]), REFUSED, text('Put them there.')];
    await show(parts, { onPlaceWords });
    expect(cards()).toHaveLength(2);
    expectLine(cards()[0], 'HAIL · 23 Down');
    expectLine(cards()[1], 'FOG · 4 Across');
    expect(theList()).not.toHaveTextContent('SNOW');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Place all' }));
    expect(onPlaceWords.mock.calls).toEqual([[[HAIL_FROM_0, FOG_FROM_0]]]);
  });

  it('still show when the answer has a part for what the assistant considered', async () => {
    await show([{ type: 'thinking', text: 'Weighing the places.' }, tried([HAIL])]);
    expect(cards()).toHaveLength(1);
  });

  it('are taken away by a later try of no place', async () => {
    const { rerender } = await show([tried([HAIL])]);
    expect(cards()).toHaveLength(1);
    rerender(view([tried([HAIL]), TRIED_NONE]));
    noList();
    expect(placeButton()).toBeNull();
  });

  it('are shown only once the answer has ended without a failure, and not for a refused try alone', async () => {
    const { rerender } = await show([tried([HAIL])]);
    expect(cards()).toHaveLength(1);
    rerender(view([tried([HAIL])], { running: true }));
    noList();
    rerender(view([tried([HAIL])], { turn: { failure: 'It broke.' } }));
    noList();
    rerender(view([REFUSED]));
    noList();
    const sent = { rows: ROWS, ...AS_SENT };
    const turns = [turnOf('One', [tried([HAIL])], sent), turnOf('Two', [tried([FOG])], sent)];
    rerender(view([], { turns, running: true }));
    expect(cards()).toHaveLength(1);
    expectLine(cards()[0], 'HAIL · 23 Down');
  });

  it('stand under the answer, before the squares the assistant tried', async () => {
    const squares = {
      type: 'tool',
      name: 'grid_report',
      summary: 'Tried 1 black square',
      failed: false,
      result: { success: true, rows: ROWS, counts: { words: 0, black_squares: 0, three_letter_words: 0 }, added: [{ row: 8, col: 8 }], refused: [] },
    };
    await show([squares, tried([HAIL]), text('Put it there.')]);
    expect(follows(screen.getByText('Put it there.'), theList())).toBe(true);
    expect(follows(theList(), placeButton())).toBe(true);
    expect(follows(placeButton(), screen.getByRole('button', { name: 'Add these squares' }))).toBe(true);
  });
});

describe('what a card says', () => {
  const one = async (place) => {
    await show([tried([place])]);
    return cards()[0];
  };

  it.each([
    ['one black square', [[7, 6]], 'Adds 1 black square: row 7, column 6.'],
    ['two black squares', [[4, 10], [12, 6]], 'Adds 2 black squares: row 4, column 10 · row 12, column 6.'],
  ])('the word, its entry and %s', async (_, black, line) => {
    const card = await one({ ...HAIL, black_squares: black });
    expectLine(card, 'HAIL · 23 Down');
    expectLine(card, line);
  });

  it('nothing but the word and its entry when there is nothing else to say', async () => {
    const card = await one(FOG);
    expectLine(card, 'FOG · 4 Across');
    expect(card).not.toHaveTextContent(/Adds|Would finish|Not judged|at any score|in your grid/);
  });

  it.each([
    ['both figures when they differ', crossing(22, 3, 5), '22 Across 3 (5 at any score)'],
    ['one figure when they are the same', crossing(22, 3, 3), '22 Across 3'],
    ['the figure at any score when there is none at the minimum', crossing(22, null, 5), '22 Across 5 at any score'],
    ['a count of 0 as a figure for an entry that is still open', crossing(22, 0, 2), '22 Across 0 (2 at any score)'],
    ['a figure for a finished entry that has a word', crossing(22, 1, 1, true), '22 Across 1'],
  ])('gives %s', async (_, entry, line) => {
    const card = await one({ ...HAIL, crossings: [entry] });
    expectLine(card, line);
    expect(card).not.toHaveTextContent('Would finish');
  });

  it('gives the crossing entries in one line, with a dot between two', async () => {
    const card = await one({ ...HAIL, crossings: [crossing(22, 3, 5), crossing(24, 7, 7, false, 'down'), crossing(27, null, 5)] });
    expectLine(card, '22 Across 3 (5 at any score) · 24 Down 7 · 27 Across 5 at any score');
  });

  it('says of each entry it would finish with no word counted what its letters are, in place of its figure', async () => {
    const card = await one({
      ...HAIL,
      crossings: [crossing(22, 3, 5), crossing(5, 0, 0, true), crossing(7, 0, 1, true, 'down')],
    });
    expectLine(card, '22 Across 3 (5 at any score)');
    expectLine(card, 'Would finish 5 Across as letters that are in none of the lists.');
    expectLine(card, 'Would finish 7 Down as a word under the minimum score.');
    expect(card).not.toHaveTextContent('5 Across 0');
    expect(card).not.toHaveTextContent('7 Down 0');
  });

  it('says it is not judged yet, and for how many of the entries it crosses, with no figure and no verdict above', async () => {
    const places = [
      { ...HAIL, edge_to_edge: 0 },
      placeAt('SECONDWIND', 40, 1, 1, 'across', { edge_to_edge: 9 }),
      { ...FOG, edge_to_edge: 1 },
    ];
    await show([tried(places, { dead_end: null, dead_end_any: null, before: { dead_end: true, dead_end_any: true, dead_entry: deadEntry(17, 'across') } })]);
    const [hail, secondwind, fog] = cards();
    expectLine(hail, 'Not judged yet: it was tried together with SECONDWIND, which cannot be judged.');
    expectLine(secondwind, 'Not judged yet: 9 of the entries it crosses still run from edge to edge.');
    expectLine(fog, 'Not judged yet: 1 of the entries it crosses still runs from edge to edge.');
    expectLine(hail, 'Adds 2 black squares: row 7, column 6 · row 9, column 10.');
    expect(document.body).not.toHaveTextContent(/dead end/i);
    expect(screen.getByRole('button', { name: 'Place all' })).toBeEnabled();
  });
});

describe('the verdict above the cards', () => {
  // The grid as it stands: a dead end with words of any score, at the minimum only, or not at all.
  const DEAD_NOW = { dead_end: true, dead_end_any: true, dead_entry: deadEntry(17, 'across') };
  const DEAD_AT_MINIMUM = { ...DEAD_NOW, dead_end_any: false };
  const ALIVE = { dead_end: false, dead_end_any: false, dead_entry: null };
  const dead = (any, before) => ({ dead_end: true, dead_end_any: any, dead_entry: deadEntry(29, 'down'), before });

  it.each([
    ['a word', [HAIL], dead(true, DEAD_NOW), 'The grid is a dead end with or without this: the words run out at 17 Across.'],
    ['several words', [HAIL, FOG], dead(true, DEAD_NOW), 'The grid is a dead end with or without these: the words run out at 17 Across.'],
    [
      'a word, at the minimum only',
      [HAIL],
      dead(false, DEAD_AT_MINIMUM),
      'The grid is a dead end with or without this: the words run out at 17 Across. It holds with words of any score.',
    ],
    [
      'several words, at the minimum only',
      [HAIL, FOG],
      dead(false, DEAD_AT_MINIMUM),
      'The grid is a dead end with or without these: the words run out at 17 Across. It holds with words of any score.',
    ],
    [
      'a word that kills at any score a grid dead at the minimum only',
      [HAIL],
      dead(true, DEAD_AT_MINIMUM),
      "Dead end: the grid can't be filled with the word here.",
    ],
    [
      'several words that kill at any score a grid dead at the minimum only',
      [HAIL, FOG],
      dead(true, DEAD_AT_MINIMUM),
      "Dead end: the grid can't be filled with these words here.",
    ],
    ['a word that makes it', [HAIL], dead(true, ALIVE), "Dead end: the grid can't be filled with the word here."],
    ['several words that make it', [HAIL, FOG], dead(true, ALIVE), "Dead end: the grid can't be filled with these words here."],
    [
      'a word that makes it at the minimum only',
      [HAIL],
      dead(false, ALIVE),
      "Dead end: the grid can't be filled with the word here. It holds with words of any score.",
    ],
  ])('says a dead end once, for %s, and the button stays', async (_, places, result, sentence) => {
    const onPlaceWords = vi.fn();
    await show([tried(places, result)], { onPlaceWords });
    expectLine(document.body, sentence);
    expect(document.body.textContent.match(/dead end/gi)).toHaveLength(1);
    expect(follows(linesIn(document.body, sentence)[0], theList())).toBe(true);
    await userEvent.setup().click(placeButton());
    expect(onPlaceWords).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'the lowest count of an open entry on any card',
      [
        // A finished entry is no crossing to count, however few its words.
        { ...HAIL, crossings: [crossing(22, 12, 20), crossing(5, 1, 1, true)] },
        { ...FOG, crossings: [crossing(24, 7, 9)] },
      ],
      {},
      'No dead end found. Tightest crossing: 7 words.',
    ],
    ['one word', [{ ...HAIL, crossings: [crossing(22, 1, 4)] }], {}, 'No dead end found. Tightest crossing: 1 word.'],
    ['no open entry', [{ ...HAIL, crossings: [crossing(5, 1, 1, true)] }], {}, 'No dead end found.'],
    ['no crossing at all', [HAIL], {}, 'No dead end found.'],
    [
      'a grid that was a dead end without the words',
      [{ ...HAIL, crossings: [crossing(22, 12)] }],
      { before: DEAD_NOW },
      'No dead end found. Tightest crossing: 12 words.',
    ],
  ])('says that none was found: %s', async (_, places, over, sentence) => {
    await show([tried(places, over)]);
    expectLine(document.body, sentence);
    expect(follows(linesIn(document.body, sentence)[0], theList())).toBe(true);
    expect(document.body).not.toHaveTextContent('with or without');
  });

  it.each([
    ['a card adds a black square', [FOG, HAIL], 1],
    ['no card adds one', [FOG, SNOW], 0],
  ])('says whose numbers the cards give when %s', async (_, places, count) => {
    await show([tried(places)]);
    expect(cards()).toHaveLength(2);
    expect(linesIn(document.body, 'The numbers on the cards are those the grid has with these words in.').length > 0).toBe(count > 0);
  });
});

describe('the button under the cards', () => {
  it.each([
    ['one word', 'Place', [HAIL], [HAIL_FROM_0]],
    ['several words', 'Place all', [HAIL, FOG], [HAIL_FROM_0, FOG_FROM_0]],
  ])('for %s is %s, and hands on the places counted from 0', async (_, name, places, handed) => {
    const onPlaceWords = vi.fn();
    await show([tried(places)], { onPlaceWords });
    const button = screen.getByRole('button', { name });
    expect(follows(theList(), button)).toBe(true);
    await userEvent.setup().click(button);
    expect(onPlaceWords.mock.calls).toEqual([[handed]]);
  });

  // HAIL blackens (6,5) and (8,9) and FOG (10,4); HAIL's first letter goes on (2,5).
  const lockedAt = (row, col) => {
    const grid = gridWith();
    grid[row][col].isThemeLocked = true;
    return grid;
  };
  const BOTH = [HAIL, { ...FOG, black_squares: [[11, 5]] }];
  const LOCKED = 'One of its squares has a theme lock';

  it.each([
    ['a square the first word would blacken', 6, 5],
    ['its mirror square, listed with it', 8, 9],
    ['a square another word would blacken', 10, 4],
  ])('is off, and says why, with a theme lock on %s', async (_, row, col) => {
    const onPlaceWords = vi.fn();
    await show([tried(BOTH)], { grid: lockedAt(row, col), onPlaceWords });
    expect(placeButton()).toBeDisabled();
    expect(placeButton()).toHaveAttribute('title', LOCKED);
    await userEvent.setup().click(placeButton());
    expect(onPlaceWords).not.toHaveBeenCalled();
  });

  it.each([
    ['a square no place touches', 0, 0],
    ['a square of a word’s own letters', 2, 5],
  ])('stays on with a theme lock on %s', async (_, row, col) => {
    await show([tried(BOTH)], { grid: lockedAt(row, col) });
    expect(placeButton()).toBeEnabled();
    expect(placeButton()).not.toHaveAttribute('title');
  });

  it('is off while the other buttons that write are', async () => {
    const onPlaceWords = vi.fn();
    await show([tried([HAIL])], { onPlaceWords, addDisabled: true });
    expect(placeButton()).toBeDisabled();
    await userEvent.setup().click(placeButton());
    expect(onPlaceWords).not.toHaveBeenCalled();
  });
});

describe('on another grid, other lists or another score than the places were tried with', () => {
  const OTHER = 'These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.';
  const VERDICT = 'No dead end found. Tightest crossing: 12 words.';
  const NUMBERS = 'The numbers on the cards are those the grid has with these words in.';
  const PARTS = [tried([{ ...HAIL, crossings: [crossing(22, 12)] }, FOG])];
  const HAIL_IN = [[2, 5, 'H'], [3, 5, 'A'], [4, 5, 'I'], [5, 5, 'L']];
  const FOG_IN = [[10, 1, 'F'], [10, 2, 'O'], [10, 3, 'G']];
  const BLACKS_IN = [[6, 5], [8, 9]];
  const inGrid = (card) => linesIn(card, 'in your grid').length > 0;

  it.each(CHANGES)('gives no verdict, button or drawing once %s changed, and says why', async (_, change) => {
    const onPreviewFill = vi.fn();
    const { rerender } = await show(PARTS, { onPreviewFill });
    expectLine(document.body, VERDICT);
    expectLine(document.body, NUMBERS);
    expect(screen.getByRole('button', { name: 'Place all' })).toBeEnabled();
    expectNoLine(document.body, OTHER);

    rerender(view(PARTS, { onPreviewFill, ...change }));
    expectNoLine(document.body, VERDICT);
    expectNoLine(document.body, NUMBERS);
    expect(placeButton()).toBeNull();
    expectLine(document.body, OTHER);
    expect(follows(linesIn(document.body, OTHER)[0], theList())).toBe(true);
    cards().forEach((card) => expect(inGrid(card)).toBe(false));
    onPreviewFill.mockClear();
    cards().forEach((card) => {
      fireEvent.mouseEnter(card);
      fireEvent.focus(card);
    });
    expect(onPreviewFill.mock.calls.filter(([letters]) => letters)).toEqual([]);
  });

  it.each(CHANGES)('says whose numbers the cards give while nothing is judged, and no more once %s changed', async (_, change) => {
    const parts = [tried([{ ...HAIL, edge_to_edge: 9 }], { dead_end: null, dead_end_any: null })];
    const { rerender } = await show(parts);
    expectLine(document.body, NUMBERS);
    rerender(view(parts, change));
    expectNoLine(document.body, NUMBERS);
  });

  it.each([
    ['both words and the black squares are in', [...HAIL_IN, ...FOG_IN], BLACKS_IN, [true, true]],
    ['one word is in', [...HAIL_IN], BLACKS_IN, [true, false]],
    ['a black square is missing', [...HAIL_IN, ...FOG_IN], [[6, 5]], [false, true]],
    ['a letter is missing', [...HAIL_IN.slice(1), ...FOG_IN], BLACKS_IN, [false, true]],
  ])('marks each card that is in the grid, when %s', async (_, letters, blacks, marked) => {
    await show(PARTS, { grid: gridWith(letters, blacks) });
    expect(cards().map(inGrid)).toEqual(marked);
    expect(placeButton()).toBeNull();
    expectNoLine(document.body, VERDICT);
    if (marked.every(Boolean)) expectNoLine(document.body, OTHER);
    else expectLine(document.body, OTHER);
  });
});

/** The last drawing asked for, order left aside: null for none. */
function drawnBy(spy) {
  const [letters, options] = spy.mock.calls.at(-1);
  return (
    letters && {
      letters: letters.map(({ row, col, letter }) => `${row},${col},${letter}`).sort(),
      blacked: (options?.blacked ?? []).map(String).sort(),
    }
  );
}
const drawing = (letters, blacked = []) => ({ letters: [...letters].sort(), blacked: [...blacked].sort() });
const OF_HAIL = drawing(HAIL_LETTERS, HAIL_BLACKS);
const OF_FOG = drawing(FOG_LETTERS);
const OF_BOTH = drawing([...HAIL_LETTERS, ...FOG_LETTERS], HAIL_BLACKS);

describe('the drawing of the places', () => {
  const shown = async (over = {}) => {
    const onPreviewFill = vi.fn();
    const onPlaceWords = vi.fn();
    const rendered = await show([tried([HAIL, FOG])], { onPreviewFill, onPlaceWords, ...over });
    return { ...rendered, onPreviewFill, onPlaceWords, user: userEvent.setup() };
  };
  const all = () => screen.getByRole('button', { name: 'Place all' });

  it('is a card’s own word and black squares while it is pointed at, and those of all from the button', async () => {
    const { user, onPreviewFill } = await shown();
    for (const [target, drawn] of [
      [() => cards()[0], OF_HAIL],
      [() => cards()[1], OF_FOG],
      [all, OF_BOTH],
    ]) {
      await user.hover(target());
      expect(drawnBy(onPreviewFill)).toEqual(drawn);
      await user.unhover(target());
      expect(drawnBy(onPreviewFill)).toBeNull();
    }
  });

  it('comes with the keyboard too: one Tab stop for each card, then the button', async () => {
    const { user, onPreviewFill } = await shown();
    for (let press = 0; press < 20 && document.activeElement !== cards()[0]; press += 1) await user.tab();
    expect(cards()[0]).toHaveFocus();
    expect(drawnBy(onPreviewFill)).toEqual(OF_HAIL);
    await user.tab();
    expect(cards()[1]).toHaveFocus();
    expect(drawnBy(onPreviewFill)).toEqual(OF_FOG);
    await user.tab();
    expect(all()).toHaveFocus();
    expect(drawnBy(onPreviewFill)).toEqual(OF_BOTH);
    await user.tab();
    expect(drawnBy(onPreviewFill)).toBeNull();
  });

  it('is cleared by a click on the button', async () => {
    const { user, onPreviewFill, onPlaceWords } = await shown();
    await user.click(all());
    expect(onPlaceWords).toHaveBeenCalledTimes(1);
    expect(drawnBy(onPreviewFill)).toBeNull();
  });

  it.each([
    ['the grid changes', (parts, props) => view(parts, { ...props, grid: OTHER_GRID })],
    ['a later try of no place takes the cards away', (parts, props) => view([...parts, TRIED_NONE], props)],
  ])('is cleared when %s with the pointer still on a card', async (_, after) => {
    const { user, rerender, onPreviewFill } = await shown();
    await user.hover(cards()[0]);
    expect(drawnBy(onPreviewFill)).toEqual(OF_HAIL);
    rerender(after([tried([HAIL, FOG])], { onPreviewFill }));
    expect(drawnBy(onPreviewFill)).toBeNull();
  });

  it('is cleared when the view goes', async () => {
    const { user, unmount, onPreviewFill } = await shown();
    await user.hover(cards()[0]);
    expect(drawnBy(onPreviewFill)).toEqual(OF_HAIL);
    unmount();
    expect(drawnBy(onPreviewFill)).toBeNull();
  });
});

describe('the places of a proposed theme entry', () => {
  const entry = (index, words, places) => ({
    index,
    text: words,
    normalized: words,
    length: words.length,
    status: 'orphan',
    ...(places === undefined ? {} : { places_in_grid: places }),
  });
  const REPORT = {
    type: 'tool',
    name: 'theme_report',
    summary: 'Checked 4 entries with your set',
    failed: false,
    result: {
      success: true,
      entries: [entry(0, 'Moon River'), entry(1, 'HAIL', 4), entry(2, 'FOG', 1), entry(3, 'SNOW', 0), entry(4, 'SLEET')],
      lengths: [],
    },
  };
  const row = (word) =>
    within(screen.getByRole('list', { name: 'Proposed entries' }))
      .getAllByRole('listitem')
      .find((item) => item.textContent.startsWith(word));
  const SAID = [
    ['HAIL', 'fits 4 places in the grid'],
    ['FOG', 'fits 1 place in the grid'],
    ['SNOW', 'fits no place in the grid'],
  ];

  it.each(SAID)('stands beside the status of %s: "%s"', async (word, said) => {
    await show([REPORT]);
    expect(row(word)).toHaveTextContent(said);
    expect(row(word)).toHaveTextContent('no partner');
    expect(within(row(word)).getByRole('button', { name: 'Add to set' })).toBeEnabled();
  });

  it('is left out for an entry the report gives no number', async () => {
    await show([REPORT]);
    expect(row('HAIL')).toHaveTextContent('fits 4 places in the grid');
    expect(row('SLEET')).not.toHaveTextContent('fits');
  });

  it.each(CHANGES)('is no longer said once %s changed', async (_, change) => {
    const { rerender } = await show([REPORT]);
    expect(row('HAIL')).toHaveTextContent('fits 4 places in the grid');
    rerender(view([REPORT], change));
    SAID.forEach(([word]) => expect(row(word)).not.toHaveTextContent('in the grid'));
    expect(row('HAIL')).toHaveTextContent('no partner');
  });
});

describe('an opened look-up line', () => {
  const COUNTED = 'Counted: words of 50 or more.';
  const opened = async (name, summary, result) => {
    await show([{ type: 'tool', name, summary, failed: false, result }]);
    return screen.getByText(summary).closest('details');
  };
  const found = (word, total, deadEnds, notJudged) => ({
    text: word,
    length: word.length,
    places: Array.from({ length: Math.min(total, 5) }, (_, at) => ({ row: at + 1, col: 1, direction: 'across' })),
    total,
    dead_ends: deadEnds,
    not_judged: notJudged,
  });
  const looked = (words) => ({ words, timed_out: false, refuted: false, dead_entry: null, counted: 'words of 50 or more' });

  it.each([
    [found('HAIL', 12, 2, 3), 'HAIL: 12 places, 2 dead ends, 3 not judged.'],
    [found('FOG', 1, 1, 0), 'FOG: 1 place, 1 dead end.'],
    [found('SLEET', 4, 0, 1), 'SLEET: 4 places, 1 not judged.'],
    [found('RAIN', 3, 0, 0), 'RAIN: 3 places.'],
    [found('SNOW', 0, 0, 0), 'SNOW: no place.'],
  ])('says for a theme word looked for how many places it has: %#', async (word, line) => {
    const run = await opened('theme_places', 'Looked for places: 1 theme word not on the grid', looked([word]));
    expectLine(run, line);
    expectLine(run, COUNTED);
  });

  it('has a line for each theme word looked for', async () => {
    const run = await opened(
      'theme_places',
      'Looked for places: 2 theme words not on the grid',
      looked([found('HAIL', 12, 2, 3), found('SNOW', 0, 0, 0)])
    );
    expectLine(run, 'HAIL: 12 places, 2 dead ends, 3 not judged.');
    expectLine(run, 'SNOW: no place.');
  });

  it.each([
    ['one place', [HAIL], 'Tried HAIL at 23 Down', ['HAIL at 23 Down']],
    ['two places', [HAIL, FOG], 'Tried 2 words: HAIL at 23 Down, FOG at 4 Across', ['HAIL at 23 Down', 'FOG at 4 Across']],
  ])('names each place of a try of %s, then what was counted', async (_, places, summary, lines) => {
    const run = await opened('try_places', summary, tried(places).result);
    lines.forEach((line) => expectLine(run, line));
    expectLine(run, COUNTED);
  });

  it('says of an empty try that no place was tried', async () => {
    const run = await opened('try_places', 'Tried no place', { places: [] });
    expectLine(run, 'No place was tried.');
    expect(run).not.toHaveTextContent('Counted');
  });
});
