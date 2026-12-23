// The Assistant view of the theme panel (theme-assistant spec, section 5).
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const SENT_TO = /your messages, your theme set and your grid, with every message, are sent to Anthropic/i;

const EXPAND = { id: 'expand', label: 'Expand', needs: 'text' };
const CHECK = { id: 'check', label: 'Check', needs: 'set' };
const BLACKS = { id: 'black-squares', label: 'Black squares', needs: 'grid' };
const COMMANDS = [EXPAND, { id: 'repair', label: 'Repair', needs: 'set' }, CHECK, { id: 'prune', label: 'Prune', needs: 'set' }];
const WHOLE = 'Working on the answer. It will arrive in one piece.';

const statusIs = (missing, commands = COMMANDS) =>
  server.use(
    http.get('*/api/assistant/status', () =>
      HttpResponse.json({ available: missing.length === 0, missing, commands })
    )
  );
const chat = (over = {}) => ({ turns: [], running: false, draft: '', setDraft: vi.fn(), send: vi.fn(), sendCommand: vi.fn(), stop: vi.fn(), startOver: vi.fn(), ...over });
const commandButtons = () => within(screen.getByRole('group', { name: 'Commands' })).getAllByRole('button');
const text = (words) => ({ type: 'text', text: words });
const turnOf = (message, parts, over = {}) => ({ message, setLength: 1, parts, failure: null, ...over });
const BLANK = fromCliStrings([['.', '.'], ['.', '.']]);
const SET = { grid: BLANK, themeSet: { entries: [{ text: 'Moon River' }] }, onAdd: () => {}, addDisabled: false };

const entry = (index, words, length, status) => ({ index, text: words, normalized: '', length, status });
const REPORT = {
  type: 'tool',
  name: 'theme_report',
  summary: 'Checked 5 entries with your set',
  failed: false,
  result: {
    success: true,
    entries: [
      entry(0, 'Moon River', 9, 'paired'),
      entry(1, 'Moon Rocks', 9, 'paired'),
      entry(2, 'Star Trekker', 11, 'paired'),
      entry(3, 'Moonlit Walk', 11, 'paired'),
      entry(4, 'Sun', 3, 'orphan'),
      entry(5, 'moon river', 9, 'duplicate'),
    ],
    lengths: [
      { length: 3, indexes: [4] },
      { length: 9, indexes: [0, 1] },
      { length: 11, indexes: [2, 3] },
    ],
  },
};
const rows = () => within(screen.getByRole('list', { name: 'Proposed entries' })).getAllByRole('listitem');
const showTurn = async (turn, props = {}) => {
  statusIs([]);
  const view = render(<AssistantView {...SET} {...props} chat={chat({ turns: [turn] })} />);
  await input();
  return view;
};
const input = () => screen.findByRole('textbox', { name: 'Message' });

