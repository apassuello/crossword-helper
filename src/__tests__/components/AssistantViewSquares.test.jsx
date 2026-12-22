// The proposed black squares drawn on the grid, and the two lines beside the check's verdict
// (plan of 2026-12-22, five pieces, section B, points 6, 7, 13 and 15).
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const grid = (...lines) => fromCliStrings(lines.map((line) => [...line]));
const OPEN = grid('...', '...', '...');
// The move takes the middle column's two black squares to two corners.
const BEFORE_MOVE = grid('.#.', '...', '.#.');
const MOVED = ['..#', '...', '#..'];
const PAIR = [{ row: 1, col: 2 }, { row: 3, col: 2 }];
const OTHER = [{ row: 2, col: 1 }, { row: 2, col: 3 }];
const SIDES = [{ row: 1, col: 3 }, { row: 3, col: 1 }];

const noop = () => {};
const chat = (over) => ({ turns: [], running: false, draft: '', setDraft: noop, send: noop, sendCommand: noop, stop: noop, startOver: noop, ...over });
const turnOf = (parts, over = {}) => ({ message: 'Next?', setLength: 1, parts, failure: null, ...over });
const look = (added, result = {}) => ({
  type: 'tool',
  name: 'grid_report',
  summary: `Tried ${added.length} black squares`,
  failed: false,
  result: {
    success: true,
    rows: ['.#.', '...', '.#.'],
    counts: { words: 0, black_squares: 0, three_letter_words: 0 },
    added,
    removed: [],
    refused: [],
    refuted: false,
    dead_entry: null,
    ...result,
  },
});
const added = (result) => look(PAIR, result);
const moved = (result) => look(SIDES, { rows: MOVED, removed: PAIR, ...result });
const answer = (tool) => turnOf([tool, { type: 'text', text: 'Try this.' }]);

const viewOf = ({ turn, on = OPEN, state = {}, ...props }) => (
  <AssistantView
    grid={on}
    themeSet={{ entries: [{ text: 'Moon River' }] }}
    onAdd={noop}
    addDisabled={false}
    {...props}
    chat={chat({ turns: [turn], ...state })}
  />
);
const show = async (options) => {
  server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })));
  const view = render(viewOf(options));
  await screen.findByRole('textbox', { name: 'Message' });
  return view;
};

const block = () => document.querySelector('.assistant-squares');
const sorted = (squares = []) => squares.map((square) => square.join(',')).sort();
/** What the grid was last told to draw: null for nothing. */
const drawing = (onPreviewFill) => {
  const [letters = null, squares = {}] = onPreviewFill.mock.calls.at(-1) ?? [];
  return letters && { letters, emptied: sorted(squares.emptied), blacked: sorted(squares.blacked) };
};
const drawings = (onPreviewFill) => onPreviewFill.mock.calls.filter(([letters]) => letters);
const squaresDrawn = (emptied, blacked) => ({ letters: [], emptied, blacked });
const BLACKED = squaresDrawn([], ['0,1', '2,1']);
const MOVE_DRAWN = squaresDrawn(['0,1', '2,1'], ['0,2', '2,0']);

/** Shift+Tab from the message box until `target` has the focus. */
async function tabBackTo(user, target) {
  await user.click(screen.getByRole('textbox', { name: 'Message' }));
  for (let press = 0; press < 30 && document.activeElement !== target; press += 1) await user.tab({ shift: true });
  expect(target).toHaveFocus();
}

/** The Tab stops inside the proposal, over one round of the page. */
async function stops(user) {
  document.activeElement.blur();
  const found = [];
  for (let press = 0; press < 40; press += 1) {
    await user.tab();
    if (document.activeElement === document.body) return found;
    if (block().contains(document.activeElement)) found.push(document.activeElement);
  }
  throw new Error('Tab did not come round');
}

