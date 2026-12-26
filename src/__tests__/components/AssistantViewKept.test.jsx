// The cards of a conversation that came back, `Save as text` and the sentence for one that cannot be kept
// (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md).
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { api } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { readBlob } from '../importExportHelpers';
import {
  CAME_BACK_NOTE,
  EXAMPLE_TEXT,
  EXAMPLE_TURNS,
  TOO_LONG,
  TRY_NOT_SHOWN,
  captureFiles,
} from '../assistantKeptHelpers';

afterEach(() => vi.restoreAllMocks());

const noop = () => {};
const grid = (...lines) => fromCliStrings(lines.map((line) => [...line]));
const ROWS = ['..#', '...', '#..'];
const NOW = { wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null };
const text = (words) => ({ type: 'text', text: words });
const chat = (over) => ({
  turns: [],
  running: false,
  cost: null,
  notKept: false,
  draft: '',
  setDraft: noop,
  send: noop,
  sendCommand: noop,
  stop: noop,
  startOver: noop,
  ...NOW,
  ...over,
});
/** A turn sent with what is in force now, so that only its having come back can put a card out of date. */
const turnOf = (parts, { rows = ROWS, ...over } = {}) => ({
  message: 'Go',
  setLength: 0,
  parts,
  failure: null,
  rows,
  ...NOW,
  verdictsEpoch: 0,
  ...over,
});
const cameBack = (turn) => ({ ...turn, restored: true });

const viewOf = ({ turns, on = grid(...ROWS), state, themeSet = { entries: [] }, ...props }) => (
  <AssistantView
    grid={on}
    themeSet={themeSet}
    onAdd={noop}
    addDisabled={false}
    {...props}
    chat={chat({ turns, ...state })}
  />
);
const input = () => screen.findByRole('textbox', { name: 'Message' });
const show = async (options) => {
  server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })));
  const view = render(viewOf(options));
  await input();
  return view;
};
/** What the grid was told to draw, leaving out "nothing". */
const drawings = (onPreviewFill) => onPreviewFill.mock.calls.filter(([letters]) => letters);

// ---------- the fills found ----------

const word = (row, col, direction, letters, number = 1) => ({ number, row, col, direction, word: letters, score: 60 });
const ONE = { words: [word(1, 1, 'across', 'AB'), word(1, 1, 'down', 'AC')] };
const TWO = { words: [word(1, 1, 'across', 'DE'), word(1, 1, 'down', 'DF')] };
const search = (fills, over = {}) => ({
  type: 'tool',
  name: 'search_area',
  summary: 'Searched it',
  failed: false,
  result: { success: true, fills, counted: 'words of any score', ...over },
});
const OUT_OF_DATE = /^These fills were found with another grid/;
const AFTER_EACH = /^After each of these:/;
const apply = (at) => screen.getByRole('button', { name: `Apply fill ${at}` });
const fillCard = (at) => screen.getByRole('listitem', { name: `Fill ${at}` });

