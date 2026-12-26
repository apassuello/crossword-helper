// Where the assistant's conversations are kept, one for each puzzle
// (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as store from '../assistantStore';
import { PREFIX, breakStorage, limitStorage, refuseStorage, storedKeys, storedSize } from '../../__tests__/assistantKeptHelpers';

const turn = (message, reply = 'Answer.') => ({
  message,
  setLength: 1,
  rows: ['A.#', '...', '#..'],
  wordlists: ['comprehensive'],
  minScore: null,
  anyScoreUpTo: null,
  verdictsEpoch: 0,
  parts: [{ type: 'text', text: reply }],
  failure: null,
  unavailable: false,
});
const record = (message, { reply, cost = 0.2 } = {}) => ({
  turns: [turn(message, reply)],
  conversation: [{ role: 'user', content: message }],
  cost,
});
const long = (message, letters = 2000) => record(message, { reply: 'x'.repeat(letters) });

// The page does not say whether the store or the hook marks a turn as `restored`.
const recalled = (id) => {
  const kept = store.recall(id);
  return kept && { ...kept, turns: kept.turns.map(({ restored, ...rest }) => rest) };
};
const messageOf = (id) => store.recall(id)?.turns[0].message ?? null;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('keeping a conversation', () => {
  it('gives back what was kept: the turns, the conversation and the cost, and says it was kept', () => {
    expect(store.keep('a', record('one'))).toBe(true);
    expect(recalled('a')).toEqual(record('one'));
  });

  it('gives back a conversation with no cost and nothing to send on, as after a first turn that failed', () => {
    const failed = { ...turn('one'), parts: [], failure: 'The backend could not be reached.' };
    expect(store.keep('a', { turns: [failed], conversation: undefined, cost: null })).toBe(true);
    const kept = recalled('a');
    expect(kept.turns).toEqual([failed]);
    expect(kept.conversation ?? null).toBeNull();
    expect(kept.cost).toBeNull();
  });

  it('has each puzzle its own, and keeping one again replaces only that one', () => {
    store.keep('a', record('one', { cost: 0.1 }));
    store.keep('b', record('two', { cost: 0.5 }));
    expect(recalled('a')).toEqual(record('one', { cost: 0.1 }));
    expect(recalled('b')).toEqual(record('two', { cost: 0.5 }));
    store.keep('a', record('three', { cost: 0.3 }));
    expect(recalled('a')).toEqual(record('three', { cost: 0.3 }));
    expect(recalled('b')).toEqual(record('two', { cost: 0.5 }));
  });

  it('recalls nothing for a puzzle that has none', () => {
    store.keep('a', record('one'));
    expect(recalled('a')).not.toBeNull();
    expect(store.recall('b')).toBeNull();
  });

  it('uses sessionStorage, one key for each puzzle, each starting with crossword_assistant:', () => {
    global.localStorage.setItem.mockClear();
    store.keep('a', record('one'));
    expect(storedKeys()).toHaveLength(1);
    store.keep('a', record('again'));
    expect(storedKeys()).toHaveLength(1);
    store.keep('b', record('two'));
    expect(storedKeys()).toHaveLength(2);
    expect(storedKeys().filter((key) => key.startsWith(PREFIX))).toHaveLength(2);
    expect(global.localStorage.setItem).not.toHaveBeenCalled();
  });

  it('reads what is kept from sessionStorage, so it is there for a page loaded anew', async () => {
    store.keep('a', record('one'));
    vi.resetModules();
    const anew = await import('../assistantStore');
    expect(anew.recall('a')?.turns[0].message).toBe('one');
    sessionStorage.clear();
    expect(anew.recall('a')).toBeNull();
  });
});

describe('moving and forgetting', () => {
  it('moves a conversation to the new id, and the old one has none', () => {
    store.keep('a', record('one'));
    store.keep('c', record('other'));
    store.move('a', 'b');
    expect(recalled('b')).toEqual(record('one'));
    expect(store.recall('a')).toBeNull();
    expect(recalled('c')).toEqual(record('other'));
    expect(storedKeys()).toHaveLength(2);
  });

  it('moving a puzzle that has none keeps nothing under the new id', () => {
    store.keep('c', record('other'));
    expect(() => store.move('a', 'b')).not.toThrow();
    expect(store.recall('b')).toBeNull();
    expect(recalled('c')).toEqual(record('other'));
  });

  it('forgets one puzzle and leaves the others', () => {
    store.keep('a', record('one'));
    store.keep('b', record('two'));
    store.forget('a');
    expect(store.recall('a')).toBeNull();
    expect(recalled('b')).toEqual(record('two'));
    expect(storedKeys()).toHaveLength(1);
    expect(() => store.forget('never kept')).not.toThrow();
  });

  it('never removes a key that is not its own', () => {
    const foreign = { other_app: 'mine', crossword_assistant_notes: 'mine too', crossword_saved_grids: '[]' };
    Object.entries(foreign).forEach(([key, value]) => sessionStorage.setItem(key, value));
    store.keep('a', record('one'));
    store.move('a', 'b');
    expect(messageOf('b')).toBe('one');
    store.forget('b');
    expect(store.recall('b')).toBeNull();
    Object.entries(foreign).forEach(([key, value]) => expect(sessionStorage.getItem(key)).toBe(value));
  });
});

