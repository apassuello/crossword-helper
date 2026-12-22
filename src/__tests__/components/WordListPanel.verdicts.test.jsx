/**
 * `My verdicts` in the Lists tab (word verdicts, source page, point 10 and U): its lines apart from the ticked
 * lists, `remove` beside each, and a field that takes a typed `WORD;N` line.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { answerOf, mockVerdictApi } from '../verdictsApi';

const LINES = [
  { word: 'ARONI', score: 0 },
  { word: 'PRETTY', score: 95 },
  { word: 'SNEERAT', score: null },
];
const BAD_LINE = 'Write a line as WORD;N, with N from 0 to 100.';
const NONE = 'No verdicts yet.';

let verdicts;

beforeEach(() => {
  verdicts = mockVerdictApi(LINES);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'custom/mine', name: 'mine', category: 'custom' }],
    categories: {},
    tags: {},
  });
  vi.spyOn(api, 'getWordlist').mockResolvedValue({
    metadata: { name: 'mine', category: 'custom', description: 'A list of mine' },
    words: ['AAA'],
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

async function show() {
  const user = userEvent.setup();
  render(<WordListPanel wordlists={['custom/mine']} onWordlistsChange={() => {}} />);
  const region = await screen.findByRole('region', { name: 'My verdicts' });
  return { user, region, mine: within(region) };
}
const field = (mine) => mine.getByRole('textbox', { name: 'Word and score' });
const add = (mine) => mine.getByRole('button', { name: 'Add verdict' });

describe('My verdicts in the Lists tab', () => {
  it('shows each line with its remove and no tick box, whether or not a list is open', async () => {
    const { user, region, mine } = await show();
    expect(await mine.findByText('ARONI;0')).toBeInTheDocument();
    expect(mine.getByText('PRETTY;95')).toBeInTheDocument();
    expect(mine.getByText('SNEERAT')).toBeInTheDocument();
    for (const word of ['ARONI', 'PRETTY', 'SNEERAT']) {
      expect(mine.getByRole('button', { name: `Remove ${word}` })).toHaveTextContent(/^remove$/);
    }
    expect(mine.queryByText(NONE)).toBeNull();
    expect(mine.queryByRole('checkbox')).toBeNull();
    // The ticked lists have theirs, outside it.
    const tick = await screen.findByRole('checkbox', { name: 'mine' });
    expect(region).not.toContainElement(tick);

    await user.click(screen.getByText('mine', { selector: '.wordlist-name' }));
    await screen.findByText('A list of mine');
    expect(within(screen.getByRole('region', { name: 'My verdicts' })).getByText('ARONI;0')).toBeInTheDocument();
  });

  it('says so when there are none', async () => {
    verdicts.getVerdicts.mockResolvedValue(answerOf([]));
    const { mine } = await show();
    expect(await mine.findByText(NONE)).toBeInTheDocument();
    expect(mine.queryByRole('button', { name: /^Remove / })).toBeNull();
  });

  it("remove takes the word out, and the lines are then those of the answer", async () => {
    // The answer also differs in a line that was not touched: the file may have been edited by hand.
    verdicts.removeVerdict.mockResolvedValue(answerOf([{ word: 'PRETTY', score: 90 }]));
    const { user, mine } = await show();

    await user.click(await mine.findByRole('button', { name: 'Remove ARONI' }));

    expect(await mine.findByText('PRETTY;90')).toBeInTheDocument();
    expect(verdicts.removeVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.removeVerdict).toHaveBeenCalledWith('ARONI');
    for (const gone of ['ARONI;0', 'PRETTY;95', 'SNEERAT']) expect(mine.queryByText(gone)).toBeNull();
  });

  it.each([
    ['PRETTY;95', 'the button', 'PRETTY', 95],
    ['PRETTY;95', 'Enter', 'PRETTY', 95],
    ['ARONI;0', 'the button', 'ARONI', 0],
    ['CROCI;100', 'the button', 'CROCI', 100],
  ])('%s is added with %s, and the field is then empty', async (typed, how, word, score) => {
    verdicts.getVerdicts.mockResolvedValue(answerOf([]));
    verdicts.setVerdict.mockResolvedValue(answerOf([{ word, score }]));
    const { user, mine } = await show();
    await mine.findByText(NONE);

    await user.type(field(mine), how === 'Enter' ? `${typed}{Enter}` : typed);
    if (how !== 'Enter') await user.click(add(mine));

    expect(await mine.findByText(typed)).toBeInTheDocument();
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word, score });
    await waitFor(() => expect(field(mine)).toHaveValue(''));
    expect(mine.queryByText(NONE)).toBeNull();
  });

  it.each(['PRETTY', 'PRETTY;', 'PRETTY;101', 'PRETTY;-5', 'PRETTY;1.5', 'PRETTY;ten', ';50'])(
    '%s sends nothing and says how to write a line',
    async (typed) => {
      const { user, mine } = await show();

      await user.type(field(mine), typed);
      await user.click(add(mine));

      expect(await screen.findByText(BAD_LINE)).toBeInTheDocument();
      expect(verdicts.setVerdict).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['adding', 'setVerdict', async (user, mine) => user.type(field(mine), 'CROCI;50{Enter}')],
    ['removing', 'removeVerdict', async (user, mine) => user.click(mine.getByRole('button', { name: 'Remove ARONI' }))],
  ])('a request that fails while %s says why, and the lines stay', async (_name, call, act) => {
    verdicts[call].mockRejectedValue(new ApiError({ status: 500, message: 'disk full' }));
    const { user, mine } = await show();
    await mine.findByText('ARONI;0');

    await act(user, mine);

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
    for (const line of ['ARONI;0', 'PRETTY;95', 'SNEERAT']) expect(mine.getByText(line)).toBeInTheDocument();
  });

  it('a request that fails while reading the lines says why', async () => {
    verdicts.getVerdicts.mockRejectedValue(new ApiError({ status: 500, message: 'file unreadable' }));
    render(<WordListPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('file unreadable');
  });
});
