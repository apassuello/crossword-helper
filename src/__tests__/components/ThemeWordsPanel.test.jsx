/**
 * Tests for ThemeWordsPanel - the theme workbench (milestone-1 spec, section 6, Decisions 19 to 26,
 * 31 to 33) and the placement block beneath it: suggestions, conflict detection, apply placements.
 *
 * The panel takes the set from its host only (Decision 32). `ThemeSetHost` below is that host: it
 * holds the set, passes it with one function per operation of Task 8, and applies each to the state.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { useState } from 'react';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import ThemeWordsPanel, { SUGGESTION_REFETCH_DEBOUNCE_MS, shortEntriesText } from '../../components/ThemeWordsPanel';
import { api } from '../../api/client';
import {
  addThemeLines,
  removeThemeEntry,
  setThemeEntryAside,
  bringThemeEntryBack,
  toggleThemeRevealer,
  toggleThemeCentre,
  toggleThemeMust,
  setThemeTitle,
  addThemeEntries,
  removeAllThemeEntries,
  putThemeEntriesBack,
} from '../../lib/gridEdits';
import { createEmptyGrid, emptyGrid15x15 } from '../fixtures/gridFixtures';
import { http, HttpResponse } from 'msw';
import { mockApiEndpoint, server } from '../fixtures/apiMocks';
import {
  GUIDES,
  deferred,
  setOf,
  reportFor,
  textsOf,
  routeReport,
  routePlacements,
  askedWords,
  suggestionsFor,
  timedOutPlacement,
  holdFileReads,
  importAnswer,
  refusedImport,
  routeImport,
} from '../themeWorkbench';

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

// What App returns for a reply it wrote (spec 0.2.24 §3.8, #104); anything else is a drop.
const APPLIED = { applied: true, addedBlackSquares: 0 };

// What the host last held, and a way to replace the whole document under the panel (New grid, Open
// saved, an import: the set changes and `docEpoch` with it).
const hostSeen = { set: null, replaceDocument: null };

// What App is to the panel: it owns the set (Decision 32, milestone-1 spec, section 6) and hands the
// panel the operations on the set, each applied to the state. As App does, it also holds what Remove
// all took, so that Put them back can be offered until an entry is added or the document is replaced. Declared once at module scope, so a
// `rerender` keeps its state: a host defined inside a helper would be a new type on every call and
// React would remount it, resetting the set. `onAddLines` does not return `false`, which the panel
// reads as App refusing a file's lines. `initialSet` is the set the document opens with (a set given
// at mount is a document opened with entries); `docEpoch` is passed through.
function ThemeSetHost({ initialSet = null, docEpoch = 0, ...props }) {
  const [themeSet, setThemeSet] = useState(initialSet);
  const [epoch, setEpoch] = useState(docEpoch);
  const [removed, setRemoved] = useState(null); // the set as it was before Remove all
  hostSeen.set = themeSet;
  hostSeen.replaceDocument = (set) => {
    setThemeSet(set);
    setRemoved(null);
    setEpoch((e) => e + 1);
  };
  return (
    <ThemeWordsPanel
      {...props}
      themeSet={themeSet}
      docEpoch={epoch}
      onAddLines={(text) => {
        setThemeSet((s) => addThemeLines(s, text));
        setRemoved(null);
      }}
      onAddEntries={(entries) => {
        setThemeSet((s) => addThemeEntries(s, entries));
        setRemoved(null);
      }}
      onRemoveAll={() => {
        setRemoved(themeSet);
        setThemeSet(removeAllThemeEntries(themeSet));
      }}
      onPutBack={() => {
        setThemeSet((s) => putThemeEntriesBack(s, removed));
        setRemoved(null);
      }}
      removedCount={removed ? removed.entries.length : null}
      onRemoveEntry={(i) => setThemeSet((s) => removeThemeEntry(s, i))}
      onSetEntryAside={(i) => setThemeSet((s) => setThemeEntryAside(s, i))}
      onBringEntryBack={(i) => setThemeSet((s) => bringThemeEntryBack(s, i))}
      onToggleRevealer={(i) => setThemeSet((s) => toggleThemeRevealer(s, i))}
      onToggleCentre={(i) => setThemeSet((s) => toggleThemeCentre(s, i))}
      onToggleMust={(i) => setThemeSet((s) => toggleThemeMust(s, i))}
      onSetTitle={(t) => setThemeSet((s) => setThemeTitle(s, t))}
    />
  );
}

const BOUNDARY_CONFLICT =
  'Boundary black square at (7, 4) requires a symmetric black square at (7, 10), ' +
  'which is occupied by this word — placement would break grid symmetry';

// The wait for a list to show: a set given at mount is reported (after the debounce, at most) and then
// fetched unasked, so a showing list costs more than waitFor's 1000 ms default.
const LIST_WAIT = { timeout: 4000 };

describe('ThemeWordsPanel Component', () => {
  const defaultProps = {
    grid: emptyGrid15x15,
    gridSize: 15,
    onApplyPlacement: vi.fn(),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the From file button', () => {
    render(<ThemeSetHost {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'From file' })).toBeInTheDocument();
  });

  it('lists the set it is given, one row per entry, with the texts as typed', () => {
    render(<ThemeSetHost {...defaultProps} initialSet={setOf('Birthday', 'Celebration')} />);
    expect(
      Array.from(document.querySelectorAll('.theme-set .theme-entry-text')).map((el) => el.textContent)
    ).toEqual(['Birthday', 'Celebration']);
  });

  it('shows placement suggestions for a set given at mount, unasked', async () => {
    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [
        {
          word: 'BIRTHDAY',
          length: 8,
          suggestions: [
            {
              word: 'BIRTHDAY',
              row: 0,
              col: 0,
              direction: 'across',
              score: 90,
              reasoning: 'Good placement',
            },
          ],
        },
      ],
    });

    render(<ThemeSetHost {...defaultProps} initialSet={setOf('BIRTHDAY')} />);

    await waitFor(() => {
      // Placement Suggestions section appears
      expect(screen.getByText('Placement Suggestions')).toBeInTheDocument();
    }, LIST_WAIT);
  });

  it('labels a placement with 1-based row and column, matching the grid (#94)', async () => {
    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [
        {
          word: 'BIRTHDAY',
          length: 8,
          suggestions: [
            { word: 'BIRTHDAY', row: 6, col: 7, direction: 'across', score: 90, reasoning: 'Good placement' },
          ],
        },
      ],
    });

    render(<ThemeSetHost {...defaultProps} initialSet={setOf('BIRTHDAY')} />);

    await waitFor(() => {
      expect(screen.getByText('Row 7, Col 8 (across)')).toBeInTheDocument();
    }, LIST_WAIT);
  });

  it('shows apply button for each placement suggestion', async () => {
    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [
        {
          word: 'BIRTHDAY',
          length: 8,
          suggestions: [
            {
              word: 'BIRTHDAY',
              row: 0,
              col: 0,
              direction: 'across',
              score: 90,
              reasoning: 'Good placement',
            },
          ],
        },
      ],
    });

    render(<ThemeSetHost {...defaultProps} initialSet={setOf('BIRTHDAY')} />);

    await waitFor(() => {
      // There may be multiple apply buttons (one per suggestion)
      const buttons = screen.getAllByRole('button', { name: /apply this placement/i });
      expect(buttons.length).toBeGreaterThan(0);
    }, LIST_WAIT);
  });

  it('RED-1: synthesised code must not reach the user on an empty-body 500', async () => {
    // Empty body -> ApiError.message is '' -> must fall through to the panel's own fallback
    // text, never the synthesised 'HTTP_500' code. It shows as a line in the placement block
    // and not as a toast (spec 0.4.1, ruling E).
    mockApiEndpoint('post', '/theme/suggest-placements', {}, 500);

    render(<ThemeSetHost {...defaultProps} initialSet={setOf('BIRTHDAY')} />);

    await waitFor(() => {
      expect(document.querySelector('.theme-placement-error')).not.toBeNull();
    }, LIST_WAIT);
    expect(document.querySelector('.theme-placement-error').textContent).toBe('Placement suggestions failed');
    expect(document.body.textContent).not.toContain('HTTP_500');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('RED-2: apply-placement conflict text must reach the user', async () => {
    const user = userEvent.setup();

    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [
        {
          word: 'BIRTHDAY',
          length: 8,
          suggestions: [
            {
              word: 'BIRTHDAY',
              row: 0,
              col: 0,
              direction: 'across',
              score: 90,
              reasoning: 'Good placement',
            },
          ],
        },
      ],
    });

    render(<ThemeSetHost {...defaultProps} initialSet={setOf('BIRTHDAY')} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /apply this placement/i })).toBeInTheDocument();
    }, LIST_WAIT);

    // Override the default 200 apply-placement handler for this test only.
    mockApiEndpoint(
      'post',
      '/theme/apply-placement',
      { error: 'Placement conflicts detected', conflicts: [BOUNDARY_CONFLICT], applied: false },
      400
    );

    await user.click(screen.getByRole('button', { name: /apply this placement/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('symmetric black square'));
    });
  });

  it('does not gate on extension: a .dict file is read and its lines are added', async () => {
    const user = userEvent.setup();
    mockApiEndpoint('post', '/theme/suggest-placements', { suggestions: [] });
    render(<ThemeSetHost {...defaultProps} />);
    const input = document.querySelector('input[type="file"]');
    expect(input.hasAttribute('accept')).toBe(false);
    await user.upload(input, new File(['BIRTHDAY'], 'theme.dict'), { applyAccept: false });
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/\.txt/));
    await waitFor(() =>
      expect(
        Array.from(document.querySelectorAll('.theme-set .theme-entry-text')).map((el) => el.textContent)
      ).toEqual(['BIRTHDAY'])
    );
  });
});

describe('ThemeWordsPanel while editingPaused (Task 4.4, D1)', () => {
  const showSuggestions = async (extraProps) => {
    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [
        {
          word: 'BIRTHDAY',
          length: 8,
          suggestions: [
            { word: 'BIRTHDAY', row: 0, col: 0, direction: 'across', score: 90, reasoning: 'Good placement' },
            { word: 'BIRTHDAY', row: 2, col: 0, direction: 'across', score: 80, reasoning: 'Also fine' },
          ],
        },
      ],
    });
    render(
      <ThemeSetHost
        grid={emptyGrid15x15}
        gridSize={15}
        initialSet={setOf('BIRTHDAY')}
        onApplyPlacement={vi.fn()}
        onClose={vi.fn()}
        {...extraProps}
      />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
  };

  it('control: not paused, apply buttons and Apply All are enabled', async () => {
    await showSuggestions({});
    document.querySelectorAll('.apply-btn').forEach((b) => expect(b).not.toBeDisabled());
    expect(screen.getByRole('button', { name: /apply all best placements/i })).not.toBeDisabled();
  });

  it('paused: every .apply-btn and the Apply All button are disabled', async () => {
    await showSuggestions({ editingPaused: true });
    const buttons = document.querySelectorAll('.apply-btn');
    expect(buttons.length).toBe(2);
    buttons.forEach((b) => expect(b).toBeDisabled());
    expect(screen.getByRole('button', { name: /apply all best placements/i })).toBeDisabled();
  });
});

/**
 * novice-readiness spec 0.2.7 §3.8 (TH2b): suggestions refresh when the grid changes.
 * Plan defaults PD-6-G13 (400 ms debounce), PD-6-G14 (the panel's toast),
 * PD-6-G15 (suspended while Apply All runs), PD-6-G16 (a refetch is silent).
 */
