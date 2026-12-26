// The conversation kept over a reload and put away with its puzzle
// (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md).
import React, { useLayoutEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useAssistant } from '../useAssistant';
import { sendAssistantTurn } from '../../api/assistant';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { limitStorage, refuseStorage, storedKeys, PREFIX } from '../../__tests__/assistantKeptHelpers';

vi.mock('../../api/assistant', () => ({ sendAssistantTurn: vi.fn() }));

// Loaded at the point of use, so that a test of what the hook alone does runs as far as it can without the store.
const STORE = '../../lib/assistantStore';
const kept = async (id) => (await import(/* @vite-ignore */ STORE)).recall(id);
const keptMessages = async (id) => ((await kept(id))?.turns ?? []).map((turn) => turn.message);

// Each sent turn, for the test to drive, as in useAssistant.test.jsx.
let sent;
beforeEach(() => {
  sessionStorage.clear();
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
afterEach(() => vi.restoreAllMocks());

const ROWS = [['A', '.', '#'], ['.', '.', '.'], ['#', '.', '.']];
const PROPS = {
  size: 15,
  grid: fromCliStrings(ROWS),
  themeSet: { entries: [{ text: 'Solar Eclipse' }] },
  wordlists: ['comprehensive'],
  docEpoch: 0,
};

const conversation = (message) => [{ role: 'user', content: message }];
const text = (words) => ({ type: 'text', text: words });
const used = (cost) => ({ type: 'usage', input: 10, output: 5, cache_write: 0, cache_read: 0, cost });
const messages = (hook) => hook.result.current.turns.map((turn) => turn.message);

/** The hook on the puzzle `docId`: `open` replaces the document, `rename` gives the same one a new id. */
function mountAt(docId, { wrapper, onCommit, ...over } = {}) {
  let props = { ...PROPS, ...over, docId };
  const hook = renderHook(
    (given) => {
      const value = useAssistant(given);
      useLayoutEffect(() => {
        onCommit?.({ docId: given.docId, running: value.running });
      });
      return value;
    },
    { initialProps: props, wrapper }
  );
  const change = (next) => {
    props = { ...props, ...next };
    hook.rerender(props);
  };
  return {
    result: hook.result,
    unmount: hook.unmount,
    open: (next) => change({ docEpoch: props.docEpoch + 1, docId: next }),
    rename: (next) => change({ docId: next }),
  };
}

let loads = 0;
// As App does after a reload: it starts on a new id, then the saved grid replaces the document and the id at once.
const reload = (docId, options) => {
  loads += 1;
  const hook = mountAt(`fresh-${loads}`, options);
  hook.open(docId);
  return hook;
};

const ask = (hook, words) => {
  act(() => hook.result.current.setDraft(words));
  act(() => {
    hook.result.current.send();
  });
  return sent[sent.length - 1];
};
/** A turn that ends well. */
const answer = async (hook, words, { cost = 0.1, reply = `About ${words}.` } = {}) => {
  const turn = ask(hook, words);
  turn.say(text(reply));
  turn.say(used(cost));
  turn.say({ type: 'done', stop: 'end', conversation: conversation(words) });
  await turn.end();
};
const restored = async (hook, expected) => {
  await waitFor(() => expect(messages(hook)).toEqual(expected));
  hook.result.current.turns.forEach((turn) => expect(turn.restored).toBe(true));
};
const nextSends = (hook, words = 'Next') => ask(hook, words).body.conversation;

describe('a conversation after a reload', () => {
  it('is there again, with messages, answers, look-ups and cost, its turns marked as restored', async () => {
    const hook = mountAt('a', { minScore: 50, anyScoreUpTo: 4 });
    const tool = { type: 'tool', name: 'read_note', summary: 'Read the note: expand', result: { text: 'n' }, failed: false };
    act(() => hook.result.current.setDraft('rivers'));
    act(() => {
      hook.result.current.sendCommand({ id: 'expand', label: 'Expand', needs: 'text' });
    });
    [{ type: 'state', summary: '1 across word', read: true }, { type: 'thinking', text: 'Hm.' }, tool, text('Moon River.'), used(0.2)].forEach(
      sent[0].say
    );
    sent[0].say({ type: 'done', stop: 'end', conversation: conversation('rivers') });
    await sent[0].end();
    await answer(hook, 'And more?', { cost: 0.05 });
    const shown = hook.result.current.turns;
    shown.forEach((turn) => expect('restored' in turn).toBe(false));
    hook.unmount();

    const back = reload('a', { minScore: 50, anyScoreUpTo: 4 });
    await restored(back, ['rivers', 'And more?']);
    back.result.current.turns.forEach((turn, at) => {
      // The thinking is not in the page's list of what comes back.
      const { verdictsEpoch, searching, unavailable, parts, ...asItWas } = shown[at];
      // Keys that hold undefined, as `command` of a typed message, need not survive storage.
      expect(turn).toMatchObject(JSON.parse(JSON.stringify(asItWas)));
      expect(turn.parts.filter((part) => part.type !== 'thinking')).toEqual(parts.filter((part) => part.type !== 'thinking'));
    });
    expect(back.result.current.cost).toBeCloseTo(0.25);
    expect(back.result.current.running).toBe(false);
  });

  it('is continued by the next message, the cost going on from the kept sum, and its new turns lack the mark', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    hook.unmount();

    const back = reload('a');
    await restored(back, ['One']);
    expect(back.result.current.cost).toBeCloseTo(0.1);
    const turn = ask(back, 'Two');
    expect(turn.body.conversation).toEqual(conversation('One'));
    turn.say(used(0.25));
    expect(back.result.current.cost).toBeCloseTo(0.35);
    expect('restored' in back.result.current.turns[1]).toBe(false);
    turn.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await turn.end();
    expect('restored' in back.result.current.turns[1]).toBe(false);
    back.unmount();

    const again = reload('a');
    await restored(again, ['One', 'Two']);
    expect(again.result.current.cost).toBeCloseTo(0.35);
    expect(nextSends(again)).toEqual(conversation('Two'));
  });

  it.each([
    [
      'failed',
      async (turn) => {
        turn.say(text('half'));
        turn.say(used(0.2));
        turn.say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
        await turn.end();
      },
      0.3,
    ],
    [
      'was stopped',
      async (turn, hook) => {
        turn.say(text('half'));
        turn.say(used(0.2));
        await act(async () => hook.result.current.stop());
      },
      0.3,
    ],
    [
      'ran out of tool rounds',
      async (turn) => {
        turn.say(used(0.2));
        turn.say({ type: 'done', stop: 'limit' });
        await turn.end();
      },
      0.3,
    ],
    [
      'was cut off',
      async (turn) => {
        turn.say(used(0.2));
        await turn.fail(new ApiError({ status: 0, code: 'CUT_OFF', message: 'The answer was cut off.' }));
      },
      0.3,
    ],
    ['never began', (turn) => turn.fail(new ApiError({ status: 0, code: 'NETWORK', message: 'no' })), 0.1],
  ])('keeps a turn that %s as it looked, with its cost, and still not remembered', async (_, finish, cost) => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    await finish(ask(hook, 'Two'), hook);
    const shown = hook.result.current.turns[1];
    expect(shown.failure).toBeTruthy();
    hook.unmount();

    const back = reload('a');
    await restored(back, ['One', 'Two']);
    expect(back.result.current.turns[1]).toMatchObject({ parts: shown.parts, failure: shown.failure });
    expect(back.result.current.cost).toBeCloseTo(cost);
    expect(nextSends(back, 'Three')).toEqual(conversation('One'));
  });

  it('keeps a first turn that failed, with nothing to send on', async () => {
    const hook = mountAt('a');
    await ask(hook, 'One').fail(new ApiError({ status: 400, code: 'NO_WORDLIST', message: 'No word list is selected' }));
    hook.unmount();

    const back = reload('a');
    await restored(back, ['One']);
    expect(back.result.current.turns[0].failure).toBe('No word list is selected');
    expect(back.result.current.cost).toBeNull();
    expect(nextSends(back)).toBeUndefined();
  });

  it('does not keep what is typed in the box', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');
    act(() => hook.result.current.setDraft('half typed'));
    hook.unmount();

    const back = reload('a');
    await restored(back, ['One']);
    expect(back.result.current.draft).toBe('');
  });

  it('counts a record that cannot be read as none', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');
    hook.unmount();
    const first = reload('a');
    await restored(first, ['One']);
    first.unmount();

    const keys = storedKeys().filter((key) => key.startsWith(PREFIX));
    expect(keys.length).toBeGreaterThan(0);
    keys.forEach((key) => sessionStorage.setItem(key, 'not json'));
    const back = reload('a');
    expect(back.result.current.turns).toEqual([]);
    expect(back.result.current.cost).toBeNull();
    expect(nextSends(back)).toBeUndefined();
  });
});