describe('the fills of a turn that came back', () => {
  const TURN = turnOf([search([ONE, TWO])]);

  it('cannot be applied, draw nothing on the grid, and say why', async () => {
    const onPreviewFill = vi.fn();
    const onWriteFill = vi.fn();
    const usual = await show({ turns: [TURN], onPreviewFill, onWriteFill });
    expect(apply(1)).toBeEnabled();
    fireEvent.mouseEnter(fillCard(1));
    expect(drawings(onPreviewFill)).toHaveLength(1);
    expect(screen.queryByText(CAME_BACK_NOTE)).toBeNull();
    usual.unmount();
    onPreviewFill.mockClear();

    await show({ turns: [cameBack(TURN)], onPreviewFill, onWriteFill });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(AFTER_EACH)).toBeNull();
    expect(apply(1)).toBeDisabled();
    expect(apply(2)).toBeDisabled();
    fireEvent.mouseEnter(fillCard(1));
    fireEvent.focus(fillCard(2));
    await userEvent.setup().click(apply(1));
    expect(drawings(onPreviewFill)).toEqual([]);
    expect(onWriteFill).not.toHaveBeenCalled();
  });

  it.each([
    ['the grid', { on: grid('..#', '.X.', '#..') }],
    ['the word lists', { state: { wordlists: ['comprehensive', 'mine'] } }],
    ['the minimum score', { state: { minScore: 50 } }],
  ])('say the same in place of the usual note when %s has changed too', async (_, change) => {
    await show({ turns: [cameBack(TURN)], ...change });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(OUT_OF_DATE)).toBeNull();
    expect(apply(1)).toBeDisabled();
  });

  it('keep the note on a rejected word, which comes first', async () => {
    vi.spyOn(api, 'getVerdicts').mockResolvedValue({ verdicts: [{ word: 'AB', score: 0 }] });
    await show({ turns: [cameBack(TURN)] });
    expect(await screen.findByText('AB is rejected. Ask again for fills without it.')).toBeInTheDocument();
    expect(screen.queryByText(CAME_BACK_NOTE)).toBeNull();
    expect(apply(2)).toBeDisabled();
  });

  it('keep the note on a fill already in the grid, which comes first', async () => {
    await show({ turns: [cameBack(TURN)], on: grid('AB#', 'C..', '#..') });
    expect(screen.getByText('Fill 1 is in your grid. Undo it to apply another.')).toBeInTheDocument();
    expect(within(fillCard(1)).getByText('in your grid')).toBeInTheDocument();
    expect(screen.queryByText(CAME_BACK_NOTE)).toBeNull();
    expect(apply(2)).toBeDisabled();
  });
});

// ---------- the ways out ----------

const fillWith = (...words) => ({ words });
const part = (found = []) => ({ found, tried: found.length, timed_out: false });
const WAY_ROWS = ['AT#', '...', '#..'];
const WAYS = {
  take_back: part([{ entry: { pattern: 'AT' }, cleared: [[1, 2]], fill: fillWith(word(2, 1, 'across', 'ON')) }]),
  black_squares: part([{ squares: [[2, 2]], fill: fillWith(word(3, 2, 'across', 'UP')) }]),
  minimum: part([{ min_score: 0, fill: fillWith(word(2, 1, 'across', 'IN')) }]),
  take_back_theme: part([{ entry: { pattern: 'TIE' }, cleared: [[1, 1]], fill: fillWith(word(2, 1, 'across', 'IF')) }]),
};
const WAY_NAMES = ['Take back AT', 'A black square at row 2, column 2', 'It fills at 0', 'Take back TIE'];
const WAY_BUTTONS = ['Take back AT', 'Add a black square at row 2, column 2'];
const ways = () => turnOf([search([], { ways_out: WAYS })], { rows: WAY_ROWS });
const way = (name) => screen.getByRole('listitem', { name });
const EACH_LEAVES = 'Each of these leaves a fill for the area. Point at one to see it.';

describe('the ways out of a turn that came back', () => {
  const on = grid(...WAY_ROWS);
  const point = () =>
    WAY_NAMES.forEach((name) => {
      fireEvent.mouseEnter(way(name));
      fireEvent.focus(way(name));
    });

  it('cannot be applied, draw nothing on the grid, and say why', async () => {
    const onPreviewFill = vi.fn();
    const usual = await show({ turns: [ways()], on, onPreviewFill });
    expect(screen.getByText(EACH_LEAVES)).toBeInTheDocument();
    WAY_BUTTONS.forEach((name) => expect(screen.getByRole('button', { name })).toBeEnabled());
    point();
    expect(drawings(onPreviewFill)).toHaveLength(2 * WAY_NAMES.length);
    usual.unmount();
    onPreviewFill.mockClear();

    await show({ turns: [cameBack(ways())], on, onPreviewFill });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(EACH_LEAVES)).toBeNull();
    WAY_BUTTONS.forEach((name) => expect(screen.getByRole('button', { name })).toBeDisabled());
    point();
    expect(drawings(onPreviewFill)).toEqual([]);
  });

  it('say the same in place of the usual note when the grid has changed too', async () => {
    await show({ turns: [cameBack(ways())], on: grid('AT#', '.X.', '#..') });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(/^These were found with another grid/)).toBeNull();
  });
});