describe('AssistantView', () => {
  it('says what is sent to Anthropic before the first message only', async () => {
    statusIs([]);
    const { rerender } = render(<AssistantView {...SET} chat={chat()} />);
    expect(await screen.findByText(SENT_TO)).toBeInTheDocument();
    rerender(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [text('Hello')])] })} />);
    expect(screen.queryByText(SENT_TO)).toBeNull();
    expect(screen.getByText('Hi')).toBeInTheDocument();
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('says under each message what the grid said with it, and an earlier message keeps its own', async () => {
    const first = turnOf('One', [text('Hello')], { state: { summary: '3 across words, 3 down words', read: true } });
    const second = turnOf('Two', [text('Again')], { state: { summary: '4 across words, 3 down words', read: true } });
    statusIs([]);
    render(<AssistantView {...SET} chat={chat({ turns: [first, second] })} />);
    await input();
    const [one, two] = document.querySelectorAll('.assistant-turn');
    expect(within(one).getByText('Sent with it: 3 across words, 3 down words')).toBeInTheDocument();
    expect(within(two).getByText('Sent with it: 4 across words, 3 down words')).toBeInTheDocument();
    expect(within(one).queryByText(/4 across words/)).toBeNull();
    // Under the message, before the reply.
    expect(one.children[0]).toHaveTextContent('One');
    expect(one.children[1]).toHaveTextContent('Sent with it:');
    expect(one.children[2]).toHaveTextContent('Hello');
  });

  it('says nothing under a message that got no state, and says only the sentence when the grid could not be read', async () => {
    const none = turnOf('One', [text('Hello')]);
    const unread = turnOf('Two', [], { state: { summary: 'The grid could not be read: it is broken.', read: false } });
    statusIs([]);
    render(<AssistantView {...SET} chat={chat({ turns: [none, unread] })} />);
    await input();
    const [one, two] = document.querySelectorAll('.assistant-turn');
    expect(within(one).queryByText(/Sent with it/)).toBeNull();
    expect(within(two).getByText('The grid could not be read: it is broken.')).toBeInTheDocument();
    expect(within(two).queryByText(/Sent with it/)).toBeNull();
  });

  describe('the cost line', () => {
    const withCost = async (cost) => {
      statusIs([]);
      render(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [text('Hello')])], cost })} />);
      await input();
    };

    it.each([
      [0.42, 'This conversation so far: about $0.42'],
      [0.4249, 'This conversation so far: about $0.42'],
      [1.005, 'This conversation so far: about $1.00'],
      [12, 'This conversation so far: about $12.00'],
      [0.0049, 'This conversation so far: under $0.01'],
      [0.0001, 'This conversation so far: under $0.01'],
      [0.005, 'This conversation so far: about $0.01'],
      [0, 'This conversation so far: about $0.00'],
    ])('shows %s as "%s"', async (cost, line) => {
      await withCost(cost);
      expect(screen.getByText(line)).toBeInTheDocument();
    });

    it('is hidden before the first usage', async () => {
      await withCost(null);
      expect(screen.queryByText(/This conversation so far/)).toBeNull();
    });
  });

  it('a command that needs the grid is off, and says why, until a square holds a letter or is black', async () => {
    statusIs([], [BLACKS]);
    const { rerender } = render(<AssistantView {...SET} chat={chat()} />);
    await input();
    const [button] = commandButtons();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'Needs a letter or a black square in the grid');
    rerender(<AssistantView {...SET} grid={fromCliStrings([['.', '.'], ['#', '.']])} chat={chat()} />);
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('title');
  });

  it('a look at the grid opens on the grid it was given and its counts', async () => {
    const look = {
      type: 'tool',
      name: 'grid_report',
      summary: 'Tried 2 black squares in the grid, mirror squares included',
      failed: false,
      result: {
        success: true,
        rows: ['..#', 'SEA', '#..'],
        counts: { words: 1, black_squares: 2, three_letter_words: 1 },
        added: [{ row: 1, col: 3 }, { row: 3, col: 1 }],
        refused: [],
      },
    };
    await showTurn(turnOf('Next?', [look]));
    const run = screen.getByText(look.summary).closest('details');
    expect(run.querySelector('pre').textContent).toBe('..#\nSEA\n#..');
    expect(within(run).getByText('Words: 1. Black squares: 2. Three-letter words: 1.')).toBeInTheDocument();
  });

  describe('the squares the assistant tried', () => {
    const tried = (added, over = {}) => ({
      type: 'tool',
      name: 'grid_report',
      summary: `Tried ${added.length} black squares`,
      failed: false,
      result: { success: true, rows: ['...'], counts: { words: 0, black_squares: 0, three_letter_words: 0 }, added, refused: [] },
      ...over,
    });
    const PAIR = [{ row: 1, col: 2 }, { row: 3, col: 2 }];
    const LOOK = tried([], { result: { ...tried([]).result, added: undefined } });
    const BROKEN = { type: 'tool', name: 'grid_report', summary: 'It failed', failed: true, result: { success: false } };
    const OTHER = [{ row: 1, col: 3 }, { row: 3, col: 1 }];
    const grid = (...lines) => fromCliStrings(lines.map((line) => [...line]));
    const OPEN = grid('...', '...', '...');
    const addButton = () => screen.queryByRole('button', { name: 'Add these squares' });

    it('are added with a click, those of the last try only, counted from zero', async () => {
      const onChangeSquares = vi.fn();
      await showTurn(turnOf('Next?', [tried(OTHER), tried(PAIR), BROKEN, text('Try these.')]), { grid: OPEN, onChangeSquares });
      expect(screen.getByText('Row 1, column 2. Row 3, column 2.')).toBeInTheDocument();
      await userEvent.setup().click(addButton());
      expect(onChangeSquares.mock.calls).toEqual([[[], [[0, 1], [2, 1]]]]);
    });

    describe('with squares to open', () => {
      // The middle column's two black squares go to the corners: the try's grid is `MOVED`.
      const BEFORE = grid('.#.', '...', '.#.');
      const MOVED = ['..#', '...', '#..'];
      const SIDES = [{ row: 1, col: 3 }, { row: 3, col: 1 }];
      const move = (over = {}) => {
        const look = tried(SIDES);
        return { ...look, result: { ...look.result, rows: MOVED, removed: PAIR, refuted: false, dead_entry: null, ...over } };
      };
      const changeButton = () => screen.queryByRole('button', { name: 'Make these changes' });
      const show = (look, props = {}) => showTurn(turnOf('Next?', [look, text('Move them.')]), { grid: BEFORE, ...props });

      it('one button makes the whole move, and says how many squares it opens before the click', async () => {
        const onChangeSquares = vi.fn();
        await show(move(), { onChangeSquares });
        expect(screen.getByText('To open: Row 1, column 2. Row 3, column 2.')).toBeInTheDocument();
        expect(screen.getByText('To black: Row 1, column 3. Row 3, column 1.')).toBeInTheDocument();
        expect(screen.getByText('opens 2 squares · blacks 2 squares · mirror squares included')).toBeInTheDocument();
        expect(addButton()).toBeNull();
        await userEvent.setup().click(changeButton());
        expect(onChangeSquares.mock.calls).toEqual([[[[0, 1], [2, 1]], [[0, 2], [2, 0]]]]);
      });

      it('squares that are only opened have the same button', async () => {
        await show(move({ added: [], removed: [{ row: 1, col: 2 }], rows: ['...', '...', '.#.'] }));
        expect(screen.getByText('To open: Row 1, column 2.')).toBeInTheDocument();
        expect(screen.queryByText(/^To black/)).toBeNull();
        expect(screen.getByText('opens 1 square · mirror squares included')).toBeInTheDocument();
        expect(changeButton()).toBeEnabled();
      });

      it('is said to be in the grid once the opened squares are open and the others black', async () => {
        const turn = turnOf('Next?', [move(), text('Move them.')]);
        const view = await showTurn(turn, { grid: grid('.##', '...', '##.') });
        expect(changeButton()).toBeEnabled();
        view.rerender(<AssistantView {...SET} grid={grid(...MOVED)} chat={chat({ turns: [turn] })} />);
        expect(changeButton()).toBeNull();
        expect(screen.getByText('in your grid')).toBeInTheDocument();
      });

      const UNFIT =
        'These changes do not fit your grid: a letter or a theme lock is on a square to black or on its mirror square, or a marked theme word ends at a square to open.';

      it('is not offered once a marked theme word ends at a square to open, since the move would lengthen it (#206)', async () => {
        const cat = grid('CAT#.', '.....', '.....', '.....', '.#...');
        for (const c of [0, 1, 2]) cat[0][c].isThemeLocked = true;
        const opensCatEnd = move({ added: [], removed: [{ row: 1, col: 4 }, { row: 5, col: 2 }], rows: ['CAT..', '.....', '.....', '.....', '.....'] });
        await show(opensCatEnd, { grid: cat });
        expect(changeButton()).toBeNull();
        expect(screen.getByText(UNFIT)).toBeInTheDocument();
      });

      it('is not offered once a letter is on a square to black, and says why', async () => {
        await show(move(), { grid: grid('.#A', '...', '.#.') });
        expect(changeButton()).toBeNull();
        expect(screen.getByText(UNFIT)).toBeInTheDocument();
      });

      it('is not offered when a theme lock on an empty square stands where it would black, which the try could not see', async () => {
        const locked = grid('.#.', '...', '.#.');
        locked[0][2].isThemeLocked = true;
        await show(move(), { grid: locked });
        expect(changeButton()).toBeNull();
        expect(screen.getByText(UNFIT)).toBeInTheDocument();
      });
    });

    describe('what the check found in the try', () => {
      const BEFORE = grid('...', '...', '...');
      const TRIED = ['.#.', '...', '.#.'];
      const checked = (over = {}) => {
        const look = tried(PAIR);
        return { ...look, result: { ...look.result, rows: TRIED, removed: [], refuted: false, dead_entry: null, ...over } };
      };
      const DEAD = { number: 3, direction: 'down', row: 1, col: 3, length: 3, pattern: '???' };
      const show = (look, props = {}) => showTurn(turnOf('Next?', [look, text('Try these.')]), { grid: BEFORE, ...props });

      it('is said beside the button, for squares that are only added too', async () => {
        await show(checked());
        expect(screen.getByText('With these changes: No dead end found.')).toBeInTheDocument();
        expect(addButton()).toBeEnabled();
      });

      it('says of a dead end what the check proves, and names the entry by the number it has in the tried grid', async () => {
        await show(checked({ refuted: true, dead_entry: DEAD }));
        expect(
          screen.getByText('With these changes: a dead end. Once every crossing is counted, no word of your lists is left for 3 Down.')
        ).toBeInTheDocument();
      });

      const NOT_SHOWN =
        'What the check found in this try is not shown: the click would not give the grid that was tried, with the word lists, verdicts and minimum score it was tried with.';

      it('is not said once the click would no longer give the grid that was tried', async () => {
        await show(checked(), { grid: grid('..A', '...', '...') });
        expect(screen.queryByText(/With these changes/)).toBeNull();
        expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
        expect(addButton()).toBeEnabled();
      });

      it('is not said once the ticked word lists are not those the try was checked with', async () => {
        statusIs([]);
        const turn = turnOf('Next?', [checked(), text('Try these.')], { wordlists: ['comprehensive'] });
        const lists = (wordlists) => <AssistantView {...SET} grid={BEFORE} chat={chat({ turns: [turn], wordlists })} />;
        const view = render(lists(['comprehensive']));
        await input();
        expect(screen.getByText('With these changes: No dead end found.')).toBeInTheDocument();
        view.rerender(lists(['comprehensive', 'crossword_nexus']));
        expect(screen.queryByText(/With these changes/)).toBeNull();
        expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
      });

      describe('with a minimum score', () => {
        const withMin = (turnMin, nowMin, look = checked()) => {
          statusIs([]);
          const turn = turnOf('Next?', [look, text('Try these.')], { wordlists: ['comprehensive'], minScore: turnMin });
          const at = (minScore) => (
            <AssistantView {...SET} grid={BEFORE} chat={chat({ turns: [turn], wordlists: ['comprehensive'], minScore })} />
          );
          return { view: render(at(nowMin)), at };
        };

        it('names it in the verdict of a clear check', async () => {
          withMin(50, 50);
          await input();
          expect(screen.getByText('With these changes: No dead end found, with words of 50 or more.')).toBeInTheDocument();
        });

        it('names it in the verdict of a dead end', async () => {
          withMin(50, 50, checked({ refuted: true, dead_entry: DEAD }));
          await input();
          expect(
            screen.getByText(
              'With these changes: a dead end. Once every crossing is counted, no word of 50 or more is left for 3 Down.'
            )
          ).toBeInTheDocument();
        });

        it('is not said once the figure or the box is not what the try was checked with', async () => {
          const { view, at } = withMin(50, 50);
          await input();
          expect(screen.getByText(/With these changes/)).toBeInTheDocument();
          view.rerender(at(60));
          expect(screen.queryByText(/With these changes/)).toBeNull();
          expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
          view.rerender(at(null));
          expect(screen.queryByText(/With these changes/)).toBeNull();
          expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
        });

        describe('and a short-entry cut-off', () => {
          const withCut = (turnCut, nowCut, look = checked(), min = 50) => {
            statusIs([]);
            const turn = turnOf('Next?', [look, text('Try these.')], {
              wordlists: ['comprehensive'],
              minScore: min,
              anyScoreUpTo: turnCut,
            });
            const at = (anyScoreUpTo) => (
              <AssistantView
                {...SET}
                grid={BEFORE}
                chat={chat({ turns: [turn], wordlists: ['comprehensive'], minScore: min, anyScoreUpTo })}
              />
            );
            return { view: render(at(nowCut)), at };
          };

          it('says it in the verdict of a clear check', async () => {
            withCut(4, 4);
            await input();
            expect(
              screen.getByText(
                'With these changes: No dead end found, with words of 50 or more (any score in entries of up to 4 letters).'
              )
            ).toBeInTheDocument();
          });

          it('says a dead entry longer than the cut-off ran out of words of the minimum', async () => {
            withCut(2, 2, checked({ refuted: true, dead_entry: DEAD }));
            await input();
            expect(
              screen.getByText(
                'With these changes: a dead end. Once every crossing is counted, no word of 50 or more is left for 3 Down.'
              )
            ).toBeInTheDocument();
          });

          it('says a dead entry as short as the cut-off ran out of every word of the lists', async () => {
            withCut(3, 3, checked({ refuted: true, dead_entry: DEAD }));
            await input();
            expect(
              screen.getByText(
                'With these changes: a dead end. Once every crossing is counted, no word of your lists is left for 3 Down.'
              )
            ).toBeInTheDocument();
          });

          it('is not said once the cut-off is not what the try was checked with', async () => {
            const { view, at } = withCut(4, 4);
            await input();
            expect(screen.getByText(/With these changes/)).toBeInTheDocument();
            view.rerender(at(3));
            expect(screen.queryByText(/With these changes/)).toBeNull();
            expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
            view.rerender(at(null));
            expect(screen.queryByText(/With these changes/)).toBeNull();
          });

          it('a turn without the field counts as none', async () => {
            const { view, at } = withCut(undefined, undefined);
            await input();
            expect(screen.getByText('With these changes: No dead end found, with words of 50 or more.')).toBeInTheDocument();
            view.rerender(at(4));
            expect(screen.queryByText(/With these changes/)).toBeNull();
          });
        });

        it('a try made with no minimum is not said once a minimum is on, and a turn without the field counts as none', async () => {
          const { view, at } = withMin(undefined, undefined);
          await input();
          expect(screen.getByText('With these changes: No dead end found.')).toBeInTheDocument();
          view.rerender(at(50));
          expect(screen.queryByText(/With these changes/)).toBeNull();
          expect(screen.getByText(NOT_SHOWN)).toBeInTheDocument();
        });
      });
    });

    it('are said to be in the grid once they are', async () => {
      const turn = turnOf('Next?', [tried(PAIR), text('Try these.')]);
      const view = await showTurn(turn, { grid: grid('.#.', '...', '...') });
      expect(addButton()).toBeEnabled();
      view.rerender(<AssistantView {...SET} grid={grid('.#.', '...', '.#.')} chat={chat({ turns: [turn] })} />);
      expect(addButton()).toBeNull();
      expect(screen.getByText('in your grid')).toBeInTheDocument();
    });

    it('cannot be added while the set\'s controls are off', async () => {
      await showTurn(turnOf('Next?', [tried(PAIR), text('Try these.')]), { grid: OPEN, addDisabled: true });
      expect(addButton()).toBeDisabled();
    });

    it.each([
      ['while the answer is not finished', turnOf('Next?', [tried(PAIR)]), true],
      ['in an answer that failed', turnOf('Next?', [tried(PAIR)], { failure: 'It broke.' }), false],
      ['when none could go in', turnOf('Next?', [tried([]), text('None fits.')]), false],
      ['for a look that tried none', turnOf('Next?', [LOOK]), false],
      ['when the assistant tried some and then looked without them', turnOf('Next?', [tried(PAIR), LOOK, text('None helps.')]), false],
    ])('are not offered %s', async (_, turn, running) => {
      statusIs([]);
      render(<AssistantView {...SET} grid={OPEN} chat={chat({ turns: [turn], running })} />);
      await input();
      expect(addButton()).toBeNull();
    });
  });

  describe('the area of the grid', () => {
    const AREA = { top: 0, left: 1, bottom: 2, right: 1 };
    const FILL = { id: 'fill-area', label: 'Fill this area', needs: 'area' };
    const show = async (props) => {
      statusIs([], [FILL]);
      const view = render(<AssistantView {...SET} chat={chat()} {...props} />);
      await input();
      return view;
    };

    it('is chosen from here: the button asks for a rectangle, and Cancel gives it up', async () => {
      const onChoosingArea = vi.fn();
      const user = userEvent.setup();
      const { rerender } = await show({ onChoosingArea });
      expect(screen.getByRole('button', { name: 'Fill this area' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Fill this area' })).toHaveAttribute('title', 'Choose an area on the grid first');
      await user.click(screen.getByRole('button', { name: 'Choose an area' }));
      expect(onChoosingArea).toHaveBeenLastCalledWith(true);

      rerender(<AssistantView {...SET} chat={chat()} onChoosingArea={onChoosingArea} choosingArea />);
      expect(screen.getByText('Drag a rectangle on the grid.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onChoosingArea).toHaveBeenLastCalledWith(false);
    });

    it('is named once chosen, counted from one, and can be cleared', async () => {
      const onClearArea = vi.fn();
      await show({ area: AREA, onClearArea });
      expect(screen.getByText('Area: rows 1 to 3, column 2.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Fill this area' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Choose another' })).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Clear' }));
      expect(onClearArea).toHaveBeenCalledTimes(1);
    });

    it('is offered on the grid only while this view is there', async () => {
      const onShown = vi.fn();
      const { unmount } = await show({ onShown });
      expect(onShown.mock.calls).toEqual([[true]]);
      unmount();
      expect(onShown.mock.calls).toEqual([[true], [false]]);
    });
  });

  describe('the fills the assistant found', () => {
    const grid = (...lines) => fromCliStrings(lines.map((line) => [...line]));
    const ROWS = ['..#', '...', '#..'];
    const across = (number, row, col, word, score) => ({ number, row, col, direction: 'across', word, score });
    const ONE = { words: [across(1, 1, 1, 'AB', 60), { ...across(1, 1, 1, 'AC', 35), direction: 'down' }] };
    const TWO = { words: [across(1, 1, 1, 'DE', 55), { ...across(1, 1, 1, 'DF', null), direction: 'down' }] };
    const search = (fills, over = {}) => ({
      type: 'tool',
      name: 'search_area',
      summary: `Searched rows 1 to 2, columns 1 to 2: ${fills.length} fills found`,
      failed: false,
      result: { success: true, fills, ended: 'found', outcome: `${fills.length} fills found`, counted: 'words of any score' },
      ...over,
    });
    const SENT = { rows: ROWS, wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null };
    const NOW = { wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null };
    const view = (parts, { turn = {}, now = {}, ...props } = {}) => (
      <AssistantView
        {...SET}
        grid={grid(...ROWS)}
        {...props}
        chat={chat({ ...NOW, ...now, turns: [turnOf('Fill it', parts, { ...SENT, ...turn })] })}
      />
    );
    const show = async (parts, options) => {
      statusIs([]);
      const shown = render(view(parts, options));
      await input();
      return shown;
    };
    const cards = () => within(screen.getByRole('list', { name: 'Fills found' })).getAllByRole('listitem', { name: /^Fill \d$/ });

    it('are cards, those of the last search that found any, each with its words, their entries and their scores', async () => {
      await show([search([TWO, TWO, TWO]), search([ONE, TWO]), search([]), text('Take fill 1.')]);
      expect(cards()).toHaveLength(2);
      // A word's line also holds its `never` button.
      const line = (word) => word.closest('li').textContent.replace('never', '');
      const words = within(cards()[0]).getAllByText(/^(AB|AC)$/).map(line);
      expect(words).toEqual(['1 AcrossAB60', '1 DownAC35']);
      expect(line(within(cards()[1]).getByText('DF'))).toBe('1 DownDFin no list');
      expect(screen.getByText('After each of these: No dead end found.')).toBeInTheDocument();
    });

    it('a click on Apply gives the letters of that fill, counted from zero', async () => {
      const onWriteFill = vi.fn();
      await show([search([ONE, TWO])], { onWriteFill });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Apply fill 2' }));
      expect(onWriteFill.mock.calls).toEqual([
        [[{ row: 0, col: 0, letter: 'D' }, { row: 0, col: 1, letter: 'E' }, { row: 1, col: 0, letter: 'F' }]],
      ]);
    });

    it('pointing at a card, or reaching its button by the keyboard, previews its letters until it is left', async () => {
      const onPreviewFill = vi.fn();
      const user = userEvent.setup();
      const { unmount } = await show([search([ONE])], { onPreviewFill });
      const letters = [{ row: 0, col: 0, letter: 'A' }, { row: 0, col: 1, letter: 'B' }, { row: 1, col: 0, letter: 'C' }];
      await user.hover(cards()[0]);
      expect(onPreviewFill).toHaveBeenLastCalledWith(letters);
      await user.unhover(cards()[0]);
      expect(onPreviewFill).toHaveBeenLastCalledWith(null);
      fireEvent.focus(screen.getByRole('button', { name: 'Apply fill 1' }));
      expect(onPreviewFill).toHaveBeenLastCalledWith(letters);
      unmount();
      expect(onPreviewFill).toHaveBeenLastCalledWith(null);
    });

    it('the preview goes when the grid changes with the pointer still on the card', async () => {
      const onPreviewFill = vi.fn();
      const { rerender } = await show([search([ONE])], { onPreviewFill });
      await userEvent.setup().hover(cards()[0]);
      expect(onPreviewFill).not.toHaveBeenLastCalledWith(null);
      rerender(view([search([ONE])], { onPreviewFill, grid: fromCliStrings([['.', '.', '#'], ['.', 'X', '.'], ['#', '.', '.']]) }));
      expect(onPreviewFill).toHaveBeenLastCalledWith(null);
    });

    it('a word under the minimum the turn was sent with is marked, and the check names that minimum', async () => {
      await show([search([ONE])], { turn: { minScore: 50, anyScoreUpTo: 3 }, now: { minScore: 50, anyScoreUpTo: 3 } });
      expect(within(cards()[0]).getByText('35')).toHaveAttribute('data-under', 'true');
      expect(within(cards()[0]).getByText('60')).toHaveAttribute('data-under', 'false');
      expect(screen.getByText(/^After each of these: No dead end found, with words of 50 or more/)).toBeInTheDocument();
    });

    it.each([
      ['the grid', { grid: fromCliStrings([['.', '.', '#'], ['.', 'X', '.'], ['#', '.', '.']]) }],
      ['the word lists', { now: { wordlists: ['comprehensive', 'mine'] } }],
      ['the minimum score', { now: { minScore: 50 } }],
      ['the short-entry cut-off', { turn: { minScore: 50 }, now: { minScore: 50, anyScoreUpTo: 3 } }],
    ])('cannot be applied nor previewed once %s is not what they were found with', async (_, options) => {
      const onPreviewFill = vi.fn();
      await show([search([ONE])], { ...options, onPreviewFill });
      expect(screen.getByRole('button', { name: 'Apply fill 1' })).toBeDisabled();
      expect(screen.getByText(/^These fills were found with another grid, other word lists or another minimum score/)).toBeInTheDocument();
      fireEvent.mouseEnter(cards()[0]);
      expect(onPreviewFill.mock.calls.filter(([letters]) => letters)).toEqual([]);
    });

    it('one that is in the grid says so in place of its button', async () => {
      await show([search([ONE, TWO])], { grid: grid('AB#', 'C..', '#..') });
      expect(within(cards()[0]).getByText('in your grid')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Apply fill 1' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Apply fill 2' })).toBeDisabled();
      expect(screen.getByText('Fill 1 is in your grid. Undo it to apply another.')).toBeInTheDocument();
      expect(screen.queryByText(/^These fills were found with another grid/)).toBeNull();
    });

    it('none are shown for a search that found none, one that failed, a turn that failed or one still running', async () => {
      const none = () => expect(screen.queryByRole('list', { name: 'Fills found' })).toBeNull();
      const failed = search([], { failed: true, summary: 'It failed', result: { success: false, error: 'no' } });
      const { rerender } = await show([search([])]);
      none();
      rerender(view([failed]));
      none();
      rerender(view([search([ONE])], { turn: { failure: 'It broke.' } }));
      none();
      rerender(view([search([ONE])], { now: { running: true } }));
      none();
    });

    it('Apply is off while the set\'s controls are off', async () => {
      await show([search([ONE])], { addDisabled: true });
      expect(screen.getByRole('button', { name: 'Apply fill 1' })).toBeDisabled();
    });

    it('the search is one line that opens to the words it found', async () => {
      await show([search([ONE])]);
      await userEvent.setup().click(screen.getByText('Searched rows 1 to 2, columns 1 to 2: 1 fills found'));
      expect(screen.getByText('Fill 1: AB, AC')).toBeInTheDocument();
    });
  });

  it('Enter sends; Shift and Enter does not', async () => {
    statusIs([]);
    const c = chat({ draft: 'What pairs?' });
    render(<AssistantView {...SET} chat={c} />);
    const user = userEvent.setup();
    await user.click(await input());
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(c.send).not.toHaveBeenCalled();
    expect(c.setDraft).toHaveBeenCalledWith('What pairs?\n');
    c.setDraft.mockClear();
    await user.keyboard('{Enter}');
    expect(c.send).toHaveBeenCalledTimes(1);
    expect(c.setDraft).not.toHaveBeenCalled();
  });

  it('Enter that confirms a composed letter does not send', async () => {
    statusIs([]);
    const c = chat({ draft: 'caf' });
    render(<AssistantView {...SET} chat={c} />);
    fireEvent.keyDown(await input(), { key: 'Enter', isComposing: true });
    expect(c.send).not.toHaveBeenCalled();
    fireEvent.keyDown(await input(), { key: 'Enter' });
    expect(c.send).toHaveBeenCalledTimes(1);
  });

  it('the Send button sends, and is off with a blank message', async () => {
    statusIs([]);
    const c = chat({ draft: 'What pairs?' });
    const { rerender } = render(<AssistantView {...SET} chat={c} />);
    const button = await screen.findByRole('button', { name: 'Send' });
    await userEvent.setup().click(button);
    expect(c.send).toHaveBeenCalledTimes(1);
    rerender(<AssistantView {...SET} chat={chat({ draft: '  ' })} />);
    expect(button).toBeDisabled();
  });

  it('Stop takes the place of Send while a turn runs, and leaves the keyboard in the input', async () => {
    statusIs([]);
    const c = chat({ draft: 'x', running: true, turns: [turnOf('Hi', [])] });
    render(<AssistantView {...SET} chat={c} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Stop' }));
    expect(c.stop).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(await input()).toHaveFocus();
  });

  it('"New conversation" is there once something was said, a running turn included', async () => {
    statusIs([]);
    const { rerender } = render(<AssistantView {...SET} chat={chat()} />);
    await input();
    expect(screen.queryByRole('button', { name: 'New conversation' })).toBeNull();
    const c = chat({ turns: [turnOf('Hi', [])], running: true });
    rerender(<AssistantView {...SET} chat={c} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'New conversation' }));
    expect(c.startOver).toHaveBeenCalledTimes(1);
    expect(await input()).toHaveFocus();
  });

  it('asks again whether the assistant can run when a turn was refused because it cannot', async () => {
    statusIs([]);
    const { rerender } = render(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [])], running: true })} />);
    await input();
    statusIs(['credentials']);
    const refused = turnOf('Hi', [], { failure: 'It cannot run', unavailable: true });
    rerender(<AssistantView {...SET} chat={chat({ turns: [refused] })} />);
    expect(await screen.findByText(/ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says that an answer is on its way until its first piece, and shows why a turn failed', async () => {
    statusIs([]);
    const turn = turnOf('Hi', []);
    const { rerender } = render(<AssistantView {...SET} chat={chat({ turns: [turn], running: true })} />);
    expect(await screen.findByText('Thinking…')).toBeInTheDocument();
    rerender(<AssistantView {...SET} chat={chat({ turns: [{ ...turn, parts: [text('He')] }], running: true })} />);
    expect(screen.queryByText('Thinking…')).toBeNull();
    rerender(<AssistantView {...SET} chat={chat({ turns: [{ ...turn, failure: 'It broke.' }] })} />);
    expect(screen.queryByText('Thinking…')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('It broke.');
  });

  it('puts one sentence per missing item in place of the chat', async () => {
    statusIs(['package', 'credentials']);
    render(<AssistantView {...SET} chat={chat()} />);
    expect(await screen.findByText(/pip install -r requirements-assistant.txt/)).toBeInTheDocument();
    expect(screen.getByText(/ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.queryByText(/Python 3.10/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Commands' })).toBeNull();
    expect(screen.queryByText(SENT_TO)).toBeNull();
  });

  it('names the Python version when that is what is missing', async () => {
    statusIs(['python']);
    render(<AssistantView {...SET} chat={chat()} />);
    expect(await screen.findByText(/Python 3.10/)).toBeInTheDocument();
  });

  it('offers Retry when the status cannot be read', async () => {
    server.use(http.get('*/api/assistant/status', () => HttpResponse.error()));
    render(<AssistantView {...SET} chat={chat()} />);
    expect(await screen.findByText(/backend could not be reached/i)).toBeInTheDocument();
    statusIs([]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await input()).toBeInTheDocument();
  });

  it('a tool run is one line that opens to its result', async () => {
    const found = {
      type: 'tool',
      name: 'theme_find',
      summary: 'Searched for “moon”: 2 found',
      failed: false,
      result: {
        results: [
          { text: 'Moon Rocks', length: 9, lists: ['comprehensive', 'broda'] },
          { text: 'Blue Moon', length: 8, lists: ['broda'] },
        ],
      },
    };
    await showTurn(turnOf('Hi', [found]));
    expect(screen.getByText('Blue Moon')).not.toBeVisible();
    await userEvent.setup().click(screen.getByText('Searched for “moon”: 2 found'));
    expect(screen.getByText('Blue Moon')).toBeVisible();
    expect(screen.getByText('comprehensive, broda')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Add to set' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Proposed entries' })).toBeNull();
  });

  it('a note opens to its text', async () => {
    const note = {
      type: 'tool',
      name: 'read_note',
      summary: 'Read the note: expand',
      failed: false,
      result: { name: 'expand', text: 'List the member words.' },
    };
    await showTurn(turnOf('Hi', [note]));
    await userEvent.setup().click(screen.getByText('Read the note: expand'));
    expect(screen.getByText('List the member words.')).toBeVisible();
  });

  it('a failed tool run shows its message and no rows', async () => {
    const refused = { ...REPORT, summary: 'Invalid theme: no', failed: true, result: { success: false, error: 'x' } };
    await showTurn(turnOf('Hi', [refused]));
    expect(screen.getByText('Invalid theme: no')).toBeVisible();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('the candidates are rows with their length, their status and their partners', async () => {
    await showTurn(turnOf('Hi', [REPORT, text('These fit.')]));
    expect(rows().map((row) => row.textContent)).toEqual([
      'Moon Rocks9pairs with Moon RiverAdd to set',
      'Star Trekker11pairs with Moonlit Walk, not in your setAdd to set',
      'Moonlit Walk11pairs with Star Trekker, not in your setAdd to set',
      'Sun3no partnerAdd to set',
      'moon river9already in the list',
    ]);
  });

  it.each(['duplicate', 'too_short', 'too_long'])('a candidate that is %s cannot be added', async (status) => {
    const result = { entries: [entry(0, 'Moon River', 9, 'orphan'), entry(1, 'Zz', 2, status)], lengths: [] };
    await showTurn(turnOf('Hi', [{ ...REPORT, result }]));
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Add to set' })).toBeNull();
  });

  it('a report on the set alone has no rows', async () => {
    const result = { entries: [entry(0, 'Moon River', 9, 'orphan')], lengths: [{ length: 9, indexes: [0] }] };
    await showTurn(turnOf('Hi', [{ ...REPORT, result }]));
    expect(screen.queryByRole('list', { name: 'Proposed entries' })).toBeNull();
  });

  it('"Add to set" gives the text as the report has it; once it is in the set the row says so and the others stay', async () => {
    const onAdd = vi.fn();
    const turn = turnOf('Hi', [REPORT]);
    const { rerender } = await showTurn(turn, { onAdd });
    await userEvent.setup().click(within(rows()[1]).getByRole('button', { name: 'Add to set' }));
    expect(onAdd.mock.calls).toEqual([['Star Trekker']]);

    const themeSet = { entries: [{ text: 'Moon River' }, { text: 'Star Trekker' }] };
    rerender(<AssistantView {...SET} themeSet={themeSet} chat={chat({ turns: [turn] })} />);
    expect(rows().map((row) => row.textContent)).toEqual([
      'Moon Rocks9pairs with Moon RiverAdd to set',
      'Star Trekker11pairs with Moonlit Walk, not in your setin your set',
      'Moonlit Walk11pairs with Star TrekkerAdd to set',
      'Sun3no partnerAdd to set',
      'moon river9already in the list',
    ]);
  });

  it('an entry of the set that has blanks at its ends is found in it', async () => {
    const turn = turnOf('Hi', [REPORT]);
    await showTurn(turn, { themeSet: { entries: [{ text: 'Moon River' }, { text: ' Star Trekker ' }] } });
    expect(rows()[1]).toHaveTextContent('in your set');
    expect(within(rows()[1]).queryByRole('button')).toBeNull();
  });

  it('"Add to set" is off while the set cannot be changed', async () => {
    await showTurn(turnOf('Hi', [REPORT]), { addDisabled: true });
    screen.getAllByRole('button', { name: 'Add to set' }).forEach((button) => expect(button).toBeDisabled());
  });

  it('works on when the document has no set', async () => {
    const result = { entries: [entry(0, 'Sun', 3, 'orphan')], lengths: [{ length: 3, indexes: [0] }] };
    await showTurn(turnOf('Hi', [{ ...REPORT, result }], { setLength: 0 }), { themeSet: null });
    expect(rows()).toHaveLength(1);
  });

  // The plan's "Found by step 4": a reply that follows a look-up arrives whole, so the wait says so.
  it('after a look-up the wait says that the answer arrives in one piece', async () => {
    statusIs([]);
    const { rerender } = render(
      <AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [text('Let me look.'), REPORT])], running: true })} />
    );
    expect(await screen.findByText(WHOLE)).toBeInTheDocument();
    expect(screen.queryByText('Thinking…')).toBeNull();
    rerender(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [REPORT, REPORT])], running: true })} />);
    expect(screen.getByText(WHOLE)).toBeInTheDocument();
    rerender(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [REPORT, text('Moon')])], running: true })} />);
    expect(screen.queryByText(WHOLE)).toBeNull();
    rerender(<AssistantView {...SET} chat={chat({ turns: [turnOf('Hi', [REPORT])] })} />);
    expect(screen.queryByText(WHOLE)).toBeNull();
  });

  describe('the command buttons', () => {
    it('are the commands of the status, in its order, between the conversation and the input', async () => {
      statusIs([]);
      render(<AssistantView {...SET} chat={chat()} />);
      const box = await input();
      expect(commandButtons().map((button) => button.textContent)).toEqual(['Expand', 'Repair', 'Check', 'Prune']);
      const group = screen.getByRole('group', { name: 'Commands' });
      const log = screen.getByRole('log', { name: 'Conversation' });
      expect(log.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(group.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('there are none when the status lists none', async () => {
      server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [] })));
      render(<AssistantView {...SET} chat={chat()} />);
      await input();
      expect(screen.queryByRole('group', { name: 'Commands' })).toBeNull();
    });

    const off = () => commandButtons().map((button) => button.disabled);

    it('Expand is off until something is typed; the others need a set that is not empty', async () => {
      statusIs([]);
      const { rerender } = render(<AssistantView {...SET} chat={chat()} />);
      await input();
      expect(off()).toEqual([true, false, false, false]);
      rerender(<AssistantView {...SET} chat={chat({ draft: '  ' })} />);
      expect(off()).toEqual([true, false, false, false]);
      rerender(<AssistantView {...SET} chat={chat({ draft: 'rivers' })} />);
      expect(off()).toEqual([false, false, false, false]);
      rerender(<AssistantView {...SET} themeSet={{ entries: [] }} chat={chat({ draft: 'rivers' })} />);
      expect(off()).toEqual([false, true, true, true]);
      rerender(<AssistantView {...SET} themeSet={null} chat={chat({ draft: 'rivers' })} />);
      expect(off()).toEqual([false, true, true, true]);
    });

    it('a set whose every entry is set aside is empty, as the Set view counts it', async () => {
      statusIs([]);
      const aside = { entries: [{ text: 'Moon River', aside: true }] };
      const { rerender } = render(<AssistantView {...SET} themeSet={aside} chat={chat()} />);
      await input();
      expect(off()).toEqual([true, true, true, true]);
      const one = { entries: [...aside.entries, { text: 'Star Trekker' }] };
      rerender(<AssistantView {...SET} themeSet={one} chat={chat()} />);
      expect(off()).toEqual([true, false, false, false]);
    });

    it('all are off while a turn runs', async () => {
      statusIs([]);
      render(<AssistantView {...SET} chat={chat({ draft: 'rivers', turns: [turnOf('Hi', [])], running: true })} />);
      await input();
      expect(off()).toEqual([true, true, true, true]);
    });

    it('a press sends that command and leaves the keyboard in the input', async () => {
      statusIs([]);
      const c = chat();
      render(<AssistantView {...SET} chat={c} />);
      const box = await input();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Check' }));
      expect(c.sendCommand).toHaveBeenCalledWith(CHECK);
      expect(c.send).not.toHaveBeenCalled();
      expect(box).toHaveFocus();
    });

    it('a turn sent by a command shows its name, before what was typed with it', async () => {
      statusIs([]);
      const turns = [turnOf('', [text('Fine.')], { command: 'Check' }), turnOf('rivers', [], { command: 'Expand' })];
      const { container } = render(<AssistantView {...SET} chat={chat({ turns })} />);
      await input();
      const [checked, expanded] = container.querySelectorAll('.assistant-message');
      expect(checked).toHaveTextContent(/^Check$/);
      expect(expanded).toHaveTextContent(/^Expand\s*rivers$/);
    });
  });
});