describe('ThemeWordsPanel refetch on grid change (Task 6.13, TH2b)', () => {
  const STALE_MSG = 'Suggestions updated for the changed grid.';
  const WORDS = ['BIRTHDAY'];

  const listFor = (words, reasoning = 'Good placement') =>
    words.map((w, i) => ({
      word: w,
      length: w.length,
      suggestions: [
        { word: w, row: i * 2, col: 0, direction: 'across', score: 90, reasoning },
      ],
    }));

  const gridWith = (edit) => {
    const g = createEmptyGrid(15);
    if (edit) edit(g);
    return g;
  };

  const deferred = () => {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  let suggestSpy;
  let applySpy;
  let onApply;

  beforeEach(() => {
    vi.clearAllMocks();
    suggestSpy = vi
      .spyOn(api, 'themeSuggestPlacements')
      .mockResolvedValue({ suggestions: listFor(WORDS, 'First list') });
    applySpy = vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: gridWith() });
    onApply = vi.fn().mockReturnValue(APPLIED);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // The panel mounts on a document that holds WORDS: the first report answers (real timers, msw), and
  // the list is fetched unasked. Then fake timers take over for the debounce of the grid refetch.
  const showList = async (ui) => {
    const utils = render(ui);
    await waitFor(
      () => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0),
      LIST_WAIT
    );
    vi.useFakeTimers();
    return utils;
  };

  const panel = (grid, extra = {}) => (
    <ThemeSetHost
      grid={grid}
      gridSize={15}
      initialSet={setOf(...WORDS)}
      onApplyPlacement={onApply}
      onClose={vi.fn()}
      {...extra}
    />
  );

  const advance = (ms) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  const flush = () =>
    act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

  const base = gridWith();
  const letterChanged = (letter) => gridWith((g) => { g[0][0].letter = letter; });

  it('exports the debounce constant at the planning default', () => {
    expect(SUGGESTION_REFETCH_DEBOUNCE_MS).toBe(400);
  });

  it('the unasked fetch records its signature: no further call without a grid change', async () => {
    await showList(panel(base));
    expect(suggestSpy).toHaveBeenCalledTimes(1);
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 5);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
  });

  it('a letter change refetches once for the same words and replaces the list', async () => {
    const { rerender } = await showList(panel(base));
    suggestSpy.mockResolvedValueOnce({ suggestions: listFor(WORDS, 'Second list') });
    expect(screen.getByText('First list')).toBeInTheDocument();

    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);

    expect(suggestSpy).toHaveBeenCalledTimes(2);
    const args = suggestSpy.mock.calls[1][0];
    expect(textsOf(args)).toEqual(WORDS);
    expect(args.grid[0][0]).toBe('X');
    expect(screen.getByText('Second list')).toBeInTheDocument();
    expect(screen.queryByText('First list')).not.toBeInTheDocument();
  });

  it('two changes inside one debounce window produce one refetch', async () => {
    const { rerender } = await showList(panel(base));
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS - 100);
    rerender(panel(letterChanged('Y')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS - 100);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
    await advance(100);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(suggestSpy.mock.calls[1][0].grid[0][0]).toBe('Y');
  });

  it('a black square added refetches once', async () => {
    const { rerender } = await showList(panel(base));
    rerender(panel(gridWith((g) => { g[3][3].isBlack = true; })));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(suggestSpy.mock.calls[1][0].grid[3][3]).toBe('#');
  });

  it('only isError / number / isThemeLocked / isHighlighted / isAutofilled changes do not refetch', async () => {
    const { rerender } = await showList(panel(base));
    rerender(
      panel(
        gridWith((g) => {
          g[0][0].isError = true;
          g[0][1].number = 7;
          g[0][2].isThemeLocked = true;
          g[0][3].isHighlighted = true;
          g[0][4].isAutofilled = true;
        })
      )
    );
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 5);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
  });

  it('a response for an older request is dropped once a newer request has started', async () => {
    const { rerender } = await showList(panel(base));
    const d2 = deferred();
    const d3 = deferred();
    suggestSpy.mockReturnValueOnce(d2.promise).mockReturnValueOnce(d3.promise);

    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    rerender(panel(letterChanged('Y')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(suggestSpy).toHaveBeenCalledTimes(3);

    d2.resolve({ suggestions: listFor(WORDS, 'Stale list') });
    await flush();
    expect(screen.queryByText('Stale list')).not.toBeInTheDocument();

    d3.resolve({ suggestions: listFor(WORDS, 'Fresh list') });
    await flush();
    expect(screen.getByText('Fresh list')).toBeInTheDocument();
    expect(screen.queryByText('Stale list')).not.toBeInTheDocument();
  });

  it('a grid change before any suggestions load fetches nothing', async () => {
    const { rerender } = render(panel(base, { initialSet: null }));
    vi.useFakeTimers();
    rerender(panel(letterChanged('X'), { initialSet: null }));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).not.toHaveBeenCalled();
  });

  it('a grid change after a failed analyze fetches nothing', async () => {
    suggestSpy.mockRejectedValueOnce(new Error('boom'));
    const { rerender } = render(panel(base));
    // the unasked fetch fails: its message is a line in the placement block, and no toast (ruling E)
    await waitFor(
      () => expect(document.querySelector('.theme-placement-error')?.textContent).toBe('boom'),
      LIST_WAIT
    );
    expect(toast.error).not.toHaveBeenCalled();
    vi.useFakeTimers();
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
  });

  it('the refetch is silent: no "Found placement suggestions" toast for it', async () => {
    const { rerender } = await showList(panel(base));
    // the first fetch was the unasked one: silent too, so nothing has toasted yet
    expect(toast.success).not.toHaveBeenCalled();
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a failed refetch shows the error as a line, keeps the old list, and leaves it superseded', async () => {
    const { rerender } = await showList(panel(base));
    suggestSpy.mockRejectedValueOnce(new Error('refetch down'));
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    // spec 0.4.1, ruling E: the refetch's failure is a line in the placement block, and no toast
    expect(document.querySelector('.theme-placement-error').textContent).toBe('refetch down');
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByText('First list')).toBeInTheDocument();

    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await flush();
    expect(applySpy).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(STALE_MSG);
  });

  it('grid changed, debounce pending: Apply This Placement is a no-op with the toast', async () => {
    const { rerender } = await showList(panel(base));
    rerender(panel(letterChanged('X')));
    // no timer advance: the debounce is still pending
    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await flush();
    expect(applySpy).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(STALE_MSG);
  });

  it('grid changed, debounce pending: Apply All Best Placements is a no-op with the toast', async () => {
    const { rerender } = await showList(panel(base));
    rerender(panel(letterChanged('X')));
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await flush();
    expect(applySpy).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(STALE_MSG);
  });

  it('grid unchanged: Apply This Placement applies as today', async () => {
    await showList(panel(base));
    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await flush();
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalledWith(STALE_MSG);
  });

  it('Apply All: no refetch while it runs; exactly one after it ends', async () => {
    const words = ['ONE', 'TWO', 'THREE'];
    suggestSpy.mockReset();
    suggestSpy.mockResolvedValueOnce({ suggestions: listFor(words, 'First list') });
    const gridAfter = (n) => gridWith((g) => { for (let i = 0; i < n; i++) g[i][0].letter = 'A'; });
    const third = deferred();
    applySpy.mockReset();
    applySpy
      .mockResolvedValueOnce({ grid: gridAfter(1) })
      .mockResolvedValueOnce({ grid: gridAfter(2) })
      .mockReturnValueOnce(third.promise);

    const Host = () => {
      const [g, setG] = useState(base);
      return panel(g, {
        initialSet: setOf(...words),
        onApplyPlacement: (next) => {
          onApply(next);
          setG(next);
          return APPLIED;
        },
      });
    };
    await showList(<Host />);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
    suggestSpy.mockResolvedValue({ suggestions: listFor(words, 'Second list') });

    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await flush();
    expect(onApply).toHaveBeenCalledTimes(2); // the grid prop changed twice, third apply in flight
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).toHaveBeenCalledTimes(1);

    third.resolve({ grid: gridAfter(3) });
    await flush();
    expect(onApply).toHaveBeenCalledTimes(3);
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Second list')).toHaveLength(3);
    expect(screen.queryByText('First list')).not.toBeInTheDocument();
  });
});

describe('ThemeWordsPanel Apply All reports each word\'s real failure (Task 6.14, TH3)', () => {
  // One entry per word; `sugs` overrides the single default suggestion.
  const listFor = (words, overrides = {}) =>
    words.map((w, i) => ({
      word: w,
      length: w.length,
      suggestions: overrides[w] || [
        { word: w, row: i * 2, col: 0, direction: 'across', score: 90, reasoning: 'Good placement' },
      ],
    }));

  const gridWith = (n) => {
    const g = createEmptyGrid(15);
    for (let i = 0; i < n; i++) g[i][0].letter = 'A';
    return g;
  };

  // Real client + real fetch: the apply endpoint answers per word. 'network' makes
  // fetch reject, so the component sees the client's own status-0 ApiError.
  let requested;
  const answerApply = (byWord) => {
    requested = [];
    let applied = 0;
    server.use(
      http.post('/api/theme/apply-placement', async ({ request }) => {
        const body = await request.json();
        const word = body.placement.word;
        requested.push(word);
        const a = byWord[word];
        if (a === 'network') return HttpResponse.error();
        if (a && a.empty) return new HttpResponse(null, { status: a.status });
        if (a) return HttpResponse.json(a.body, { status: a.status });
        applied += 1;
        return HttpResponse.json({ grid: gridWith(applied) });
      })
    );
  };

  // `words`: the set the document opens with. `blacks`: the black squares App reports writing for
  // each reply.
  const Host = ({ initial, words, blacks = 0 }) => {
    const [g, setG] = useState(initial);
    const onApply = (next) => {
      setG(next);
      return { applied: true, addedBlackSquares: blacks };
    };
    return (
      <ThemeSetHost
        grid={g}
        gridSize={15}
        initialSet={setOf(...words)}
        onApplyPlacement={onApply}
        onClose={vi.fn()}
      />
    );
  };

  const showList = async (words, overrides, { initial = createEmptyGrid(15), blacks } = {}) => {
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
      suggestions: listFor(words, overrides),
    });
    const utils = render(<Host initial={initial} words={words} blacks={blacks} />);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0), LIST_WAIT);
    return utils;
  };

  const clickApplyAll = async () => {
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
  };

  // The summary toasts Apply All pushed (it addresses them with { id: 'apply-all' }).
  const summariesNow = (fn) =>
    fn.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all').map((c) => c[0]);
  // A run that left something undone reports in a notice of its own, never in the green toast.
  const noticesNow = () => toast.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all-notice').map((c) => c[0]);
  const notices = async () => {
    await waitFor(() => expect(noticesNow().length).toBeGreaterThan(0));
    expect(summariesNow(toast.success)).toEqual([]);
    expect(toast.dismiss).toHaveBeenCalledWith('apply-all'); // the loading toast gives way to it
    return noticesNow();
  };
  const summaries = async (fn) => {
    await waitFor(() => expect(summariesNow(fn).length).toBeGreaterThan(0));
    return summariesNow(fn);
  };

  const CONFLICT_400 = {
    status: 400,
    body: { error: 'Placement conflicts detected', conflicts: ['ALPHA at (0,0) overlaps R'] },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('a 400 conflict, a 500 and a network failure give three different reasons; N counts only the one apply', async () => {
    answerApply({
      ALPHA: CONFLICT_400,
      BETA: { status: 500, body: { error: 'boom' } },
      GAMMA: 'network',
    });
    await showList(['ALPHA', 'BETA', 'GAMMA', 'DELTA']);
    await clickApplyAll();
    expect(await notices()).toEqual([
      'Placed 1 of 4 theme words. Skipped: ' +
        'ALPHA (skipped due to conflicts: ALPHA at (0,0) overlaps R); ' +
        'BETA (boom); GAMMA (Could not reach the server).',
    ]);
    expect(requested).toEqual(['ALPHA', 'BETA', 'GAMMA', 'DELTA']);
  });

  it('two conflict details read as the first plus (+1 more)', async () => {
    answerApply({
      ALPHA: { status: 400, body: { error: 'Placement conflicts detected', conflicts: ['a', 'b'] } },
    });
    await showList(['ALPHA', 'BETA']);
    await clickApplyAll();
    expect(await notices()).toEqual([
      'Placed 1 of 2 theme words. Skipped: ALPHA (skipped due to conflicts: a (+1 more)).',
    ]);
  });

  it('all four fail: the error toast keeps all four reasons, including an empty-body 500 as the fallback, never HTTP_500', async () => {
    answerApply({
      ALPHA: CONFLICT_400,
      BETA: { status: 500, body: { error: 'boom' } },
      GAMMA: 'network',
      DELTA: { status: 500, empty: true },
    });
    await showList(['ALPHA', 'BETA', 'GAMMA', 'DELTA']);
    await clickApplyAll();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    // The longest list of reasons: it stays as long as the notice of a partial run does.
    expect(toast.error.mock.calls.map((c) => c[1])).toEqual([{ id: 'apply-all-notice', icon: undefined, duration: 10000 }]);
    expect(toast.dismiss).toHaveBeenCalledWith('apply-all');
    expect(toast.error.mock.calls.map((c) => c[0])).toEqual([
      'Placed 0 of 4 theme words. Skipped: ' +
        'ALPHA (skipped due to conflicts: ALPHA at (0,0) overlaps R); ' +
        'BETA (boom); GAMMA (Could not reach the server); DELTA (Failed to apply placement).',
    ]);
    expect(summariesNow(toast.success)).toEqual([]);
  });

  it('words skipped without a request: no suggestions and a WARNING best suggestion give their own reasons', async () => {
    answerApply({});
    await showList(['ONE', 'TWO', 'THREE'], {
      ONE: [],
      TWO: [
        { word: 'TWO', row: 2, col: 0, direction: 'across', score: 50, reasoning: 'WARNING: crosses R' },
      ],
    });
    await clickApplyAll();
    expect(await notices()).toEqual([
      'Placed 1 of 3 theme words. Skipped: ' +
        'ONE (no valid placement); TWO (skipped due to conflicts: WARNING: crosses R).',
    ]);
    expect(requested).toEqual(['THREE']);
  });

  it('one placement applied earlier by Apply This Placement is not counted by the Apply All that follows', async () => {
    const words = ['ALPHA', 'BETA'];
    const suggestSpy = vi.spyOn(api, 'themeSuggestPlacements');
    suggestSpy.mockResolvedValueOnce({ suggestions: listFor(words) });
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: gridWith(1) })
      .mockResolvedValueOnce({ grid: gridWith(2) });
    render(<Host initial={createEmptyGrid(15)} words={words} />);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
    vi.useFakeTimers();

    // The single apply changes the grid prop, so the list is superseded (6.13).
    await act(async () => {
      screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(applySpy).toHaveBeenCalledTimes(1);

    // The refetched list (BETA only) lands after the debounce; only then does Apply All run.
    suggestSpy.mockResolvedValueOnce({ suggestions: listFor(['BETA']) });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SUGGESTION_REFETCH_DEBOUNCE_MS);
    });
    expect(suggestSpy).toHaveBeenCalledTimes(2);

    await clickApplyAll();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(applySpy).toHaveBeenCalledTimes(2);
    // Fake timers are on here, so read the toast calls directly instead of polling.
    expect(summariesNow(toast.success)).toEqual(['Placed 1 of 1 theme word.']);
  });

  // spec 0.2.24 §3.8 (#80): the server re-suggests a placed word at its own cells; listFor puts
  // word i at row i*2, so BETA (first) is offered at (0, 0) across.
  const withWord = (word, { locked }) => {
    const g = createEmptyGrid(15);
    [...word].forEach((letter, c) => {
      g[0][c] = { ...g[0][c], letter, isThemeLocked: locked };
    });
    return g;
  };

  it('a word already locked at its best suggestion is skipped as already on grid, with no request', async () => {
    answerApply({});
    await showList(['BETA', 'ALPHA'], undefined, { initial: withWord('BETA', { locked: true }) });
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual([
      'Placed 1 of 1 theme word. Already on the grid: BETA.',
    ]);
    expect(requested).toEqual(['ALPHA']);
  });

  it('the same letters typed but not locked are applied, since the apply is what locks them', async () => {
    answerApply({});
    await showList(['BETA', 'ALPHA'], undefined, { initial: withWord('BETA', { locked: false }) });
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual(['Placed 2 of 2 theme words.']);
    expect(requested).toEqual(['BETA', 'ALPHA']);
  });

  it('every word already on the grid: it says so, as neither a success nor an error, and sends nothing', async () => {
    answerApply({});
    await showList(['BETA'], undefined, { initial: withWord('BETA', { locked: true }) });
    await clickApplyAll();
    expect(await notices()).toEqual(['Every theme word is already on the grid.']);
    expect(summariesNow(toast.error)).toEqual([]);
    expect(requested).toEqual([]);
  });

  // spec 0.2.24 §3.8 (#104): the summary totals the black squares App reports writing.
  it('the summary carries the total of black squares added across the words', async () => {
    answerApply({});
    await showList(['ALPHA', 'BETA'], undefined, { blacks: 2 });
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual([
      'Placed 2 of 2 theme words (added 4 black squares).',
    ]);
  });

  // #111 (option A; Greptile, PR #137): after Apply All, one short-entries check runs on the newest
  // grid the panel has, with every black square the applied words added.
  // `hold`: a promise the reply waits on, so a test can let the host's write render first.
  const shortEntriesRoute = (entries, hold) => {
    const bodies = [];
    server.use(
      http.post('/api/theme/short-entries', async ({ request }) => {
        bodies.push(await request.json());
        if (hold) await hold;
        return HttpResponse.json({ short_entries: entries });
      })
    );
    return bodies;
  };

  it('the summary names the short entries the server finds on the kept grid', async () => {
    let applied = 0;
    server.use(
      http.post('/api/theme/apply-placement', async () => {
        applied += 1;
        return HttpResponse.json({ grid: gridWith(applied), added_black_squares: [[applied, 5]] });
      })
    );
    let release;
    const bodies = shortEntriesRoute([[[7, 3]], [[0, 13], [0, 14]]], new Promise((r) => (release = r)));
    await showList(['ALPHA', 'BETA']);
    await clickApplyAll();
    await waitFor(() => expect(bodies).toHaveLength(1));
    await act(async () => {}); // Host's write of the kept grid renders, as App's does before a reply
    await act(async () => release());
    expect(await notices()).toEqual([
      'Placed 2 of 2 theme words. Left 2 entries shorter than 3 letters at (8, 4), (1, 14)-(1, 15): black them out before filling.',
    ]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].black_squares).toEqual([[1, 5], [2, 5]]);
    expect(bodies[0].grid).toEqual(gridWith(2));
  });

  it('a failed last word: the check runs on the grid the user has now (Greptile, PR #137)', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    let failBeta;
    vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async ({ placement }) => {
      if (placement.word === 'ALPHA') return { grid: gridWith(1), added_black_squares: [[3, 3]] };
      return new Promise((_, reject) => {
        failBeta = reject;
      });
    });
    const check = vi.spyOn(api, 'themeShortEntries').mockResolvedValue({ short_entries: [] });
    const onApply = () => ({ applied: true, addedBlackSquares: 1 });
    const ui = (g) => (
      <ThemeSetHost grid={g} gridSize={15} initialSet={setOf(...words)} onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    const { rerender } = render(ui(createEmptyGrid(15)));
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0), LIST_WAIT);
    await clickApplyAll();
    await waitFor(() => expect(failBeta).toBeDefined());
    // while BETA's request is out, the user blacks out the square ALPHA's warning would name
    const edited = gridWith(1);
    edited[4][3] = { ...edited[4][3], isBlack: true };
    rerender(ui(edited));
    await act(async () => failBeta(new Error('network down')));
    await notices();
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0][0].grid[4][3].isBlack).toBe(true);
    expect(check.mock.calls[0][0].blackSquares).toEqual([[3, 3]]);
  });

  it('a skipped word and short entries: what was skipped is told before what was left', async () => {
    server.use(
      http.post('/api/theme/apply-placement', async ({ request }) => {
        const { placement } = await request.json();
        if (placement.word === 'BETA') return HttpResponse.json(CONFLICT_400.body, { status: 400 });
        return HttpResponse.json({ grid: gridWith(1), added_black_squares: [[1, 5]] });
      })
    );
    shortEntriesRoute([[[7, 3]]]);
    await showList(['ALPHA', 'BETA'], undefined, { blacks: 1 });
    await clickApplyAll();
    expect(await notices()).toEqual([
      'Placed 1 of 2 theme words (added 1 black square). ' +
        'Skipped: BETA (skipped due to conflicts: ALPHA at (0,0) overlaps R). ' +
        'Left 1 entry shorter than 3 letters at (8, 4): black it out before filling.',
    ]);
  });

  it('the next run takes down the notice of the one before', async () => {
    answerApply({});
    await showList(['BETA'], undefined, { initial: withWord('BETA', { locked: true }) }); // a run that leaves the grid as it is
    await clickApplyAll();
    await notices();
    toast.dismiss.mockClear();
    await clickApplyAll();
    expect(toast.dismiss.mock.calls[0]).toEqual(['apply-all-notice']);
  });

  it('a failed short-entries check: not green, since what was left is not known', async () => {
    answerApply({});
    server.use(
      http.post('/api/theme/apply-placement', () =>
        HttpResponse.json({ grid: gridWith(1), added_black_squares: [[1, 5]] })
      ),
      http.post('/api/theme/short-entries', () => HttpResponse.json({ error: 'boom' }, { status: 500 }))
    );
    await showList(['ALPHA']);
    await clickApplyAll();
    expect(await notices()).toEqual([
      'Placed 1 of 1 theme word. Entries shorter than 3 letters were not checked.',
    ]);
  });

  it('no word applied: no short-entries check', async () => {
    answerApply({ ALPHA: 'network' });
    const bodies = shortEntriesRoute([[[7, 3]]]);
    await showList(['ALPHA']);
    await clickApplyAll();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(bodies).toHaveLength(0);
  });

  it('the suggestions help text names the preview and the Apply button', async () => {
    await showList(['ALPHA']);
    expect(
      screen.getByText(
        'Point at a suggestion to see it on the grid. Click "Apply This Placement" to place a word and lock it.'
      )
    ).toBeInTheDocument();
  });
});