// ---------- the places tried ----------

const gridWith = (letters = [], blacks = []) => {
  const rows = Array.from({ length: 15 }, () => Array(15).fill('.'));
  letters.forEach(([row, col, letter]) => (rows[row][col] = letter));
  blacks.forEach(([row, col]) => (rows[row][col] = '#'));
  return fromCliStrings(rows);
};
const BIG_ROWS = Array(15).fill('.'.repeat(15));
const placeAt = (words, number, row, col, direction, blacks = []) => ({
  word: words,
  number,
  row,
  col,
  direction,
  length: words.length,
  black_squares: blacks,
  edge_to_edge: 0,
  crossings: [],
});
const HAIL = placeAt('HAIL', 23, 3, 6, 'down', [[7, 6], [9, 10]]);
const FOG = placeAt('FOG', 4, 11, 2, 'across');
const HAIL_CELLS = [[2, 5, 'H'], [3, 5, 'A'], [4, 5, 'I'], [5, 5, 'L']];
const HAIL_BLACKS = [[6, 5], [8, 9]];
const FOG_CELLS = [[10, 1, 'F'], [10, 2, 'O'], [10, 3, 'G']];
const TRIED = {
  type: 'tool',
  name: 'try_places',
  summary: 'Tried HAIL and FOG',
  failed: false,
  result: {
    success: true,
    places: [HAIL, FOG],
    dead_end: false,
    dead_end_any: false,
    dead_entry: null,
    before: { dead_end: false, dead_end_any: false, dead_entry: null },
    counted: 'words of any score',
  },
};
const tried = () => turnOf([TRIED], { rows: BIG_ROWS });
const places = () => within(screen.getByRole('list', { name: 'Places tried' })).getAllByRole('listitem');
const NUMBERS = 'The numbers on the cards are those the grid has with these words in.';
const OTHER_PLACES_NOTE = /^These places were tried on another grid/;

describe('the places tried of a turn that came back', () => {
  it('have no verdict, no button and no drawing, and the note says to ask again to use one', async () => {
    const onPreviewFill = vi.fn();
    const usual = await show({ turns: [tried()], on: gridWith(), onPreviewFill });
    expect(screen.getByText('No dead end found.')).toBeInTheDocument();
    expect(screen.getByText(NUMBERS)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place all' })).toBeEnabled();
    fireEvent.mouseEnter(places()[0]);
    expect(drawings(onPreviewFill)).toHaveLength(1);
    usual.unmount();
    onPreviewFill.mockClear();

    await show({ turns: [cameBack(tried())], on: gridWith(), onPreviewFill });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    expect(screen.queryByText(OTHER_PLACES_NOTE)).toBeNull();
    expect(screen.queryByText('No dead end found.')).toBeNull();
    expect(screen.queryByText(NUMBERS)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Place/ })).toBeNull();
    expect(places()).toHaveLength(2);
    places().forEach((card) => {
      fireEvent.mouseEnter(card);
      fireEvent.focus(card);
    });
    expect(drawings(onPreviewFill)).toEqual([]);
  });

  it('mark the one that is in the grid, under the same note', async () => {
    await show({ turns: [cameBack(tried())], on: gridWith(FOG_CELLS) });
    expect(within(places()[1]).getByText('in your grid')).toBeInTheDocument();
    expect(within(places()[0]).queryByText('in your grid')).toBeNull();
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
  });

  it('have no note once all of them are in the grid', async () => {
    const on = gridWith([...HAIL_CELLS, ...FOG_CELLS], HAIL_BLACKS);
    const usual = await show({ turns: [cameBack(tried())], on: gridWith() });
    expect(screen.getByText(CAME_BACK_NOTE)).toBeInTheDocument();
    usual.unmount();

    await show({ turns: [cameBack(tried())], on });
    expect(screen.getAllByText('in your grid')).toHaveLength(2);
    expect(screen.queryByText(CAME_BACK_NOTE)).toBeNull();
    expect(screen.queryByText(OTHER_PLACES_NOTE)).toBeNull();
  });
});