describe('the proposed squares drawn on the grid', () => {
  it('are drawn while pointed at, those of the last try, and cleared on leaving, with nothing written', async () => {
    const onPreviewFill = vi.fn();
    const onChangeSquares = vi.fn();
    const user = userEvent.setup();
    const turn = turnOf([look(OTHER), added(), { type: 'text', text: 'Try these.' }]);
    await show({ turn, onPreviewFill, onChangeSquares });
    expect(drawings(onPreviewFill)).toEqual([]);

    const words = screen.getByText('Row 1, column 2. Row 3, column 2.');
    await user.hover(words);
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    await user.unhover(words);
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
    expect(onChangeSquares).not.toHaveBeenCalled();
  });

  it('are drawn for a move, those to open and those to black', async () => {
    const onPreviewFill = vi.fn();
    await show({ turn: answer(moved()), on: BEFORE_MOVE, onPreviewFill });
    await userEvent.setup().hover(block());
    expect(drawing(onPreviewFill)).toEqual(MOVE_DRAWN);
  });

  it.each([
    ['one to black is black already', added(), grid('.#.', '...', '...'), squaresDrawn([], ['2,1'])],
    ['one to open is open already', moved(), grid('.#.', '...', '...'), squaresDrawn(['0,1'], ['0,2', '2,0'])],
    ['both to black are black already', moved(), grid('.##', '...', '##.'), squaresDrawn(['0,1', '2,1'], [])],
  ])('are only those the click would change, when %s', async (_when, tool, on, expected) => {
    const onPreviewFill = vi.fn();
    await show({ turn: answer(tool), on, onPreviewFill });
    await userEvent.setup().hover(block());
    expect(drawing(onPreviewFill)).toEqual(expected);
  });

  it.each([
    ['Add these squares', added(), OPEN, BLACKED],
    ['Make these changes', moved(), BEFORE_MOVE, MOVE_DRAWN],
  ])('are drawn when Tab reaches "%s", and cleared when it goes on', async (name, tool, on, expected) => {
    const onPreviewFill = vi.fn();
    const user = userEvent.setup();
    await show({ turn: answer(tool), on, onPreviewFill });
    await tabBackTo(user, screen.getByRole('button', { name }));
    expect(drawing(onPreviewFill)).toEqual(expected);
    await user.tab();
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });

  it('are drawn by pointer and by Tab when the button is off, the block taking the focus in its place', async () => {
    const onPreviewFill = vi.fn();
    const user = userEvent.setup();
    await show({ turn: answer(added()), addDisabled: true, onPreviewFill });
    expect(screen.getByRole('button', { name: 'Add these squares' })).toBeDisabled();

    await user.hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    await user.unhover(block());
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);

    await tabBackTo(user, block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    await user.tab();
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });

  it('has one Tab stop, the button while it is on and the block while it is off', async () => {
    const user = userEvent.setup();
    const turn = answer(added());
    const { rerender } = await show({ turn, addDisabled: true });
    expect(await stops(user)).toEqual([block()]);
    rerender(viewOf({ turn }));
    expect(await stops(user)).toEqual([screen.getByRole('button', { name: 'Add these squares' })]);
  });

  it('are cleared by an edit with the pointer still there, and drawn again only once pointed at again', async () => {
    const onPreviewFill = vi.fn();
    const user = userEvent.setup();
    const turn = answer(added());
    const { rerender } = await show({ turn, onPreviewFill });
    await user.hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);

    const edited = grid('..A', '...', '...');
    rerender(viewOf({ turn, on: edited, onPreviewFill }));
    expect(screen.getByRole('button', { name: 'Add these squares' })).toBeEnabled();
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
    rerender(viewOf({ turn, on: edited, onPreviewFill }));
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);

    await user.unhover(block());
    await user.hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
  });

  it('are cleared by the click', async () => {
    const onPreviewFill = vi.fn();
    const onChangeSquares = vi.fn();
    const user = userEvent.setup();
    await show({ turn: answer(added()), onPreviewFill, onChangeSquares });
    await user.hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    await user.click(screen.getByRole('button', { name: 'Add these squares' }));
    expect(onChangeSquares).toHaveBeenCalledTimes(1);
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });

  it('are cleared when the view goes away', async () => {
    const onPreviewFill = vi.fn();
    const { unmount } = await show({ turn: answer(added()), onPreviewFill });
    await userEvent.setup().hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    unmount();
    expect(onPreviewFill).toHaveBeenLastCalledWith(null);
  });

  it.each([
    ['a look that tried none', turnOf([look([]), { type: 'text', text: 'None fits.' }])],
    ['a look that says nothing of squares', turnOf([look([], { added: undefined, removed: undefined })])],
    ['text alone', turnOf([{ type: 'text', text: 'Nothing to try.' }])],
  ])('are not touched by an answer with no proposal, here %s, when the grid changes', async (_what, turn) => {
    const equal = grid('...', '...', '...');
    const other = grid('..A', '...', '...');
    const control = vi.fn();
    const proposal = answer(added());
    const offered = await show({ turn: proposal, onPreviewFill: control });
    offered.rerender(viewOf({ turn: proposal, on: other, onPreviewFill: control }));
    expect(control).toHaveBeenLastCalledWith(null);
    offered.unmount();

    const onPreviewFill = vi.fn();
    const view = await show({ turn, onPreviewFill });
    view.rerender(viewOf({ turn, on: equal, onPreviewFill }));
    view.rerender(viewOf({ turn, on: other, onPreviewFill }));
    expect(onPreviewFill).not.toHaveBeenCalled();
  });

  it.each([
    ['they are in the grid already', { on: grid('.#.', '...', '.#.') }],
    ['a letter is on a square the move would black', { turn: answer(moved()), on: grid('.#A', '...', '.#.') }],
    ['the answer is still running', { state: { running: true } }],
    ['the answer failed', { turn: turnOf([added()], { failure: 'It broke.' }) }],
  ])('are not drawn without a button, as when %s', async (_when, without) => {
    const onPreviewFill = vi.fn();
    const user = userEvent.setup();
    const offered = await show({ turn: answer(added()), onPreviewFill });
    await user.hover(block());
    expect(drawing(onPreviewFill)).toEqual(BLACKED);
    offered.unmount();

    onPreviewFill.mockClear();
    await show({ turn: answer(added()), onPreviewFill, ...without });
    expect(screen.queryByRole('button', { name: /^(Add these squares|Make these changes)$/ })).toBeNull();
    if (block()) {
      await user.hover(block());
      block().focus();
    }
    expect(drawings(onPreviewFill)).toEqual([]);
  });
});

