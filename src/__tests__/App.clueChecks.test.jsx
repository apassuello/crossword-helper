/**
 * Plan 2026-12-22-clue-checks through the real App: what `api.checkClues` answers reaches the
 * open Clues panel as its line and marks, and a part of the line moves the cursor.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { spyApp, waitForBlank15, openClues, clueInputs, writeClue } from './appClues';
import { stubCheckClues } from './importExportHelpers';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

// The 30 entries of a blank 15x15.
const ENTRIES = [
  ...Array.from({ length: 15 }, (_, r) => `${r},0,across`),
  ...Array.from({ length: 15 }, (_, c) => `0,${c},down`),
];
const MARK = 'Contains its answer: rose';

// Stands for the CLI: any clue that says "rose" contains its answer.
const answer = async ({ clues }) => ({
  success: true,
  statuses: Object.fromEntries(Object.keys(clues).map((k) => [k, 'ok'])),
  unclued: ENTRIES.filter((k) => !clues[k]),
  contains_answer: Object.fromEntries(
    Object.keys(clues)
      .filter((k) => /rose/.test(clues[k].text))
      .map((k) => [k, ['rose']])
  ),
  not_compared: [],
});

let stub;
beforeEach(() => {
  spyApp();
  stub = stubCheckClues(answer);
});
afterEach(() => {
  stub.restore();
  vi.restoreAllMocks();
});

const rowOf = (input) => input.closest('.xw-clue-row');
const button = (name) => screen.getByRole('button', { name });
const later = { timeout: 3000 };

/** The Clues panel open, with a flagged clue on 1 Across and its answer arrived. */
const flaggedPanel = async () => {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitForBlank15(view.container);
  await openClues(user);
  await writeClue(user, clueInputs()[0], 'A rose');
  await waitFor(() => expect(rowOf(clueInputs()[0]).textContent).toContain(MARK), later);
  return { user, ...view };
};

describe('the clue checks in the open Clues panel', () => {
  it('shows the line and the mark for a clue that contains its answer', async () => {
    await flaggedPanel();
    expect(button('29 entries have no clue')).toBeInTheDocument();
    expect(button('1 clue contains its answer')).toBeInTheDocument();
    expect(rowOf(clueInputs()[1]).textContent).not.toContain('Contains its answer');
  });

  it('asks again when the clue is reworded, and the mark goes at once', async () => {
    const { user, container } = await flaggedPanel();
    const before = stub.fn.mock.calls.length;

    await writeClue(user, clueInputs()[0], 'A bloom');
    expect(container.textContent).not.toContain(MARK);

    await waitFor(() => expect(stub.fn.mock.calls.length).toBe(before + 1), later);
    expect(stub.fn.mock.calls[before][0].clues['0,0,across'].text).toBe('A bloom');
    await waitFor(() => expect(screen.queryByRole('button', { name: /contains its answer/ })).toBeNull(), later);
    expect(button('29 entries have no clue')).toBeInTheDocument();
    expect(container.textContent).not.toContain('Contains its answer');
  });

  it('puts the cursor in the field a part of the line points to', async () => {
    const { user } = await flaggedPanel();

    // Writing the clue left 1 Across selected, so the next entry with none is the second row.
    await user.click(button('29 entries have no clue'));
    expect(clueInputs()[1]).toHaveFocus();
    expect(rowOf(clueInputs()[1])).toHaveClass('on');

    await user.click(button('29 entries have no clue'));
    expect(clueInputs()[2]).toHaveFocus();

    await user.click(button('1 clue contains its answer'));
    expect(clueInputs()[0]).toHaveFocus();
    expect(rowOf(clueInputs()[0])).toHaveClass('on');
  });
});
