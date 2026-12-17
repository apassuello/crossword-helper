// The conversation and the running turn, held above the theme panel (theme-assistant spec, section 5).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAssistant } from '../useAssistant';
import { sendAssistantTurn } from '../../api/assistant';
import { ApiError } from '../../api/client';

vi.mock('../../api/assistant', () => ({ sendAssistantTurn: vi.fn() }));

const THEME = { entries: [{ text: 'Solar Eclipse' }] };
const conversation = (n) => [{ role: 'user', content: `turn ${n}` }];

// Each sent turn, for the test to drive: `say(event)`, then `end()` or `fail(error)`.
let sent;
beforeEach(() => {
  sent = [];
  sendAssistantTurn.mockReset();
  sendAssistantTurn.mockImplementation(
    (body, onEvent) =>
      new Promise((resolve, reject) => {
        sent.push({
          body,
          say: (event) => act(() => onEvent(event)),
          end: () => act(async () => resolve()),
          fail: (error) => act(async () => reject(error)),
        });
      })
  );
});

const mount = (props = {}) =>
  renderHook((p) => useAssistant(p), {
    initialProps: { size: 15, themeSet: THEME, wordlists: ['comprehensive'], ...props },
  });
const ask = (result, text) => {
  act(() => result.current.setDraft(text));
  act(() => {
    result.current.send();
  });
};

describe('useAssistant', () => {
  it('sends the message with the size, the set and the lists, and empties the input', () => {
    const { result } = mount();
    ask(result, 'What pairs?');
    expect(sent[0].body).toEqual({
      conversation: undefined,
      message: 'What pairs?',
      size: 15,
      theme: THEME,
      wordlists: ['comprehensive'],
    });
    expect(result.current.draft).toBe('');
    expect(result.current.running).toBe(true);
    expect(result.current.turns).toEqual([{ message: 'What pairs?', setLength: 1, parts: [], failure: null }]);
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
    rerender({ size: 15, themeSet: { entries: [...THEME.entries, { text: 'Moon Rocks' }] }, wordlists: [] });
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
    expect(result.current.turns[1]).toMatchObject({ message: 'Two', parts: [{ type: 'text', text: 'half' }], failure: 'It broke.' });
    expect(result.current.running).toBe(false);
    ask(result, 'Three');
    expect(sent[2].body.conversation).toEqual(conversation(1));
  });

  it.each([
    [new ApiError({ status: 400, code: 'NO_WORDLIST', message: 'No word list is selected' }), 'No word list is selected'],
    [new ApiError({ status: 0, code: 'NETWORK', message: 'fetch failed' }), 'The backend could not be reached.'],
    [new ApiError({ status: 0, code: 'CUT_OFF', message: 'The answer was cut off.' }), 'The answer was cut off.'],
  ])('shows a turn that was refused or cut off: %s', async (error, line) => {
    const { result } = mount();
    ask(result, 'One');
    await sent[0].fail(error);
    expect(result.current.turns[0].failure).toBe(line);
    expect(result.current.running).toBe(false);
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
