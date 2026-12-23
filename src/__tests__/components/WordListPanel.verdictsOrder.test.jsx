/**
 * Two quick changes in `My verdicts`: they are sent one at a time, so that an older list of lines never replaces a
 * newer one on screen.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { answerOf, mockVerdictApi } from '../verdictsApi';

const LINES = [
  { word: 'ARONI', score: 0 },
  { word: 'PRETTY', score: 95 },
  { word: 'SNEERAT', score: null },
];
const failure = () => new ApiError({ status: 500, message: 'disk full' });

let verdicts;

beforeEach(() => {
  verdicts = mockVerdictApi(LINES);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

async function show(props = {}) {
  const user = userEvent.setup();
  render(<WordListPanel {...props} />);
  const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
  await mine.findByText('ARONI;0');
  return { user, mine };
}
const remove = (user, mine, word) => user.click(mine.getByRole('button', { name: `Remove ${word}` }));
const shown = (mine) => mine.queryAllByRole('listitem').map((line) => line.querySelector('span').textContent);
const settle = () => act(async () => {});

/**
 * `remove` as a backend does it: each request is applied as it arrives and answers the lines of that moment, and
 * only the first answer is slow. With `fails` the first request is refused and writes nothing. Returns what lets
 * the first answer through.
 */
function slowFirst({ fails = false } = {}) {
  let saved = LINES;
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  verdicts.removeVerdict.mockImplementation((gone) => {
    const isFirst = verdicts.removeVerdict.mock.calls.length === 1;
    if (isFirst && fails) {
      return held.then(() => {
        throw failure();
      });
    }
    saved = saved.filter(({ word }) => word !== gone);
    const answer = answerOf(saved);
    return isFirst ? held.then(() => answer) : Promise.resolve(answer);
  });
  return () => act(async () => release());
}

const REMOVE = { call: 'removeVerdict', make: (user, mine) => remove(user, mine, 'ARONI') };
const ADD = {
  call: 'setVerdict',
  make: (user, mine) => user.type(mine.getByRole('textbox', { name: 'Word and score' }), 'CROCI;50{Enter}'),
};

describe('My verdicts, two quick changes', () => {
  it.each([
    ['an add', 'a remove', 'is answered', REMOVE, ADD],
    ['an add', 'a remove', 'has failed', REMOVE, ADD],
    ['a remove', 'an add', 'is answered', ADD, REMOVE],
    ['a remove', 'an add', 'has failed', ADD, REMOVE],
  ])('%s is sent only once %s before it %s', async (_second, _first, ending, one, other) => {
    let answer;
    let refuse;
    verdicts[one.call].mockReturnValueOnce(
      new Promise((resolve, reject) => {
        answer = resolve;
        refuse = reject;
      })
    );
    const { user, mine } = await show();

    await one.make(user, mine);
    await other.make(user, mine);
    await settle();
    expect(verdicts[one.call]).toHaveBeenCalledTimes(1);
    expect(verdicts[other.call]).not.toHaveBeenCalled();

    await act(async () => (ending === 'is answered' ? answer(answerOf(LINES)) : refuse(failure())));

    await waitFor(() => expect(verdicts[other.call]).toHaveBeenCalledTimes(1));
  });

  it('after two removes the lines are those left after both, though the first answer is slow', async () => {
    const answerFirst = slowFirst();
    const { user, mine } = await show();

    await remove(user, mine, 'ARONI');
    await remove(user, mine, 'PRETTY');
    await answerFirst();
    await waitFor(() => expect(verdicts.removeVerdict).toHaveBeenCalledTimes(2));
    await settle();

    expect(shown(mine)).toEqual(['SNEERAT']);
  });

  it('when the first fails, the second is still sent and shown, and the error stays (guard)', async () => {
    const failFirst = slowFirst({ fails: true });
    const { user, mine } = await show();

    await remove(user, mine, 'ARONI');
    await remove(user, mine, 'PRETTY');
    await failFirst();

    await waitFor(() => expect(shown(mine)).toEqual(['ARONI;0', 'SNEERAT']));
    await settle();
    expect(verdicts.removeVerdict.mock.calls).toEqual([['ARONI'], ['PRETTY']]);
    expect(screen.getByRole('alert')).toHaveTextContent('disk full');
  });

  it.each([
    ['both succeed', false, 2],
    ['the first fails', true, 1],
  ])('the caller is told once for each change that succeeds: %s (guard)', async (_case, fails, told) => {
    const settleFirst = slowFirst({ fails });
    const onVerdictsChanged = vi.fn();
    const { user, mine } = await show({ onVerdictsChanged });

    await remove(user, mine, 'ARONI');
    await remove(user, mine, 'PRETTY');
    await settleFirst();

    await waitFor(() => expect(onVerdictsChanged).toHaveBeenCalledTimes(told));
    await settle();
    expect(verdicts.removeVerdict).toHaveBeenCalledTimes(2);
    expect(onVerdictsChanged).toHaveBeenCalledTimes(told);
  });
});
