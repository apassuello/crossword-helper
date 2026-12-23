/**
 * A change in `My verdicts` that gets no answer: it may have been saved, so the caller is told and the list read again.
 */
import React, { useReducer } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { holder, keptVerdicts, settle, timedOut } from '../heldVerdicts';

const NO_ANSWER = 'No answer after 10 seconds. The change may still have been saved; the list is read again.';
const TYPED = 'CROCI;50';

let verdicts;
let held;
let onChanged;

beforeEach(() => {
  verdicts = keptVerdicts([{ word: 'ARONI', score: 0 }]);
  held = holder();
  onChanged = vi.fn();
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
});
afterEach(async () => {
  await held.releaseAll();
  verdicts.restore();
  vi.restoreAllMocks();
});

/** As App does: a change told of moves `verdictsEpoch`. */
function LikeApp() {
  const [verdictsEpoch, noteVerdictsChanged] = useReducer((n) => n + 1, 0);
  return (
    <WordListPanel
      verdictsEpoch={verdictsEpoch}
      onVerdictsChanged={() => {
        onChanged();
        noteVerdictsChanged();
      }}
    />
  );
}

async function open(panel = <WordListPanel onVerdictsChanged={onChanged} />) {
  const user = userEvent.setup();
  const view = render(panel);
  const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
  await mine.findByText('ARONI;0');
  return { user, view, mine, field: mine.getByRole('textbox', { name: 'Word and score' }) };
}
const CHANGES = [
  ['an add', 'setVerdict', ({ user, field }) => user.type(field, `${TYPED}{Enter}`)],
  ['a remove', 'removeVerdict', ({ user, mine }) => user.click(mine.getByRole('button', { name: 'Remove ARONI' }))],
];
const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent);

describe('My verdicts, a change without an answer', () => {
  it.each(CHANGES)('%s says that it may still have been saved', async (_name, call, make) => {
    verdicts[call].mockRejectedValue(timedOut());
    const panel = await open();

    await make(panel);
    await settle();

    expect(alerts()).toEqual([NO_ANSWER]);
  });

  it.each(CHANGES)('%s tells the caller once', async (_name, call, make) => {
    verdicts[call].mockRejectedValue(timedOut());
    const panel = await open();

    await make(panel);
    await settle();

    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('the typed line stays in the field (guard)', async () => {
    verdicts.setVerdict.mockRejectedValue(timedOut());
    const { user, field } = await open();

    await user.type(field, `${TYPED}{Enter}`);
    await settle();

    expect(field).toHaveValue(TYPED);
  });

  it('a panel closed before the limit still tells the caller once', async () => {
    const gate = held.holdNext(verdicts.removeVerdict);
    const panel = await open();
    await panel.user.click(panel.mine.getByRole('button', { name: 'Remove ARONI' }));
    await settle();
    panel.view.unmount();

    await gate.fail(timedOut());
    await settle();

    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('the list is read again and shows what was saved, under the same alert', async () => {
    const save = verdicts.setVerdict.getMockImplementation();
    verdicts.setVerdict.mockImplementation(async (line) => {
      await save(line);
      throw timedOut();
    });
    const { user, mine, field } = await open(<LikeApp />);

    await user.type(field, `${TYPED}{Enter}`);
    await settle();

    expect(verdicts.getVerdicts.mock.calls.length).toBeGreaterThan(1);
    expect(mine.getByText(TYPED)).toBeInTheDocument();
    expect(alerts()).toEqual([NO_ANSWER]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(field).toHaveValue(TYPED);
  });

  it('the alert stays when that reading fails', async () => {
    verdicts.setVerdict.mockRejectedValue(timedOut());
    const { user, mine, field } = await open(<LikeApp />);
    verdicts.getVerdicts.mockRejectedValue(new ApiError({ status: 500, message: 'file unreadable' }));

    await user.type(field, `${TYPED}{Enter}`);
    await settle();

    expect(verdicts.getVerdicts.mock.calls.length).toBeGreaterThan(1);
    expect(alerts()).toEqual([NO_ANSWER]);
    expect(mine.getByText('ARONI;0')).toBeInTheDocument();
  });

  it.each([
    ['the server’s', { status: 500, code: 'HTTP_500', message: 'disk full' }],
    ['the network’s', { status: 0, code: 'NETWORK', message: 'Failed to fetch' }],
  ])('another failure, %s, says its own message and tells nobody (guard)', async (_name, failure) => {
    verdicts.setVerdict.mockRejectedValue(new ApiError(failure));
    const { user, field } = await open();

    await user.type(field, `${TYPED}{Enter}`);
    await waitFor(() => expect(alerts()).toEqual([failure.message]));

    expect(onChanged).not.toHaveBeenCalled();
    expect(field).toHaveValue(TYPED);
  });
});
