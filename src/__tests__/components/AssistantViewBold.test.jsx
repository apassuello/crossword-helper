// The bold headings in the Assistant's panel: points 6 to 9 of their behaviour page.
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const noop = () => {};
const grid = (...lines) => fromCliStrings(lines.map((line) => [...line]));
const ROWS = ['..#', '...', '#..'];
const NOW = { wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null };
const text = (words) => ({ type: 'text', text: words });
const think = (words) => ({ type: 'thinking', text: words });
const look = (over) => ({
  type: 'tool',
  name: 'read_note',
  summary: 'Read the note: expand',
  failed: false,
  result: { success: true, text: 'A note.' },
  ...over,
});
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
const turnOf = (parts, over = {}) => ({
  message: 'Go',
  setLength: 0,
  parts,
  failure: null,
  rows: ROWS,
  ...NOW,
  verdictsEpoch: 0,
  ...over,
});

const viewOf = ({ turns, state }) => (
  <AssistantView
    grid={grid(...ROWS)}
    themeSet={{ entries: [] }}
    onAdd={noop}
    addDisabled={false}
    chat={chat({ turns, ...state })}
  />
);
const show = async (options) => {
  server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })));
  const view = render(viewOf(options));
  await screen.findByRole('textbox', { name: 'Message' });
  return view;
};

const replyIn = (container) => container.querySelector('p.assistant-reply');
const boldIn = (element) => [...element.querySelectorAll('strong')].map((strong) => strong.textContent);

const TYPED = '**Answer:** yes';
const ANSWER = '**Answer:** Keep all three.\n\n**How to swap**\n1. Select it.';
const SHOWN = 'Answer: Keep all three.\n\nHow to swap\n1. Select it.';

describe('bold in an answer', () => {
  it('shows the headings of a finished answer in bold, without their asterisks', async () => {
    const { container } = await show({ turns: [turnOf([text(ANSWER)])] });
    expect(boldIn(replyIn(container))).toEqual(['Answer:', 'How to swap']);
    expect(replyIn(container).textContent).toBe(SHOWN);
  });

  it('keeps the answer one paragraph with its line breaks, and only bold elements in it', async () => {
    const { container } = await show({ turns: [turnOf([text(ANSWER)])] });
    const replies = container.querySelectorAll('p.assistant-reply');
    expect(replies).toHaveLength(1);
    expect([...replies[0].children].map((child) => child.tagName)).toEqual(['STRONG', 'STRONG']);
    expect(replies[0].textContent).toBe(SHOWN);
  });

  it('turns a pair bold when its closing asterisks arrive in an answer being written', async () => {
    const written = (words) => ({ turns: [turnOf([text(words)])], state: { running: true } });
    const view = await show(written('**Answer:*'));
    expect(replyIn(view.container).textContent).toBe('**Answer:*');
    expect(boldIn(replyIn(view.container))).toEqual([]);

    view.rerender(viewOf(written(TYPED)));
    expect(boldIn(replyIn(view.container))).toEqual(['Answer:']);
    expect(replyIn(view.container).textContent).toBe('Answer: yes');
  });

  it('shows the headings of an answer restored after a reload in bold', async () => {
    const { container } = await show({ turns: [turnOf([text(ANSWER)], { restored: true })] });
    expect(boldIn(replyIn(container))).toEqual(['Answer:', 'How to swap']);
    expect(replyIn(container).textContent).toBe(SHOWN);
  });

  it('shows HTML from the model as text, in bold and out of it', async () => {
    const { container } = await show({ turns: [turnOf([text('**<b>x</b>** and <i>y</i>')])] });
    expect(boldIn(replyIn(container))).toEqual(['<b>x</b>']);
    expect(replyIn(container).textContent).toBe('<b>x</b> and <i>y</i>');
    expect(replyIn(container).querySelector('b, i')).toBeNull();
  });
});

describe('asterisks outside an answer stay as typed', () => {
  it('in his own message', async () => {
    const { container } = await show({ turns: [turnOf([], { message: TYPED })] });
    expect(container.querySelector('.assistant-message').textContent).toBe(TYPED);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in the thinking of a finished answer', async () => {
    const { container } = await show({ turns: [turnOf([think(TYPED), text('Done.')])] });
    const paragraphs = [...container.querySelectorAll('details.assistant-thinking p')];
    expect(paragraphs.map((p) => p.textContent)).toEqual(['Thinking, not checked:', TYPED]);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in the thinking as it arrives', async () => {
    const { container } = await show({ turns: [turnOf([think(TYPED)])], state: { running: true } });
    const paragraphs = [...container.querySelectorAll('div.assistant-thinking p')];
    expect(paragraphs.map((p) => p.textContent)).toEqual(['Thinking, not checked:', TYPED]);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in the line of a tool', async () => {
    const { container } = await show({ turns: [turnOf([look({ summary: TYPED })])] });
    expect(container.querySelector('details.assistant-tool summary').textContent).toBe(TYPED);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in the line of a tool that failed', async () => {
    const failed = look({ summary: TYPED, failed: true, result: { success: false, error: 'no' } });
    const { container } = await show({ turns: [turnOf([failed])] });
    expect(container.querySelector('p.assistant-tool.assistant-failure').textContent).toBe(TYPED);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in the text of a note', async () => {
    const { container } = await show({ turns: [turnOf([look({ result: { success: true, text: TYPED } })])] });
    expect(container.querySelector('.assistant-note-text').textContent).toBe(TYPED);
    expect(container.querySelector('strong')).toBeNull();
  });

  it('in a failure', async () => {
    const { container } = await show({ turns: [turnOf([], { failure: TYPED })] });
    expect(screen.getByRole('alert').textContent).toBe(TYPED);
    expect(container.querySelector('strong')).toBeNull();
  });
});
