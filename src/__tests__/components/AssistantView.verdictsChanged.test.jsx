/**
 * What the check counted for the assistant's cards is out of date once a verdict changed since the turn was sent;
 * a fill goes by its own words (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md, section C, point 40).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';
import { answerOf, mockVerdictApi } from '../verdictsApi';

// The number a turn was sent with, and the one after a change: neither is 0.
const SENT = 3;
const CHANGED = 4;

const ROWS = Array(15).fill('.'.repeat(15));
const BLANK = fromCliStrings(ROWS.map((row) => [...row]));
const AS_SENT = { wordlists: ['comprehensive'], minScore: 50, anyScoreUpTo: null };
const SET = { themeSet: { entries: [{ text: 'Moon River' }] }, onAdd: () => {}, addDisabled: false };

let verdicts;

beforeEach(() => {
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
  verdicts = mockVerdictApi();
});
afterEach(() => verdicts.restore());

const chat = (turn) => ({
  turns: [turn],
  running: false,
  draft: '',
  setDraft: vi.fn(),
  send: vi.fn(),
  sendCommand: vi.fn(),
  stop: vi.fn(),
  startOver: vi.fn(),
  ...AS_SENT,
});

/**
 * One turn of `parts`, sent with the number `sentWith` (`null`: the turn has no such field), shown at `now`.
 * The returned `changeTo` renders the same view with another number and nothing else changed.
 */
async function show(parts, { sentWith = SENT, now = SENT, grid = BLANK, ...props } = {}) {
  const turn = {
    message: 'Where?',
    setLength: 1,
    failure: null,
    rows: ROWS,
    ...AS_SENT,
    ...(sentWith === null ? {} : { verdictsEpoch: sentWith }),
    parts,
  };
  const held = chat(turn);
  const view = (verdictsEpoch) => <AssistantView {...SET} {...props} grid={grid} chat={held} verdictsEpoch={verdictsEpoch} />;
  const { rerender } = render(view(now));
  await screen.findByRole('textbox', { name: 'Message' });
  await act(async () => {});
  return {
    changeTo: async (number) => {
      rerender(view(number));
      await act(async () => {});
    },
  };
}

const tool = (name, summary, result) => ({ type: 'tool', name, summary, failed: false, result });
const noLetters = (spy) => expect(spy.mock.calls.filter(([letters]) => letters)).toEqual([]);