/**
 * Task 6.16 (novice-readiness spec 0.2.8 §3.8, PD-6-G12; review F1, F4, Greptile #77):
 * what the panel hands App, when it stops sending, and the request/signature snapshot.
 */
describe('ThemeWordsPanel applies against the grid it sent (Task 6.16)', () => {
  const listFor = (words) =>
    words.map((w, i) => ({
      word: w,
      length: w.length,
      suggestions: [
        { word: w, row: i * 2, col: 0, direction: 'across', score: 90, reasoning: 'Good placement' },
      ],
    }));
  const gridWith = (n) => {
    const g = createEmptyGrid(15);
    for (let i = 0; i < n; i++) g[i][0].letter = 'A';
    return g;
  };
  const flush = () =>
    act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const deferred = () => {
    let resolve;
    const promise = new Promise((res) => {
      resolve = res;
    });
    return { promise, resolve };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('single Apply hands App the grid it sent and the docEpoch the request was sent under', async () => {
    const words = ['ALPHA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: gridWith(1) });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    const sent = createEmptyGrid(15);
    render(
      <ThemeSetHost initialSet={setOf(...words)} grid={sent} gridSize={15} docId="doc-1" docEpoch={4} onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(1), LIST_WAIT);
    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0][2].sentGrid).toBe(sent);
    expect(onApply.mock.calls[0][2].docEpoch).toBe(4);
  });

  it('Apply All: each word is sent the previous reply, and that reply is its sentGrid', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const r1 = gridWith(1);
    const r2 = gridWith(2);
    vi.spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: r1 })
      .mockResolvedValueOnce({ grid: r2 });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    const sent = createEmptyGrid(15);
    render(
      <ThemeSetHost initialSet={setOf(...words)} grid={sent} gridSize={15} docId="doc-1" docEpoch={4} onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(2));
    expect(onApply.mock.calls[0][0]).toBe(r1);
    expect(onApply.mock.calls[0][2].sentGrid).toBe(sent);
    expect(onApply.mock.calls[1][0]).toBe(r2);
    expect(onApply.mock.calls[1][2].sentGrid).toBe(r1);
    expect(onApply.mock.calls[1][2].docEpoch).toBe(4);
  });

  // spec 0.2.24 §3.8 (#104): App counts what it wrote, so the panel passes the server's list on.
  it('both apply paths hand App the reply\'s added_black_squares; a reply without it hands []', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: gridWith(1), added_black_squares: [[0, 4], [10, 6]] })
      .mockResolvedValueOnce({ grid: gridWith(1), added_black_squares: [[2, 5]] })
      .mockResolvedValueOnce({ grid: gridWith(2) });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    render(
      <ThemeSetHost initialSet={setOf(...words)} grid={createEmptyGrid(15)} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
    await act(async () => {
      screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0][2].addedBlackSquares).toEqual([[0, 4], [10, 6]]);
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(3));
    expect(onApply.mock.calls[1][2].addedBlackSquares).toEqual([[2, 5]]);
    expect(onApply.mock.calls[2][2].addedBlackSquares).toEqual([]);
  });

  it('Apply All over 3 words: closing the panel after the first reply sends no further request', async () => {
    const words = ['ALPHA', 'BETA', 'GAMMA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const first = deferred();
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue({ grid: gridWith(2) });
    const { unmount } = render(
      <ThemeSetHost initialSet={setOf(...words)}
        grid={createEmptyGrid(15)}
        gridSize={15}
        docId="doc-1"
        onApplyPlacement={vi.fn().mockReturnValue(APPLIED)}
        onClose={vi.fn()}
      />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(3), LIST_WAIT);
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    expect(applySpy).toHaveBeenCalledTimes(1);

    unmount(); // the × button
    await act(async () => {
      first.resolve({ grid: gridWith(1) });
    });
    await flush();
    await flush();
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  // spec 0.2.24 §3.8 (#80; PR #112 review): a word the user locks while an earlier word's request is
  // out is on the live grid but not in the chained reply; it is skipped all the same.
  it('Apply All skips a later word the user locked in place while an earlier request was pending', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const first = deferred();
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue({ grid: gridWith(2) });
    const props = { gridSize: 15, docId: 'doc-1', onApplyPlacement: vi.fn().mockReturnValue(APPLIED), onClose: vi.fn() };
    const { rerender } = render(<ThemeSetHost initialSet={setOf(...words)} grid={createEmptyGrid(15)} {...props} />);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    expect(applySpy).toHaveBeenCalledTimes(1);

    const live = createEmptyGrid(15); // BETA typed and locked at its suggestion, (2, 0) across
    [...'BETA'].forEach((letter, c) => {
      live[2][c] = { ...live[2][c], letter, isThemeLocked: true };
    });
    rerender(<ThemeSetHost initialSet={setOf(...words)} grid={live} {...props} />);
    await act(async () => {
      first.resolve({ grid: gridWith(1) });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Placed 1 of 1 theme word. Already on the grid: BETA.',
        { id: 'apply-all' }
      )
    );
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  it('Apply All skips a word the chained reply holds locked in place even if the live grid does not', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const reply = gridWith(1); // ALPHA's reply also holds BETA locked at (2, 0) across
    [...'BETA'].forEach((letter, c) => {
      reply[2][c] = { ...reply[2][c], letter, isThemeLocked: true };
    });
    const applySpy = vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: reply });
    render(
      <ThemeSetHost initialSet={setOf(...words)} grid={createEmptyGrid(15)} gridSize={15} docId="doc-1" onApplyPlacement={vi.fn().mockReturnValue(APPLIED)} onClose={vi.fn()} />
    );
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2), LIST_WAIT);
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Placed 1 of 1 theme word. Already on the grid: BETA.',
        { id: 'apply-all' }
      )
    );
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  // novice-readiness spec 0.2.8 §3.8 (PD-6-G12): onApplyPlacement returns false when
  // App dropped the reply; the panel honours it and never re-derives App's gates.
  describe('when onApplyPlacement returns false (reply dropped by App)', () => {
    const setup = async (words, onApply) => {
      vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
      const applySpy = vi
        .spyOn(api, 'themeApplyPlacement')
        .mockImplementation(async () => ({ grid: gridWith(1) }));
      const panel = (g) => (
        <ThemeSetHost initialSet={setOf(...words)} grid={g} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
      );
      const { rerender } = render(panel(createEmptyGrid(15)));
      showGrid = (g) => rerender(panel(g)); // App's write of the grid it kept
        await waitFor(
        () => expect(document.querySelectorAll('.apply-btn').length).toBe(words.length),
        LIST_WAIT
      );
      return applySpy;
    };
    const applyAll = () =>
      act(async () => {
        screen.getByRole('button', { name: /apply all best placements/i }).click();
      });
    let showGrid;

    it('single Apply: no "Applied X to grid" toast', async () => {
      const onApply = vi.fn().mockReturnValue(false);
      await setup(['ALPHA'], onApply);
      await act(async () => {
        screen.getByRole('button', { name: /apply this placement/i }).click();
      });
      await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
      await flush();
      expect(toast.success).not.toHaveBeenCalledWith('Applied ALPHA to grid');
    });

    it('single Apply: control, an applied return toasts it', async () => {
      const onApply = vi.fn().mockReturnValue(APPLIED);
      await setup(['ALPHA'], onApply);
      await act(async () => {
        screen.getByRole('button', { name: /apply this placement/i }).click();
      });
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Applied ALPHA to grid'));
    });

    it('single Apply: the short-entries check runs on the grid App kept, with the added blacks (#111)', async () => {
      const kept = gridWith(1);
      kept[7][3] = { ...kept[7][3], isBlack: true }; // the user blacked it while the request was out
      const onApply = vi.fn().mockReturnValue({ ...APPLIED, grid: kept });
      const applySpy = await setup(['ALPHA'], onApply);
      applySpy.mockImplementation(async () => ({ grid: gridWith(1), added_black_squares: [[6, 3], [8, 11]] }));
      let answer;
      const check = vi
        .spyOn(api, 'themeShortEntries')
        .mockImplementation(() => new Promise((res) => (answer = res)));
      await act(async () => {
        screen.getByRole('button', { name: /apply this placement/i }).click();
      });
      await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
      showGrid(kept);
      await act(async () => answer({ short_entries: [[[7, 11]]] }));
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          'Applied ALPHA to grid. Left 1 entry shorter than 3 letters at (8, 12): black it out before filling.'
        )
      );
      expect(check).toHaveBeenCalledWith({ grid: kept, blackSquares: [[6, 3], [8, 11]] });
    });

    it('single Apply: no added blacks, no check; a failed check still toasts the apply', async () => {
      const onApply = vi.fn().mockReturnValue(APPLIED);
      const applySpy = await setup(['ALPHA', 'BETA'], onApply);
      const check = vi.spyOn(api, 'themeShortEntries').mockRejectedValue(new Error('down'));
      await act(async () => {
        screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
      });
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Applied ALPHA to grid'));
      expect(check).not.toHaveBeenCalled();
      applySpy.mockImplementation(async () => ({ grid: gridWith(1), added_black_squares: [[0, 4]] }));
      await act(async () => {
        screen.getAllByRole('button', { name: /apply this placement/i })[1].click();
      });
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Applied BETA to grid'));
      expect(check).toHaveBeenCalledTimes(1);
    });

    it('Apply All: the dropped word is not counted, the loop stops, and no summary toast shows', async () => {
      const onApply = vi.fn().mockReturnValueOnce(APPLIED).mockReturnValue(false);
      const applySpy = await setup(['ALPHA', 'BETA', 'GAMMA'], onApply);
      await applyAll();
      await flush();
      await flush();
      // word 1 applied, word 2 dropped (false) -> no request for word 3
      expect(applySpy).toHaveBeenCalledTimes(2);
      expect(onApply).toHaveBeenCalledTimes(2);
      const summary = (fn) => fn.mock.calls.filter((c) => /^apply-all/.test(c[1]?.id));
      // only the "Applying..." loading toast carries the id; no success/error summary
      expect(summary(toast.success)).toEqual([]);
      expect(summary(toast.error)).toEqual([]);
      expect(summary(toast)).toEqual([]);
      expect(toast.dismiss).toHaveBeenCalledWith('apply-all'); // the loading toast does not linger
      // the run is over, so the set can be changed again
      const removes = screen.getAllByRole('button', { name: 'Remove' });
      expect(removes).toHaveLength(3);
      removes.forEach((b) => expect(b).toBeEnabled());
    });

    it('a host that returns undefined is a drop: no Applied toast', async () => {
      const onApply = vi.fn().mockReturnValue(undefined);
      await setup(['ALPHA'], onApply);
      await act(async () => {
        screen.getByRole('button', { name: /apply this placement/i }).click();
      });
      await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
      await flush();
      expect(toast.success).not.toHaveBeenCalledWith('Applied ALPHA to grid');
    });

    it('Apply All: a host that returns undefined stops after the first reply with no summary', async () => {
      const onApply = vi.fn().mockReturnValue(undefined);
      const applySpy = await setup(['ALPHA', 'BETA'], onApply);
      await applyAll();
      await flush();
      await flush();
      expect(applySpy).toHaveBeenCalledTimes(1);
      const summary = (fn) => fn.mock.calls.filter((c) => /^apply-all/.test(c[1]?.id));
      expect(summary(toast.success)).toEqual([]);
      expect(summary(toast.error)).toEqual([]);
      expect(summary(toast)).toEqual([]);
    });

    it('Apply All: a first-word drop sends nothing further and counts nothing', async () => {
      const onApply = vi.fn().mockReturnValue(false);
      const applySpy = await setup(['ALPHA', 'BETA'], onApply);
      await applyAll();
      await flush();
      await flush();
      expect(applySpy).toHaveBeenCalledTimes(1);
      const summary = (fn) => fn.mock.calls.filter((c) => /^apply-all/.test(c[1]?.id));
      expect([toast, toast.success, toast.error].flatMap(summary)).toEqual([]);
    });
  });
});