describe('a conversation when the puzzle changes', () => {
  it('is put away with its puzzle, and nothing of it is filed under the other one', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });

    hook.open('b');
    expect(hook.result.current.turns).toEqual([]);
    expect(hook.result.current.cost).toBeNull();
    expect(await keptMessages('a')).toEqual(['One']);
    expect((await kept('a')).conversation).toEqual(conversation('One'));
    expect((await kept('a')).cost).toBeCloseTo(0.1);
    expect(await keptMessages('b')).toEqual([]);

    const turn = ask(hook, 'Two');
    expect(turn.body.conversation).toBeUndefined();
    turn.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await turn.end();
    await waitFor(async () => expect(await keptMessages('b')).toEqual(['Two']));
    expect(await keptMessages('a')).toEqual(['One']);
  });

  it('comes back when its puzzle is opened again, each puzzle showing its own', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    hook.open('b');
    await answer(hook, 'Two', { cost: 0.4 });

    hook.open('a');
    await restored(hook, ['One']);
    expect(hook.result.current.cost).toBeCloseTo(0.1);
    expect(await keptMessages('a')).toEqual(['One']);
    expect(await keptMessages('b')).toEqual(['Two']);
    expect((await kept('b')).conversation).toEqual(conversation('Two'));

    hook.open('b');
    await restored(hook, ['Two']);
    expect(hook.result.current.cost).toBeCloseTo(0.4);
    expect(await keptMessages('a')).toEqual(['One']);
    expect(await keptMessages('b')).toEqual(['Two']);

    hook.open('a');
    await restored(hook, ['One']);
    expect(nextSends(hook, 'Three')).toEqual(conversation('One'));
  });

  it('is kept too when the puzzle already open is opened again', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });

    hook.open('a');
    await waitFor(() => expect(messages(hook)).toEqual(['One']));
    expect(hook.result.current.cost).toBeCloseTo(0.1);
    expect(await keptMessages('a')).toEqual(['One']);
    expect(nextSends(hook, 'Two')).toEqual(conversation('One'));
  });

  it('leaves what is typed in the box', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');
    act(() => hook.result.current.setDraft('half typed'));

    hook.open('b');
    expect(hook.result.current.draft).toBe('half typed');
    hook.open('a');
    await restored(hook, ['One']);
    expect(hook.result.current.draft).toBe('half typed');
  });
});

