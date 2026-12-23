/**
 * An answer about the time before a `never`, arriving after it, is not shown in the words for an entry
 * (word verdicts, source page, AJ). The real component and hook; api.rankWords and the verdict calls are
 * mocked, under fake timers.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RankedWords from '../RankedWords';
import { RANK_WAIT_MS } from '../../../hooks/useRankedWords';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';
import { answerOf, mockVerdictApi } from '../../../__tests__/verdictsApi';

const grid = gridFromRows(['..O.I', '.....', '.....', '.....', '.....']);
const page = (words, next = null) => ({
  success: true,
  refuted: false,
  dead_entry: null,
  total: 3,
  words: words.map((word) => ({ word, score: 60, room: 3 })),
  next,
  left_out: 0,
  timed_out: next !== null,
  not_tried: next === null ? 0 : 1,
});
const shown = () => Array.from(document.querySelectorAll('.xw-ranked-text'), (n) => n.textContent);
const settle = async () => {
  for (let round = 0; round < 3; round++) await act(() => vi.advanceTimersByTimeAsync(RANK_WAIT_MS));
};

let verdicts;

beforeEach(() => {
  vi.useFakeTimers();
  verdicts = mockVerdictApi();
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a late answer about the time before a never', () => {
  it('is not added to the words for the entry', async () => {
    let rejected = false;
    let answerLate;
    verdicts.setVerdict.mockImplementation(async (line) => {
      rejected = true;
      return answerOf([line]);
    });
    // The second page is held back until after the new first page is shown.
    vi.spyOn(api, 'rankWords').mockImplementation(async ({ offset }) => {
      if (offset > 0) return new Promise((resolve) => { answerLate = resolve; });
      return rejected ? page(['CROCI']) : page(['ARONI', 'CROCI'], 2);
    });
    render(
      <RankedWords
        grid={grid} gridSize={5} wordlists={['comprehensive']}
        selectedCell={{ row: 0, col: 0, direction: 'across' }} onSelectWord={vi.fn()}
      />
    );
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Check more' }));
    await settle();
    expect(answerLate).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Never offer ARONI again' }));
    await settle();
    expect(shown()).toEqual(['CROCI']);

    await act(async () => answerLate(page(['SHOJI'])));
    await settle();
    expect(shown()).toEqual(['CROCI']);
  });
});
