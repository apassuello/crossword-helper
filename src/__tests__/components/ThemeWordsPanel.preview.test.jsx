/**
 * ThemeWordsPanel tells App which suggestion the user is pointing at (`onPreviewPlacement`), so the
 * grid can show it before it is applied. What App is told last is what the grid shows.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemeWordsPanel from '../../components/ThemeWordsPanel';
import { createEmptyGrid } from '../fixtures/gridFixtures';
import { setOf, deferred, routePlacements, routeReport, reportFor } from '../themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));

const LIST_WAIT = { timeout: 4000 };
const place = (word, row) => ({
  word, row, col: 0, direction: 'across', score: 90, reasoning: `${word} in row ${row}`, added_black_squares: [],
});
const listOf = (...rows) => ({
  suggestions: [{ word: 'ALPHA', length: 5, suggestions: rows.map((row) => place('ALPHA', row)) }],
});
const typed = (letter) => {
  const grid = createEmptyGrid(15);
  grid[14][14] = { ...grid[14][14], letter };
  return grid;
};

const onPreview = vi.fn();
const shown = () => (onPreview.mock.calls.length ? onPreview.mock.lastCall[0] : null);
const card = (row) => screen.getByText(`ALPHA in row ${row}`).closest('.suggestion-card');
const applyButton = (row) => card(row).querySelector('.apply-btn');

// One set object for the whole file: a new one would be a new document's set, and a new report.
const THEME = setOf('ALPHA');
const panel = (props) => (
  <ThemeWordsPanel
    grid={createEmptyGrid(15)}
    gridSize={15}
    themeSet={THEME}
    onApplyPlacement={vi.fn()}
    onPreviewPlacement={onPreview}
    onClose={vi.fn()}
    {...props}
  />
);

async function showPanel(props) {
  const view = render(panel(props));
  await waitFor(() => expect(document.querySelector('.suggestion-card')).not.toBeNull(), LIST_WAIT);
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  routeReport();
});
afterEach(() => vi.restoreAllMocks());

describe('pointing at a suggestion', () => {
  it('shows the one under the pointer, then the next, then none', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2, 7));
    await showPanel();

    await user.hover(card(2));
    expect(shown()).toEqual(place('ALPHA', 2));
    await user.hover(card(7));
    expect(shown()).toEqual(place('ALPHA', 7));
    await user.unhover(card(7));
    expect(shown()).toBeNull();
  });

  it('shows none once the pointer has left a card whose button was clicked', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2));
    await showPanel();

    await user.click(applyButton(2));
    expect(applyButton(2)).toHaveFocus();
    expect(shown()).toEqual(place('ALPHA', 2));
    await user.unhover(card(2));
    expect(shown()).toBeNull();
  });

  it('shows none while autofill runs', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2));
    const view = await showPanel();
    await user.hover(card(2));
    expect(shown()).toEqual(place('ALPHA', 2));

    view.rerender(panel({ editingPaused: true }));
    expect(shown()).toBeNull();
  });

  it('shows none when the panel closes', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2));
    const view = await showPanel();
    await user.hover(card(2));
    expect(shown()).toEqual(place('ALPHA', 2));

    view.unmount();
    expect(shown()).toBeNull();
  });
});

describe('the grid changes under a still pointer', () => {
  it('shows none until the refreshed list is in, then what the card now says', async () => {
    const user = userEvent.setup();
    const second = deferred();
    const calls = routePlacements((_body, n) => (n === 0 ? listOf(2) : second.promise));
    const view = await showPanel();
    await user.hover(card(2));
    expect(shown()).toEqual(place('ALPHA', 2));

    view.rerender(panel({ grid: typed('Z') }));
    expect(shown()).toBeNull();
    await waitFor(() => expect(calls).toHaveLength(2), LIST_WAIT);
    expect(shown()).toBeNull();

    await act(async () => second.resolve(listOf(9)));
    await waitFor(() => expect(shown()).toEqual(place('ALPHA', 9)));
  });
});

describe('the list goes away under the pointer', () => {
  it('shows none when the list is back, until a card is pointed at again', async () => {
    const user = userEvent.setup();
    const again = deferred();
    // `AB` is too short to be placed, so the list is hidden while it is checked and comes back unasked.
    const answer = (body) => reportFor(body, { statuses: { AB: 'too_short' } });
    routeReport((body, n) => (n === 0 ? answer(body) : again.promise.then(() => answer(body))));
    routePlacements(() => listOf(2));
    const view = await showPanel();
    await user.hover(card(2));
    expect(shown()).toEqual(place('ALPHA', 2));

    const longer = setOf('ALPHA', 'AB');
    view.rerender(panel({ themeSet: longer }));
    expect(document.querySelector('.suggestion-card')).toBeNull();
    expect(shown()).toBeNull();

    await act(async () => again.resolve());
    await waitFor(() => expect(document.querySelector('.suggestion-card')).not.toBeNull(), LIST_WAIT);
    expect(shown()).toBeNull();
  });
});

describe('reaching a suggestion from the keyboard', () => {
  it('shows the one whose button has the focus, and none when the focus moves on', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2, 7));
    await showPanel();

    screen.getByRole('button', { name: /apply all best placements/i }).focus();
    await user.tab();
    expect(applyButton(2)).toHaveFocus();
    expect(shown()).toEqual(place('ALPHA', 2));
    await user.tab();
    expect(shown()).toEqual(place('ALPHA', 7));
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(shown()).toBeNull();
  });

  it('leaves the card under the pointer showing when the focus leaves another one', async () => {
    const user = userEvent.setup();
    routePlacements(() => listOf(2, 7));
    await showPanel();

    screen.getByRole('button', { name: /apply all best placements/i }).focus();
    await user.tab();
    await user.hover(card(7));
    act(() => applyButton(2).blur());
    expect(shown()).toEqual(place('ALPHA', 7));
  });
});