describe('a kept record that cannot be read', () => {
  /** Keeps `a`, then puts `spoil(its value)` in its place, found as the one key that keeping it added. */
  const spoilA = (spoil) => {
    store.keep('b', record('two'));
    const before = storedKeys();
    store.keep('a', record('one'));
    const [key] = storedKeys().filter((name) => !before.includes(name));
    expect(recalled('a')).toEqual(record('one'));
    sessionStorage.setItem(key, spoil(sessionStorage.getItem(key)));
  };

  it.each([
    ['is no JSON', () => 'not json'],
    ['is empty', () => ''],
    ['is cut short', (value) => value.slice(0, Math.floor(value.length / 2))],
    ['is null', () => 'null'],
    ['is a number', () => '42'],
    ['is a string', () => '"a conversation"'],
    ['is true', () => 'true'],
    ['is an empty list', () => '[]'],
    ['is an empty object', () => '{}'],
    ['has turns that are no list', () => '{"turns":"none"}'],
    ['has a turn with nothing in it', () => '{"turns":[{}]}'],
    ['has a turn that is null', () => '{"turns":[null]}'],
    ['has a turn that is a string', () => '{"turns":["x"]}'],
    [
      'has a good turn followed by a bad one',
      (value) => {
        const record = JSON.parse(value);
        return JSON.stringify({ ...record, turns: [...record.turns, {}] });
      },
    ],
    [
      'has a turn whose parts are no list',
      (value) => {
        const record = JSON.parse(value);
        return JSON.stringify({ ...record, turns: [{ ...record.turns[0], parts: 'none' }] });
      },
    ],
  ])('counts as none when it %s', (_, spoil) => {
    spoilA(spoil);
    expect(store.recall('a')).toBeNull();
    expect(recalled('b')).toEqual(record('two'));
    expect(store.keep('a', record('again'))).toBe(true);
    expect(recalled('a')).toEqual(record('again'));
  });
});

describe('when there is no room', () => {
  const FOREIGN = { other_app: 'y'.repeat(3000), crossword_assistant_notes: 'mine' };
  let clock;
  // Each write has a time of its own, so which one is longest unchanged is never a tie.
  const keepAt = (id, kept) => {
    clock += 60_000;
    vi.setSystemTime(clock);
    return store.keep(id, kept);
  };
  const foreignIsThere = () =>
    Object.entries(FOREIGN).forEach(([key, value]) => expect(sessionStorage.getItem(key)).toBe(value));
  const have = (...ids) => ids.map((id) => store.recall(id) !== null);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    clock = Date.UTC(2026, 11, 26, 12, 0, 0);
    Object.entries(FOREIGN).forEach(([key, value]) => sessionStorage.setItem(key, value));
  });

  it('drops the other puzzle longest unchanged, and only that one, to make room for one more', () => {
    keepAt('a', long('a'));
    keepAt('b', long('b'));
    keepAt('c', long('c'));
    keepAt('a', long('a again'));
    limitStorage(storedSize() + 500);
    expect(() => sessionStorage.setItem('probe', 'z'.repeat(1000))).toThrow('quota');

    expect(keepAt('d', long('d'))).toBe(true);
    expect(have('a', 'b', 'c', 'd')).toEqual([true, false, true, true]);
    expect(messageOf('a')).toBe('a again');
    foreignIsThere();
  });

  it('drops as many as are needed, longest unchanged first', () => {
    keepAt('a', long('a'));
    keepAt('b', long('b'));
    keepAt('c', long('c'));
    limitStorage(storedSize() + 200);

    expect(keepAt('d', long('d', 4000))).toBe(true);
    expect(have('a', 'b', 'c', 'd')).toEqual([false, false, true, true]);
    foreignIsThere();
  });

  it('drops nothing when a conversation takes the room of its own older version', () => {
    keepAt('a', long('a'));
    keepAt('b', long('b'));
    limitStorage(storedSize() + 200);

    expect(keepAt('a', long('a2'))).toBe(true);
    expect(have('a', 'b')).toEqual([true, true]);
    expect(messageOf('a')).toBe('a2');
  });

  it('drops the other one when a conversation has grown past the room of its older version', () => {
    keepAt('a', long('a'));
    keepAt('b', long('b'));
    limitStorage(storedSize() + 200);

    expect(keepAt('a', long('a grown', 3000))).toBe(true);
    expect(have('a', 'b')).toEqual([true, false]);
    expect(messageOf('a')).toBe('a grown');
    foreignIsThere();
  });

  it('returns false for one that does not fit alone, and leaves no older version of it', () => {
    keepAt('a', record('small'));
    keepAt('b', record('other'));
    limitStorage(storedSize() + 1000);

    expect(keepAt('a', long('too long', 20_000))).toBe(false);
    expect(store.recall('a')).toBeNull();
    foreignIsThere();
    expect(keepAt('a', record('small again'))).toBe(true);
    expect(messageOf('a')).toBe('small again');
  });

  it('leaves the other puzzles as they were when one does not fit even alone', () => {
    keepAt('b', long('b'));
    keepAt('c', long('c', 500));
    keepAt('a', record('small'));
    limitStorage(storedSize() + 1000);

    expect(keepAt('a', long('too long', 20_000))).toBe(false);
    expect(recalled('b')).toEqual(long('b'));
    expect(recalled('c')).toEqual(long('c', 500));
    expect(store.recall('a')).toBeNull();
    foreignIsThere();
  });
});

describe('a browser that refuses storage', () => {
  it.each([
    ['reading sessionStorage throws', refuseStorage],
    ['every method of it throws', breakStorage],
  ])('when %s: nothing throws, keep returns false and recall null', (_, block) => {
    expect(store.keep('a', record('one'))).toBe(true);
    const back = block();
    expect(() => window.sessionStorage.getItem('any')).toThrow();

    expect(store.keep('a', record('two'))).toBe(false);
    expect(store.recall('a')).toBeNull();
    expect(() => store.move('a', 'b')).not.toThrow();
    expect(() => store.forget('a')).not.toThrow();

    back();
    expect(store.keep('c', record('three'))).toBe(true);
    expect(messageOf('c')).toBe('three');
  });
});
