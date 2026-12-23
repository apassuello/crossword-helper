/**
 * `never` without an answer in the words for an entry and in the Review list. The real components and hooks;
 * api.rankWords, api.reviewGrid and the verdict calls are mocked.
 */
import React, { useReducer } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RankedWords from '../RankedWords';
import ReviewList from '../ReviewList';
import { api, ApiError } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';
import { mockVerdictApi } from '../../../__tests__/verdictsApi';
import { settle, timedOut } from '../../../__tests__/heldVerdicts';

const UNDER_LOAD = { timeout: 5000 };
const NO_ANSWER =
  'No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.';
const PANELS = [
  [
    'the words for an entry',
    (onVerdictsChanged) => (
      <RankedWords
        grid={gridFromRows(['..O.I', '.....', '.....', '.....', '.....'])}
        gridSize={5}
        wordlists={['comprehensive']}
        selectedCell={{ row: 0, col: 0, direction: 'across' }}
        onSelectWord={() => {}}
        onVerdictsChanged={onVerdictsChanged}
      />
    ),
  ],
  [
    'the Review list',
    (onVerdictsChanged) => (
      <ReviewList
        grid={gridFromRows(['SEA', '###', '...'])}
        gridSize={3}
        wordlists={['comprehensive']}
        theme={null}
        onSelectEntry={() => {}}
        onVerdictsChanged={onVerdictsChanged}
      />
    ),
  ],
];

let verdicts;

beforeEach(() => {
  verdicts = mockVerdictApi();
  verdicts.setVerdict.mockImplementation(async () => {
    throw timedOut();
  });
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 1, words: [{ word: 'ARONI', score: 60, room: 3 }],
    next: null, left_out: 0, timed_out: false, not_tried: 0,
  });
  vi.spyOn(api, 'reviewGrid').mockResolvedValue({
    success: true,
    open: 3,
    entries: [
      { number: 1, direction: 'across', row: 0, col: 0, word: 'ARONI', score: 60, in_lists: true, theme: false, rejected: false },
    ],
    repeats: [],
    obscure_crossings: [],
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

describe.each(PANELS)('never without an answer, in %s', (_name, panel) => {
  async function click() {
    const onVerdictsChanged = vi.fn();
    render(panel(onVerdictsChanged));
    fireEvent.click(await screen.findByRole('button', { name: 'Never offer ARONI again' }, UNDER_LOAD));
    await settle();
    return onVerdictsChanged;
  }

  it('says that the word may still have been rejected', async () => {
    await click();

    expect(screen.getByRole('alert').textContent).toBe(NO_ANSWER);
  });

  it('tells the caller once', async () => {
    const onVerdictsChanged = await click();

    expect(onVerdictsChanged).toHaveBeenCalledTimes(1);
  });
});

describe('never without an answer, when the review asked again fails', () => {
  const grid = gridFromRows(['SEA', '###', '...']);
  /** As App does: a change told of moves `verdictsEpoch`. */
  function LikeApp() {
    const [verdictsEpoch, noteVerdictsChanged] = useReducer((n) => n + 1, 0);
    return (
      <ReviewList
        grid={grid}
        gridSize={3}
        wordlists={['comprehensive']}
        theme={null}
        onSelectEntry={() => {}}
        verdictsEpoch={verdictsEpoch}
        onVerdictsChanged={noteVerdictsChanged}
      />
    );
  }

  it('still says that the word may have been rejected, beside the failed review', async () => {
    render(<LikeApp />);
    const never = await screen.findByRole('button', { name: 'Never offer ARONI again' }, UNDER_LOAD);
    api.reviewGrid.mockRejectedValue(new ApiError({ status: 500, message: 'lists unreadable' }));

    fireEvent.click(never);
    await settle();

    expect(await screen.findByText('The review failed: lists unreadable', {}, UNDER_LOAD)).toBeInTheDocument();
    expect(screen.getByText(NO_ANSWER)).toBeInTheDocument();
  });
});