describe('an answer still being written', () => {
  it('is lost with its question at a reload that ends nothing, as in Chrome, and the conversation before it is kept without its cost', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    const running = ask(hook, 'Two');
    running.say(text('half'));
    running.say(used(0.5));

    // The request neither answers nor fails. Not unmounted: a page that goes is not taken down.
    const back = reload('a');
    await restored(back, ['One']);
    expect(back.result.current.cost).toBeCloseTo(0.1);
    expect(back.result.current.running).toBe(false);
    expect(back.result.current.draft).toBe('');
    expect(nextSends(back, 'Three')).toEqual(conversation('One'));
  });

  it('is kept as cut off, with its cost, when the browser ends it before the page goes, as Firefox does', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    const running = ask(hook, 'Two');
    running.say(text('half'));
    running.say(used(0.5));
    await running.fail(new ApiError({ status: 0, code: 'CUT_OFF', message: 'The answer was cut off.' }));

    // Not unmounted, as above.
    const back = reload('a');
    await restored(back, ['One', 'Two']);
    expect(back.result.current.turns[1].parts).toEqual([text('half')]);
    expect(back.result.current.turns[1].failure).toMatch(/^The answer was cut off\. .*not remembered/);
    expect(back.result.current.cost).toBeCloseTo(0.6);
    expect(back.result.current.running).toBe(false);
    expect(nextSends(back, 'Three')).toEqual(conversation('One'));
  });

  it('is lost when another puzzle is opened, and nothing that comes of it later is kept', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    const running = ask(hook, 'Two');
    running.say(text('half'));
    running.say(used(0.5));

    hook.open('b');
    expect(running.signal.aborted).toBe(true);
    expect(hook.result.current.running).toBe(false);
    running.say(text('late'));
    running.say(used(0.7));
    running.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await running.end();

    expect(hook.result.current.turns).toEqual([]);
    expect(hook.result.current.draft).toBe('');
    expect(await keptMessages('a')).toEqual(['One']);
    expect((await kept('a')).conversation).toEqual(conversation('One'));
    expect((await kept('a')).cost).toBeCloseTo(0.1);
    expect(await keptMessages('b')).toEqual([]);

    hook.open('a');
    await restored(hook, ['One']);
    expect(hook.result.current.cost).toBeCloseTo(0.1);
  });

  it('leaves its puzzle with none when it was the first, and the other puzzle with its own', async () => {
    const hook = mountAt('b');
    await answer(hook, 'Theirs');
    hook.open('a');
    ask(hook, 'One').say(used(0.5));

    hook.open('b');
    await restored(hook, ['Theirs']);
    expect(await keptMessages('a')).toEqual([]);
    expect(await keptMessages('b')).toEqual(['Theirs']);
    hook.open('a');
    expect(hook.result.current.turns).toEqual([]);
    expect(hook.result.current.cost).toBeNull();
  });

  it('that ends in the very render that brings another puzzle is kept for the puzzle it was asked on', async () => {
    const commits = [];
    const hook = mountAt('a', { onCommit: (commit) => commits.push(commit) });
    await answer(hook, 'One', { cost: 0.1 });
    const turn = ask(hook, 'Two');
    turn.say(text('All of it.'));
    turn.say(used(0.2));
    turn.say({ type: 'done', stop: 'end', conversation: conversation('Two') });

    commits.length = 0;
    // One act, so React renders nothing until both have happened.
    await act(async () => {
      await turn.end();
      await new Promise((resolve) => setTimeout(resolve, 0));
      hook.open('b');
    });
    // The first commit since shows both, so the end of the answer had none of its own.
    expect(commits[0]).toEqual({ docId: 'b', running: false });
    expect(turn.signal.aborted).toBe(false);

    expect(await keptMessages('a')).toEqual(['One', 'Two']);
    expect((await kept('a')).conversation).toEqual(conversation('Two'));
    expect((await kept('a')).cost).toBeCloseTo(0.3);
    expect(await keptMessages('b')).toEqual([]);
    expect(hook.result.current.turns).toEqual([]);
    expect(hook.result.current.cost).toBeNull();

    hook.open('a');
    await restored(hook, ['One', 'Two']);
  });
});

