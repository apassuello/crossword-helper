/**
 * The `never` control beside each of the words for an entry (word verdicts, source page, point 9, F, P and Q).
 * The real component and hook; api.rankWords and the verdict calls are mocked, under fake timers.
 * The entry is ??O?I, which ARONI, CROCI and SHOJI fit.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RankedWords from '../RankedWords';
import { RANK_WAIT_MS } from '../../../hooks/useRankedWords';
import { api, ApiError } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';
import { answerOf, mockVerdictApi } from '../../../__tests__/verdictsApi';

const grid = gridFromRows(['..O.I', '.....', '.....', '.....', '.....']);
const word = (text, score, extra = {}) => ({ word: text, score, room: 3, ...extra });
const page = (words, next = null) => ({
  success: true,
  refuted: false,
  dead_entry: null,
  total: 3,
  words,
  next,
  left_out: 0,
  timed_out: next !== null,
  not_tried: next === null ? 0 : 1,
});
const never = (text) => screen.queryByRole('button', { name: `Never offer ${text} again` });
// The same, where the button must be there: a failure then names it.
const control = (text) => screen.getByRole('button', { name: `Never offer ${text} again` });
const shown = () => Array.from(document.querySelectorAll('.xw-ranked-text'), (n) => n.textContent);
// More than one round: a question the screen asks after an answer has its own wait.
const settle = async () => {
  for (let round = 0; round < 3; round++) await act(() => vi.advanceTimersByTimeAsync(RANK_WAIT_MS));
};

let verdicts;
let rank;
let rejected;
const onSelectWord = vi.fn();

const panel = (props) => (
  <RankedWords
    grid={grid}
    gridSize={5}
    wordlists={['comprehensive']}
    selectedCell={{ row: 0, col: 0, direction: 'across' }}
    onSelectWord={onSelectWord}
    {...props}
  />
);

beforeEach(() => {
  vi.useFakeTimers();
  rejected = false;
  verdicts = mockVerdictApi();
  verdicts.setVerdict.mockImplementation(async (line) => {
    rejected = true;
    return answerOf([line]);
  });
  // Two pages until ARONI is rejected. After that the first page holds CROCI alone and SHOJI is not tried yet.
  rank = vi.spyOn(api, 'rankWords').mockImplementation(async ({ offset }) => {
    if (rejected) return page([word('CROCI', 50)], 2);
    return offset === 0 ? page([word('ARONI', 60), word('CROCI', 50)], 2) : page([word('SHOJI', 40)]);
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
  onSelectWord.mockReset();
});

describe('never, beside the words for an entry', () => {
  it('a click rejects the word, does not write it, and asks for the first page again', async () => {
    render(panel());
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Check more' }));
    await settle();
    expect(shown()).toEqual(['ARONI', 'CROCI', 'SHOJI']);
    expect(control('ARONI')).toHaveTextContent(/^never$/);
    const asked = rank.mock.calls.length;

    fireEvent.click(control('ARONI'));
    await settle();

    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'ARONI', score: 0 });
    expect(onSelectWord).not.toHaveBeenCalled();
    expect(rank.mock.calls.length).toBeGreaterThan(asked);
    expect(rank.mock.calls.at(-1)[0]).toMatchObject({ offset: 0, row: 0, col: 0, direction: 'across' });
    expect(shown()).toEqual(['CROCI']);
    expect(control('CROCI')).toBeInTheDocument();
  });

  it('a word of the theme set has none, beside a word that has one', async () => {
    rank.mockResolvedValue(page([word('ARONI', 0, { theme: true }), word('CROCI', 50)]));
    render(panel({ themeSet: { entries: [{ text: 'Aroni' }] } }));
    await settle();
    expect(shown()).toEqual(['ARONI', 'CROCI']);
    expect(control('CROCI')).toBeInTheDocument();
    expect(never('ARONI')).toBeNull();
  });

  it('does nothing while editing is paused', async () => {
    const { rerender } = render(panel());
    await settle();
    rerender(panel({ editingPaused: true }));
    const asked = rank.mock.calls.length;
    expect(control('ARONI')).toBeInTheDocument();

    fireEvent.click(control('ARONI'));
    await settle();

    expect(verdicts.setVerdict).not.toHaveBeenCalled();
    expect(onSelectWord).not.toHaveBeenCalled();
    expect(rank).toHaveBeenCalledTimes(asked);
  });

  it('a request that fails says so, and nothing is asked again', async () => {
    verdicts.setVerdict.mockRejectedValue(new ApiError({ status: 500, message: 'disk full' }));
    render(panel());
    await settle();
    const asked = rank.mock.calls.length;

    fireEvent.click(control('ARONI'));
    await settle();

    expect(screen.getByRole('alert')).toHaveTextContent('ARONI was not rejected: disk full');
    expect(rank).toHaveBeenCalledTimes(asked);
    expect(shown()).toEqual(['ARONI', 'CROCI']);
  });
});
