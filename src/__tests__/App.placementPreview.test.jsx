/**
 * The grid shows a theme placement while the user points at its suggestion, and is left exactly as
 * it was: nothing is written, saved or undoable.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';
import { api } from '../api/client';
import { routeReport } from './themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const LIST_WAIT = { timeout: 4000 };
const svg = () => document.querySelector('.xw-grid-svg');
const card = () => document.querySelector('.suggestion-card');
const drawn = () => ({
  letters: [...svg().querySelectorAll('[data-preview]')].map((el) => el.textContent).join(''),
  word: svg().querySelectorAll('[data-placement="word"]').length,
  black: svg().querySelectorAll('[data-placement="black"]').length,
});

beforeEach(() => {
  vi.clearAllMocks();
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  routeReport();
  vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
    suggestions: [
      {
        word: 'ALPHA',
        length: 5,
        suggestions: [
          { word: 'ALPHA', row: 3, col: 0, direction: 'across', score: 90, reasoning: 'ok', added_black_squares: [[3, 5], [11, 9]] },
        ],
      },
    ],
  });
});
afterEach(() => vi.restoreAllMocks());

async function pointAtTheSuggestion(user) {
  render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(svg()).not.toBeNull());
  await user.click(screen.getByRole('button', { name: /^Theme$/ }));
  await user.type(document.querySelector('.theme-words-panel textarea'), 'ALPHA');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  const find = await screen.findByRole('button', { name: /find placements/i });
  await waitFor(() => expect(find).toBeEnabled(), LIST_WAIT);
  await user.click(find);
  await waitFor(() => expect(card()).not.toBeNull(), LIST_WAIT);
  const before = svg().innerHTML;
  await user.hover(card());
  return before;
}

describe('pointing at a placement suggestion', () => {
  it('draws the word and its black squares on the grid, and leaves the grid as it was', async () => {
    const user = userEvent.setup();
    const before = await pointAtTheSuggestion(user);
    expect(drawn()).toEqual({ letters: 'ALPHA', word: 5, black: 2 });

    await user.unhover(card());
    expect(svg().innerHTML).toBe(before);
  });

  it('is gone when the panel is closed under the pointer', async () => {
    const user = userEvent.setup();
    const before = await pointAtTheSuggestion(user);
    expect(drawn().word).toBe(5);

    fireEvent.click(document.querySelector('.theme-words-panel .close-btn'));
    expect(svg().innerHTML).toBe(before);
  });
});