describe('ThemeWordsPanel Apply All is one history batch (U.2, spec 0.2.11 section 3.9)', () => {
  const words = ['ALPHA', 'BETA', 'GAMMA'];
  const listFor = (ws) =>
    ws.map((w, i) => ({
      word: w,
      length: w.length,
      suggestions: [
        { word: w, row: i * 2, col: 0, direction: 'across', score: 90, reasoning: 'Good placement' },
      ],
    }));

  const EMPTY = createEmptyGrid(15);
  // `events` records the order of batch signals, host replies and API requests.
  const setup = async (onApply) => {
    const events = [];
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async () => {
      events.push('request');
      return { grid: createEmptyGrid(15) };
    });
    const onBatchBegin = vi.fn(() => events.push('begin'));
    const onBatchEnd = vi.fn(() => events.push('end'));
    const ui = (docId, grid = EMPTY) => (
      <ThemeSetHost
        initialSet={setOf(...words)}
        grid={grid}
        gridSize={15}
        docId={docId}
        onApplyPlacement={(...a) => {
          events.push('apply');
          return onApply(...a);
        }}
        onBatchBegin={onBatchBegin}
        onBatchEnd={onBatchEnd}
        onClose={vi.fn()}
      />
    );
    const { unmount, rerender } = render(ui('doc-1'));
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(3), LIST_WAIT);
    return {
      events,
      onBatchBegin,
      onBatchEnd,
      unmount,
      switchDoc: (id) => {
        rerender(ui(id));
        act(() => hostSeen.replaceDocument(hostSeen.set));
      },
      editGrid: (g) => rerender(ui('doc-1', g)),
      saveUnderNewId: (id) => rerender(ui(id)),
    };
  };
  const click = (name) =>
    act(async () => {
      screen.getByRole('button', { name }).click();
    });

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('Apply All opens the batch before its first request and closes it once after the last word', async () => {
    const { events, onBatchBegin, onBatchEnd } = await setup(() => APPLIED);
    await click(/apply all best placements/i);
    await waitFor(() => expect(onBatchEnd).toHaveBeenCalled());
    expect(onBatchBegin).toHaveBeenCalledTimes(1);
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['begin', 'request', 'apply', 'request', 'apply', 'request', 'apply', 'end']);
  });

  it('Apply All that stops early on a dropped reply still closes the batch', async () => {
    const { events, onBatchBegin, onBatchEnd } = await setup(
      vi.fn().mockReturnValueOnce(APPLIED).mockReturnValue(false)
    );
    await click(/apply all best placements/i);
    await waitFor(() => expect(onBatchEnd).toHaveBeenCalled());
    expect(onBatchBegin).toHaveBeenCalledTimes(1);
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['begin', 'request', 'apply', 'request', 'apply', 'end']);
  });

  it('PR #90 Greptile P1: onBatchEnd receives exactly the token onBatchBegin returned', async () => {
    const token = { id: 'batch-token-7' };
    const { onBatchBegin, onBatchEnd } = await setup(() => APPLIED);
    onBatchBegin.mockImplementation(() => token);
    await click(/apply all best placements/i);
    await waitFor(() => expect(onBatchEnd).toHaveBeenCalled());
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(onBatchEnd.mock.calls[0]).toHaveLength(1);
    expect(onBatchEnd.mock.calls[0][0]).toBe(token);
  });

  it('PR #90 Greptile P1 (second review): a reply that lands after the panel closed is dropped, and the batch still ends with its token', async () => {
    const token = { id: 'batch-token-9' };
    const { events, onBatchBegin, onBatchEnd, unmount } = await setup(() => APPLIED);
    onBatchBegin.mockImplementation(() => {
      events.push('begin');
      return token;
    });
    let resolveSecond;
    const second = { promise: new Promise((res) => (resolveSecond = res)), resolve: (v) => resolveSecond(v) };
    const flush = () =>
      act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
    api.themeApplyPlacement
      .mockImplementationOnce(async () => {
        events.push('request');
        return { grid: createEmptyGrid(15) };
      })
      .mockImplementationOnce(() => {
        events.push('request');
        return second.promise;
      });
    await click(/apply all best placements/i);
    await waitFor(() => expect(events).toEqual(['begin', 'request', 'apply', 'request']));
    unmount(); // the panel closes while word 2's request is out
    await act(async () => {
      second.resolve({ grid: createEmptyGrid(15) });
    });
    await flush();
    await flush();
    expect(events.filter((e) => e === 'apply')).toHaveLength(1);
    expect(events).toEqual(['begin', 'request', 'apply', 'request', 'end']);
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(onBatchEnd.mock.calls[0][0]).toBe(token);
    // PR #90 Greptile third review: a closed run shows no summary and its loading toast goes
    const applyAll = (c) => /^apply-all/.test(c[1]?.id);
    expect(toast.success.mock.calls.filter(applyAll)).toHaveLength(0);
    expect(toast.error.mock.calls.filter(applyAll)).toHaveLength(0);
    expect(toast.mock.calls.filter(applyAll)).toHaveLength(0);
    expect(toast.dismiss.mock.calls.filter((c) => c[0] === 'apply-all')).toHaveLength(1);
  });

  it('a run that finished normally leaves its summary up when the panel closes after it', async () => {
    const { unmount } = await setup(() => APPLIED);
    await click(/apply all best placements/i);
    await waitFor(() =>
      expect(toast.success.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all')).toHaveLength(1)
    );
    unmount();
    expect(toast.dismiss.mock.calls.filter((c) => c[0] === 'apply-all')).toHaveLength(0);
  });

  // #111 (Greptile, PR #137): the short-entries check after the loop is read-only, so the batch
  // is already closed while it is out; the loading toast stays owned until the summary replaces it;
  // and a warning computed for a document the user has left is dropped.
  const pendingCheck = (events) => {
    api.themeApplyPlacement.mockImplementation(async () => {
      events.push('request');
      return { grid: createEmptyGrid(15), added_black_squares: [[0, 5]] };
    });
    let answer;
    const check = vi.spyOn(api, 'themeShortEntries').mockImplementation(() => {
      events.push('check');
      return new Promise((res) => (answer = res));
    });
    return { check, answer: (v) => act(async () => answer(v)) };
  };
  const summary = () => toast.success.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all');
  const notice = () => toast.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all-notice');

  it('the batch closes before the short-entries check, once', async () => {
    const { events, onBatchEnd } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(events.slice(-2)).toEqual(['end', 'check']);
    expect(summary()).toHaveLength(0);
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(notice()).toHaveLength(1));
    expect(notice()[0][0]).toContain('Left 1 entry shorter than 3 letters at (8, 4)');
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
  });

  it('closing the panel during the check dismisses the loading toast and shows no summary', async () => {
    const { events, unmount } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    unmount();
    expect(toast.dismiss.mock.calls.filter((c) => c[0] === 'apply-all')).toHaveLength(1);
    await answer({ short_entries: [[[7, 3]]] });
    expect(summary()).toHaveLength(0);
    expect(notice()).toHaveLength(0);
  });

  it('a save under a new id during the check keeps the warning in the summary', async () => {
    const { events, saveUnderNewId } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    saveUnderNewId('doc-2');
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(notice()).toHaveLength(1));
    expect(notice()[0][0]).toBe(
      'Placed 3 of 3 theme words. Left 1 entry shorter than 3 letters at (8, 4): black it out before filling.'
    );
  });

  it('a document switch during the check drops the warning from the summary', async () => {
    const { events, switchDoc } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    switchDoc('doc-2');
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(notice()).toHaveLength(1));
    expect(notice()[0][0]).toBe('Placed 3 of 3 theme words. Entries shorter than 3 letters were not checked.');
    expect(summary()).toHaveLength(0);
  });

  it('single Apply: a document switch during the check drops the warning', async () => {
    const { events, switchDoc } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await act(async () => {
      screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
    });
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    switchDoc('doc-2');
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Applied ALPHA to grid'));
  });

  const blackedAt = (r, c) => {
    const g = createEmptyGrid(15);
    g[r][c] = { ...g[r][c], isBlack: true };
    return g;
  };

  it('an edit to the grid during the check drops the warning (Greptile, PR #137)', async () => {
    const { events, editGrid } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    editGrid(blackedAt(7, 3)); // the user blacks the square the warning would name
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(notice()).toHaveLength(1));
    expect(notice()[0][0]).toBe('Placed 3 of 3 theme words. Entries shorter than 3 letters were not checked.');
    expect(summary()).toHaveLength(0);
  });

  it('single Apply: an edit to the grid during the check drops the warning', async () => {
    const { events, editGrid } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await act(async () => {
      screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
    });
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    editGrid(blackedAt(7, 3));
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Applied ALPHA to grid'));
  });

  it('Apply This Placement opens no batch', async () => {
    const { onBatchBegin, onBatchEnd } = await setup(() => APPLIED);
    await act(async () => {
      screen.getAllByRole('button', { name: /apply this placement/i })[0].click();
    });
    await waitFor(() => expect(api.themeApplyPlacement).toHaveBeenCalledTimes(1));
    expect(onBatchBegin).not.toHaveBeenCalled();
    expect(onBatchEnd).not.toHaveBeenCalled();
  });
});

/**
 * Task 10 (milestone-1 spec, section 6): the workbench above the placement block. Each test's name
 * starts with the first column of the plan's normative table. Requests are counted at the msw routes
 * (`routeReport`, `routePlacements`), never through spies on `api`, so a count is what the server was
 * sent. The report is debounced 400 ms (Decision 25) on real timers: a test that asserts "no request"
 * waits past that first.
 */