describe('a new id for the same document', () => {
  it('takes the conversation with it: it stays on screen, and the old id has none', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });

    hook.rename('copy');
    expect(messages(hook)).toEqual(['One']);
    expect('restored' in hook.result.current.turns[0]).toBe(false);
    expect(hook.result.current.cost).toBeCloseTo(0.1);
    await waitFor(async () => expect(await keptMessages('copy')).toEqual(['One']));
    expect((await kept('copy')).conversation).toEqual(conversation('One'));
    expect(await keptMessages('a')).toEqual([]);
    expect(nextSends(hook, 'Two')).toEqual(conversation('One'));
    hook.unmount();

    const old = reload('a');
    expect(old.result.current.turns).toEqual([]);
    old.open('copy');
    await restored(old, ['One']);
  });

  it('lets an answer that runs go on, and keeps it under the new id only', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One', { cost: 0.1 });
    const running = ask(hook, 'Two');
    running.say(text('half '));

    hook.rename('copy');
    expect(running.signal.aborted).toBe(false);
    expect(hook.result.current.running).toBe(true);
    await waitFor(async () => expect(await keptMessages('copy')).toEqual(['One']));
    expect(await keptMessages('a')).toEqual([]);

    running.say(text('and the rest'));
    running.say(used(0.2));
    running.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await running.end();
    expect(hook.result.current.turns[1].parts).toEqual([text('half and the rest')]);
    await waitFor(async () => expect(await keptMessages('copy')).toEqual(['One', 'Two']));
    expect((await kept('copy')).conversation).toEqual(conversation('Two'));
    expect((await kept('copy')).cost).toBeCloseTo(0.3);
    expect(await keptMessages('a')).toEqual([]);
  });

  it('keeps a first answer, still running then, under the new id only', async () => {
    const hook = mountAt('a');
    const running = ask(hook, 'One');
    hook.rename('copy');
    running.say(text('Yes.'));
    running.say({ type: 'done', stop: 'end', conversation: conversation('One') });
    await running.end();

    await waitFor(async () => expect(await keptMessages('copy')).toEqual(['One']));
    expect(await keptMessages('a')).toEqual([]);
  });
});

