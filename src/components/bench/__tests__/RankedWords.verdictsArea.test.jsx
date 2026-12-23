/**
 * `never` in the block of area words while editing is paused (word verdicts, source page, AK). The real
 * component; api.rankWords and the verdict calls are mocked. The App cannot show this state: its block is
 * reached only from the Search tool, and an autofill is started from another one.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import RankedWords from '../RankedWords';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';
import { mockVerdictApi } from '../../../__tests__/verdictsApi';

const BLOCK = 'With a fill of the marked area behind them';
const grid = gridFromRows(['.....', '.....', '.....', '.....', '.....']);
const areaWords = {
  sig: 'the question',
  status: 'done',
  ended: 'exhausted',
  words: [{ word: 'STORE', score: 80, fill: 0 }],
  fills: [{ words: [], letters: [] }],
  complete: true,
  shared: null,
};

let verdicts;
const onSelectWord = vi.fn();
const panel = (editingPaused) => (
  <RankedWords
    grid={grid}
    gridSize={5}
    wordlists={['comprehensive']}
    selectedCell={{ row: 0, col: 0, direction: 'across' }}
    areaWords={areaWords}
    editingPaused={editingPaused}
    onPreviewFill={() => {}}
    onSelectWord={onSelectWord}
  />
);
const never = () =>
  within(screen.getByRole('list', { name: BLOCK })).getByRole('button', { name: 'Never offer STORE again' });

beforeEach(() => {
  verdicts = mockVerdictApi();
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 0, words: [], next: null, left_out: 0, timed_out: false,
    not_tried: 0,
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
  onSelectWord.mockReset();
});

describe('never in the block of area words', () => {
  it('does nothing while editing is paused', async () => {
    const view = render(panel(true));

    await act(async () => fireEvent.click(never()));
    expect(verdicts.setVerdict).not.toHaveBeenCalled();
    expect(onSelectWord).not.toHaveBeenCalled();

    // The same button, once editing is on again: the click above did reach it.
    view.rerender(panel(false));
    await act(async () => fireEvent.click(never()));
    expect(verdicts.setVerdict).toHaveBeenCalledTimes(1);
    expect(verdicts.setVerdict).toHaveBeenCalledWith({ word: 'STORE', score: 0 });
    expect(onSelectWord).not.toHaveBeenCalled();
  });
});