describe('the cards of the places tried, once a verdict changed', () => {
  const place = (word, number, row, col, direction, over = {}) => ({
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
  const crossing = { number: 22, row: 1, col: 1, direction: 'across', length: 5, count: 12, count_any: 12, finished: false };
  const PARTS = [
    tool('try_places', 'Tried 2 places', {
      success: true,
      places: [
        place('HAIL', 23, 3, 6, 'down', { black_squares: [[7, 6], [9, 10]], crossings: [crossing] }),
        place('FOG', 4, 11, 2, 'across'),
      ],
      dead_end: false,
      dead_end_any: false,
      dead_entry: null,
      before: { dead_end: false, dead_end_any: false, dead_entry: null },
      counted: 'words of 50 or more',
    }),
  ];
  const VERDICT = 'No dead end found. Tightest crossing: 12 words.';
  const NUMBERS = 'The numbers on the cards are those the grid has with these words in.';
  const OUT_OF_DATE =
    'These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.';
  const placeButton = () => screen.queryByRole('button', { name: /^Place( all)?$/ });
  const cards = () => within(screen.getByRole('list', { name: 'Places tried' })).getAllByRole('listitem');

  const expectUpToDate = () => {
    expect(screen.getByText(VERDICT)).toBeInTheDocument();
    expect(screen.getByText(NUMBERS)).toBeInTheDocument();
    expect(placeButton()).toBeEnabled();
    expect(screen.queryByText(/^These places were tried/)).toBeNull();
  };
  const expectOutOfDate = () => {
    expect(screen.getByText(OUT_OF_DATE)).toBeInTheDocument();
    expect(screen.queryByText(VERDICT)).toBeNull();
    expect(screen.queryByText(NUMBERS)).toBeNull();
    expect(placeButton()).toBeNull();
  };

  it('have no verdict, line on the numbers or button, and say why', async () => {
    const { changeTo } = await show(PARTS);
    expectUpToDate();

    await changeTo(CHANGED);

    expectOutOfDate();
  });

  it('count a turn that has no number as sent before any change', async () => {
    const { changeTo } = await show(PARTS, { sentWith: null, now: 0 });
    expectUpToDate();

    await changeTo(1);

    expectOutOfDate();
  });

  it('draw nothing when pointed at or focused', async () => {
    const onPreviewFill = vi.fn();
    const { changeTo } = await show(PARTS, { onPreviewFill });
    expect(cards()).toHaveLength(2);
    fireEvent.mouseEnter(cards()[0]);
    expect(onPreviewFill).toHaveBeenLastCalledWith(expect.any(Array), expect.anything());
    fireEvent.mouseLeave(cards()[0]);

    await changeTo(CHANGED);
    onPreviewFill.mockClear();
    cards().forEach((card) => {
      fireEvent.mouseEnter(card);
      fireEvent.focus(card);
    });

    noLetters(onPreviewFill);
  });

  it('end the drawing that is on when the number changes', async () => {
    const onPreviewFill = vi.fn();
    const { changeTo } = await show(PARTS, { onPreviewFill });
    await userEvent.setup().hover(cards()[0]);
    expect(onPreviewFill).toHaveBeenLastCalledWith(expect.any(Array), expect.anything());

    await changeTo(CHANGED);

    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });
});

describe('the cards of the ways out, once a verdict changed', () => {
  const fill = (word) => ({ words: [{ number: 1, row: 1, col: 1, direction: 'across', word, score: 60 }] });
  const found = (...ways) => ({ found: ways, tried: ways.length, timed_out: false });
  const PARTS = [
    tool('search_area', 'Searched it: no fill exists', {
      success: true,
      fills: [],
      counted: 'words of 50 or more',
      ways_out: {
        take_back: found({ entry: { pattern: 'CAT' }, cleared: [[5, 2], [5, 3]], fill: fill('CUB') }),
        black_squares: found({ squares: [[1, 12], [15, 4]], fill: fill('DOG') }),
        minimum: found({ min_score: 45, fill: fill('PEA') }),
        take_back_theme: null,
      },
    }),
  ];
  const UP_TO_DATE = 'Each of these leaves a fill for the area. Point at one to see it.';
  const OUT_OF_DATE =
    'These were found with another grid, other word lists, other verdicts or another minimum score than now. Ask again to use one.';
  const list = () => screen.getByRole('list', { name: 'Ways out' });
  const cards = () => within(list()).getAllByRole('listitem');
  const pressable = () => within(list()).queryAllByRole('button').filter((button) => !button.disabled);

  it('have no button to press, and say why', async () => {
    const { changeTo } = await show(PARTS);
    expect(screen.getByText(UP_TO_DATE)).toBeInTheDocument();
    expect(pressable()).toHaveLength(2);

    await changeTo(CHANGED);

    expect(screen.getByText(OUT_OF_DATE)).toBeInTheDocument();
    expect(screen.queryByText(UP_TO_DATE)).toBeNull();
    expect(pressable()).toHaveLength(0);
  });

  it('draw nothing when pointed at or focused', async () => {
    const onPreviewFill = vi.fn();
    const { changeTo } = await show(PARTS, { onPreviewFill });
    expect(cards()).toHaveLength(3);
    fireEvent.mouseEnter(cards()[0]);
    expect(onPreviewFill).toHaveBeenLastCalledWith(expect.any(Array), expect.anything());
    fireEvent.mouseLeave(cards()[0]);

    await changeTo(CHANGED);
    onPreviewFill.mockClear();
    cards().forEach((card) => {
      fireEvent.mouseEnter(card);
      fireEvent.focus(card);
    });

    noLetters(onPreviewFill);
  });

  it('end the drawing that is on when the number changes', async () => {
    const onPreviewFill = vi.fn();
    const { changeTo } = await show(PARTS, { onPreviewFill });
    await userEvent.setup().hover(cards()[0]);
    expect(onPreviewFill).toHaveBeenLastCalledWith(expect.any(Array), expect.anything());

    await changeTo(CHANGED);

    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });
});

describe('the squares tried, once a verdict changed', () => {
  const grid = fromCliStrings([[...'...'], [...'...'], [...'...']]);
  const PARTS = [
    tool('grid_report', 'Tried 2 black squares', {
      success: true,
      rows: ['.#.', '...', '.#.'],
      counts: { words: 0, black_squares: 0, three_letter_words: 0 },
      added: [{ row: 1, col: 2 }, { row: 3, col: 2 }],
      removed: [],
      refused: [],
      dead_entry: null,
      short: [{}],
      connected: false,
    }),
  ];
  const FINDINGS = [
    'With these changes: No dead end found, with words of 50 or more.',
    'With these changes: 1 entry under three letters.',
    'With these changes: the grid is not in one piece.',
  ];
  const NOT_SHOWN =
    'What the check found in this try is not shown: the click would not give the grid that was tried, with the word lists, verdicts and minimum score it was tried with.';

  it('keep their button, lose what the check found, and say why', async () => {
    const { changeTo } = await show(PARTS, { grid });
    FINDINGS.forEach((finding) => expect(screen.getByText(finding)).toBeInTheDocument());

    await changeTo(CHANGED);

    expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
    expect(screen.queryByText(/^With these changes/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add these squares' })).toBeEnabled();
  });
});

describe('the proposed theme entries, once a verdict changed', () => {
  const entry = (index, words, over = {}) => ({
    index,
    text: words,
    normalized: words,
    length: words.length,
    status: 'orphan',
    ...over,
  });
  const PARTS = [
    tool('theme_report', 'Checked 2 entries with your set', {
      success: true,
      entries: [entry(0, 'Moon River'), entry(1, 'HAIL', { places_in_grid: 4 })],
      lengths: [],
    }),
  ];
  const row = () => within(screen.getByRole('list', { name: 'Proposed entries' })).getByRole('listitem');

  it('no longer say how many places the grid has for one', async () => {
    const { changeTo } = await show(PARTS);
    expect(row()).toHaveTextContent('fits 4 places in the grid');

    await changeTo(CHANGED);

    expect(row()).not.toHaveTextContent('in the grid');
    expect(row()).toHaveTextContent('no partner');
    expect(within(row()).getByRole('button', { name: 'Add to set' })).toBeEnabled();
  });
});

describe('the fills found, once a verdict changed', () => {
  const across = (row, word) => ({ number: row, row, col: 1, direction: 'across', word, score: 60 });
  const PARTS = [
    tool('search_area', 'Searched it: 2 fills found', {
      success: true,
      fills: [{ words: [across(1, 'ARONI')] }, { words: [across(1, 'BREAD')] }],
      counted: 'words of 50 or more',
    }),
  ];
  const NOTE = 'After each of these: No dead end found, with words of 50 or more.';
  const apply = (at) => screen.getByRole('button', { name: `Apply fill ${at}` });

  it('stay usable while no word of theirs is rejected', async () => {
    const { changeTo } = await show(PARTS);
    expect(screen.getByText(NOTE)).toBeInTheDocument();

    await changeTo(CHANGED);
    await waitFor(() => expect(verdicts.getVerdicts).toHaveBeenCalledTimes(2));

    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(apply(1)).toBeEnabled();
    expect(apply(2)).toBeEnabled();
  });

  it('lose only the fill that holds a word now rejected', async () => {
    const { changeTo } = await show(PARTS);
    expect(apply(1)).toBeEnabled();
    verdicts.getVerdicts.mockResolvedValue(answerOf([{ word: 'ARONI', score: 0 }]));

    await changeTo(CHANGED);

    await waitFor(() => expect(apply(1)).toBeDisabled());
    expect(apply(2)).toBeEnabled();
  });
});