// ---------- the tried squares ----------

const PAIR = [{ row: 1, col: 2 }, { row: 3, col: 2 }];
const SIDES = [{ row: 1, col: 3 }, { row: 3, col: 1 }];
const looked = (result) => ({
  type: 'tool',
  name: 'grid_report',
  summary: 'Tried 2 black squares',
  failed: false,
  result: {
    success: true,
    rows: ['.#.', '...', '.#.'],
    counts: { words: 0, black_squares: 2, three_letter_words: 0 },
    added: PAIR,
    removed: [],
    refused: [],
    dead_entry: null,
    ...result,
  },
});
const squares = (result, rows = ['...', '...', '...']) => turnOf([looked(result)], { rows });
const MOVE = [{ added: SIDES, removed: PAIR, rows: ['..#', '...', '#..'] }, ['.#.', '...', '.#.']];
const block = () => document.querySelector('.assistant-squares');

describe('the tried squares of a turn that came back', () => {
  it('keep their button, and say that what the check found is not shown', async () => {
    const onChangeSquares = vi.fn();
    const onPreviewFill = vi.fn();
    const on = grid('...', '...', '...');
    const usual = await show({ turns: [squares()], on });
    expect(screen.getByText('With these changes: No dead end found.')).toBeInTheDocument();
    usual.unmount();

    await show({ turns: [cameBack(squares())], on, onChangeSquares, onPreviewFill });
    expect(screen.getByText(TRY_NOT_SHOWN)).toBeInTheDocument();
    expect(screen.queryByText(/^With these changes:/)).toBeNull();
    expect(screen.queryByText(/the click would not give the grid that was tried/)).toBeNull();
    const user = userEvent.setup();
    await user.hover(block());
    expect(drawings(onPreviewFill)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Add these squares' }));
    expect(onChangeSquares.mock.calls).toEqual([[[], [[0, 1], [2, 1]]]]);
  });

  it('keep the button of a move too', async () => {
    const onChangeSquares = vi.fn();
    const [result, rows] = MOVE;
    await show({ turns: [cameBack(squares(result, rows))], on: grid(...rows), onChangeSquares });
    expect(screen.getByText(TRY_NOT_SHOWN)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Make these changes' }));
    expect(onChangeSquares.mock.calls).toEqual([[[[0, 1], [2, 1]], [[0, 2], [2, 0]]]]);
  });

  it('say that they are in the grid once they are, as usual', async () => {
    const usual = await show({ turns: [cameBack(squares())], on: grid('...', '...', '...') });
    expect(screen.getByText(TRY_NOT_SHOWN)).toBeInTheDocument();
    usual.unmount();

    await show({ turns: [cameBack(squares())], on: grid('.#.', '...', '.#.') });
    expect(screen.getByText('in your grid')).toBeInTheDocument();
    expect(screen.queryByText(TRY_NOT_SHOWN)).toBeNull();
  });
});

// ---------- the proposed entries ----------

const entry = (index, words, over = {}) => ({ index, text: words, length: words.length, status: 'orphan', ...over });
// Asked with a set of two: what follows them is proposed.
const REPORT = {
  type: 'tool',
  name: 'theme_report',
  summary: 'Checked 4 entries with your set',
  failed: false,
  result: {
    success: true,
    entries: [
      entry(0, 'Moon River'),
      entry(1, 'Blue Moon'),
      entry(2, 'Moon Rocks', { places_in_grid: 3 }),
      entry(3, 'Star Trekker', { places_in_grid: 0 }),
    ],
    lengths: [],
  },
};
const ASKED = ['Moon River', 'Blue Moon'];
const proposing = () => turnOf([REPORT], { setLength: 2 });
const setOf = (...texts) => ({ entries: texts.map((words) => ({ text: words })) });
const rowOf = (words, list = screen.getByRole('list', { name: 'Proposed entries' })) =>
  within(list).getByText(words).closest('li');
const addButton = (row) => within(row).queryByRole('button', { name: 'Add to set' });

describe('the proposed entries of a turn that came back', () => {
  it('do not say how many places the grid has for one', async () => {
    const usual = await show({ turns: [proposing()], themeSet: setOf(...ASKED) });
    expect(rowOf('Moon Rocks')).toHaveTextContent('fits 3 places in the grid');
    usual.unmount();

    await show({ turns: [cameBack(proposing())], themeSet: setOf(...ASKED) });
    expect(rowOf('Moon Rocks')).toHaveTextContent('no partner');
    expect(rowOf('Moon Rocks')).not.toHaveTextContent('in the grid');
    expect(rowOf('Star Trekker')).not.toHaveTextContent('in the grid');
  });

  it('keep Add to set while the set they were asked with is there, the others too once one is added', async () => {
    const onAdd = vi.fn();
    const options = { turns: [cameBack(proposing())], onAdd };
    const { rerender } = await show({ ...options, themeSet: setOf(...ASKED) });
    expect(addButton(rowOf('Moon Rocks'))).toBeEnabled();
    expect(addButton(rowOf('Star Trekker'))).toBeEnabled();

    rerender(viewOf({ ...options, themeSet: setOf('Moon Rocks', 'Blue Moon', 'Something else', 'Moon River') }));
    expect(within(rowOf('Moon Rocks')).getByText('in your set')).toBeInTheDocument();
    await userEvent.setup().click(addButton(rowOf('Star Trekker')));
    expect(onAdd.mock.calls).toEqual([['Star Trekker']]);
  });

  it.each([
    ['one of them is taken out', ['Moon River']],
    ['one is taken out after one was added', ['Moon River', 'Moon Rocks']],
    ['one is replaced by another', ['Moon River', 'Something else']],
  ])('stay without the button once %s', async (_, left) => {
    const options = { turns: [cameBack(proposing())] };
    const { rerender } = await show({ ...options, themeSet: setOf(...ASKED) });
    expect(addButton(rowOf('Star Trekker'))).toBeEnabled();

    rerender(viewOf({ ...options, themeSet: setOf(...left) }));
    expect(rowOf('Star Trekker')).toHaveTextContent('no partner');
    expect(addButton(rowOf('Star Trekker'))).toBeNull();
  });
});

describe('a turn sent after the conversation came back', () => {
  it('is an ordinary one', async () => {
    const parts = () => [REPORT, looked(), search([ONE])];
    const rows = ['...', '...', '...'];
    const both = () => [cameBack(turnOf(parts(), { rows, setLength: 2 })), turnOf(parts(), { rows, setLength: 2 })];
    const onPreviewFill = vi.fn();
    const options = { turns: both(), on: grid(...rows), onPreviewFill };
    const { rerender } = await show({ ...options, themeSet: setOf(...ASKED) });
    const [, after] = document.querySelectorAll('.assistant-turn');
    const inTurn = () => within(after);

    expect(screen.getAllByText(CAME_BACK_NOTE)).toHaveLength(1);
    expect(inTurn().queryByText(CAME_BACK_NOTE)).toBeNull();
    expect(inTurn().getByText(AFTER_EACH)).toBeInTheDocument();
    expect(inTurn().getByRole('button', { name: 'Apply fill 1' })).toBeEnabled();
    expect(inTurn().getByText('With these changes: No dead end found.')).toBeInTheDocument();
    const list = inTurn().getByRole('list', { name: 'Proposed entries' });
    expect(rowOf('Moon Rocks', list)).toHaveTextContent('fits 3 places in the grid');
    fireEvent.mouseEnter(inTurn().getByRole('listitem', { name: 'Fill 1' }));
    expect(drawings(onPreviewFill)).toHaveLength(1);

    rerender(viewOf({ ...options, themeSet: setOf('Moon River') }));
    const [before, later] = document.querySelectorAll('.assistant-turn');
    const listIn = (turn) => within(turn).getByRole('list', { name: 'Proposed entries' });
    expect(addButton(rowOf('Star Trekker', listIn(later)))).toBeEnabled();
    expect(addButton(rowOf('Star Trekker', listIn(before)))).toBeNull();
  });
});

// ---------- Save as text, and the sentence ----------

const saveAsText = () => screen.queryByRole('button', { name: 'Save as text' });
const HELLO = turnOf([text('Hello.')], { message: 'Hi' });

describe('Save as text', () => {
  it('is there once the conversation has a turn', async () => {
    const { rerender } = await show({ turns: [] });
    expect(saveAsText()).toBeNull();
    rerender(viewOf({ turns: [HELLO] }));
    expect(saveAsText()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'New conversation' })).toBeInTheDocument();
  });

  it('is off while an answer is being written', async () => {
    const { rerender } = await show({ turns: [HELLO], state: { running: true } });
    expect(saveAsText()).toBeDisabled();
    rerender(viewOf({ turns: [HELLO], state: { running: false } }));
    expect(saveAsText()).toBeEnabled();
  });

  it('downloads assistant-conversation.txt with the conversation, and leaves it on screen', async () => {
    const startOver = vi.fn();
    const [first, second] = EXAMPLE_TURNS;
    await show({ turns: [cameBack(first), second], state: { cost: 0.21, startOver } });
    const { files, restore } = captureFiles();
    try {
      await userEvent.setup().click(screen.getByRole('button', { name: 'Save as text' }));
      await waitFor(() => expect(files).toHaveLength(1));
      expect(files[0].name).toBe('assistant-conversation.txt');
      expect(await readBlob(files[0].blob)).toBe(EXAMPLE_TEXT);
    } finally {
      restore();
    }
    expect(startOver).not.toHaveBeenCalled();
    expect(screen.getByText('why not row 3?')).toBeInTheDocument();
  });
});

