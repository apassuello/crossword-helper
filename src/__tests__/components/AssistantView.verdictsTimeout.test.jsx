/**
 * `never` beside the words of an area's fills, sent through the page's one queue: a second click waits, and a
 * click without an answer says that the word may still have been rejected.
 */
import React, { useReducer } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { ApiError } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { holder, keptVerdicts, settle, timedOut } from '../heldVerdicts';

const ROWS = ['.....', '#####', '.....', '#####', '#####'];
const grid = fromCliStrings(ROWS.map((row) => [...row]));
const first = (word) => ({ number: 1, row: 1, col: 1, direction: 'across', word, score: 60 });
const second = (word) => ({ number: 2, row: 3, col: 1, direction: 'across', word, score: 55 });
const FILLS = [{ words: [first('ARONI'), second('BREAD')] }, { words: [first('CROCI'), second('TOAST')] }];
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
      summary: 'Searched it: 2 fills found',
      failed: false,
      result: { success: true, fills: FILLS, ended: 'found', outcome: '2 fills found', counted: 'words of any score' },
    },
  ],
};
const NOTE = 'ARONI is rejected. Ask again for fills without it.';
const NO_ANSWER =
  'No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.';

let verdicts;
let held;
let chat;
let onVerdictsChanged;

/** As App does: a change told of moves `verdictsEpoch`. */
function View() {
  const [verdictsEpoch, noteVerdictsChanged] = useReducer((n) => n + 1, 0);
  return (
    <AssistantView
      chat={chat}
      grid={grid}
      themeSet={{ entries: [] }}
      onAdd={() => {}}
      addDisabled={false}
      onWriteFill={() => {}}
      verdictsEpoch={verdictsEpoch}
      onVerdictsChanged={() => {
        onVerdictsChanged();
        noteVerdictsChanged();
      }}
    />
  );
}
async function show() {
  render(<View />);
  await screen.findByRole('textbox', { name: 'Message' });
}
const never = (word) => fireEvent.click(screen.getByRole('button', { name: `Never offer ${word} again` }));
const apply = (at) => screen.getByRole('button', { name: `Apply fill ${at}` });
const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent);
/** setVerdict writes the line, or not, and gets no answer either way. */
function unanswered({ saved }) {
  const save = verdicts.setVerdict.getMockImplementation();
  verdicts.setVerdict.mockImplementation(async (line) => {
    if (saved) await save(line);
    throw timedOut();
  });
}

beforeEach(() => {
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
  verdicts = keptVerdicts();
  held = holder();
  onVerdictsChanged = vi.fn();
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
afterEach(async () => {
  await held.releaseAll();
  verdicts.restore();
});

describe('never on a card, without an answer', () => {
  it('says that the word may still have been rejected', async () => {
    unanswered({ saved: false });
    await show();

    never('ARONI');
    await settle();

    expect(alerts()).toEqual([NO_ANSWER]);
  });

  it('tells the caller once', async () => {
    unanswered({ saved: false });
    await show();

    never('ARONI');
    await settle();

    expect(onVerdictsChanged).toHaveBeenCalledTimes(1);
  });

  it('does not mark the word by itself (guard)', async () => {
    unanswered({ saved: false });
    await show();

    never('ARONI');
    await settle();

    expect(screen.queryByText('rejected')).toBeNull();
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(apply(1)).toBeEnabled();
  });

  it('marks the word when the lines read afterwards hold it', async () => {
    unanswered({ saved: true });
    await show();

    never('ARONI');
    await settle();

    expect(verdicts.getVerdicts.mock.calls.length).toBeGreaterThan(1);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(apply(1)).toBeDisabled();
  });

  it('leaves the word unmarked when the lines read afterwards do not hold it', async () => {
    unanswered({ saved: false });
    await show();

    never('ARONI');
    await settle();

    expect(verdicts.getVerdicts.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(apply(1)).toBeEnabled();
  });

  it('does not mark the word when the reading that follows fails (guard)', async () => {
    unanswered({ saved: false });
    await show();
    await settle();
    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(1);
    verdicts.getVerdicts.mockRejectedValue(new ApiError({ status: 500, message: 'file unreadable' }));

    never('ARONI');
    await settle();

    expect(alerts()).toEqual([NO_ANSWER]);
    expect(verdicts.getVerdicts.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByText('rejected')).toBeNull();
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(apply(1)).toBeEnabled();
  });

  it.each([
    ['the server’s', { status: 500, code: 'HTTP_500', message: 'disk full' }],
    ['the network’s', { status: 0, code: 'NETWORK', message: 'Failed to fetch' }],
  ])('another failure, %s, is said as ever and tells nobody (guard)', async (_name, failure) => {
    verdicts.setVerdict.mockRejectedValue(new ApiError(failure));
    await show();

    never('ARONI');
    await waitFor(() => expect(alerts()).toEqual([`ARONI was not rejected: ${failure.message}`]));

    expect(onVerdictsChanged).not.toHaveBeenCalled();
    expect(within(screen.getByRole('listitem', { name: 'Fill 1' })).queryByText('rejected')).toBeNull();
  });
});

describe('two clicks on never', () => {
  it.each(['is answered', 'has failed'])('the second is sent only once the first %s', async (ending) => {
    const gate = held.holdNext(verdicts.setVerdict);
    await show();

    never('ARONI');
    never('CROCI');
    await settle();
    expect(verdicts.setVerdict.mock.calls).toEqual([[{ word: 'ARONI', score: 0 }]]);

    if (ending === 'is answered') await gate.answer();
    else await gate.fail(new ApiError({ status: 500, message: 'disk full' }));

    await waitFor(() => expect(verdicts.setVerdict).toHaveBeenCalledTimes(2));
    expect(verdicts.setVerdict).toHaveBeenLastCalledWith({ word: 'CROCI', score: 0 });
  });
});
