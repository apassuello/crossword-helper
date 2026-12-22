/**
 * The ranked word list in the real App (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md): it sits in the Search panel, follows the
 * selected entry, and a click writes the word from the entry's first cell.
 * Real App, real hook, real timers; only the API client is spied.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const cells = (c) => c.querySelectorAll('rect[fill="transparent"]');
const WORD = 'CROSSWORDPUZZLE';
let rankSpy;

beforeEach(() => {
  const store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive', category: 'core' }] });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: { '(0,0)': 1, '(1,0)': 16 } });
  vi.spyOn(api, 'checkFill').mockResolvedValue({ success: true, refuted: false, entry: null });
  rankSpy = vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 1, next: null, left_out: 0, timed_out: false, not_tried: 0,
    words: [{ word: WORD, score: 90, room: 12 }],
  });
});
afterEach(() => { vi.restoreAllMocks(); });

async function openSearchAt(index) {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(cells(view.container)).toHaveLength(225));
  await user.click(cells(view.container)[index]);
  await user.click(screen.getByRole('button', { name: /^search$/i }));
  const panel = await screen.findByRole('region', { name: 'Words for the selected entry' });
  return { user, panel, ...view };
}

describe('the ranked word list in the App', () => {
  it('lists the words of the selected entry; a click from its middle fills it from the start', async () => {
    const { user, panel, container } = await openSearchAt(15 + 6); // row 1, column 6
    const row = await within(panel).findByRole('button', { name: new RegExp(`^${WORD}`) });
    expect(row).toHaveTextContent('90');
    expect(row).toHaveTextContent('leaves 12');
    await waitFor(() => expect(panel).toHaveTextContent('Words for 16 Across'));
    expect(rankSpy.mock.calls[0][0]).toMatchObject({ row: 1, col: 0, direction: 'across', wordlists: ['comprehensive'] });

    await user.click(row);
    await waitFor(() => expect(panel).toHaveTextContent('This entry is full. Clear it to see words.'));
    const asked = api.checkFill.mock.calls;
    await waitFor(() => expect(asked[asked.length - 1][0].grid[1].join('')).toBe(WORD), { timeout: 3000 });
    expect(container.querySelector('.xw-grid-focus')).toBeInTheDocument();
  });

  it('asks with no minimum until the box under the grid is ticked, then with the Autofill figure, and says so under the list', async () => {
    const { user, panel } = await openSearchAt(15 + 6);
    await within(panel).findByRole('button', { name: new RegExp(`^${WORD}`) });
    expect(rankSpy.mock.calls.every((c) => !('minScore' in c[0]))).toBe(true);
    expect(within(panel).queryByText(/are not shown/)).toBeNull();

    await user.click(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }));
    await within(panel).findByText('Words under 30 are not shown.');
    expect(rankSpy.mock.calls[rankSpy.mock.calls.length - 1][0].minScore).toBe(30);
  });

  it('asks with the short-entry cut-off once the box is ticked and one is chosen', async () => {
    const { user, panel } = await openSearchAt(15 + 6);
    await within(panel).findByRole('button', { name: new RegExp(`^${WORD}`) });
    await user.click(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /except in entries of up to/ }), '4');
    await waitFor(() => expect(rankSpy.mock.calls[rankSpy.mock.calls.length - 1][0].anyScoreUpTo).toBe(4));
    expect(rankSpy.mock.calls[rankSpy.mock.calls.length - 1][0].minScore).toBe(30);
    expect(await within(panel).findByText('Words under 30 are not shown.')).toBeInTheDocument();
  });

  it('asks with the theme set the App holds', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />, { wrapper: ToastProvider });
    await waitFor(() => expect(cells(container)).toHaveLength(225));
    const focus = () => container.querySelector('.xw-grid-focus');
    fireEvent.click(cells(container)[0]);
    for (const key of WORD) fireEvent.keyDown(focus(), { key });
    fireEvent.click(cells(container)[1]);
    fireEvent.keyDown(focus(), { key: 'l', ctrlKey: true }); // marks the word: with no set, it starts one
    await user.click(cells(container)[15 + 6]);
    await user.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => {
      const theme = rankSpy.mock.calls[rankSpy.mock.calls.length - 1][0].theme;
      expect((theme?.entries || []).map((entry) => entry.text)).toEqual([WORD]);
    });
  });

  it('no word shows before it was tried; the wait leaves the focus in the grid, and then a click writes it', async () => {
    const answer = {
      success: true, refuted: false, dead_entry: null, total: 1, next: null, left_out: 0, timed_out: false, not_tried: 0,
      words: [{ word: WORD, score: 90, room: 12 }],
    };
    const trials = []; // one per trying question, with what finishes it
    rankSpy.mockImplementation((q) =>
      q.dropBlocking ? new Promise((resolve) => { trials.push({ q, finish: () => resolve(answer) }); }) : Promise.resolve(answer));
    const { user, panel, container } = await openSearchAt(15 + 6);
    await user.click(cells(container)[15 + 6]);
    const gridFocus = document.activeElement;
    expect(container.querySelector('.xw-grid-focus')).toContainElement(gridFocus);

    // The second click on the cell turned the selection to the down entry: wait for its trials.
    await waitFor(() => expect(trials[trials.length - 1]?.q.direction).toBe('down'));
    expect(panel).toHaveTextContent('Trying the words…');
    expect(within(panel).queryByRole('button', { name: new RegExp(WORD) })).toBeNull();

    await act(async () => trials[trials.length - 1].finish());
    expect(document.activeElement).toBe(gridFocus);
    const row = within(panel).getByRole('button', { name: new RegExp(`^${WORD}`) });
    expect(row).not.toHaveAttribute('aria-disabled');
    await user.click(row);
    await waitFor(() => expect(panel).toHaveTextContent('This entry is full. Clear it to see words.'));
  });

  it('asks nothing while another tool is open', async () => {
    const { user, panel } = await openSearchAt(0);
    await within(panel).findByRole('button', { name: new RegExp(`^${WORD}`) });
    const asked = rankSpy.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /^clues$/i }));
    await user.click(cells(document)[40]);
    await new Promise((r) => setTimeout(r, 400));
    expect(rankSpy).toHaveBeenCalledTimes(asked);
  });
});
