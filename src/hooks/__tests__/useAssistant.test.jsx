// The conversation and the running turn, held above the theme panel (theme-assistant spec, section 5).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAssistant } from '../useAssistant';
import { sendAssistantTurn } from '../../api/assistant';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';

vi.mock('../../api/assistant', () => ({ sendAssistantTurn: vi.fn() }));

const THEME = { entries: [{ text: 'Solar Eclipse' }] };
const conversation = (n) => [{ role: 'user', content: `turn ${n}` }];

const NOT_REMEMBERED = /not remembered/;

// Each sent turn, for the test to drive: `say(event)`, then `end()` or `fail(error)`. Like `fetch`, an abort
// makes it fail, with the error the client gives then.
let sent;
beforeEach(() => {
  sent = [];
  sendAssistantTurn.mockReset();
  sendAssistantTurn.mockImplementation(
    (body, onEvent, signal) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new ApiError({ status: 0, code: 'CUT_OFF', message: 'cut' })));
        sent.push({
          body,
          signal,
          say: (event) => act(() => onEvent(event)),
          end: () => act(async () => resolve()),
          fail: (error) => act(async () => reject(error)),
        });
      })
  );
});

const ROWS = [['A', '.', '#'], ['.', '.', '.'], ['#', '.', '.']];
const PROPS = { size: 15, grid: fromCliStrings(ROWS), themeSet: THEME, wordlists: ['comprehensive'], docEpoch: 0 };
const mount = (props = {}) =>
  renderHook((p) => useAssistant(p), {
    initialProps: { ...PROPS, ...props },
  });
const ask = (result, text) => {
  act(() => result.current.setDraft(text));
  act(() => {
    result.current.send();
  });
};