describe('ThemeWordsPanel workbench (Task 10)', () => {
  let reports;
  let placements;
  const onApplyPlacement = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    hostSeen.set = null;
    reports = routeReport();
    placements = routePlacements();
  });

  const GRID = emptyGrid15x15;
  const ui = (grid = GRID, props = {}) => (
    <ThemeSetHost grid={grid} gridSize={15} onApplyPlacement={onApplyPlacement} onClose={onClose} {...props} />
  );
  const renderPanel = (props = {}) => render(ui(GRID, props));

  const sleep = (ms) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const until = (fn) => waitFor(fn, { timeout: 4000 });

  const box = () => screen.getByRole('textbox', { name: 'Add entries' });
  const titleBox = () => screen.getByRole('textbox', { name: 'Title' });
  const addBtn = () => screen.getByRole('button', { name: 'Add' });
  const fromFileBtn = () => screen.getByRole('button', { name: 'From file' });
  const findBtn = () => screen.getByRole('button', { name: 'Find placements' });
  const fileInput = () => document.querySelector('input[type="file"]');
  const addText = async (user, text) => {
    fireEvent.change(box(), { target: { value: text } });
    await user.click(addBtn());
  };

  const textsIn = (selector) =>
    Array.from(document.querySelectorAll(`${selector} .theme-entry .theme-entry-text`)).map((el) => el.textContent);
  const inSet = () => textsIn('.theme-set');
  const asideTexts = () => textsIn('.theme-aside');
  const row = (text) =>
    Array.from(document.querySelectorAll('.theme-entry')).find(
      (r) => r.querySelector('.theme-entry-text').textContent === text
    );
  const press = (user, text, name) => user.click(within(row(text)).getByRole('button', { name }));
  // The eleven controls Decision 33 names, for a set that holds `Tina Fey` and the entry set aside
  // `Amy Poehler`: the add box, Add, From file and its input, the title, and the buttons of both rows.
  const decision33Controls = () => [
    box(),
    addBtn(),
    fromFileBtn(),
    fileInput(),
    titleBox(),
    within(row('Tina Fey')).getByRole('button', { name: 'Revealer' }),
    within(row('Tina Fey')).getByRole('button', { name: 'Centre' }),
    within(row('Tina Fey')).getByRole('button', { name: 'Set aside' }),
    within(row('Tina Fey')).getByRole('button', { name: 'Remove' }),
    within(row('Amy Poehler')).getByRole('button', { name: 'Bring back' }),
    within(row('Amy Poehler')).getByRole('button', { name: 'Remove' }),
  ];
  const summary = () => document.querySelector('.theme-summary');
  const reportError = () => document.querySelector('.theme-report-error');
  const placementError = () => document.querySelector('.theme-placement-error');
  const factCells = () => document.querySelectorAll('.theme-entry-form, .theme-entry-length, .theme-entry-status');
  const suggestionWords = () =>
    Array.from(document.querySelectorAll('.word-suggestions h4')).map((h) => h.firstChild.textContent.trim());
  const statusOf = (r) => r.querySelector('.theme-entry-status').textContent.trim();
  // A report for what is on screen has answered: a summary that is not `Checking…`, no error line.
  const answered = () =>
    until(() => {
      expect(summary()).not.toBeNull();
      expect(summary().textContent).not.toBe('Checking…');
      expect(reportError()).toBeNull();
    });
  const toastTexts = () =>
    [toast, toast.success, toast.error, toast.loading].flatMap((fn) => fn.mock.calls.map((c) => String(c[0])));

  const LONG = 'Supercalifragilisticexpialidocious';

  it("pastes the six lines of Task 8's first row and presses Add: four rows, an empty box, one report 400 ms later", async () => {
    const user = userEvent.setup();
    renderPanel();
    fireEvent.change(box(), { target: { value: 'Tina Fey\n\n  Amy Poehler  \n30 Rock\ntina fey\n   ' } });
    const clicked = Date.now();
    await user.click(addBtn());
    expect(inSet()).toEqual(['Tina Fey', 'Amy Poehler', '30 Rock', 'tina fey']);
    expect(box()).toHaveValue('');
    expect(reports).toHaveLength(0);
    await until(() => expect(reports).toHaveLength(1));
    expect(reports[0].at - clicked).toBeGreaterThanOrEqual(380);
    expect(reports[0].body.theme).toEqual({
      entries: [{ text: 'Tina Fey' }, { text: 'Amy Poehler' }, { text: '30 Rock' }, { text: 'tina fey' }],
    });
    expect(reports[0].body.size).toBe(15);
    await sleep(700);
    expect(reports).toHaveLength(1);
  });

  it('before the answer: rows hold their texts alone, the summary reads Checking…, Find placements is disabled', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    reports = routeReport(async (body) => {
      await gate.promise;
      return reportFor(body);
    });
    renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    expect(inSet()).toEqual(['Tina Fey', 'Amy Poehler']);
    expect(summary().textContent).toBe('Checking…');
    await until(() => expect(reports).toHaveLength(1)); // asked, and held
    expect(factCells()).toHaveLength(0);
    expect(summary().textContent).toBe('Checking…');
    expect(findBtn()).toBeDisabled();
    gate.resolve();
    await answered();
  });

  describe('after the answer: each row shows its form, length and status; the summary as Decision 25 gives it', () => {
    const FULL = {
      entries: [
        { text: 'Tina Fey' },
        { text: 'Amy Poehler' },
        { text: 'Seth Meyers' },
        { text: 'tina fey' },
        { text: 'Al' },
        { text: LONG },
        { text: 'Conan OBrien', centre: true },
        { text: 'Jon Stewart', aside: true },
      ],
    };

    it('after the answer: pairs, no partner, already in the list, shorter than 3, longer than the grid, centre fits', async () => {
      reports = routeReport((body) =>
        reportFor(body, {
          statuses: {
            'Tina Fey': 'orphan',
            'Amy Poehler': 'paired',
            'Seth Meyers': 'paired',
            'tina fey': 'duplicate',
            Al: 'too_short',
            [LONG]: 'too_long',
          },
          fits: true,
        })
      );
      renderPanel({ initialSet: FULL });
      await answered();
      const rows = Array.from(document.querySelectorAll('.theme-set .theme-entry'));
      const read = (r) => [
        r.querySelector('.theme-entry-text').textContent,
        r.querySelector('.theme-entry-form').textContent.trim(),
        r.querySelector('.theme-entry-length').textContent.replace(/\D/g, ''),
        statusOf(r),
      ];
      expect(rows.map(read)).toEqual([
        ['Tina Fey', 'TINAFEY', '7', 'no partner'],
        ['Amy Poehler', 'AMYPOEHLER', '10', 'pairs'],
        ['Seth Meyers', 'SETHMEYERS', '10', 'pairs'],
        ['tina fey', 'TINAFEY', '7', 'already in the list'],
        ['Al', 'AL', '2', 'shorter than 3'],
        [LONG, 'SUPERCALIFRAGILISTICEXPIALIDOCIOUS', '34', 'longer than the grid'],
        ['Conan OBrien', 'CONANOBRIEN', '11', 'centre, fits'],
      ]);
      // the set-aside entry is listed apart with its form and length, and no status
      expect(screen.getByText('Set aside (1)')).toBeInTheDocument();
      const aside = document.querySelector('.theme-aside .theme-entry');
      expect(aside.querySelector('.theme-entry-text').textContent).toBe('Jon Stewart');
      expect(aside.querySelector('.theme-entry-form').textContent.trim()).toBe('JONSTEWART');
      expect(aside.querySelector('.theme-entry-length').textContent.replace(/\D/g, '')).toBe('10');
      expect(aside.querySelector('.theme-entry-status')).toBeNull();
      // seven entries are not set aside; the report's lengths, shortest first; one orphan
      expect(summary().textContent).toBe('7 in the set · 1×7, 2×10 · 38 theme letters · 1 without a partner');
    });

    it('after the answer: centre, does not fit; a summary with no lengths and no orphan keeps its count and its letters', async () => {
      reports = routeReport((body) => reportFor(body, { fits: false }));
      renderPanel({ initialSet: { entries: [{ text: 'Conan OBrien', centre: true }] } });
      await answered();
      const r = document.querySelector('.theme-set .theme-entry');
      expect(statusOf(r)).toBe('centre, does not fit');
      expect(summary().textContent).toBe('1 in the set · 11 theme letters');
    });
  });

  it('types a title: the set gains it as typed, no report is asked, a shown report stays shown', async () => {
    const user = userEvent.setup();
    renderPanel({ initialSet: setOf('Tina Fey') });
    await until(() => expect(document.querySelector('.theme-entry-status')).not.toBeNull());
    const asked = reports.length;
    await user.type(titleBox(), 'Late Night');
    expect(hostSeen.set.title).toBe('Late Night');
    expect(hostSeen.set.entries).toEqual([{ text: 'Tina Fey' }]);
    expect(document.querySelector('.theme-entry-status')).not.toBeNull();
    expect(summary().textContent).not.toBe('Checking…');
    await sleep(700);
    expect(reports).toHaveLength(asked);
    expect(document.querySelector('.theme-entry-status')).not.toBeNull();
    expect(summary().textContent).not.toBe('Checking…');
  });

  it('sets a row aside: it moves under Set aside with Bring back and Remove, its marks go, one report follows', async () => {
    const user = userEvent.setup();
    renderPanel({
      initialSet: { entries: [{ text: 'Tina Fey', centre: true, revealer: true }, { text: 'Amy Poehler' }] },
    });
    await answered();
    const asked = reports.length;
    await press(user, 'Tina Fey', 'Set aside');
    expect(inSet()).toEqual(['Amy Poehler']);
    expect(asideTexts()).toEqual(['Tina Fey']);
    const moved = within(row('Tina Fey'));
    expect(moved.getByRole('button', { name: 'Bring back' })).toBeInTheDocument();
    expect(moved.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(moved.queryByRole('button', { name: 'Revealer' })).toBeNull();
    expect(moved.queryByRole('button', { name: 'Centre' })).toBeNull();
    expect(hostSeen.set.entries[0]).toStrictEqual({ text: 'Tina Fey', aside: true });
    await until(() => expect(reports).toHaveLength(asked + 1));
    expect(reports[asked].body.theme.entries[0]).toStrictEqual({ text: 'Tina Fey', aside: true });
    await sleep(700);
    expect(reports).toHaveLength(asked + 1);
  });

  it('marks a second entry centre: the first loses the mark, one report follows', async () => {
    const user = userEvent.setup();
    renderPanel({ initialSet: { entries: [{ text: 'Tina Fey', centre: true }, { text: 'Amy Poehler' }] } });
    await answered();
    const asked = reports.length;
    const pressed = (text) => within(row(text)).getByRole('button', { name: 'Centre' }).getAttribute('aria-pressed');
    expect(pressed('Tina Fey')).toBe('true');
    await press(user, 'Amy Poehler', 'Centre');
    expect(pressed('Tina Fey')).toBe('false');
    expect(pressed('Amy Poehler')).toBe('true');
    await until(() => expect(reports).toHaveLength(asked + 1));
    await sleep(700);
    expect(reports).toHaveLength(asked + 1);
  });

  it('removes a row: it is gone at once, a report follows for the rest; with no entry left, no request and no summary', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    reports = routeReport(async (body, n) => {
      if (n === 1) await gate.promise;
      return reportFor(body);
    });
    renderPanel({ initialSet: setOf('Tina Fey', 'Amy Poehler') });
    await answered();
    await press(user, 'Tina Fey', 'Remove');
    expect(inSet()).toEqual(['Amy Poehler']); // before any report answers
    await until(() => expect(reports).toHaveLength(2));
    expect(textsOf(reports[1].body)).toEqual(['Amy Poehler']);
    gate.resolve();
    await answered();
    await press(user, 'Amy Poehler', 'Remove');
    expect(inSet()).toEqual([]);
    expect(summary()).toBeNull();
    await sleep(700);
    expect(reports).toHaveLength(2);
    expect(summary()).toBeNull();
    expect(hostSeen.set).toBeNull();
  });

  it('changes the set while a report is out: the late answer changes nothing on screen, the later one shows', async () => {
    const user = userEvent.setup();
    const gateA = deferred();
    const gateB = deferred();
    // The hold is keyed on what the request carried. A's answer calls the one entry paired, with a
    // length of 7; B's calls both entries orphans.
    reports = routeReport(async (body) => {
      if (textsOf(body).length === 1) {
        await gateA.promise;
        return reportFor(body, { statuses: { 'Tina Fey': 'paired' } });
      }
      await gateB.promise;
      return reportFor(body);
    });
    renderPanel();
    await addText(user, 'Tina Fey');
    await until(() => expect(reports).toHaveLength(1)); // A is out
    await addText(user, 'Amy Poehler');
    await until(() => expect(reports).toHaveLength(2)); // B is out, A not yet answered
    gateA.resolve();
    await sleep(150);
    expect(factCells()).toHaveLength(0);
    expect(summary().textContent).toBe('Checking…');
    gateB.resolve();
    await until(() => expect(summary().textContent).toBe('2 in the set · 1×7, 1×10 · 17 theme letters · 2 without a partner'));
    expect(Array.from(document.querySelectorAll('.theme-set .theme-entry')).map(statusOf)).toEqual([
      'no partner',
      'no partner',
    ]);
  });

  describe('gets a refused, failed or timed-out report', () => {
    const FAILURES = [
      [
        'a 400 refusal',
        () =>
          HttpResponse.json(
            { error: { code: 'INVALID_THEME', message: 'Invalid theme: "aside" must be true or false' } },
            { status: 400 }
          ),
        'Invalid theme: "aside" must be true or false',
      ],
      [
        'a 500',
        () => HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Theme report failed' } }, { status: 500 }),
        'Theme report failed',
      ],
      ['a network failure', () => HttpResponse.error(), null],
      [
        'a 504 for the timeout',
        () => HttpResponse.json({ error: { code: 'TIMEOUT', message: 'Theme report timed out' } }, { status: 504 }),
        'Theme report timed out',
      ],
    ];

    it.each(FAILURES)('gets a refused, failed or timed-out report: %s', async (_name, fail, message) => {
      const user = userEvent.setup();
      reports = routeReport((body, n) => (n === 0 ? fail() : reportFor(body)));
      renderPanel();
      await addText(user, 'Tina Fey\nAmy Poehler');
      await until(() => expect(reportError()).not.toBeNull());
      if (message) expect(reportError().textContent).toBe(message);
      else expect(reportError().textContent.trim().length).toBeGreaterThan(0);
      expect(reportError().textContent).not.toMatch(/HTTP_/);
      expect(summary()).toBeNull();
      expect(inSet()).toEqual(['Tina Fey', 'Amy Poehler']);
      expect(factCells()).toHaveLength(0);
      expect(findBtn()).toBeDisabled();
      // the next change of the entries asks again
      await addText(user, 'Seth Meyers');
      await until(() => expect(reports).toHaveLength(2));
      await answered();
      expect(reportError()).toBeNull();
      expect(document.querySelectorAll('.theme-set .theme-entry-form')).toHaveLength(3);
    });
  });

  it('presses "Find placements": one placement request holding the grid, its size and the set with its marks', async () => {
    const user = userEvent.setup();
    reports = routeReport((body) =>
      reportFor(body, {
        statuses: {
          [LONG]: 'too_long',
          'Amy Poehler': 'paired',
          'tina fey': 'duplicate',
          Al: 'too_short',
        },
        fits: false,
      })
    );
    placements = routePlacements(() => ({ suggestions: suggestionsFor(['CONANOBRIEN', 'TINAFEY', 'AMYPOEHLER']) }));
    renderPanel();
    // Entries typed in an order that is neither alphabetical nor by length. Conan OBrien is marked
    // centre (it does not fit), Seth Meyers is set aside, and four more are not placeable.
    await addText(user, ['Conan OBrien', 'Seth Meyers', LONG, 'Tina Fey', 'Amy Poehler', 'tina fey', 'Al'].join('\n'));
    await press(user, 'Conan OBrien', 'Centre');
    await press(user, 'Seth Meyers', 'Set aside');
    await answered();
    expect(statusOf(row('Conan OBrien'))).toBe('centre, does not fit');
    expect(placements).toHaveLength(0); // a document opened with no entry is fetched only on request
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(placements).toHaveLength(1));
    expect(placements[0].body).toEqual({
      size: 15,
      grid: Array.from({ length: 15 }, () => Array(15).fill('.')),
      theme: {
        entries: [
          { text: 'Conan OBrien', centre: true },
          { text: 'Seth Meyers', aside: true },
          { text: LONG },
          { text: 'Tina Fey' },
          { text: 'Amy Poehler' },
          { text: 'tina fey' },
          { text: 'Al' },
        ],
      },
      max_suggestions: 3,
    });
    await until(() => expect(suggestionWords()).toEqual(['CONANOBRIEN', 'TINAFEY', 'AMYPOEHLER']));
    expect(toast.success).toHaveBeenCalledWith('Found placement suggestions for 3 words!');
    await sleep(700);
    expect(placements).toHaveLength(1);
  });

  it('drops the suggestions when the centre mark moves, since it says where an entry goes, and asks with the new mark', async () => {
    const user = userEvent.setup();
    renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']));

    await press(user, 'Tina Fey', 'Centre');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled()); // offered again: no list is showing
    expect(suggestionWords()).toEqual([]);
    expect(placements).toHaveLength(1); // nothing is asked unasked

    await user.click(findBtn());
    await until(() => expect(placements).toHaveLength(2));
    expect(placements[1].body.theme.entries).toEqual([{ text: 'Tina Fey', centre: true }, { text: 'Amy Poehler' }]);
  });

  it('keeps the suggestions when only the revealer mark changes', async () => {
    const user = userEvent.setup();
    renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']));
    await press(user, 'Tina Fey', 'Revealer');
    await answered();
    await until(() => expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']));
    expect(placements).toHaveLength(1);
  });

  describe('the window between a change of the entries and the answer of its report', () => {
    const showAsked = async (user, lines, statuses) => {
      const gate = deferred();
      reports = routeReport(async (body, n) => {
        if (n === 1) await gate.promise;
        return reportFor(body, { statuses });
      });
      renderPanel();
      await addText(user, lines.join('\n'));
      await answered();
      await until(() => expect(findBtn()).toBeEnabled());
      await user.click(findBtn());
      await until(() => expect(suggestionWords().length).toBeGreaterThan(0));
      expect(placements).toHaveLength(1);
      return gate;
    };

    it('then sets a placeable entry aside: suggestions are hidden and the button disabled while the report is awaited, then dropped and the button offered', async () => {
      const user = userEvent.setup();
      const gate = await showAsked(user, ['Tina Fey', 'Amy Poehler']);
      expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']);
      await press(user, 'Tina Fey', 'Set aside');
      // at once, and while the report for the change is held
      expect(document.querySelector('.suggestions-section')).toBeNull();
      expect(suggestionWords()).toEqual([]);
      await until(() => expect(reports).toHaveLength(2));
      expect(suggestionWords()).toEqual([]);
      expect(findBtn()).toBeDisabled();
      gate.resolve();
      await answered();
      expect(suggestionWords()).toEqual([]);
      expect(document.querySelector('.suggestions-section')).toBeNull();
      expect(findBtn()).toBeEnabled();
      await sleep(700);
      expect(placements).toHaveLength(1); // nothing was fetched for the change
    });

    it('then sets a `too_long` entry aside: suggestions are hidden while the report is awaited and show again when it answers, with no new request', async () => {
      const user = userEvent.setup();
      const gate = await showAsked(user, ['Tina Fey', LONG, 'Amy Poehler'], { [LONG]: 'too_long' });
      expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']);
      await press(user, LONG, 'Set aside');
      expect(suggestionWords()).toEqual([]);
      await until(() => expect(reports).toHaveLength(2));
      expect(suggestionWords()).toEqual([]);
      expect(findBtn()).toBeDisabled();
      gate.resolve();
      await answered();
      await until(() => expect(suggestionWords()).toEqual(['TINAFEY', 'AMYPOEHLER']));
      await sleep(700);
      expect(placements).toHaveLength(1);
    });
  });

  describe('gets a timeout from the placement route', () => {
    it('gets a timeout from the placement route: the asked fetch shows its message as a line and no toast', async () => {
      const user = userEvent.setup();
      placements = routePlacements(() => timedOutPlacement());
      renderPanel();
      await addText(user, 'Tina Fey');
      await answered();
      await until(() => expect(findBtn()).toBeEnabled());
      await user.click(findBtn());
      await until(() => expect(placementError()).not.toBeNull());
      expect(placementError().textContent).toBe('Finding placements timed out');
      expect(toast).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('gets a timeout from the placement route: the unasked fetch (a set given at mount) shows its message as a line and no toast', async () => {
      placements = routePlacements(() => timedOutPlacement());
      renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(placementError()).not.toBeNull());
      expect(placementError().textContent).toBe('Finding placements timed out');
      expect(placements).toHaveLength(1);
      expect(toast).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('gets a timeout from the placement route: the refetch on a grid change shows its message as a line and no toast', async () => {
      placements = routePlacements((body, n) =>
        n === 0 ? { suggestions: suggestionsFor(askedWords(body)) } : timedOutPlacement()
      );
      const { rerender } = renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(suggestionWords()).toEqual(['TINAFEY']));
      expect(placementError()).toBeNull();
      const edited = createEmptyGrid(15);
      edited[0][0].letter = 'X';
      rerender(ui(edited));
      await until(() => expect(placementError()).not.toBeNull());
      expect(placementError().textContent).toBe('Finding placements timed out');
      expect(placements).toHaveLength(2);
      expect(toast).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe('chooses a file', () => {
    it('chooses a file of three lines with one entry in the list: four entries, Added 3 entries; the same file again adds three more', async () => {
      const user = userEvent.setup();
      renderPanel({ initialSet: setOf('Tina Fey') });
      // One File object for both choices: user-event fires no change for a file that is already
      // selected, so a second add proves the control was reset after the first.
      const file = new File(['Amy Poehler\nSeth Meyers\nConan OBrien'], 'theme.txt', { type: 'text/plain' });
      await user.upload(fileInput(), file);
      await until(() => expect(inSet()).toEqual(['Tina Fey', 'Amy Poehler', 'Seth Meyers', 'Conan OBrien']));
      expect(toastTexts().filter((t) => t === 'Added 3 entries')).toHaveLength(1);
      await user.upload(fileInput(), file);
      await until(() => expect(inSet()).toHaveLength(7));
      expect(inSet()).toEqual([
        'Tina Fey',
        'Amy Poehler',
        'Seth Meyers',
        'Conan OBrien',
        'Amy Poehler',
        'Seth Meyers',
        'Conan OBrien',
      ]);
      expect(toastTexts().filter((t) => t === 'Added 3 entries')).toHaveLength(2);
    });

    it('chooses a file of one line; a file of blank lines only: one line says Added 1 entry', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.upload(fileInput(), new File(['  Tina Fey  \n'], 'one.txt'));
      await until(() => expect(inSet()).toEqual(['Tina Fey']));
      expect(toastTexts()).toContain('Added 1 entry');
    });

    it('chooses a file of one line; a file of blank lines only: blank lines add nothing and say No entries in the file', async () => {
      const user = userEvent.setup();
      renderPanel({ initialSet: setOf('Tina Fey') });
      const before = hostSeen.set;
      await user.upload(fileInput(), new File(['\n   \n\t\n'], 'blank.txt'));
      await until(() => expect(toastTexts()).toContain('No entries in the file'));
      expect(inSet()).toEqual(['Tina Fey']);
      expect(hostSeen.set).toBe(before);
      expect(toastTexts().filter((t) => /^Added/.test(t))).toEqual([]);
    });

    it('chooses a file larger than 1,048,576 bytes: nothing is added and it says File too large (max 1MB)', async () => {
      const user = userEvent.setup();
      renderPanel();
      await user.upload(fileInput(), new File([' '.repeat(1048577)], 'big.txt'));
      await until(() => expect(toastTexts()).toContain('File too large (max 1MB)'));
      await sleep(100);
      expect(inSet()).toEqual([]);
      expect(toastTexts().filter((t) => /^Added/.test(t))).toEqual([]);
    });

    it('chooses a file larger than 1,048,576 bytes: a file of exactly 1,048,576 bytes is read', async () => {
      const user = userEvent.setup();
      renderPanel();
      const head = 'Tina Fey\n';
      await user.upload(fileInput(), new File([head + ' '.repeat(1048576 - head.length)], 'edge.txt'));
      await until(() => expect(inSet()).toEqual(['Tina Fey']));
      expect(toastTexts()).not.toContain('File too large (max 1MB)');
      expect(toastTexts()).toContain('Added 1 entry');
    });
  });

  it('has a box holding only blanks: Add is disabled', async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(addBtn()).toBeDisabled();
    fireEvent.change(box(), { target: { value: '   \n\t \n  ' } });
    expect(addBtn()).toBeDisabled();
    fireEvent.change(box(), { target: { value: '   \n x \n' } });
    expect(addBtn()).toBeEnabled();
    await user.click(addBtn());
    expect(inSet()).toEqual(['x']);
    expect(addBtn()).toBeDisabled();
  });

  it('adds a line equal to the text of an entry already in the set: a second row, which the report calls already in the list', async () => {
    const user = userEvent.setup();
    reports = routeReport((body) => reportFor(body, { statuses: { 1: 'duplicate' } }));
    renderPanel({ initialSet: setOf('Tina Fey') });
    await answered();
    await addText(user, 'Tina Fey');
    expect(inSet()).toEqual(['Tina Fey', 'Tina Fey']);
    await until(() => expect(textsOf(reports[reports.length - 1].body)).toEqual(['Tina Fey', 'Tina Fey']));
    await answered();
    const rows = Array.from(document.querySelectorAll('.theme-set .theme-entry'));
    expect(rows.map(statusOf)).toEqual(['no partner', 'already in the list']);
  });

  it('changes the placeable list while a placement request is out: the late placement answer is not shown, and no success toast shows', async () => {
    const user = userEvent.setup();
    const gateP = deferred();
    const gateR = deferred();
    placements = routePlacements(async (body) => {
      await gateP.promise;
      return { suggestions: suggestionsFor(askedWords(body)) };
    });
    reports = routeReport(async (body, n) => {
      if (n === 1) await gateR.promise;
      return reportFor(body);
    });
    renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(placements).toHaveLength(1)); // asked for TINAFEY, AMYPOEHLER; held
    await press(user, 'Tina Fey', 'Set aside');
    await until(() => expect(reports).toHaveLength(2)); // the report for the change is held
    expect(suggestionWords()).toEqual([]);
    gateR.resolve();
    await answered(); // the placeable list is now AMYPOEHLER alone
    expect(suggestionWords()).toEqual([]);
    gateP.resolve(); // only now does the placement answer for the old list arrive
    await sleep(300);
    expect(suggestionWords()).toEqual([]);
    expect(document.querySelector('.suggestions-section')).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toastTexts().filter((t) => /Found placement suggestions/.test(t))).toEqual([]);
    await until(() => expect(findBtn()).toBeEnabled());
  });

  it('has a placement answer arrive while a report is awaited, and the report then gives the same placeable list: the answer is not shown at any point, no success toast shows, and Find placements is offered', async () => {
    const user = userEvent.setup();
    const gateP = deferred();
    const gateR = deferred();
    placements = routePlacements(async (body) => {
      await gateP.promise;
      return { suggestions: suggestionsFor(askedWords(body)) };
    });
    reports = routeReport(async (body, n) => {
      if (n === 1) await gateR.promise;
      return reportFor(body, { statuses: { [LONG]: 'too_long' } });
    });
    renderPanel();
    await addText(user, `Tina Fey\n${LONG}\nAmy Poehler`);
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(placements).toHaveLength(1)); // asked for TINAFEY, AMYPOEHLER; held
    expect(textsOf(placements[0].body)).toEqual(['Tina Fey', LONG, 'Amy Poehler']);
    await press(user, LONG, 'Set aside');
    await until(() => expect(reports).toHaveLength(2)); // the report for the change is held
    gateP.resolve(); // the placement answer arrives while the report is awaited
    await sleep(300);
    expect(suggestionWords()).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    gateR.resolve(); // the report gives the same placeable list: TINAFEY, AMYPOEHLER
    await answered();
    await sleep(700);
    expect(suggestionWords()).toEqual([]);
    expect(document.querySelector('.suggestions-section')).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toastTexts().filter((t) => /Found placement suggestions/.test(t))).toEqual([]);
    expect(placements).toHaveLength(1);
    await until(() => expect(findBtn()).toBeEnabled());
  });

  it('sets every entry aside: the summary reads 0 in the set', async () => {
    const user = userEvent.setup();
    renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    await answered();
    await press(user, 'Tina Fey', 'Set aside');
    await press(user, 'Amy Poehler', 'Set aside');
    expect(inSet()).toEqual([]);
    expect(asideTexts()).toEqual(['Tina Fey', 'Amy Poehler']);
    await until(() => expect(summary()?.textContent).toBe('0 in the set'));
  });

  it('has entries of lengths 7, 10 and 10, one without a partner: the summary reads 3 in the set · 1×7, 2×10 · 27 theme letters · 1 without a partner', async () => {
    reports = routeReport((body) =>
      reportFor(body, { statuses: { 'Amy Poehler': 'paired', 'Seth Meyers': 'paired' } })
    );
    renderPanel({ initialSet: setOf('Tina Fey', 'Amy Poehler', 'Seth Meyers') });
    await until(() => expect(summary()?.textContent).toBe('3 in the set · 1×7, 2×10 · 27 theme letters · 1 without a partner'));
  });

  describe("the guides' figures beside the theme's size (Decision 34)", () => {
    const guides = () => document.querySelector('.theme-guides');
    const guideLines = () => Array.from(guides().querySelectorAll('li')).map((li) => li.textContent);

    it('are folded under the summary line, and one click shows what each guide says for this width', async () => {
      const user = userEvent.setup();
      renderPanel({ initialSet: setOf('Tina Fey') });
      await answered();
      expect(guides().open).toBe(false);
      await user.click(screen.getByText('What the guides say for 15 wide'));
      expect(guides().open).toBe(true);
      expect(guideLines()).toEqual([
        'Berry: at least 3 entries, at least 39 to 40 letters',
        'Universal: mostly 4 or 5 entries',
      ]);
    });

    it('stay on screen and open while a changed set is checked, so the rows do not jump', async () => {
      const user = userEvent.setup();
      renderPanel({ initialSet: setOf('Tina Fey') });
      await answered();
      await user.click(screen.getByText('What the guides say for 15 wide'));
      await press(user, 'Tina Fey', 'Revealer');
      expect(summary().textContent).toBe('Checking…');
      expect(guides().open).toBe(true);
      await answered();
      expect(guides().open).toBe(true);
    });

    it('for a width no guide names, one line says so and there is nothing to open', async () => {
      reports = routeReport((body) => reportFor(body, { guides: [] }));
      renderPanel({ initialSet: setOf('Tina Fey'), gridSize: 11 });
      await answered();
      expect(guides().textContent).toBe('No guide gives a theme size for 11 wide.');
      expect(guides().tagName).not.toBe('DETAILS');
    });

    it('are not shown for another width than the one on screen', async () => {
      const gate = deferred();
      reports = routeReport(async (body, n) => {
        if (n > 0) await gate.promise;
        return reportFor(body, { guides: body.size === 15 ? GUIDES : [] });
      });
      const { rerender } = renderPanel({ initialSet: setOf('Tina Fey') });
      await answered();
      rerender(ui(GRID, { gridSize: 21 }));
      expect(guides()).toBeNull();
      gate.resolve();
      await until(() => expect(guides()?.textContent).toBe('No guide gives a theme size for 21 wide.'));
    });

    it('are gone with the last entry, and stay gone past the wait of the report', async () => {
      const user = userEvent.setup();
      renderPanel({ initialSet: setOf('Tina Fey') });
      await answered();
      expect(guides()).not.toBeNull();
      await press(user, 'Tina Fey', 'Remove');
      expect(inSet()).toEqual([]);
      expect(guides()).toBeNull();
      await sleep(700);
      expect(guides()).toBeNull();
    });

    it('are gone, with the summary line, once the report for a changed set fails', async () => {
      const user = userEvent.setup();
      reports = routeReport((body, n) =>
        n === 0
          ? reportFor(body)
          : HttpResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Theme report failed' } }, { status: 500 })
      );
      renderPanel({ initialSet: setOf('Tina Fey') });
      await answered();
      expect(guides()).not.toBeNull();
      await press(user, 'Tina Fey', 'Revealer');
      await until(() => expect(reportError()).not.toBeNull());
      expect(guides()).toBeNull();
      expect(summary()).toBeNull();
    });

    it.each([
      ['the fold', 15, GUIDES, 'DETAILS'],
      ['the one line for a width without guides', 11, [], 'P'],
    ])('stand between the summary line and the entries: %s', async (_name, gridSize, figures, tag) => {
      reports = routeReport((body) => reportFor(body, { guides: figures }));
      renderPanel({ initialSet: setOf('Tina Fey', 'Amy Poehler'), gridSize });
      await answered();
      const follows = (first, second) =>
        Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(guides().tagName).toBe(tag);
      expect(follows(summary(), guides())).toBe(true);
      expect(follows(guides(), row('Tina Fey'))).toBe(true);
    });
  });

  describe('gets a failed report or placement request with an empty message', () => {
    it('gets a failed report or placement request with an empty message: the report line reads The theme report failed', async () => {
      reports = routeReport(() => new HttpResponse(null, { status: 500 }));
      renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(reportError()).not.toBeNull());
      expect(reportError().textContent).toBe('The theme report failed');
      expect(reportError().textContent).not.toMatch(/HTTP_/);
    });

    it('gets a failed report or placement request with an empty message: the placement line reads Placement suggestions failed, with no toast', async () => {
      placements = routePlacements(() => new HttpResponse(null, { status: 500 }));
      renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(placementError()).not.toBeNull());
      expect(placementError().textContent).toBe('Placement suggestions failed');
      expect(toast).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('opens a document whose first report gives no placeable entry, then adds one', () => {
    it('opens a document whose first report gives no placeable entry, then adds one: every entry too long, then a placeable one: no placement request until Find placements', async () => {
      const user = userEvent.setup();
      reports = routeReport((body) => reportFor(body, { statuses: { [LONG]: 'too_long' } }));
      renderPanel({ initialSet: setOf(LONG) });
      await answered();
      await addText(user, 'Tina Fey');
      await until(() => expect(reports).toHaveLength(2));
      await answered();
      await until(() => expect(findBtn()).toBeEnabled());
      await sleep(700);
      expect(placements).toHaveLength(0);
      await user.click(findBtn());
      await until(() => expect(placements).toHaveLength(1));
      expect(textsOf(placements[0].body)).toEqual([LONG, 'Tina Fey']);
    });

    it('opens a document whose first report gives no placeable entry, then adds one: a first report that fails: no placement request', async () => {
      const user = userEvent.setup();
      reports = routeReport((body, n) =>
        n === 0 ? new HttpResponse(null, { status: 500 }) : reportFor(body)
      );
      renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(reportError()).not.toBeNull());
      await addText(user, 'Amy Poehler');
      await until(() => expect(reports).toHaveLength(2));
      await answered();
      await sleep(700);
      expect(placements).toHaveLength(0);
      await until(() => expect(findBtn()).toBeEnabled());
    });

    it('opens a document whose first report gives no placeable entry, then adds one: a first report that is dropped: no placement request', async () => {
      const user = userEvent.setup();
      const gate0 = deferred();
      const gate1 = deferred();
      reports = routeReport(async (body, n) => {
        if (n === 0) await gate0.promise;
        if (n === 1) await gate1.promise;
        return reportFor(body);
      });
      renderPanel({ initialSet: setOf('Tina Fey') });
      await until(() => expect(reports).toHaveLength(1)); // the first report is out
      await addText(user, 'Amy Poehler');
      await until(() => expect(reports).toHaveLength(2)); // the second is out, the first not answered
      gate0.resolve(); // the first answers for entries that are no longer on screen
      await sleep(150);
      gate1.resolve(); // the second answers with a placeable list that is not empty
      await answered();
      await sleep(700);
      expect(placements).toHaveLength(0);
      await until(() => expect(findBtn()).toBeEnabled());
    });
  });

  it('a replaced document (docEpoch changes) that holds a set gets one unasked fetch for the new set', async () => {
    renderPanel({ initialSet: setOf('Tina Fey') });
    await until(() => expect(placements).toHaveLength(1));
    expect(askedWords(placements[0].body)).toEqual(['TINAFEY']);
    act(() => hostSeen.replaceDocument(setOf('Amy Poehler')));
    await until(() => expect(placements).toHaveLength(2));
    expect(askedWords(placements[1].body)).toEqual(['AMYPOEHLER']);
    await until(() => expect(suggestionWords()).toEqual(['AMYPOEHLER']));
    await sleep(700);
    expect(placements).toHaveLength(2);
  });

  it('has a fill running: every control Decision 33 names is disabled, Find placements is not', async () => {
    const user = userEvent.setup();
    const { rerender } = renderPanel();
    await addText(user, 'Tina Fey\nAmy Poehler');
    await answered();
    await press(user, 'Amy Poehler', 'Set aside');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    fireEvent.change(box(), { target: { value: 'Seth Meyers' } }); // so that Add would be enabled
    const controls = decision33Controls;
    expect(controls()).toHaveLength(11);
    controls().forEach((c) => expect(c).toBeEnabled());
    // the same host, paused: its state is kept
    rerender(ui(GRID, { editingPaused: true }));
    expect(inSet()).toEqual(['Tina Fey']);
    expect(asideTexts()).toEqual(['Amy Poehler']);
    expect(box()).toHaveValue('Seth Meyers');
    controls().forEach((c) => expect(c).toBeDisabled());
    expect(findBtn()).toBeEnabled();
  });

  it('has Apply All running: every control Decision 33 names is disabled while the run is out, and enabled again when its summary shows', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const applied = [];
    server.use(
      http.post('/api/theme/apply-placement', async ({ request }) => {
        const body = await request.json();
        const n = applied.push(body.placement.word) - 1;
        if (n === 0) await gate.promise; // the first apply reply is held
        return HttpResponse.json({ grid: GRID });
      })
    );
    renderPanel({ onApplyPlacement: vi.fn().mockReturnValue(APPLIED) });
    await addText(user, 'Tina Fey\nAmy Poehler\nSeth Meyers');
    await answered();
    await press(user, 'Amy Poehler', 'Set aside');
    await answered();
    await until(() => expect(findBtn()).toBeEnabled());
    await user.click(findBtn());
    await until(() => expect(suggestionWords()).toEqual(['TINAFEY', 'SETHMEYERS'])); // two placeable entries
    expect(asideTexts()).toEqual(['Amy Poehler']);
    fireEvent.change(box(), { target: { value: 'Dan Aykroyd' } }); // so that Add would be enabled
    expect(decision33Controls()).toHaveLength(11);
    decision33Controls().forEach((c) => expect(c).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /apply all best placements/i }));
    await until(() => expect(applied).toEqual(['TINAFEY'])); // the run is out, its first reply held
    expect(screen.getByRole('button', { name: /applying/i })).toBeDisabled();
    decision33Controls().forEach((c) => expect(c).toBeDisabled());
    gate.resolve();
    await until(() =>
      expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Placed 2 of 2 theme words/), {
        id: 'apply-all',
      })
    );
    expect(applied).toEqual(['TINAFEY', 'SETHMEYERS']);
    decision33Controls().forEach((c) => expect(c).toBeEnabled());
  });
});

