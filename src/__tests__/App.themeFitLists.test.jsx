/**
 * App hands the Theme panel the lists the checks use (the ticked ones, or the shipped list when none
 * is ticked), for the list of the theme words not on the grid. The panel is a probe, as in
 * App.themeApply.test.jsx.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { api } from '../api/client';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const probe = vi.hoisted(() => ({ props: null }));
vi.mock('../components/ThemeWordsPanel', () => ({
  default: (props) => {
    if (props) probe.props = props;
    return <div className="theme-words-panel" />;
  },
  SUGGESTION_REFETCH_DEBOUNCE_MS: 400,
}));

const TICKED_KEY = 'crossword_ticked_wordlists';

async function openThemePanel() {
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225));
  await userEvent.click(screen.getByRole('button', { name: /^Theme$/ }));
  await waitFor(() => expect(probe.props).not.toBeNull());
}

beforeEach(() => vi.spyOn(storage, 'list').mockResolvedValue([]));
afterEach(() => {
  vi.restoreAllMocks();
  probe.props = null;
});

describe('the lists App gives the Theme panel', () => {
  it('are the shipped list when none is ticked', async () => {
    global.localStorage.getItem.mockReturnValue(null);
    await openThemePanel();
    expect(probe.props.wordlists).toEqual(['comprehensive']);
  });

  it('are the ticked lists when some are', async () => {
    // A ticked name the server does not list is unticked, so the catalogue has both.
    const catalogue = ['core/crosswordese', 'custom/mine'].map((key) => ({ key, name: key, category: key.split('/')[0] }));
    vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: catalogue });
    const ticked = JSON.stringify(['core/crosswordese', 'custom/mine']);
    global.localStorage.getItem.mockImplementation((key) => (key === TICKED_KEY ? ticked : null));
    await openThemePanel();
    expect(probe.props.wordlists).toEqual(['core/crosswordese', 'custom/mine']);
  });
});

describe('the score App gives the Theme panel', () => {
  // The pair the checks are asked with: nothing while the box beside the line under the grid is off.
  const stored = (values) => global.localStorage.getItem.mockImplementation((key) => (key in values ? values[key] : null));

  it('is none while the box is off, whatever the figure and the cut-off', async () => {
    stored({ crossword_min_score: '50', crossword_any_score_up_to: '4' });
    await openThemePanel();
    expect([probe.props.minScore, probe.props.anyScoreUpTo]).toEqual([null, null]);
  });

  it('is the figure and the cut-off while the box is on', async () => {
    stored({ crossword_min_score: '50', crossword_checks_at_min_score: 'true', crossword_any_score_up_to: '4' });
    await openThemePanel();
    expect([probe.props.minScore, probe.props.anyScoreUpTo]).toEqual([50, 4]);
  });
});
