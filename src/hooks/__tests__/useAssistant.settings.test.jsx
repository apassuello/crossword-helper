// The Assistant's model and effort: the constructor's choice, what a turn sends, and what each turn ran on.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useAssistant } from '../useAssistant';
import { sendAssistantTurn } from '../../api/assistant';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';

vi.mock('../../api/assistant', () => ({ sendAssistantTurn: vi.fn() }));

const MODEL_KEY = 'crossword_assistant_model';
const EFFORT_KEY = 'crossword_assistant_effort';
const RAN_ON = ['model', 'effort', 'cost', 'tokens'];

// The test setup's localStorage is a bare mock: give it somewhere to keep things.
let store;
// Each sent turn, for the test to drive, as in useAssistant.test.jsx.
let sent;
beforeEach(() => {
  sessionStorage.clear();
  store = new Map();
  global.localStorage.getItem.mockImplementation((key) => (store.has(key) ? store.get(key) : null));
  global.localStorage.setItem.mockImplementation((key, value) => {
    store.set(key, String(value));
  });
  global.localStorage.removeItem.mockImplementation((key) => {
    store.delete(key);
  });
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

const PROPS = {
  size: 15,
  grid: fromCliStrings([['A', '.', '#'], ['.', '.', '.'], ['#', '.', '.']]),
  themeSet: { entries: [{ text: 'Solar Eclipse' }] },
  wordlists: ['comprehensive'],
  docEpoch: 0,
};
const mount = (props = {}) => renderHook((p) => useAssistant(p), { initialProps: { ...PROPS, ...props } });

const choose = (result, model, effort) =>
  act(() => {
    result.current.setModel(model);
    result.current.setEffort(effort);
  });
const ask = (result, words) => {
  act(() => result.current.setDraft(words));
  act(() => {
    result.current.send();
  });
  return sent[sent.length - 1];
};
const conversation = (n) => [{ role: 'user', content: `turn ${n}` }];
const used = (over = {}) => ({
  type: 'usage',
  model: 'claude-opus-5-5',
  effort: 'high',
  input: 1000,
  output: 200,
  cache_write: 30,
  cache_read: 4,
  cost: 0.1,
  ...over,
});
const endWell = async (turn, n = 1) => {
  turn.say({ type: 'done', stop: 'end', conversation: conversation(n) });
  await turn.end();
};

describe('the choice of model and effort', () => {
  it('is null until chosen', () => {
    const { result } = mount();
    expect(result.current.model).toBeNull();
    expect(result.current.effort).toBeNull();
    choose(result, 'claude-sonnet-5-6', 'low');
    expect(result.current.model).toBe('claude-sonnet-5-6');
    expect(result.current.effort).toBe('low');
  });

  it('is written to this browser as JSON, under a key for each', () => {
    const { result } = mount();
    choose(result, 'claude-sonnet-5-6', 'low');
    expect(store.get(MODEL_KEY)).toBe('"claude-sonnet-5-6"');
    expect(store.get(EFFORT_KEY)).toBe('"low"');
  });

  it('is there from the first render when this browser holds one', () => {
    store.set(MODEL_KEY, '"claude-fable-5-2"');
    store.set(EFFORT_KEY, '"medium"');
    const { result } = mount({ docId: 'a' });
    expect(result.current.model).toBe('claude-fable-5-2');
    expect(result.current.effort).toBe('medium');
  });

  it('is there after a reload, and on another puzzle', () => {
    const first = mount({ docId: 'a' });
    choose(first.result, 'claude-sonnet-5-6', 'low');
    first.unmount();

    const second = mount({ docId: 'b' });
    expect(second.result.current.model).toBe('claude-sonnet-5-6');
    expect(second.result.current.effort).toBe('low');
  });

  it.each([
    ['"New conversation"', ({ result }) => act(() => result.current.startOver())],
    ['opening another puzzle', ({ rerender }) => rerender({ ...PROPS, docEpoch: 1, docId: 'b' })],
    ['a save under a new id', ({ rerender }) => rerender({ ...PROPS, docId: 'c' })],
  ])('is not changed by %s', async (_, change) => {
    const hook = mount({ docId: 'a' });
    choose(hook.result, 'claude-sonnet-5-6', 'low');
    await endWell(ask(hook.result, 'One'));
    change(hook);
    expect(hook.result.current.model).toBe('claude-sonnet-5-6');
    expect(hook.result.current.effort).toBe('low');
    const next = ask(hook.result, 'Two');
    expect(next.body.model).toBe('claude-sonnet-5-6');
    expect(next.body.effort).toBe('low');
  });
});

describe('what a turn sends', () => {
  it.each([
    ['typed', (result) => ask(result, 'What pairs?')],
    ['sent by a command button', (result) => act(() => void result.current.sendCommand({ id: 'check', label: 'Check', needs: 'set' }))],
    [
      'sent by Ask',
      (result) =>
        act(() => void result.current.sendCommand({ label: 'Add a word', next: { step: 'theme', text: 'Add a word' } })),
    ],
  ])('holds the chosen model and effort when the turn is %s', (_, press) => {
    const { result } = mount();
    choose(result, 'claude-sonnet-5-6', 'low');
    press(result);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.model).toBe('claude-sonnet-5-6');
    expect(sent[0].body.effort).toBe('low');
  });

  // `toBeUndefined` and not `toBe(null)`: the client drops an undefined value from the body, and sends a null one.
  it('leaves out whichever is not chosen, or no longer chosen', async () => {
    const { result } = mount();
    await endWell(ask(result, 'One'));
    expect(sent[0].body.model).toBeUndefined();
    expect(sent[0].body.effort).toBeUndefined();

    act(() => result.current.setModel('claude-sonnet-5-6'));
    await endWell(ask(result, 'Two'));
    expect(sent[1].body.model).toBe('claude-sonnet-5-6');
    expect(sent[1].body.effort).toBeUndefined();

    choose(result, null, 'medium');
    await endWell(ask(result, 'Three'));
    expect(sent[2].body.model).toBeUndefined();
    expect(sent[2].body.effort).toBe('medium');

    act(() => result.current.setEffort(null));
    ask(result, 'Four');
    expect(sent[3].body.model).toBeUndefined();
    expect(sent[3].body.effort).toBeUndefined();
  });

  it('does not touch the running turn when the choice changes, and counts from the next message', async () => {
    const { result } = mount();
    choose(result, 'claude-sonnet-5-6', 'low');
    const first = ask(result, 'One');
    choose(result, 'claude-fable-5-2', 'medium');
    expect(first.signal.aborted).toBe(false);
    expect(result.current.running).toBe(true);
    expect(sent).toHaveLength(1);
    expect(first.body.model).toBe('claude-sonnet-5-6');
    expect(first.body.effort).toBe('low');

    first.say(used({ model: 'claude-sonnet-5-6', effort: 'low' }));
    await endWell(first);
    expect(result.current.turns[0].model).toBe('claude-sonnet-5-6');
    expect(result.current.turns[0].effort).toBe('low');

    const second = ask(result, 'Two');
    expect(second.body.model).toBe('claude-fable-5-2');
    expect(second.body.effort).toBe('medium');
    expect(result.current.turns[0].model).toBe('claude-sonnet-5-6');
  });
});

describe('what a turn ran on', () => {
  // Two requests. The last one's four counts add up to 61012; both together to 118992; the last one without
  // input, output, cache_write or cache_read to 61000, 60412, 57612 or 4012.
  const FIRST = { input: 50000, output: 80, cache_write: 7000, cache_read: 900, cost: 0.1 };
  const LAST = { input: 12, output: 600, cache_write: 3400, cache_read: 57000, cost: 0.05 };
  const OPUS_56 = { model: 'claude-opus-5-6', effort: 'medium' };

  it('has the model and effort its usage events name, their cost added up, and the tokens of the last one', async () => {
    const { result } = mount();
    const turn = ask(result, 'One');
    turn.say(used({ ...OPUS_56, ...FIRST }));
    turn.say(used({ ...OPUS_56, ...LAST }));
    await endWell(turn);
    expect(result.current.turns[0].model).toBe('claude-opus-5-6');
    expect(result.current.turns[0].effort).toBe('medium');
    expect(result.current.turns[0].cost).toBeCloseTo(0.15, 6);
    expect(result.current.turns[0].tokens).toBe(61012);
    expect(result.current.cost).toBeCloseTo(0.15, 6);
    // Nothing was chosen: what the turn ran on is not a choice.
    expect(result.current.model).toBeNull();
    expect(result.current.effort).toBeNull();
  });

  it('has its own cost, the conversation going on adding up all of them', async () => {
    const { result } = mount();
    const one = ask(result, 'One');
    one.say(used({ cost: 0.1 }));
    await endWell(one);
    const two = ask(result, 'Two');
    two.say(used({ model: 'claude-fable-5-2', effort: 'low', cost: 0.27 }));
    await endWell(two, 2);
    expect(result.current.turns.map((t) => t.model)).toEqual(['claude-opus-5-5', 'claude-fable-5-2']);
    expect(result.current.turns[0].cost).toBeCloseTo(0.1, 6);
    expect(result.current.turns[1].cost).toBeCloseTo(0.27, 6);
    expect(result.current.cost).toBeCloseTo(0.37, 6);
  });

  it.each([
    [
      'ends in an error',
      async (turn) => {
        turn.say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
        await turn.end();
      },
    ],
    ['is stopped', (turn, result) => act(async () => result.current.stop())],
    [
      'runs out of tool rounds',
      async (turn) => {
        turn.say({ type: 'done', stop: 'limit' });
        await turn.end();
      },
    ],
    ['is cut off', (turn) => turn.fail(new ApiError({ status: 0, code: 'CUT_OFF', message: 'Cut.' }))],
  ])('keeps the four when it %s after a request', async (_, finish) => {
    const { result } = mount();
    const turn = ask(result, 'One');
    turn.say(used({ ...OPUS_56, ...LAST }));
    await finish(turn, result);
    expect(result.current.turns[0].failure).toBeTruthy();
    expect(result.current.turns[0]).toMatchObject({ ...OPUS_56, tokens: 61012 });
    expect(result.current.turns[0].cost).toBeCloseTo(0.05, 6);
  });

  it('has none of the four without a usage event, whatever is chosen', async () => {
    const { result } = mount();
    choose(result, 'claude-sonnet-5-6', 'low');
    await ask(result, 'One').fail(new ApiError({ status: 400, code: 'NO_WORDLIST', message: 'No word list' }));
    await endWell(ask(result, 'Two'));
    const third = ask(result, 'Three');
    third.say(used({ model: 'claude-sonnet-5-6', effort: 'low' }));
    await endWell(third, 3);
    const [refused, silent, ran] = result.current.turns;
    RAN_ON.forEach((key) => {
      expect(key in refused).toBe(false);
      expect(key in silent).toBe(false);
      expect(key in ran).toBe(true);
    });
  });

  it('comes back with a kept conversation, and leaves the choice as it is', async () => {
    const first = mount({ docId: 'a' });
    const one = ask(first.result, 'One');
    one.say(used({ ...OPUS_56, ...FIRST }));
    one.say(used({ ...OPUS_56, ...LAST }));
    await endWell(one);
    const two = ask(first.result, 'Two');
    two.say(used({ model: 'claude-fable-5-2', effort: 'low', ...FIRST }));
    two.say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
    await two.end();
    choose(first.result, 'claude-sonnet-5-6', 'high');
    first.unmount();

    // As App does after a reload: a new id first, then the saved grid replaces the document and the id at once.
    const back = mount({ docId: 'fresh' });
    back.rerender({ ...PROPS, docEpoch: 1, docId: 'a' });
    await waitFor(() => expect(back.result.current.turns).toHaveLength(2));
    const [good, failed] = back.result.current.turns;
    expect(good).toMatchObject({ restored: true, ...OPUS_56, tokens: 61012 });
    expect(good.cost).toBeCloseTo(0.15, 6);
    expect(failed).toMatchObject({ restored: true, model: 'claude-fable-5-2', effort: 'low', tokens: 57980 });
    expect(failed.cost).toBeCloseTo(0.1, 6);
    expect(back.result.current.model).toBe('claude-sonnet-5-6');
    expect(back.result.current.effort).toBe('high');
  });
});