// #111 (option A): the text both apply toasts append for the short entries the server found.
describe('shortEntriesText', () => {
  it('is empty with no entries', () => {
    expect(shortEntriesText(undefined)).toBe('');
    expect(shortEntriesText([])).toBe('');
  });
  it('names each entry by its first cell, 1-based, singular and plural', () => {
    expect(shortEntriesText([[[7, 3]]])).toBe(
      ' Left 1 entry shorter than 3 letters at (8, 4): black it out before filling.'
    );
    expect(shortEntriesText([[[7, 3]], [[0, 13], [0, 14]]])).toBe(
      ' Left 2 entries shorter than 3 letters at (8, 4), (1, 14)-(1, 15): black them out before filling.'
    );
  });
});

// docs/superpowers/plans/2026-12-26-procedure-visible.md, item 9 and "The names the tests use".
describe('ThemeWordsPanel Must go in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hostSeen.set = null;
    routeReport();
    routePlacements();
  });

  const ui = (props = {}) => (
    <ThemeSetHost grid={emptyGrid15x15} gridSize={15} onApplyPlacement={vi.fn()} onClose={vi.fn()} {...props} />
  );
  const row = (text) =>
    Array.from(document.querySelectorAll('.theme-entry')).find(
      (r) => r.querySelector('.theme-entry-text').textContent === text
    );
  const button = (text, name) => within(row(text)).getByRole('button', { name });
  const must = (text) => button(text, 'Must go in');
  const pressed = (text) => must(text).getAttribute('aria-pressed');
  const TWO = () => setOf('Tina Fey', 'Amy Poehler');

  it('stands before Revealer in each row of the set', () => {
    render(ui({ initialSet: TWO() }));
    for (const text of ['Tina Fey', 'Amy Poehler']) {
      expect(
        must(text).compareDocumentPosition(button(text, 'Revealer')) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
  });

  it('shows with aria-pressed which entries are marked', () => {
    render(ui({ initialSet: { entries: [{ text: 'Tina Fey', must: true }, { text: 'Amy Poehler' }] } }));
    expect(pressed('Tina Fey')).toBe('true');
    expect(pressed('Amy Poehler')).toBe('false');
  });

  it('calls onToggleMust with the index of the entry in the set', async () => {
    const user = userEvent.setup();
    const onToggleMust = vi.fn();
    render(
      <ThemeWordsPanel
        grid={emptyGrid15x15}
        gridSize={15}
        onApplyPlacement={vi.fn()}
        onClose={vi.fn()}
        themeSet={{ entries: [{ text: 'Liz Lemon', aside: true }, { text: 'Tina Fey' }, { text: 'Amy Poehler' }] }}
        docEpoch={0}
        onToggleMust={onToggleMust}
      />
    );
    await user.click(must('Amy Poehler'));
    expect(onToggleMust).toHaveBeenCalledTimes(1);
    expect(onToggleMust).toHaveBeenCalledWith(2);
  });

  it('marks any number of entries, and takes the key out when pressed again', async () => {
    const user = userEvent.setup();
    render(ui({ initialSet: TWO() }));
    await user.click(must('Tina Fey'));
    await user.click(must('Amy Poehler'));
    expect([pressed('Tina Fey'), pressed('Amy Poehler')]).toEqual(['true', 'true']);
    await user.click(must('Tina Fey'));
    expect([pressed('Tina Fey'), pressed('Amy Poehler')]).toEqual(['false', 'true']);
    expect(hostSeen.set.entries).toStrictEqual([{ text: 'Tina Fey' }, { text: 'Amy Poehler', must: true }]);
  });

  it('is absent on a set-aside row, marked or not', () => {
    render(
      ui({
        initialSet: {
          entries: [{ text: 'Tina Fey' }, { text: 'Amy Poehler', aside: true, must: true }],
        },
      })
    );
    expect(must('Tina Fey')).toBeInTheDocument();
    expect(within(row('Amy Poehler')).queryByRole('button', { name: 'Must go in' })).toBeNull();
  });

  it('is off while editing is paused, as Revealer and Centre are', () => {
    const view = render(ui({ initialSet: TWO() }));
    const three = () => ['Must go in', 'Revealer', 'Centre'].map((name) => button('Tina Fey', name).disabled);
    expect(three()).toEqual([false, false, false]);
    view.rerender(ui({ initialSet: TWO(), editingPaused: true }));
    expect(three()).toEqual([true, true, true]);
  });

  it('is off while Apply All runs, as Revealer and Centre are', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    let applied = 0;
    server.use(
      http.post('/api/theme/apply-placement', async () => {
        applied += 1;
        if (applied === 1) await gate.promise; // the first apply reply is held
        return HttpResponse.json({ grid: emptyGrid15x15 });
      })
    );
    render(ui({ initialSet: TWO(), onApplyPlacement: vi.fn().mockReturnValue(APPLIED) }));
    const three = () => ['Must go in', 'Revealer', 'Centre'].map((name) => button('Tina Fey', name).disabled);
    const applyAll = await screen.findByRole('button', { name: /apply all best placements/i }, LIST_WAIT);
    expect(three()).toEqual([false, false, false]);
    await user.click(applyAll);
    await waitFor(() => expect(applied).toBe(1), LIST_WAIT);
    expect(three()).toEqual([true, true, true]);
    gate.resolve();
    await waitFor(() => expect(three()).toEqual([false, false, false]), LIST_WAIT);
  });
});

