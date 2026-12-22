/**
 * The `never` control of the Review list and its `rejected` mark (word verdicts, source page, points 5 and 9,
 * H, P and R). The real component and hook; api.reviewGrid and the verdict calls are mocked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import ReviewList from '../ReviewList';
import { api, ApiError } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';
import { answerOf, mockVerdictApi } from '../../../__tests__/verdictsApi';

const grid = gridFromRows(['SEA', '###', '...']);
const entry = (number, word, score, extra = {}) => ({
  number,
  direction: 'across',
  row: number,
  col: 0,
  word,
  score,
  in_lists: score !== null,
  theme: false,
  rejected: false,
  ...extra,
});
const OTHERS = [entry(1, 'ZZQ', null), entry(2, 'SELES', -5, { rejected: true })];
const THEME = [entry(5, 'OAK', null, { theme: true }), entry(6, 'EMEU', 0, { theme: true, rejected: true })];
const review = (entries) => ({ success: true, open: 3, entries, repeats: [], obscure_crossings: [] });
const BEFORE = review([...OTHERS, entry(3, 'ARONI', 35), entry(4, 'CROCI', 60), ...THEME]);
const AFTER = review([...OTHERS, entry(3, 'ARONI', 0, { rejected: true }), entry(4, 'CROCI', 60), ...THEME]);

const list = () => screen.getByRole('list', { name: 'Worst first' });
const rowOf = (word) => within(list()).getByText(word).closest('li');
const never = (word) => screen.queryByRole('button', { name: `Never offer ${word} again` });
// The same, where the button must be there: a failure then names it.
const control = (word) => screen.getByRole('button', { name: `Never offer ${word} again` });
const marked = (word) => within(rowOf(word)).queryByText('rejected') !== null;

let verdicts;
let ask;
let onSelectEntry;

async function show(props = {}) {
  const view = render(
    <ReviewList
      grid={grid}
      gridSize={3}
      wordlists={['comprehensive']}
      theme={null}
      onSelectEntry={onSelectEntry}
      {...props}
    />
  );
  await screen.findByText('3 entries still open');
  return view;
}

beforeEach(() => {
  let rejected = false;
  verdicts = mockVerdictApi();
  verdicts.setVerdict.mockImplementation(async (line) => {
    rejected = true;
    return answerOf([line]);
  });
  ask = vi.spyOn(api, 'reviewGrid').mockImplementation(async () => (rejected ? AFTER : BEFORE));
  onSelectEntry = vi.fn();
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

describe('never, in the Review list', () => {
  it('stands beside each entry that is neither a theme word nor rejected; a rejected one says so', async () => {
    await show();
    const rows = BEFORE.entries.map(({ word }) => [
      word,
      within(rowOf(word)).queryByRole('button', { name: `Never offer ${word} again` })?.textContent ?? null,
      marked(word),
    ]);
    expect(rows).toEqual([
      ['ZZQ', 'never', false],
      ['SELES', null, true],
      ['ARONI', 'never', false],
      ['CROCI', 'never', false],
      ['OAK', null, false],
      ['EMEU', null, true],
    ]);
  });

  it('a click rejects the word, does not select the entry, and asks for the review again', async () => {
    await show();
    expect(marked('ARONI')).toBe(false);

    fireEvent.click(control('ARONI'));
    await waitFor(() => expect(marked('ARONI')).toBe(true));

    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'ARONI', score: 0 });
    expect(onSelectEntry).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1][0]).toEqual(ask.mock.calls[0][0]);
    expect(never('ARONI')).toBeNull();
    expect(control('CROCI')).toBeInTheDocument();
  });

  it('does nothing while editing is paused', async () => {
    await show({ editingPaused: true });
    expect(control('ARONI')).toBeInTheDocument();

    fireEvent.click(control('ARONI'));

    expect(verdicts.setVerdict).not.toHaveBeenCalled();
    expect(onSelectEntry).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('a request that fails says so, and nothing is asked again', async () => {
    verdicts.setVerdict.mockRejectedValue(new ApiError({ status: 500, message: 'disk full' }));
    await show();

    fireEvent.click(control('ARONI'));

    expect(await screen.findByRole('alert')).toHaveTextContent('ARONI was not rejected: disk full');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(marked('ARONI')).toBe(false);
    expect(control('ARONI')).toBeInTheDocument();
  });
});