// ---------- Save as text where the chat is not shown ----------

// The download needs no backend, so a conversation the panel cannot show can still be saved.
const statusOf = (missing) => () => HttpResponse.json({ available: missing.length === 0, missing, commands: [] });
const UNREACHABLE = /backend could not be reached/;
const NO_PYTHON = /needs Python 3\.10 or later/;
const NO_PACKAGE = /package is not installed/;
const NO_KEY = /no Anthropic API key/;
const NOT_SHOWN = [
  ['the backend cannot be reached', () => HttpResponse.error(), [UNREACHABLE]],
  ['the status call is refused', () => new HttpResponse(null, { status: 500 }), [UNREACHABLE]],
  ['Python is missing', statusOf(['python']), [NO_PYTHON]],
  ['the package is missing', statusOf(['package']), [NO_PACKAGE]],
  ['the key is missing', statusOf(['credentials']), [NO_KEY]],
  ['two things are missing', statusOf(['package', 'credentials']), [NO_PACKAGE, NO_KEY]],
];
/** The panel once it says why there is no chat; `said` is the lines that say it. */
const showWithout = async (answer, lines, options) => {
  server.use(http.get('*/api/assistant/status', answer));
  const view = render(viewOf(options));
  const said = [];
  for (const line of lines) said.push(await screen.findByText(line));
  return { ...view, said };
};

