/**
 * The marks on the assistant's fill cards follow `My verdicts`: the view reads it when it opens and each time
 * `verdictsEpoch` changes, so a word rejected, approved or removed elsewhere shows on the cards. None of it asks
 * the assistant a question, which is billed.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { answerOf, mockVerdictApi } from '../verdictsApi';

const ROWS = ['.....', '#####', '.....', '#####', '#####'];
const grid = fromCliStrings(ROWS.map((row) => [...row]));
const first = (word) => ({ number: 1, row: 1, col: 1, direction: 'across', word, score: 60 });
const second = (word) => ({ number: 2, row: 3, col: 1, direction: 'across', word, score: 55 });
// ARONI is on the first and third fills, CROCI on the second.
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
const noteFor = (word) => `${word} is rejected. Ask again for fills without it.`;

const card = (at) => screen.getByRole('listitem', { name: `Fill ${at}` });
const rowOf = (at, word) => within(card(at)).getByText(word).closest('li');
const apply = (at) => screen.getByRole('button', { name: `Apply fill ${at}` });
/** The words of the three cards that say `rejected`, and whether each card's Apply can be pressed. */
const marks = () => ({
  rejected: FILLS.map(({ words }, at) =>
    words.map(({ word }) => word).filter((word) => within(rowOf(at + 1, word)).queryByText('rejected') !== null)
  ),
  canApply: [1, 2, 3].map((at) => !apply(at).disabled),
});
const NONE_MARKED = { rejected: [[], [], []], canApply: [true, true, true] };
const ARONI_MARKED = { rejected: [['ARONI'], [], ['ARONI']], canApply: [false, true, false] };
const CROCI_MARKED = { rejected: [[], ['CROCI'], []], canApply: [true, false, true] };

let verdicts;
let chat;

/** Renders the view; the returned function renders it again with other props. */
async function show(props = {}) {
  const view = (more) => (
    <AssistantView
      chat={chat}
      grid={grid}
      themeSet={{ entries: [] }}
      onAdd={() => {}}
      addDisabled={false}
      onWriteFill={() => {}}
      {...props}
      {...more}
    />
  );
  const { rerender } = render(view());
  await screen.findByRole('textbox', { name: 'Message' });
  return (more) => rerender(view(more));
}
const never = () => fireEvent.click(within(card(1)).getByRole('button', { name: 'Never offer ARONI again' }));
const settle = () => act(async () => {});

beforeEach(() => {
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
  verdicts = mockVerdictApi();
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
  expect(chat.send).not.toHaveBeenCalled();
  expect(chat.sendCommand).not.toHaveBeenCalled();
});

describe('the marks on the cards and `My verdicts`', () => {
  it('reads it when the view opens, and again each time verdictsEpoch changes', async () => {
    const again = await show({ verdictsEpoch: 0 });
    await waitFor(() => expect(verdicts.getVerdicts).toHaveBeenCalledTimes(1));

    again({ verdictsEpoch: 0 });
    await settle();
    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(1);

    again({ verdictsEpoch: 1 });
    await waitFor(() => expect(verdicts.getVerdicts).toHaveBeenCalledTimes(2));
    again({ verdictsEpoch: 2 });
    await waitFor(() => expect(verdicts.getVerdicts).toHaveBeenCalledTimes(3));
  });

  it('after each reading marks exactly the words whose line scores 0 or less', async () => {
    verdicts.getVerdicts.mockResolvedValue(
      answerOf([
        { word: 'ARONI', score: 0 },
        { word: 'BREAD', score: 95 },
        { word: 'TOAST', score: null },
      ])
    );
    const again = await show({ verdictsEpoch: 0 });
    expect(await screen.findByText(noteFor('ARONI'))).toBeInTheDocument();
    expect(marks()).toEqual(ARONI_MARKED);

    // Elsewhere: ARONI approved, CROCI rejected (a score under 0, as a hand-edited file may hold).
    verdicts.getVerdicts.mockResolvedValue(
      answerOf([
        { word: 'ARONI', score: 50 },
        { word: 'CROCI', score: -1 },
      ])
    );
    again({ verdictsEpoch: 1 });
    expect(await screen.findByText(noteFor('CROCI'))).toBeInTheDocument();
    expect(marks()).toEqual(CROCI_MARKED);

    // Elsewhere: every line removed.
    verdicts.getVerdicts.mockResolvedValue(answerOf([]));
    again({ verdictsEpoch: 2 });
    await waitFor(() => expect(marks()).toEqual(NONE_MARKED));
    for (const word of ['ARONI', 'CROCI']) expect(screen.queryByText(noteFor(word))).toBeNull();
  });

  it.each([
    ['removed', []],
    ['approved', [{ word: 'ARONI', score: 80 }]],
  ])('a word rejected from a card and then %s elsewhere loses its mark', async (_how, lines) => {
    const again = await show({ verdictsEpoch: 0 });
    never();
    expect(await screen.findByText(noteFor('ARONI'))).toBeInTheDocument();
    expect(marks()).toEqual(ARONI_MARKED);

    verdicts.getVerdicts.mockResolvedValue(answerOf(lines));
    again({ verdictsEpoch: 1 });

    await waitFor(() => expect(marks()).toEqual(NONE_MARKED));
    expect(screen.queryByText(noteFor('ARONI'))).toBeNull();
  });

  it('a click on never marks the word without waiting for a reading (guard)', async () => {
    verdicts.getVerdicts.mockReturnValue(new Promise(() => {}));
    await show({ verdictsEpoch: 0 });

    never();

    expect(await screen.findByText(noteFor('ARONI'))).toBeInTheDocument();
    expect(marks()).toEqual(ARONI_MARKED);
  });

  it('a reading that fails changes no mark and shows no error (guard)', async () => {
    verdicts.getVerdicts.mockImplementation(() =>
      Promise.reject(new ApiError({ status: 500, message: 'file unreadable' }))
    );
    const again = await show({ verdictsEpoch: 0 });
    await settle();
    expect(marks()).toEqual(NONE_MARKED);
    expect(screen.queryByRole('alert')).toBeNull();

    never();
    expect(await screen.findByText(noteFor('ARONI'))).toBeInTheDocument();
    again({ verdictsEpoch: 1 });
    await settle();

    expect(marks()).toEqual(ARONI_MARKED);
    expect(screen.getByText(noteFor('ARONI'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/file unreadable/)).toBeNull();
  });

  it('ignores a reading that arrives after a later one has replaced it', async () => {
    const readings = [];
    verdicts.getVerdicts.mockImplementation(
      () => new Promise((resolve) => readings.push((lines) => resolve(answerOf(lines))))
    );
    const again = await show({ verdictsEpoch: 0 });
    await waitFor(() => expect(readings).toHaveLength(1));
    again({ verdictsEpoch: 1 });
    await waitFor(() => expect(readings).toHaveLength(2));
    await act(async () => readings[1]([{ word: 'CROCI', score: 0 }]));
    expect(screen.getByText(noteFor('CROCI'))).toBeInTheDocument();

    await act(async () => readings[0]([{ word: 'ARONI', score: 0 }]));

    expect(marks()).toEqual(CROCI_MARKED);
  });
});
