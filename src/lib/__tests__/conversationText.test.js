// The file `Save as text` downloads (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md).
import { describe, it, expect } from 'vitest';
import { conversationText } from '../conversationText';
import { EXAMPLE_TEXT, EXAMPLE_TURNS } from '../../__tests__/assistantKeptHelpers';

const HEADING = 'Conversation with the assistant';
const text = (words) => ({ type: 'text', text: words });
const think = (words) => ({ type: 'thinking', text: words });
const look = (summary, failed = false) => ({
  type: 'tool',
  name: 'theme_find',
  summary,
  failed,
  result: failed ? { success: false, error: 'no' } : { success: true, results: [] },
});
const turn = (message, parts = [text('Hello.')], over = {}) => ({ message, setLength: 0, parts, failure: null, ...over });
const write = (turns, cost = 0.21) => conversationText({ turns, cost });
const under = (...lines) => [HEADING, 'Cost: about $0.21', '', ...lines, ''].join('\n');

describe('conversationText', () => {
  it('writes the example of the page character for character', () => {
    expect(write(EXAMPLE_TURNS)).toBe(EXAMPLE_TEXT);
  });

  it.each([null, undefined])('has no cost line when the cost is %s', (cost) => {
    expect(conversationText({ turns: [turn('Hi')], cost })).toBe(`${HEADING}\n\nYou: Hi\nAssistant: Hello.\n`);
  });

  it.each([
    [0.0001, 'Cost: under $0.01'],
    [0.0049, 'Cost: under $0.01'],
    [0.005, 'Cost: about $0.01'],
    [0.4249, 'Cost: about $0.42'],
    [12, 'Cost: about $12.00'],
    [0, 'Cost: about $0.00'],
  ])('words a cost of %s as the panel does: %s', (cost, line) => {
    expect(write([turn('Hi')], cost).split('\n')[1]).toBe(line);
  });

  it('writes the name of a command alone, in brackets, when nothing was typed', () => {
    expect(write([turn('', [text('All well.')], { command: 'Check' })])).toBe(
      under('You: [Check]', 'Assistant: All well.')
    );
  });

  it('leaves the thinking out', () => {
    const parts = [think('SECRET one'), look('Read it'), think('SECRET two'), text('Done.'), think('SECRET three')];
    expect(write([turn('Go', parts)])).toBe(under('You: Go', 'Look-up: Read it', 'Assistant: Done.'));
  });

  it('keeps the look-ups and the texts in the order they came', () => {
    const parts = [text('Let me look.'), look('Looked once'), look('Looked twice'), text('There.'), look('Looked last')];
    expect(write([turn('Go', parts)])).toBe(
      under(
        'You: Go',
        'Assistant: Let me look.',
        'Look-up: Looked once',
        'Look-up: Looked twice',
        'Assistant: There.',
        'Look-up: Looked last'
      )
    );
  });

  it('writes a look-up that failed by its summary', () => {
    expect(write([turn('Go', [look('The search failed', true), text('Sorry.')])])).toBe(
      under('You: Go', 'Look-up: The search failed', 'Assistant: Sorry.')
    );
  });

  it('says that a turn was not finished after what came of its answer', () => {
    const failure = 'It broke. This message and its answer are not remembered.';
    expect(write([turn('Go', [look('Read it'), text('half')], { failure }), turn('Again')])).toBe(
      under('You: Go', 'Look-up: Read it', 'Assistant: half', `Not finished: ${failure}`, '', 'You: Again', 'Assistant: Hello.')
    );
  });

  it('writes a turn that came back as any other', () => {
    expect(write(EXAMPLE_TURNS.map((one) => ({ ...one, restored: true })))).toBe(EXAMPLE_TEXT);
  });

  it.each(['Done.', 'Done.\n', 'Done.\n\n\n'])('ends with one newline after a reply %j', (reply) => {
    expect(write([turn('Go', [text(reply)])])).toMatch(/\nAssistant: Done\.\n$/);
  });

  it('keeps every paragraph of a reply', () => {
    const written = write([turn('Go', [text('First paragraph.\n\nSecond paragraph.')])]);
    expect(written).toMatch(/Assistant: First paragraph\.[\s\S]*Second paragraph\.\n$/);
  });

  it('keeps the asterisks of a heading as the model wrote them', () => {
    expect(write([turn('Go', [text('**Answer:** yes')])])).toBe(under('You: Go', 'Assistant: **Answer:** yes'));
  });
});
