/**
 * A change in `My verdicts` waits for one still unanswered from a Lists panel closed since.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { holder, keptVerdicts, settle } from '../heldVerdicts';

const LINES = [
  { word: 'ARONI', score: 0 },
  { word: 'PRETTY', score: 95 },
];

let verdicts;
let held;

beforeEach(() => {
  verdicts = keptVerdicts(LINES);
  held = holder();
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
});
afterEach(async () => {
  await held.releaseAll();
  verdicts.restore();
  vi.restoreAllMocks();
});

async function open(user) {
  const view = render(<WordListPanel />);
  const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
  await mine.findByText('PRETTY;95');
  return { view, mine, user };
}
const remove = (word) => ({
  call: 'removeVerdict',
  args: [word],
  make: ({ user, mine }) => user.click(mine.getByRole('button', { name: `Remove ${word}` })),
});
const add = (word, score) => ({
  call: 'setVerdict',
  args: [{ word, score }],
  make: ({ user, mine }) => user.type(mine.getByRole('textbox', { name: 'Word and score' }), `${word};${score}{Enter}`),
});
const sent = () => [...verdicts.setVerdict.mock.calls, ...verdicts.removeVerdict.mock.calls];

describe('My verdicts, after Lists was closed with a change unanswered', () => {
  it.each([
    ['a remove waits for a remove', 'is answered', remove('ARONI'), remove('PRETTY')],
    ['an add waits for a remove', 'is answered', remove('ARONI'), add('CROCI', 50)],
    ['a remove waits for an add', 'is answered', add('CROCI', 50), remove('PRETTY')],
    ['an add waits for an add', 'has failed', add('CROCI', 50), add('SNEERAT', 40)],
  ])('%s left unanswered by a panel closed since, until that one %s', async (_name, ending, first, second) => {
    const user = userEvent.setup();
    const gate = held.holdNext(verdicts[first.call]);
    const before = await open(user);
    await first.make(before);
    await settle();
    before.view.unmount();

    const after = await open(user);
    await second.make(after);
    await settle();
    expect(sent()).toHaveLength(1);

    if (ending === 'is answered') await gate.answer();
    else await gate.fail(new ApiError({ status: 500, message: 'disk full' }));

    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(verdicts[second.call]).toHaveBeenLastCalledWith(...second.args);
  });
});