// ---- "From file" and "Remove all" (Decisions 35 and 36; plan 2026-12-27-theme-from-file) ----

const textsShown = (selector) =>
  Array.from(document.querySelectorAll(`${selector} .theme-entry .theme-entry-text`)).map((el) => el.textContent);
const everyToast = () =>
  [toast, toast.success, toast.error, toast.loading].flatMap((fn) => fn.mock.calls.map((c) => String(c[0])));
const addedToasts = () => everyToast().filter((t) => /^Added/.test(t));
const errorToasts = () => toast.error.mock.calls.map((c) => c[0]);
const chooser = () => document.querySelector('input[type="file"]');
const pause = (ms = 150) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
// The panel with every prop App gives it as a spy, for what it calls and what it shows from a prop.
const barePanel = (props = {}) => (
  <ThemeWordsPanel
    grid={emptyGrid15x15}
    gridSize={15}
    docId="doc-1"
    docEpoch={0}
    themeSet={null}
    onAddLines={vi.fn()}
    onAddEntries={vi.fn()}
    onRemoveAll={vi.fn()}
    onPutBack={vi.fn()}
    removedCount={null}
    onRemoveEntry={vi.fn()}
    onSetEntryAside={vi.fn()}
    onBringEntryBack={vi.fn()}
    onToggleMust={vi.fn()}
    onToggleRevealer={vi.fn()}
    onToggleCentre={vi.fn()}
    onSetTitle={vi.fn()}
    onApplyPlacement={vi.fn()}
    onClose={vi.fn()}
    {...props}
  />
);
const hostPanel = (props = {}) => (
  <ThemeSetHost grid={emptyGrid15x15} gridSize={15} onApplyPlacement={vi.fn()} onClose={vi.fn()} {...props} />
);

const FILE_ENTRIES = [
  { text: 'Fenza', revealer: true },
  { text: 'Blorp', must: true, source: 'x' },
  { text: 'Quib', aside: true, centre: false },
];
const jsonFile = (content = { size: 3, theme: { entries: FILE_ENTRIES } }, name = 'blorp.json') =>
  new File([JSON.stringify(content, null, 2)], name, { type: 'application/json' });

describe('ThemeWordsPanel From file with a JSON file', () => {
  let imports;
  const answer = (respond) => {
    imports = routeImport(respond);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hostSeen.set = null;
    routeReport();
    routePlacements();
    answer(() => importAnswer({ theme: { title: 'Theirs', entries: FILE_ENTRIES } }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the file\'s text to the import check and appends only the theme entries, with their marks', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    const text = '{\n  "aside": true,\n  "size": 3\n}\n';
    await user.upload(chooser(), new File([text], 'blorp.json'));
    await waitFor(() => expect(addedToasts()).toEqual(['Added 3 entries']), LIST_WAIT);
    expect(imports.map((c) => c.body)).toEqual([{ text }]);
    expect(hostSeen.set).toStrictEqual({
      entries: [
        { text: 'Tina Fey' },
        { text: 'Fenza', revealer: true },
        { text: 'Blorp', must: true, source: 'x' },
        { text: 'Quib', aside: true },
      ],
    });
    expect(textsShown('.theme-set')).toEqual(['Tina Fey', 'Fenza', 'Blorp']);
    expect(textsShown('.theme-aside')).toEqual(['Quib']);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  });

  it('says Added 1 entry for one', async () => {
    const user = userEvent.setup();
    answer(() => importAnswer({ theme: { entries: [{ text: 'Fenza' }] } }));
    render(hostPanel());
    await user.upload(chooser(), jsonFile());
    await waitFor(() => expect(addedToasts()).toEqual(['Added 1 entry']), LIST_WAIT);
    expect(textsShown('.theme-set')).toEqual(['Fenza']);
  });

  it('takes a file that starts with `{` for JSON whatever its name', async () => {
    const user = userEvent.setup();
    render(hostPanel());
    await user.upload(chooser(), jsonFile(undefined, 'blorp.txt'));
    await waitFor(() => expect(textsShown('.theme-set')).toEqual(['Fenza', 'Blorp']), LIST_WAIT);
    expect(imports).toHaveLength(1);
  });

  it('takes a file for JSON after a byte order mark and blanks', async () => {
    const user = userEvent.setup();
    render(hostPanel());
    const reads = holdFileReads();
    await user.upload(chooser(), new File(['x'], 'blorp.json'));
    await reads.finish(0, '\uFEFF\r\n  {"size": 3}');
    await waitFor(() => expect(textsShown('.theme-set')).toEqual(['Fenza', 'Blorp']), LIST_WAIT);
    expect(imports).toHaveLength(1);
  });

  it('takes a file named .json that does not start with `{` or `[` for text', async () => {
    const user = userEvent.setup();
    render(hostPanel());
    await user.upload(chooser(), new File(['# note\nfenza;10'], 'blorp.json'));
    await waitFor(() => expect(textsShown('.theme-set')).toEqual(['fenza']), LIST_WAIT);
    expect(imports).toHaveLength(0);
  });

  it('adds through onAddEntries, with the file\'s entries and the document, and not through onAddLines', async () => {
    const user = userEvent.setup();
    const onAddEntries = vi.fn();
    const onAddLines = vi.fn();
    render(barePanel({ onAddEntries, onAddLines }));
    await user.upload(chooser(), jsonFile());
    await waitFor(() => expect(onAddEntries).toHaveBeenCalledTimes(1), LIST_WAIT);
    expect(onAddEntries.mock.calls[0][0].map((e) => e.text)).toEqual(['Fenza', 'Blorp', 'Quib']);
    expect(onAddEntries.mock.calls[0][1]).toBe('doc-1');
    expect(onAddLines).not.toHaveBeenCalled();
  });

  it('gives onAddEntries the document the file was chosen on, and says nothing was added when App refuses', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    answer(async () => {
      await gate.promise;
      return importAnswer({ theme: { entries: FILE_ENTRIES } });
    });
    const onAddEntries = vi.fn(() => false);
    const { rerender } = render(barePanel({ onAddEntries }));
    await user.upload(chooser(), jsonFile());
    await waitFor(() => expect(imports).toHaveLength(1), LIST_WAIT);
    rerender(barePanel({ onAddEntries, docId: 'doc-2', docEpoch: 1 }));
    gate.resolve();
    await waitFor(() => expect(onAddEntries).toHaveBeenCalledTimes(1), LIST_WAIT);
    expect(onAddEntries.mock.calls[0][1]).toBe('doc-1');
    await pause();
    expect(addedToasts()).toEqual([]);
  });

  it.each([
    ['no theme', undefined],
    ['a theme of null', null],
    ['an empty object', {}],
    ['a theme with no entry', { entries: [] }],
    ['a theme with a title only', { title: 'Theirs' }],
    ['an entry whose text is no string', { entries: [{ text: 'Fenza' }, { text: 3 }] }],
    ['entries that are no array', { entries: 'fenza' }],
    ['a mark that is no boolean', { entries: [{ text: 'Fenza', aside: 'yes' }] }],
  ])('says No theme entries in the file for %s, and changes nothing', async (_label, theme) => {
    const user = userEvent.setup();
    answer(() => importAnswer(theme === undefined ? {} : { theme }));
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    const before = hostSeen.set;
    await user.upload(chooser(), jsonFile());
    await waitFor(() => expect(everyToast()).toContain('No theme entries in the file'), LIST_WAIT);
    expect(hostSeen.set).toBe(before);
    expect(addedToasts()).toEqual([]);
  });

  it.each([
    ['an object', '{"words": ["fenza"]}', 'Invalid grid data: missing "size" or "grid" fields'],
    ['an array', '["fenza",\n"blorp"]', 'A grid file must hold a JSON object, got list'],
  ])('shows the check\'s refusal of %s as an error, and changes nothing', async (_label, text, message) => {
    const user = userEvent.setup();
    answer(() => refusedImport(message));
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    const before = hostSeen.set;
    await user.upload(chooser(), new File([text], 'blorp.json'));
    await waitFor(() => expect(errorToasts()).toEqual([`Not a crossword file: ${message}`]), LIST_WAIT);
    expect(imports.map((c) => c.body)).toEqual([{ text }]);
    expect(hostSeen.set).toBe(before);
    expect(addedToasts()).toEqual([]);
  });

  it.each([
    ['a server error', { code: 'INTERNAL_ERROR', status: 500 }, 'Grid import failed'],
    ['a timeout', { code: 'TIMEOUT', status: 504 }, 'Grid import timed out'],
    ['a 400 with another code', { code: 'INVALID_JSON', status: 400 }, 'Failed to parse JSON: Bad Request'],
  ])('says Could not read the file for %s, and changes nothing', async (_label, how, message) => {
    const user = userEvent.setup();
    answer(() => refusedImport(message, how));
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    const before = hostSeen.set;
    await user.upload(chooser(), jsonFile());
    await waitFor(() => expect(errorToasts()).toEqual([`Could not read the file: ${message}`]), LIST_WAIT);
    expect(hostSeen.set).toBe(before);
    expect(addedToasts()).toEqual([]);
  });

  it('says Could not read the file when the server is down', async () => {
    const user = userEvent.setup();
    answer(() => HttpResponse.error());
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    await user.upload(chooser(), jsonFile());
    await waitFor(
      () => expect(errorToasts()).toEqual([expect.stringMatching(/^Could not read the file: .+/)]),
      LIST_WAIT
    );
    expect(textsShown('.theme-set')).toEqual(['Tina Fey']);
  });
});