describe.each(NOT_SHOWN)('Save as text when %s', (_, answer, lines) => {
  it('is below what is wrong and downloads the conversation, which stays hidden', async () => {
    const startOver = vi.fn();
    const [first, second] = EXAMPLE_TURNS;
    const { said } = await showWithout(answer, lines, {
      turns: [cameBack(first), second],
      state: { cost: 0.21, startOver },
    });
    expect(saveAsText()).toBeEnabled();
    said.forEach((line) =>
      expect(line.compareDocumentPosition(saveAsText()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    );
    expect(screen.queryByRole('log', { name: 'Conversation' })).toBeNull();
    expect(screen.queryByText('why not row 3?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New conversation' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();

    const { files, restore } = captureFiles();
    try {
      await userEvent.setup().click(saveAsText());
      await waitFor(() => expect(files).toHaveLength(1));
      expect(files[0].name).toBe('assistant-conversation.txt');
      expect(await readBlob(files[0].blob)).toBe(EXAMPLE_TEXT);
    } finally {
      restore();
    }
    expect(startOver).not.toHaveBeenCalled();
  });

  it('is off while an answer runs', async () => {
    const { rerender } = await showWithout(answer, lines, { turns: [HELLO], state: { running: true } });
    expect(saveAsText()).toBeDisabled();
    rerender(viewOf({ turns: [HELLO], state: { running: false } }));
    expect(saveAsText()).toBeEnabled();
  });

  it('is not there with no turn', async () => {
    const { rerender } = await showWithout(answer, lines, { turns: [HELLO] });
    expect(saveAsText()).toBeInTheDocument();
    rerender(viewOf({ turns: [] }));
    expect(saveAsText()).toBeNull();
    lines.forEach((line) => expect(screen.getByText(line)).toBeInTheDocument());
  });
});

describe('Retry beside Save as text', () => {
  it('reads the status again, and the chat comes back with one Save as text', async () => {
    let calls = 0;
    await showWithout(
      () => {
        calls += 1;
        return calls === 1 ? HttpResponse.error() : statusOf([])();
      },
      [UNREACHABLE],
      { turns: [cameBack(HELLO)] }
    );
    expect(saveAsText()).toBeEnabled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await input()).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Save as text' })).toHaveLength(1);
    expect(screen.getByText('Hello.')).toBeInTheDocument();
  });
});

describe('a conversation that cannot be kept', () => {
  it('is said to be too long to be kept while notKept is true, and stays on screen', async () => {
    const { rerender } = await show({ turns: [HELLO] });
    expect(screen.queryByText(TOO_LONG)).toBeNull();
    rerender(viewOf({ turns: [HELLO], state: { notKept: true } }));
    expect(screen.getByText(TOO_LONG)).toBeInTheDocument();
    expect(screen.getByText('Hello.')).toBeInTheDocument();
    rerender(viewOf({ turns: [HELLO], state: { notKept: false } }));
    expect(screen.queryByText(TOO_LONG)).toBeNull();
  });
});

describe('what was opened or said in one conversation', () => {
  const thought = (words) => turnOf([{ type: 'thinking', text: words }, text(`About ${words}.`)]);
  const considered = () => screen.getByText('What it considered').closest('details');
  const inConversation = (conversationKey, turns, state) => ({ turns, state: { conversationKey, ...state } });

  it('has What it considered closed at the same place of another one, and open while the same one goes on', async () => {
    const mine = thought('mine');
    const { rerender } = await show(inConversation(1, [mine]));
    await userEvent.setup().click(screen.getByText('What it considered'));
    expect(considered().open).toBe(true);

    rerender(viewOf(inConversation(1, [mine, turnOf([], { message: 'More' })], { running: true })));
    expect(considered().open).toBe(true);
    rerender(viewOf(inConversation(1, [mine, turnOf([text('Yes.')], { message: 'More' })])));
    expect(considered().open).toBe(true);

    rerender(viewOf(inConversation(2, [cameBack(thought('theirs'))])));
    expect(screen.getByText('About theirs.')).toBeInTheDocument();
    expect(considered().open).toBe(false);
  });

  it('has a never that failed said no more in the next one', async () => {
    vi.spyOn(api, 'setVerdict').mockRejectedValue(new Error('disk full'));
    const fills = () => turnOf([search([ONE])]);
    const failure = 'AB was not rejected: disk full';
    const { rerender } = await show(inConversation(1, [fills()]));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Never offer AB again' }));
    });
    expect(await screen.findByText(failure)).toBeInTheDocument();

    rerender(viewOf(inConversation(1, [fills(), turnOf([text('Yes.')])])));
    expect(screen.getByText(failure)).toBeInTheDocument();

    rerender(viewOf(inConversation(2, [cameBack(fills())])));
    expect(screen.getByRole('list', { name: 'Fills found' })).toBeInTheDocument();
    expect(screen.queryByText(failure)).toBeNull();
  });
});