describe('New conversation', () => {
  const startOver = (hook) => act(() => hook.result.current.startOver());

  it('forgets the kept one, and only that one', async () => {
    const hook = mountAt('b');
    await answer(hook, 'Theirs');
    hook.open('a');
    await answer(hook, 'One');
    await waitFor(async () => expect(await keptMessages('a')).toEqual(['One']));

    startOver(hook);
    expect(await keptMessages('a')).toEqual([]);
    expect(await keptMessages('b')).toEqual(['Theirs']);
    hook.unmount();

    const back = reload('a');
    expect(back.result.current.turns).toEqual([]);
    expect(back.result.current.cost).toBeNull();
    expect(nextSends(back)).toBeUndefined();
  });

  it('forgets one that came back', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');
    hook.unmount();
    const back = reload('a');
    await restored(back, ['One']);

    startOver(back);
    back.unmount();
    expect(reload('a').result.current.turns).toEqual([]);
  });

  it('while an answer runs, writes nothing back afterwards', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');
    await waitFor(async () => expect(await keptMessages('a')).toEqual(['One']));
    const running = ask(hook, 'Two');
    running.say(text('half'));

    startOver(hook);
    running.say(used(0.5));
    running.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await running.end();
    expect(hook.result.current.running).toBe(false);
    expect(await keptMessages('a')).toEqual([]);

    await answer(hook, 'Fresh', { cost: 0.01 });
    await waitFor(async () => expect(await keptMessages('a')).toEqual(['Fresh']));
    expect((await kept('a')).cost).toBeCloseTo(0.01);
  });
});

describe('conversationKey', () => {
  const keyOf = (hook) => hook.result.current.conversationKey;
  /** Does `move` and says that the screen has gone to another conversation. */
  const changesOn = (hook, move) => {
    const before = keyOf(hook);
    move();
    expect(typeof keyOf(hook)).toBe('number');
    expect(keyOf(hook)).not.toBe(before);
  };

  it('is a number that stays while one conversation goes on: a turn sent, streaming, ended, failed, stopped, a new id', async () => {
    const hook = mountAt('a');
    const key = keyOf(hook);
    expect(typeof key).toBe('number');

    const turn = ask(hook, 'One');
    expect(keyOf(hook)).toBe(key);
    turn.say(text('Half.'));
    turn.say(used(0.1));
    expect(keyOf(hook)).toBe(key);
    turn.say({ type: 'done', stop: 'end', conversation: conversation('One') });
    await turn.end();
    expect(keyOf(hook)).toBe(key);

    const failed = ask(hook, 'Two');
    failed.say({ type: 'error', code: 'ASSISTANT_FAILED', message: 'It broke.' });
    await failed.end();
    expect(keyOf(hook)).toBe(key);

    ask(hook, 'Three');
    await act(async () => hook.result.current.stop());
    expect(keyOf(hook)).toBe(key);

    hook.rename('copy');
    expect(messages(hook)).toEqual(['One', 'Two', 'Three']);
    expect(keyOf(hook)).toBe(key);
  });

  it('changes on another puzzle, with a kept conversation or none, and on coming back', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');

    changesOn(hook, () => hook.open('b'));
    const onB = keyOf(hook);
    await answer(hook, 'Two');
    expect(keyOf(hook)).toBe(onB);

    changesOn(hook, () => hook.open('a'));
    expect(messages(hook)).toEqual(['One']);
    const back = keyOf(hook);
    await answer(hook, 'More');
    expect(keyOf(hook)).toBe(back);

    changesOn(hook, () => hook.open('b'));
    expect(messages(hook)).toEqual(['Two']);
    changesOn(hook, () => hook.open('c'));
    expect(messages(hook)).toEqual([]);
  });

  it('changes with New conversation, also while an answer runs', async () => {
    const hook = mountAt('a');
    await answer(hook, 'One');

    changesOn(hook, () => act(() => hook.result.current.startOver()));
    const fresh = keyOf(hook);
    ask(hook, 'Two');
    expect(keyOf(hook)).toBe(fresh);

    changesOn(hook, () => act(() => hook.result.current.startOver()));
    expect(messages(hook)).toEqual([]);
  });
});

