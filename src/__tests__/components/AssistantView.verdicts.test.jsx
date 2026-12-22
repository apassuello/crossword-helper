/**
 * The `never` control beside the words of an area's fills (word verdicts, source page, point 9, P and S).
 * A click sends no question to the assistant, which is billed: the cards mark the word themselves.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { mockVerdictApi } from '../verdictsApi';

const ROWS = ['.....', '#####', '.....', '#####', '#####'];
const grid = fromCliStrings(ROWS.map((row) => [...row]));
const first = (word) => ({ number: 1, row: 1, col: 1, direction: 'across', word, score: 60 });
const second = (word) => ({ number: 2, row: 3, col: 1, direction: 'across', word, score: 55 });
// ARONI is on the first and third fills, not on the second.
const FILLS = [
  { words: [first('ARONI'), second('BREAD')] },
  { words: [first('CROCI'), second('BREAD')] },
  { words: [first('ARONI'), second('TOAST')] },
];
const TURN = {
  message: 'Fill it',
  setLength: 0,
  failure: null,
  rows: ROWS,
  wordlists: ['comprehensive'],
  minScore: null,
  anyScoreUpTo: null,
  parts: [
    {
      type: 'tool',
      name: 'search_area',
      summary: 'Searched it: 3 fills found',
      failed: false,
      result: { success: true, fills: FILLS, ended: 'found', outcome: '3 fills found', counted: 'words of any score' },
    },
  ],
};
const NOTE = 'ARONI is rejected. Ask again for fills without it.';

const card = (at) => screen.getByRole('listitem', { name: `Fill ${at}` });
const rowOf = (at, word) => within(card(at)).getByText(word).closest('li');
const apply = (at) => screen.getByRole('button', { name: `Apply fill ${at}` });
/** Each word of a card: what its `never` button reads, and whether it says `rejected`. */
const wordsOf = (at) =>
  FILLS[at - 1].words.map(({ word }) => [
    word,
    within(rowOf(at, word)).queryByRole('button', { name: `Never offer ${word} again` })?.textContent ?? null,
    within(rowOf(at, word)).queryByText('rejected') !== null,
  ]);
const open = (word) => [word, 'never', false];
const UNTOUCHED = [
  [open('ARONI'), open('BREAD')],
  [open('CROCI'), open('BREAD')],
  [open('ARONI'), open('TOAST')],
];

let verdicts;
let chat;
let onWriteFill;

async function show(props = {}) {
  render(
    <AssistantView
      chat={chat}
      grid={grid}
      themeSet={{ entries: [] }}
      onAdd={() => {}}
      addDisabled={false}
      onWriteFill={onWriteFill}
      {...props}
    />
  );
  await screen.findByRole('textbox', { name: 'Message' });
}

beforeEach(() => {
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
  verdicts = mockVerdictApi();
  onWriteFill = vi.fn();
  chat = {
    turns: [TURN],
    running: false,
    draft: '',
    setDraft: vi.fn(),
    send: vi.fn(),
    sendCommand: vi.fn(),
    stop: vi.fn(),
    startOver: vi.fn(),
    wordlists: ['comprehensive'],
    minScore: null,
    anyScoreUpTo: null,
  };
});
afterEach(() => {
  verdicts.restore();
});

describe('never, beside the words of the fills found', () => {
  it('a click marks the word on every card and turns their Apply off, and asks the assistant nothing', async () => {
    await show();
    expect([1, 2, 3].map(wordsOf)).toEqual(UNTOUCHED);
    for (const at of [1, 2, 3]) expect(apply(at)).toBeEnabled();

    // The button of the third card, so that the first card is marked too.
    fireEvent.click(within(card(3)).getByRole('button', { name: 'Never offer ARONI again' }));

    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'ARONI', score: 0 });
    expect(chat.send).not.toHaveBeenCalled();
    expect(chat.sendCommand).not.toHaveBeenCalled();
    expect(onWriteFill).not.toHaveBeenCalled();
    const rejected = ['ARONI', null, true];
    expect([1, 2, 3].map(wordsOf)).toEqual([
      [rejected, open('BREAD')],
      [open('CROCI'), open('BREAD')],
      [rejected, open('TOAST')],
    ]);
    expect(apply(1)).toBeDisabled();
    expect(apply(2)).toBeEnabled();
    expect(apply(3)).toBeDisabled();
  });

  it('does nothing while editing is paused', async () => {
    await show({ editingPaused: true, addDisabled: true });
    expect([1, 2, 3].map(wordsOf)).toEqual(UNTOUCHED);

    fireEvent.click(within(card(1)).getByRole('button', { name: 'Never offer ARONI again' }));

    expect(verdicts.setVerdict).not.toHaveBeenCalled();
    expect([1, 2, 3].map(wordsOf)).toEqual(UNTOUCHED);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('a request that fails says so, and marks nothing', async () => {
    verdicts.setVerdict.mockRejectedValue(new ApiError({ status: 500, message: 'disk full' }));
    await show();

    fireEvent.click(within(card(1)).getByRole('button', { name: 'Never offer ARONI again' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('ARONI was not rejected: disk full');
    expect([1, 2, 3].map(wordsOf)).toEqual(UNTOUCHED);
    for (const at of [1, 2, 3]) expect(apply(at)).toBeEnabled();
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(chat.send).not.toHaveBeenCalled();
    expect(chat.sendCommand).not.toHaveBeenCalled();
  });
});