describe('what else the check found, beside its verdict', () => {
  const VERDICT = 'With these changes: No dead end found.';
  const ONE = 'With these changes: 1 entry under three letters.';
  const TWO = 'With these changes: 2 entries under three letters.';
  const PIECES = 'With these changes: the grid is not in one piece.';
  const short = (n) => Array.from({ length: n }, (_, at) => ({ direction: 'across', row: at + 1, col: 1, length: 2 }));
  const BAD = { short: short(2), connected: false };
  const lines = () => screen.queryAllByText(/^With these changes: (\d+ entr|the grid is not)/).map((line) => line.textContent);
  const KINDS = [
    ['added', added, OPEN],
    ['moved', moved, BEFORE_MOVE],
  ];

  describe.each(KINDS)('for squares %s', (_kind, tool, on) => {
    it.each([
      ['two short entries', { short: short(2), connected: true }, [TWO]],
      ['one short entry', { short: short(1), connected: true }, [ONE]],
      ['a grid in two pieces', { short: [], connected: false }, [PIECES]],
      ['both, the short entries first', BAD, [TWO, PIECES]],
    ])('says %s, each in a paragraph under the verdict', async (_what, result, expected) => {
      await show({ turn: answer(tool(result)), on });
      const verdict = screen.getByText(VERDICT);
      expect(lines()).toEqual(expected);
      for (const line of expected) {
        const found = screen.getByText(line);
        expect(found.tagName).toBe('P');
        expect(verdict.compareDocumentPosition(found) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    });

    it.each([
      ['all is well', { short: [], connected: true }],
      ['the look says nothing of either', {}],
    ])('says neither when %s', async (_when, fine) => {
      const view = await show({ turn: answer(tool(BAD)), on });
      expect(lines()).toEqual([TWO, PIECES]);
      view.rerender(viewOf({ turn: answer(tool(fine)), on }));
      expect(screen.getByText(VERDICT)).toBeInTheDocument();
      expect(lines()).toEqual([]);
    });

    it('says neither once a click would no longer give the grid that was tried', async () => {
      const turn = answer(tool(BAD));
      const view = await show({ turn, on });
      expect(lines()).toEqual([TWO, PIECES]);
      view.rerender(viewOf({ turn, on: grid('..A', '...', '...') }));
      expect(screen.queryByText(VERDICT)).toBeNull();
      expect(lines()).toEqual([]);
    });
  });

  it.each([
    ['the word lists', { wordlists: ['comprehensive', 'mine'] }],
    ['the minimum score', { minScore: 60 }],
    ['the short-entry cut-off', { anyScoreUpTo: 3 }],
  ])('says neither once %s changed since the try', async (_what, change) => {
    const sent = { wordlists: ['comprehensive'], minScore: 50, anyScoreUpTo: null };
    const turn = turnOf([added(BAD), { type: 'text', text: 'Try these.' }], sent);
    const view = await show({ turn, state: sent });
    expect(lines()).toEqual([TWO, PIECES]);
    view.rerender(viewOf({ turn, state: { ...sent, ...change } }));
    expect(lines()).toEqual([]);
  });

  it('marks the verdict of a dead end, and neither of the two lines', async () => {
    const dead = { number: 3, direction: 'down', row: 1, col: 3, length: 3, pattern: '???' };
    const view = await show({ turn: answer(added(BAD)) });
    expect(screen.getByText(VERDICT)).not.toHaveAttribute('data-dead', 'true');
    view.rerender(viewOf({ turn: answer(added({ ...BAD, refuted: true, dead_entry: dead })) }));
    expect(screen.getByText(/^With these changes: a dead end\./)).toHaveAttribute('data-dead', 'true');
    expect(screen.getByText(TWO)).not.toHaveAttribute('data-dead', 'true');
    expect(screen.getByText(PIECES)).not.toHaveAttribute('data-dead', 'true');
  });

  it('says both under a dead end too', async () => {
    const dead = { number: 3, direction: 'down', row: 1, col: 3, length: 3, pattern: '???' };
    await show({ turn: answer(added({ ...BAD, refuted: true, dead_entry: dead })) });
    expect(screen.getByText(/^With these changes: a dead end\./)).toBeInTheDocument();
    expect(lines()).toEqual([TWO, PIECES]);
  });
});