describe('useAssistant', () => {
  it('sends the message with the size, the grid, the set and the lists and nothing else, and empties the input', () => {
    const { result } = mount();
    ask(result, 'What pairs?');
    expect(sent[0].body).toEqual({
      conversation: undefined,
      message: 'What pairs?',
      size: 15,
      grid: ROWS,
      theme: THEME,
      wordlists: ['comprehensive'],
    });
    expect(result.current.draft).toBe('');
    expect(result.current.running).toBe(true);
    expect(result.current.turns).toEqual([
      { message: 'What pairs?', setLength: 1, rows: ['A.#', '...', '#..'], wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null, verdictsEpoch: 0, parts: [], failure: null, unavailable: false },
    ]);
    expect('min_score' in sent[0].body).toBe(false);
  });

  describe('the minimum score', () => {
    it('goes with the turn as min_score, is recorded on the turn, and is returned beside the lists', () => {
      const { result } = mount({ minScore: 50 });
      ask(result, 'What pairs?');
      expect(sent[0].body.min_score).toBe(50);
      expect('minScore' in sent[0].body).toBe(false);
      expect(result.current.turns[0].minScore).toBe(50);
      expect(result.current.minScore).toBe(50);
    });

    it('a minimum of 0 is sent as min_score 0, not left out', () => {
      const { result } = mount({ minScore: 0 });
      ask(result, 'What pairs?');
      expect(sent[0].body.min_score).toBe(0);
    });

    it('a turn keeps the minimum it was sent with when the figure changes', () => {
      const { result, rerender } = mount({ minScore: 50 });
      ask(result, 'One');
      rerender({ ...PROPS, minScore: 0 });
      expect(result.current.turns[0].minScore).toBe(50);
      expect(result.current.minScore).toBe(0);
      expect(result.current.running).toBe(true);
    });

    it('the short-entry cut-off goes with the turn as any_score_up_to, is recorded on it, and is returned', () => {
      const { result, rerender } = mount({ minScore: 50, anyScoreUpTo: 4 });
      ask(result, 'What pairs?');
      expect(sent[0].body.any_score_up_to).toBe(4);
      expect('anyScoreUpTo' in sent[0].body).toBe(false);
      expect(result.current.turns[0].anyScoreUpTo).toBe(4);
      rerender({ ...PROPS, minScore: 50, anyScoreUpTo: 3 });
      expect(result.current.turns[0].anyScoreUpTo).toBe(4);
      expect(result.current.anyScoreUpTo).toBe(3);
    });

    it('with no cut-off sends none and returns null', () => {
      const { result } = mount({ minScore: 50 });
      ask(result, 'What pairs?');
      expect('any_score_up_to' in sent[0].body).toBe(false);
      expect(result.current.anyScoreUpTo).toBeNull();
    });

    it('with no minimum sends none and returns null', () => {
      const { result } = mount();
      ask(result, 'What pairs?');
      expect('min_score' in sent[0].body).toBe(false);
      expect(result.current.minScore).toBeNull();
    });
  });

  it('sends an empty set when the document has none', () => {
    const { result } = mount({ themeSet: null });
    ask(result, 'Hello');
    expect(sent[0].body.theme).toEqual({ entries: [] });
    expect(result.current.turns[0].setLength).toBe(0);
  });

  it('adds each piece to the reply while the turn runs', () => {
    const { result } = mount();
    ask(result, 'What pairs?');
    sent[0].say({ type: 'text', text: 'Moon ' });
    expect(result.current.turns[0].parts).toEqual([{ type: 'text', text: 'Moon ' }]);
    sent[0].say({ type: 'text', text: 'River' });
    expect(result.current.turns[0].parts).toEqual([{ type: 'text', text: 'Moon River' }]);
    expect(result.current.running).toBe(true);
  });

  it('keeps the text and the tool runs in the order they came', () => {
    const { result } = mount();
    ask(result, 'What pairs?');
    const tool = { type: 'tool', name: 'read_note', summary: 'Read the note: expand', result: {}, failed: false };
    sent[0].say({ type: 'text', text: 'Let me look.' });
    sent[0].say(tool);
    sent[0].say({ type: 'text', text: 'Moon ' });
    sent[0].say({ type: 'text', text: 'Rocks' });
    expect(result.current.turns[0].parts).toEqual([
      { type: 'text', text: 'Let me look.' },
      tool,
      { type: 'text', text: 'Moon Rocks' },
    ]);
  });

  it('keeps the length the set had when the turn was sent', () => {
    const { result, rerender } = mount();
    ask(result, 'What pairs?');
    rerender({ ...PROPS, themeSet: { entries: [...THEME.entries, { text: 'Moon Rocks' }] } });
    expect(result.current.turns[0].setLength).toBe(1);
  });

  it('says that a turn ran out of tool rounds, and keeps the conversation as it was before it', async () => {
    const { result } = mount();
    ask(result, 'One');
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    await sent[0].end();
    ask(result, 'Two');
    sent[1].say({ type: 'done', stop: 'limit' });
    await sent[1].end();
    expect(result.current.turns[1].failure).toMatch(/too many/);
    expect(result.current.turns[1].failure).toMatch(NOT_REMEMBERED);
    expect(result.current.draft).toBe('Two');
    ask(result, 'Three');
    expect(sent[2].body.conversation).toEqual(conversation(1));
  });

  it('sends back the conversation of the last turn that ended', async () => {
    const { result } = mount();
    ask(result, 'One');
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    await sent[0].end();
    expect(result.current.running).toBe(false);
    ask(result, 'Two');
    expect(sent[1].body.conversation).toEqual(conversation(1));
    expect(result.current.turns.map((t) => t.message)).toEqual(['One', 'Two']);
  });

  it('shows why a turn failed, and keeps the conversation as it was before it', async () => {
    const { result } = mount();
    ask(result, 'One');
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    await sent[0].end();
    ask(result, 'Two');
    sent[1].say({ type: 'text', text: 'half' });
    sent[1].say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
    await sent[1].end();
    expect(result.current.turns[1]).toMatchObject({ message: 'Two', parts: [{ type: 'text', text: 'half' }] });
    expect(result.current.turns[1].failure).toMatch(/^It broke\. .*not remembered/);
    expect(result.current.draft).toBe('Two');
    expect(result.current.running).toBe(false);
    ask(result, 'Three');
    expect(sent[2].body.conversation).toEqual(conversation(1));
  });

  it.each([
    [new ApiError({ status: 400, code: 'NO_WORDLIST', message: 'No word list is selected' }), 'No word list is selected'],
    [new ApiError({ status: 0, code: 'NETWORK', message: 'fetch failed' }), 'The backend could not be reached.'],
  ])('shows why a turn never began, and puts its message back: %s', async (error, line) => {
    const { result } = mount();
    ask(result, 'One');
    await sent[0].fail(error);
    expect(result.current.turns[0]).toMatchObject({ failure: line, unavailable: false });
    expect(result.current.running).toBe(false);
    expect(result.current.draft).toBe('One');
  });

  it('marks a turn that was refused because the assistant cannot run', async () => {
    const { result } = mount();
    ask(result, 'One');
    await sent[0].fail(new ApiError({ status: 503, code: 'ASSISTANT_UNAVAILABLE', message: 'It cannot run' }));
    expect(result.current.turns[0]).toMatchObject({ failure: 'It cannot run', unavailable: true });
  });

  it('a turn whose stream is cut off is not remembered', async () => {
    const { result } = mount();
    ask(result, 'One');
    await sent[0].fail(new ApiError({ status: 0, code: 'CUT_OFF', message: 'The answer was cut off.' }));
    expect(result.current.turns[0].failure).toMatch(/^The answer was cut off\. .*not remembered/);
    expect(result.current.draft).toBe('One');
  });

  it.each([
    ['declined', /declined/],
    ['cut', /longest/],
    ['something new', /did not finish/],
  ])('a turn that ends with "%s" says so and is not remembered', async (stop, line) => {
    const { result } = mount();
    ask(result, 'One');
    sent[0].say({ type: 'done', stop });
    await sent[0].end();
    expect(result.current.turns[0].failure).toMatch(line);
    expect(result.current.turns[0].failure).toMatch(NOT_REMEMBERED);
    expect(result.current.draft).toBe('One');
    ask(result, 'Two');
    expect(sent[1].body.conversation).toBeUndefined();
  });

  it('a turn that ends well leaves the input as it is', async () => {
    const { result } = mount();
    ask(result, 'One');
    act(() => result.current.setDraft('And now?'));
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    await sent[0].end();
    expect(result.current.draft).toBe('And now?');
    expect(result.current.turns[0].failure).toBeNull();
  });

  it('puts the message back before what was typed meanwhile, and loses neither', async () => {
    const { result } = mount();
    ask(result, 'One');
    act(() => result.current.setDraft('And now?'));
    await sent[0].fail(new ApiError({ status: 0, code: 'NETWORK', message: 'no' }));
    expect(result.current.draft).toBe('One\nAnd now?');
  });

  it('Stop ends the request, keeps what came, and leaves the conversation as it was before the turn', async () => {
    const { result } = mount();
    ask(result, 'One');
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    await sent[0].end();
    ask(result, 'Two');
    sent[1].say({ type: 'text', text: 'half' });
    await act(async () => result.current.stop());

    expect(sent[1].signal.aborted).toBe(true);
    expect(result.current.running).toBe(false);
    expect(result.current.turns[1].parts).toEqual([{ type: 'text', text: 'half' }]);
    expect(result.current.turns[1].failure).toMatch(/^You stopped this answer\. .*not remembered/);
    expect(result.current.draft).toBe('Two');
    ask(result, 'Three');
    expect(sent[2].body.conversation).toEqual(conversation(1));
  });

  it('an event that was on its way when the turn was stopped changes nothing', async () => {
    const { result } = mount();
    ask(result, 'One');
    await act(async () => result.current.stop());
    sent[0].say({ type: 'text', text: 'late' });
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
    expect(result.current.turns[0].parts).toEqual([]);
    ask(result, 'Two');
    expect(sent[1].body.conversation).toBeUndefined();
  });

  it('Stop with no turn running does nothing', () => {
    const { result } = mount();
    act(() => result.current.stop());
    expect(result.current.turns).toEqual([]);
  });

  describe.each([
    ['"New conversation"', ({ result }) => result.current.startOver()],
    ['a replaced document', ({ rerender }) => rerender({ ...PROPS, docEpoch: 1 })],
  ])('%s', (_, startOver) => {
    it('clears the view and forgets the conversation, and keeps what is typed', async () => {
      const hook = mount();
      ask(hook.result, 'One');
      sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
      await sent[0].end();
      act(() => hook.result.current.setDraft('typed'));
      act(() => startOver(hook));
      expect(hook.result.current.turns).toEqual([]);
      expect(hook.result.current.draft).toBe('typed');
      ask(hook.result, 'Two');
      expect(sent[1].body.conversation).toBeUndefined();
    });

    it('stops a running turn, and nothing of that turn reaches the new conversation', async () => {
      const hook = mount();
      const { result } = hook;
      ask(result, 'One');
      act(() => startOver(hook));
      expect(sent[0].signal.aborted).toBe(true);
      expect(result.current.running).toBe(false);

      ask(result, 'Two');
      sent[0].say({ type: 'text', text: 'late' });
      sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
      await sent[0].end();
      expect(result.current.turns).toEqual([
        { message: 'Two', setLength: 1, rows: ['A.#', '...', '#..'], wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null, verdictsEpoch: 0, parts: [], failure: null, unavailable: false },
      ]);
      expect(result.current.draft).toBe('');
      expect(result.current.running).toBe(true);
      sent[1].say({ type: 'done', stop: 'limit' });
      await sent[1].end();
      ask(result, 'Three');
      expect(sent[2].body.conversation).toBeUndefined();
    });

    it('leaves an empty view when the stopped turn ends after it', async () => {
      const hook = mount();
      ask(hook.result, 'One');
      await act(async () => startOver(hook));
      expect(hook.result.current.turns).toEqual([]);
      expect(hook.result.current.draft).toBe('');
    });
  });

  describe('a command', () => {
    const EXPAND = { id: 'expand', label: 'Expand', needs: 'text' };
    const CHECK = { id: 'check', label: 'Check', needs: 'set' };
    const press = (result, command) =>
      act(() => {
        result.current.sendCommand(command);
      });

    it('goes with its id and with what is typed as its message', () => {
      const { result } = mount();
      act(() => result.current.setDraft('rivers'));
      press(result, EXPAND);
      expect(sent[0].body).toEqual({
        conversation: undefined,
        command: 'expand',
        message: 'rivers',
        size: 15,
        grid: ROWS,
        theme: THEME,
        wordlists: ['comprehensive'],
      });
      expect(result.current.draft).toBe('');
      expect(result.current.turns).toEqual([
        { command: 'Expand', message: 'rivers', setLength: 1, rows: ['A.#', '...', '#..'], wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null, verdictsEpoch: 0, parts: [], failure: null, unavailable: false },
      ]);
    });

    it('that needs only the set goes with nothing typed', () => {
      const { result } = mount();
      press(result, CHECK);
      expect(sent[0].body.command).toBe('check');
      expect(sent[0].body.message).toBe('');
      expect(result.current.turns[0]).toMatchObject({ command: 'Check', message: '' });
      expect(result.current.running).toBe(true);
    });

    it('is not sent without what it needs, nor while a turn runs', () => {
      const { result } = mount();
      press(result, EXPAND);
      act(() => result.current.setDraft('  '));
      press(result, EXPAND);
      expect(sent).toHaveLength(0);

      const empty = mount({ themeSet: { entries: [] } });
      press(empty.result, CHECK);
      const none = mount({ themeSet: null });
      press(none.result, CHECK);
      expect(sent).toHaveLength(0);

      press(result, CHECK);
      press(result, CHECK);
      expect(sent).toHaveLength(1);
    });

    it('that needs the set is not sent while every entry is set aside', () => {
      const aside = [
        { text: 'Moon River', aside: true },
        { text: 'Star Trekker', aside: true },
      ];
      const none = mount({ themeSet: { entries: aside } });
      press(none.result, CHECK);
      expect(sent).toHaveLength(0);

      const one = mount({ themeSet: { entries: [...aside, { text: 'Blue Moon' }] } });
      press(one.result, CHECK);
      expect(sent).toHaveLength(1);
      // The candidates of a report are still counted from every entry, set aside or not.
      expect(one.result.current.turns[0].setLength).toBe(3);
    });

    it('that needs the grid goes once a square holds a letter or is black', () => {
      const BLACKS = { id: 'black-squares', label: 'Black squares', needs: 'grid' };
      const blank = mount({ grid: fromCliStrings([['.', '.'], ['.', '.']]), themeSet: null });
      press(blank.result, BLACKS);
      expect(sent).toHaveLength(0);

      const lettered = mount({ grid: fromCliStrings([['.', 'A'], ['.', '.']]), themeSet: null });
      press(lettered.result, BLACKS);
      const blackened = mount({ grid: fromCliStrings([['.', '.'], ['#', '.']]), themeSet: null });
      press(blackened.result, BLACKS);
      expect(sent.map(({ body }) => body.command)).toEqual(['black-squares', 'black-squares']);
    });

    it('that needs an area goes once one is chosen on the grid', () => {
      const fill = { id: 'fill-area', label: 'Fill this area', needs: 'area' };
      const { result, rerender } = mount();
      act(() => {
        result.current.sendCommand(fill);
      });
      expect(sent).toHaveLength(0);
      rerender({ ...PROPS, area: { top: 0, left: 0, bottom: 1, right: 1 } });
      act(() => {
        result.current.sendCommand(fill);
      });
      expect(sent[0].body).toMatchObject({ command: 'fill-area', area: { top: 0, left: 0, bottom: 1, right: 1 } });
    });

    it('a message typed without one names no command', () => {
      const { result } = mount();
      ask(result, 'What pairs?');
      expect('command' in sent[0].body && sent[0].body.command !== undefined).toBe(false);
      expect(result.current.turns[0].command).toBeUndefined();
    });

    it('that failed with nothing typed leaves what was typed meanwhile as it is', async () => {
      const { result } = mount();
      press(result, CHECK);
      act(() => result.current.setDraft('and the last two?'));
      await sent[0].fail(new ApiError({ status: 500, code: 'X', message: 'It broke.' }));
      expect(result.current.draft).toBe('and the last two?');
    });
  });

  describe('what the grid says with each message', () => {
    // ROWS, numbered as the app numbers it: 1 starts the across word AB and the down word A. at column 0; 2 the
    // down word at column 1.
    const numbered = (...locks) => {
      const grid = fromCliStrings(ROWS);
      grid[0][0].number = 1;
      grid[0][1].number = 2;
      locks.forEach(([r, c]) => {
        grid[r][c] = { ...grid[r][c], isThemeLocked: true };
      });
      return grid;
    };

    it('sends the locked squares as [row, col] from 0, in reading order, empty ones too', () => {
      const { result } = mount({ grid: numbered([1, 1], [0, 0], [0, 1]) });
      ask(result, 'Hello');
      expect(sent[0].body.locked).toEqual([[0, 0], [0, 1], [1, 1]]);
    });

    it.each([
      [{ row: 1, col: 1, direction: 'down' }, '2 Down'],
      [{ row: 0, col: 1, direction: 'across' }, '1 Across'],
      [{ row: 1, col: 0, direction: 'down' }, '1 Down'],
    ])('sends the label the app shows for the selected entry: %j', (selectedCell, label) => {
      const { result } = mount({ grid: numbered(), selectedCell });
      ask(result, 'One');
      expect(sent[0].body.selected).toBe(label);
    });

    it('sends neither key when there is no lock and no selection', () => {
      const { result } = mount({ grid: numbered() });
      ask(result, 'Hello');
      expect(sent[0].body.locked).toBeUndefined();
      expect(sent[0].body.selected).toBeUndefined();
    });

    it('sends no selection for a black square', () => {
      const { result } = mount({ grid: numbered(), selectedCell: { row: 0, col: 2, direction: 'across' } });
      ask(result, 'Hello');
      expect(sent[0].body.selected).toBeUndefined();
    });

    it('sends no selection for a square that is alone in its direction, though a word of the other direction numbers it', () => {
      const grid = fromCliStrings([['.', '#', '.'], ['.', '#', '.'], ['.', '.', '.']]);
      grid[0][0].number = 1;
      const { result } = mount({ grid, selectedCell: { row: 0, col: 0, direction: 'across' } });
      ask(result, 'Hello');
      expect(sent[0].body.selected).toBeUndefined();
    });

    it('sends no selection while the grid is not numbered', () => {
      const { result } = mount({ selectedCell: { row: 0, col: 0, direction: 'across' } });
      ask(result, 'Hello');
      expect(sent[0].body.selected).toBeUndefined();
    });

    it('sends the area chosen on the grid, and no key without one', () => {
      const area = { top: 0, left: 1, bottom: 2, right: 2 };
      const chosen = mount({ area });
      ask(chosen.result, 'Fill it');
      expect(sent[0].body.area).toEqual(area);
      const none = mount({ area: null });
      ask(none.result, 'Hello');
      expect(sent[1].body).not.toHaveProperty('area');
    });

    it('a command sends them too', () => {
      const { result } = mount({ grid: numbered([0, 0]), selectedCell: { row: 0, col: 1, direction: 'down' } });
      act(() => {
        result.current.sendCommand({ id: 'check', label: 'Check', needs: 'set' });
      });
      expect(sent[0].body).toMatchObject({ command: 'check', locked: [[0, 0]], selected: '2 Down' });
    });
  });

  describe('the state each message was sent with', () => {
    const STATE = { type: 'state', summary: '1 across word, 2 down words', read: true };

    it('keeps the state event on the turn it came with, and an earlier turn keeps its own', async () => {
      const { result } = mount();
      ask(result, 'One');
      sent[0].say(STATE);
      sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
      await sent[0].end();
      expect(result.current.turns[0].state).toEqual({ summary: STATE.summary, read: true });
      ask(result, 'Two');
      sent[1].say({ type: 'state', summary: 'The grid could not be read: it is broken.', read: false });
      expect(result.current.turns[1].state).toEqual({ summary: 'The grid could not be read: it is broken.', read: false });
      expect(result.current.turns[0].state).toEqual({ summary: STATE.summary, read: true });
    });

    it('has none on a turn that got no state event', async () => {
      const { result } = mount();
      ask(result, 'One');
      sent[0].say({ type: 'text', text: 'Hi' });
      expect(result.current.turns[0].state).toBeUndefined();
    });
  });

  describe('what the conversation has cost', () => {
    const used = (cost) => ({ type: 'usage', input: 10, output: 5, cache_write: 0, cache_read: 0, cost });

    it('is nothing before the first usage, and adds up every usage of every turn', async () => {
      const { result } = mount();
      expect(result.current.cost).toBeNull();
      ask(result, 'One');
      expect(result.current.cost).toBeNull();
      sent[0].say(used(0.1));
      sent[0].say(used(0.05));
      expect(result.current.cost).toBeCloseTo(0.15);
      sent[0].say({ type: 'done', stop: 'end', conversation: conversation(1) });
      await sent[0].end();
      ask(result, 'Two');
      sent[1].say(used(0.27));
      expect(result.current.cost).toBeCloseTo(0.42);
    });

    it('counts a turn that ended in an error, a refusal to finish, or a stop, after a usage', async () => {
      const { result } = mount();
      ask(result, 'One');
      sent[0].say(used(0.1));
      sent[0].say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
      await sent[0].end();
      ask(result, 'Two');
      sent[1].say(used(0.2));
      sent[1].say({ type: 'done', stop: 'limit' });
      await sent[1].end();
      ask(result, 'Three');
      sent[2].say(used(0.3));
      await act(async () => result.current.stop());
      expect(result.current.cost).toBeCloseTo(0.6);
    });

    describe.each([
      ['"New conversation"', ({ result }) => result.current.startOver()],
      ['a replaced document', ({ rerender }) => rerender({ ...PROPS, docEpoch: 1 })],
    ])('%s', (_, startOver) => {
      it('starts the sum again, and a late usage of the old conversation is not in it', async () => {
        const hook = mount();
        ask(hook.result, 'One');
        sent[0].say(used(0.4));
        expect(hook.result.current.cost).toBeCloseTo(0.4);
        act(() => startOver(hook));
        expect(hook.result.current.cost).toBeNull();
        sent[0].say(used(0.5));
        expect(hook.result.current.cost).toBeNull();
        ask(hook.result, 'Two');
        sent[1].say(used(0.01));
        expect(hook.result.current.cost).toBeCloseTo(0.01);
      });
    });
  });

  describe('the thinking', () => {
    const think = (words) => ({ type: 'thinking', text: words });
    const text = (words) => ({ type: 'text', text: words });
    const look = (name) => ({ type: 'tool', name, summary: `Ran ${name}`, result: {}, failed: false });
    const hear = (...events) => events.forEach((event) => sent[sent.length - 1].say(event));
    const parts = (result, turn = 0) => result.current.turns[turn].parts;

    it('pieces that follow one another are one part', () => {
      const { result } = mount();
      ask(result, 'One');
      hear(think('Which '), think('pairs?'));
      expect(parts(result)).toEqual([think('Which pairs?')]);
      hear(think('\n\nThe rivers.'));
      expect(parts(result)).toEqual([think('Which pairs?\n\nThe rivers.')]);
    });

    it('stands in its place before, between and after the look-ups', () => {
      const { result } = mount();
      ask(result, 'One');
      hear(think('a'), look('one'), think('b'), think('c'), look('two'), think('d'), text('Done.'));
      expect(parts(result)).toEqual([think('a'), look('one'), think('bc'), look('two'), think('d'), text('Done.')]);
    });

    it('parts two texts and is not joined to either', () => {
      const { result } = mount();
      ask(result, 'One');
      hear(text('Let me see.'), think('Hm.'), text('Yes.'));
      expect(parts(result)).toEqual([text('Let me see.'), think('Hm.'), text('Yes.')]);
    });

    it.each([
      ['stopped', (result) => act(async () => result.current.stop())],
      [
        'failed',
        async () => {
          hear({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
          await sent[1].end();
        },
      ],
      ['cut off', () => sent[1].fail(new ApiError({ status: 0, code: 'CUT_OFF', message: 'Cut.' }))],
    ])('stays on a turn that %s before any text, and that turn is not remembered', async (_how, finish) => {
      const { result } = mount();
      ask(result, 'One');
      hear({ type: 'done', stop: 'end', conversation: conversation(1) });
      await sent[0].end();
      ask(result, 'Two');
      hear(think('First.'), look('one'), think('Second.'));
      await finish(result);

      expect(result.current.running).toBe(false);
      expect(result.current.turns[1].failure).toMatch(NOT_REMEMBERED);
      expect(parts(result, 1)).toEqual([think('First.'), look('one'), think('Second.')]);
      ask(result, 'Three');
      expect(sent[2].body.conversation).toEqual(conversation(1));
    });

    it('that was on its way when the turn was stopped is not added', async () => {
      const { result } = mount();
      ask(result, 'One');
      hear(think('Early.'));
      await act(async () => result.current.stop());
      hear(think(' Late.'));
      expect(parts(result)).toEqual([think('Early.')]);
    });
  });

  it('sends nothing blank, and no second turn while one runs', () => {
    const { result } = mount();
    ask(result, '  \n');
    expect(sent).toHaveLength(0);
    ask(result, 'One');
    ask(result, 'Two');
    expect(sent).toHaveLength(1);
    expect(result.current.draft).toBe('Two');
  });
});