describe('ThemeWordsPanel From file with a text file', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hostSeen.set = null;
    routeReport();
    routePlacements();
  });

  const FILE = [
    '# my theme',
    '#',
    '#1 Dad',
    'COMET;100',
    'comet,50',
    ';100',
    'April 1, 2020',
    '10,000',
    'Rock; Roll',
    'COMET',
    '',
  ].join('\r\n');

  it('adds the lines that are entries, without their scores, and counts those added', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    await user.upload(chooser(), new File([FILE], 'words.txt'));
    await waitFor(() => expect(addedToasts()).toEqual(['Added 7 entries']), LIST_WAIT);
    expect(textsShown('.theme-set')).toEqual([
      'Tina Fey',
      '#1 Dad',
      'COMET',
      'comet',
      'April 1, 2020',
      '10,000',
      'Rock; Roll',
      'COMET',
    ]);
  });

  it('adds through onAddLines, with the lines that are entries and the document, and not onAddEntries', async () => {
    const user = userEvent.setup();
    const onAddLines = vi.fn();
    const onAddEntries = vi.fn();
    render(barePanel({ onAddLines, onAddEntries }));
    await user.upload(chooser(), new File(['# note\nfenza;40\nBlorp\n'], 'words.txt'));
    await waitFor(() => expect(onAddLines).toHaveBeenCalledTimes(1), LIST_WAIT);
    const [lines, fileDocId] = onAddLines.mock.calls[0];
    expect(addThemeLines(null, lines).entries).toStrictEqual([{ text: 'fenza' }, { text: 'Blorp' }]);
    expect(fileDocId).toBe('doc-1');
    expect(onAddEntries).not.toHaveBeenCalled();
  });

  it('says Added 1 entry when one line is left', async () => {
    const user = userEvent.setup();
    render(hostPanel());
    await user.upload(chooser(), new File(['# note\n#\nfenza;40\n;10\n'], 'words.txt'));
    await waitFor(() => expect(addedToasts()).toEqual(['Added 1 entry']), LIST_WAIT);
    expect(textsShown('.theme-set')).toEqual(['fenza']);
  });

  it('says No entries in the file for comments and bare scores only, and changes nothing', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: setOf('Tina Fey') }));
    const before = hostSeen.set;
    await user.upload(chooser(), new File(['# note\n#\n ; 50\n,20\n'], 'words.txt'));
    await waitFor(() => expect(everyToast()).toContain('No entries in the file'), LIST_WAIT);
    expect(hostSeen.set).toBe(before);
    expect(addedToasts()).toEqual([]);
  });

  // Unchanged behaviour (plan point 10): passes before the change too.
  it('takes what is typed in the Add box as typed, `#` and `;` included', async () => {
    const user = userEvent.setup();
    render(hostPanel());
    fireEvent.change(screen.getByRole('textbox', { name: 'Add entries' }), {
      target: { value: '# note\nCOMET;100\ncomet,50' },
    });
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(textsShown('.theme-set')).toEqual(['# note', 'COMET;100', 'comet,50']);
  });
});

describe('ThemeWordsPanel Remove all', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hostSeen.set = null;
    routeReport();
    routePlacements();
  });

  const removeAll = () => screen.queryByRole('button', { name: 'Remove all' });
  const confirmBtn = () => screen.queryByRole('button', { name: 'Remove all entries' });
  const putBack = () => screen.queryByRole('button', { name: 'Put them back' });
  const removedLine = () => screen.queryByText(/^Removed \d+ entr(y|ies)$/);
  const question = (name) => screen.queryByRole('group', { name: name ?? /^Remove / });
  // For pressing: `user.click(null)` does nothing without a word, so a press asks with `getByRole`.
  const the = (name) => screen.getByRole('button', { name });
  const confirmRemoval = async (user) => {
    await user.click(the('Remove all'));
    await user.click(the('Remove all entries'));
  };
  const THREE = () => ({
    title: 'Mine',
    entries: [{ text: 'Fenza', centre: true }, { text: 'Blorp', aside: true }, { text: 'Quib', must: true }],
  });
  const manyWithAside = (total, aside) => ({
    entries: Array.from({ length: total }, (_, i) => ({ text: `Fenza ${i}`, ...(i < aside ? { aside: true } : {}) })),
  });

  it.each([
    ['entries', setOf('Fenza', 'Blorp')],
    ['set-aside entries only', { entries: [{ text: 'Fenza', aside: true }] }],
  ])('shows for a set with %s', (_label, set) => {
    render(hostPanel({ initialSet: set }));
    expect(removeAll()).toBeInTheDocument();
    expect(removeAll()).toBeEnabled();
  });

  it('goes with the last entry, and does not show for a title alone', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: { title: 'Mine', entries: [{ text: 'Fenza' }] } }));
    expect(removeAll()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(removeAll()).toBeNull();
  });

  it.each([
    ['84 entries, 19 set aside', manyWithAside(84, 19), 'Remove all 84 entries, 19 of them set aside?'],
    ['three entries, none set aside', setOf('Fenza', 'Blorp', 'Quib'), 'Remove all 3 entries?'],
    ['two entries, both set aside', manyWithAside(2, 2), 'Remove all 2 entries, 2 of them set aside?'],
    ['one entry', setOf('Fenza'), 'Remove the only entry?'],
    ['one entry, set aside', manyWithAside(1, 1), 'Remove the only entry?'],
  ])('asks in the panel, for %s', async (_label, set, message) => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: set }));
    const before = hostSeen.set;
    await user.click(the('Remove all'));
    const group = question(message);
    expect(group).toBeInTheDocument();
    expect(group).toHaveTextContent(message);
    expect(within(group).getByRole('button', { name: 'Remove all entries' })).toBeEnabled();
    expect(within(group).getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(hostSeen.set).toBe(before);
  });

  it('Cancel closes the question and removes nothing', async () => {
    const user = userEvent.setup();
    const onRemoveAll = vi.fn();
    render(barePanel({ themeSet: THREE(), onRemoveAll }));
    await user.click(the('Remove all'));
    expect(question()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(question()).toBeNull();
    expect(onRemoveAll).not.toHaveBeenCalled();
    expect(removeAll()).toBeInTheDocument();
  });

  it('calls onRemoveAll once, on the confirming button only', async () => {
    const user = userEvent.setup();
    const onRemoveAll = vi.fn();
    render(barePanel({ themeSet: THREE(), onRemoveAll }));
    await user.click(the('Remove all'));
    expect(onRemoveAll).not.toHaveBeenCalled();
    await user.click(the('Remove all entries'));
    expect(onRemoveAll).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });

  const press = (name, text) => async (user) => {
    const row = screen.getByText(text).closest('.theme-entry');
    await user.click(within(row).getByRole('button', { name }));
  };

  it.each([
    [
      'an entry is added',
      async (user) => {
        fireEvent.change(screen.getByRole('textbox', { name: 'Add entries' }), { target: { value: 'Zorble' } });
        await user.click(screen.getByRole('button', { name: 'Add' }));
      },
    ],
    ['an entry is removed', press('Remove', 'Fenza')],
    ['an entry is set aside', press('Set aside', 'Fenza')],
    ['an entry is brought back', press('Bring back', 'Blorp')],
    ['an entry is marked', press('Revealer', 'Fenza')],
    ['the document is replaced by one with the same entries', async () => act(() => hostSeen.replaceDocument(THREE()))],
  ])('closes the question when %s', async (_label, change) => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: THREE() }));
    await user.click(the('Remove all'));
    expect(question()).toBeInTheDocument();
    await change(user);
    expect(question()).toBeNull();
    expect(confirmBtn()).toBeNull();
  });

  it('removes every entry, keeps the title, and says how many with Put them back', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: THREE() }));
    await confirmRemoval(user);
    expect(textsShown('.theme-set')).toEqual([]);
    expect(textsShown('.theme-aside')).toEqual([]);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Mine');
    expect(hostSeen.set).toStrictEqual({ title: 'Mine', entries: [] });
    expect(screen.getByText('Removed 3 entries')).toBeInTheDocument();
    expect(putBack()).toBeEnabled();
    expect(removeAll()).toBeNull();
  });

  it('leaves no set when there is no title, and says Removed 1 entry', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: setOf('Fenza') }));
    await confirmRemoval(user);
    expect(hostSeen.set).toBeNull();
    expect(screen.getByText('Removed 1 entry')).toBeInTheDocument();
    expect(putBack()).toBeInTheDocument();
  });

  it('Put them back brings the entries back in their order with their marks, and the line goes', async () => {
    const user = userEvent.setup();
    render(hostPanel({ initialSet: THREE() }));
    await confirmRemoval(user);
    await user.click(the('Put them back'));
    expect(hostSeen.set).toStrictEqual(THREE());
    expect(textsShown('.theme-set')).toEqual(['Fenza', 'Quib']);
    expect(textsShown('.theme-aside')).toEqual(['Blorp']);
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
  });

  it.each([
    [84, 'Removed 84 entries'],
    [1, 'Removed 1 entry'],
  ])('shows the line for removedCount %i, and Put them back calls onPutBack', async (removedCount, line) => {
    const user = userEvent.setup();
    const onPutBack = vi.fn();
    render(barePanel({ removedCount, onPutBack }));
    expect(screen.getByText(line)).toBeInTheDocument();
    await user.click(the('Put them back'));
    expect(onPutBack).toHaveBeenCalledTimes(1);
  });

  it('shows no line and no Put them back once removedCount is null', () => {
    const { rerender } = render(barePanel({ removedCount: 2 }));
    expect(putBack()).toBeInTheDocument();
    rerender(barePanel({ removedCount: null }));
    expect(putBack()).toBeNull();
    expect(removedLine()).toBeNull();
  });

  it('is greyed out while editing is paused, as Remove is', () => {
    const set = THREE();
    const view = render(barePanel({ themeSet: set }));
    expect(removeAll()).toBeEnabled();
    view.rerender(barePanel({ themeSet: set, editingPaused: true }));
    expect(screen.getAllByRole('button', { name: 'Remove' })[0]).toBeDisabled();
    expect(removeAll()).toBeDisabled();
  });

  it('greys Put them back out while editing is paused', () => {
    const view = render(barePanel({ removedCount: 3 }));
    expect(putBack()).toBeEnabled();
    view.rerender(barePanel({ removedCount: 3, editingPaused: true }));
    expect(putBack()).toBeDisabled();
  });

  it('does not let an open question remove entries once editing is paused', async () => {
    const user = userEvent.setup();
    const set = THREE();
    const view = render(barePanel({ themeSet: set }));
    await user.click(the('Remove all'));
    expect(confirmBtn()).toBeEnabled();
    view.rerender(barePanel({ themeSet: set, editingPaused: true }));
    // Closed or greyed out: either way nothing can be removed.
    const confirm = confirmBtn();
    if (confirm) expect(confirm).toBeDisabled();
  });

  it('is greyed out while Apply All runs, as Remove is', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    let applied = 0;
    server.use(
      http.post('/api/theme/apply-placement', async () => {
        applied += 1;
        if (applied === 1) await gate.promise; // the first apply reply is held
        return HttpResponse.json({ grid: emptyGrid15x15 });
      })
    );
    render(hostPanel({ initialSet: setOf('Tina Fey'), onApplyPlacement: vi.fn().mockReturnValue(APPLIED) }));
    const applyAll = await screen.findByRole('button', { name: /apply all best placements/i }, LIST_WAIT);
    expect(removeAll()).toBeEnabled();
    await user.click(applyAll);
    await waitFor(() => expect(applied).toBe(1), LIST_WAIT);
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(removeAll()).toBeDisabled();
    gate.resolve();
    await waitFor(() => expect(removeAll()).toBeEnabled(), LIST_WAIT);
  });
});