describe('without a docId', () => {
  it('writes nothing', async () => {
    const hook = mountAt(undefined);
    await answer(hook, 'One');
    expect(hook.result.current.running).toBe(false);
    expect(messages(hook)).toEqual(['One']);
    expect(storedKeys()).toEqual([]);
    expect(hook.result.current.notKept).toBe(false);

    await answer(mountAt('a'), 'Two');
    await waitFor(() => expect(storedKeys()).toHaveLength(1));
  });
});

describe('notKept', () => {
  const LONG = 'x'.repeat(8000);

  it('is false while the conversation fits, true once it does not, and false again after New conversation', async () => {
    limitStorage(5000);
    const hook = mountAt('a');
    expect(hook.result.current.notKept).toBe(false);
    await answer(hook, 'One');
    expect(hook.result.current.notKept).toBe(false);
    expect(await keptMessages('a')).toEqual(['One']);

    await answer(hook, 'Two', { reply: LONG });
    await waitFor(() => expect(hook.result.current.notKept).toBe(true));
    expect(await keptMessages('a')).toEqual([]);
    expect(messages(hook)).toEqual(['One', 'Two']);
    expect(nextSends(hook, 'Three')).toEqual(conversation('Two'));

    act(() => hook.result.current.startOver());
    expect(hook.result.current.notKept).toBe(false);
    await answer(hook, 'Four');
    expect(hook.result.current.notKept).toBe(false);
    expect(await keptMessages('a')).toEqual(['Four']);
  });

  it('is false again on another puzzle', async () => {
    limitStorage(5000);
    const hook = mountAt('a');
    await answer(hook, 'One', { reply: LONG });
    await waitFor(() => expect(hook.result.current.notKept).toBe(true));

    hook.open('b');
    expect(hook.result.current.notKept).toBe(false);
    await answer(hook, 'Two');
    expect(hook.result.current.notKept).toBe(false);
    expect(await keptMessages('b')).toEqual(['Two']);
  });

  it('is true in a browser that refuses storage, and the conversation goes on', async () => {
    refuseStorage();
    expect(() => window.sessionStorage).toThrow();
    const hook = mountAt('a');
    await answer(hook, 'One');
    await waitFor(() => expect(hook.result.current.notKept).toBe(true));
    await answer(hook, 'Two');
    expect(sent[1].body.conversation).toEqual(conversation('One'));
    expect(messages(hook)).toEqual(['One', 'Two']);
    act(() => hook.result.current.startOver());
    expect(hook.result.current.turns).toEqual([]);
  });
});

describe('under React.StrictMode', () => {
  const strict = { wrapper: ({ children }) => <React.StrictMode>{children}</React.StrictMode> };

  it('is kept, comes back, goes on, and stays with its own puzzle', async () => {
    const hook = mountAt('a', strict);
    await answer(hook, 'One', { cost: 0.1 });
    hook.unmount();

    const back = reload('a', strict);
    await restored(back, ['One']);
    expect(back.result.current.cost).toBeCloseTo(0.1);
    const turn = ask(back, 'Two');
    expect(turn.body.conversation).toEqual(conversation('One'));
    turn.say(used(0.2));
    turn.say({ type: 'done', stop: 'end', conversation: conversation('Two') });
    await turn.end();

    back.open('b');
    expect(back.result.current.turns).toEqual([]);
    expect(await keptMessages('a')).toEqual(['One', 'Two']);
    expect(await keptMessages('b')).toEqual([]);
    await answer(back, 'Theirs');

    back.open('a');
    await restored(back, ['One', 'Two']);
    expect(back.result.current.cost).toBeCloseTo(0.3);
    expect(await keptMessages('b')).toEqual(['Theirs']);

    back.rename('copy');
    expect(messages(back)).toEqual(['One', 'Two']);
    await waitFor(async () => expect(await keptMessages('copy')).toEqual(['One', 'Two']));
    expect(await keptMessages('a')).toEqual([]);
    expect(await keptMessages('b')).toEqual(['Theirs']);
  });
});
