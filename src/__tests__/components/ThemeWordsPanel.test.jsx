/**
 * Tests for ThemeWordsPanel - theme word management
 * Tests file upload, placement suggestions, conflict detection, apply placements
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { useState } from 'react';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import ThemeWordsPanel, { SUGGESTION_REFETCH_DEBOUNCE_MS, shortEntriesText } from '../../components/ThemeWordsPanel';
import { api } from '../../api/client';
import { createEmptyGrid, emptyGrid15x15 } from '../fixtures/gridFixtures';
import { http, HttpResponse } from 'msw';
import { mockApiEndpoint, server } from '../fixtures/apiMocks';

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

// What App is to the panel: it owns the theme words and hands the panel the set and the function
// that changes it (Decision 32, milestone-1 spec, section 6). Declared once at module scope, so a
// `rerender` keeps its state: a host defined inside a helper would be a new type on every call
// and React would remount it, resetting the words. `onThemeLoad` does not return `false`, which
// the panel reads as App refusing the list.
function ThemeSetHost(props) {
  const [themeWords, setThemeWords] = useState([]);
  const onThemeLoad = (words) => {
    setThemeWords(words);
  };
  return <ThemeWordsPanel {...props} themeWords={themeWords} onThemeLoad={onThemeLoad} />;
}

const BOUNDARY_CONFLICT =
  'Boundary black square at (7, 4) requires a symmetric black square at (7, 10), ' +
  'which is occupied by this word — placement would break grid symmetry';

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

  it('renders file upload button', () => {
    render(<ThemeSetHost {...defaultProps} />);
    expect(screen.getByRole('button', { name: /choose file/i })).toBeInTheDocument();
  });

  it('validates uploaded theme words', async () => {
    const user = userEvent.setup();

    // Mock the upload endpoint to return valid words with required validation field
    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY', 'CELEBRATION'],
      count: 2,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
      },
    });

    // Mock suggest-placements to return empty (auto-called after upload)
    mockApiEndpoint('post', '/theme/suggest-placements', {
      suggestions: [],
    });

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY\nCELEBRATION'], 'theme.txt', { type: 'text/plain' });
    const input = document.querySelector('input[type="file"]');

    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByText('BIRTHDAY')).toBeInTheDocument();
      expect(screen.getByText('CELEBRATION')).toBeInTheDocument();
    });
  });

  it('shows placement suggestions after upload', async () => {
    const user = userEvent.setup();

    // Mock upload endpoint
    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
      },
    });

    // Mock suggest-placements to return suggestions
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

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' });
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, file);

    await waitFor(() => {
      // Placement Suggestions section appears
      expect(screen.getByText('Placement Suggestions')).toBeInTheDocument();
    });
  });

  it('labels a placement with 1-based row and column, matching the grid (#94)', async () => {
    const user = userEvent.setup();

    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [] },
    });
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

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' });
    await user.upload(document.querySelector('input[type="file"]'), file);

    await waitFor(() => {
      expect(screen.getByText('Row 7, Col 8 (across)')).toBeInTheDocument();
    });
  });

  it('shows apply button for each placement suggestion', async () => {
    const user = userEvent.setup();

    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: {
        valid: true,
        errors: [],
        warnings: [],
      },
    });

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

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' });
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, file);

    await waitFor(() => {
      // There may be multiple apply buttons (one per suggestion)
      const applyButtons = screen.getAllByRole('button', { name: /apply this placement/i });
      expect(applyButtons.length).toBeGreaterThan(0);
    });
  });

  it('RED-1: synthesised code must not reach the user on an empty-body 500', async () => {
    const user = userEvent.setup();

    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [] },
    });

    // Empty body -> ApiError.message is '' -> must fall through to the
    // component's own fallback text, never the synthesised 'HTTP_500' code.
    mockApiEndpoint('post', '/theme/suggest-placements', {}, 500);

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' });
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, file);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed to analyze placements');
    });
  });

  it('RED-2: apply-placement conflict text must reach the user', async () => {
    const user = userEvent.setup();

    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [] },
    });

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

    render(<ThemeSetHost {...defaultProps} />);

    const file = new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' });
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, file);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /apply this placement/i })).toBeInTheDocument();
    });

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

  it('does not gate on extension: a .dict file is read and uploaded', async () => {
    const user = userEvent.setup();
    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [] },
    });
    mockApiEndpoint('post', '/theme/suggest-placements', { suggestions: [] });
    render(<ThemeSetHost {...defaultProps} />);
    const input = document.querySelector('input[type="file"]');
    expect(input.hasAttribute('accept')).toBe(false);
    await user.upload(input, new File(['BIRTHDAY'], 'theme.dict'), { applyAccept: false });
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/\.txt/));
    await waitFor(() => expect(screen.getByText('BIRTHDAY')).toBeInTheDocument());
  });

  it('regression pin: a warning in the upload reply is toasted verbatim', async () => {
    const user = userEvent.setup();
    const warning = 'ICE CREAM: skipped (contains a space; write ICECREAM)';
    mockApiEndpoint('post', '/theme/upload', {
      words: ['JAZZ'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [warning] },
    });
    mockApiEndpoint('post', '/theme/suggest-placements', { suggestions: [] });
    render(<ThemeSetHost {...defaultProps} />);
    await user.upload(document.querySelector('input[type="file"]'), new File(['JAZZ'], 'theme.txt'));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toBe(warning);
  });
});

describe('ThemeWordsPanel while editingPaused (Task 4.4, D1)', () => {
  const showSuggestions = async (extraProps) => {
    const user = userEvent.setup();
    mockApiEndpoint('post', '/theme/upload', {
      words: ['BIRTHDAY'],
      count: 1,
      validation: { valid: true, errors: [], warnings: [] },
    });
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
        onApplyPlacement={vi.fn()}
        onClose={vi.fn()}
        {...extraProps}
      />
    );
    const input = document.querySelector('input[type="file"]');
    await user.upload(input, new File(['BIRTHDAY'], 'theme.txt', { type: 'text/plain' }));
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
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
    vi.spyOn(api, 'themeUpload').mockResolvedValue({
      words: WORDS,
      count: WORDS.length,
      validation: { valid: true, errors: [], warnings: [] },
    });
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

  // Upload with real timers (FileReader), then switch to fake timers for the debounce.
  // fireEvent + waitFor (not user.upload): the FileReader callback then lands inside
  // waitFor's act handling, so the new tests add no `not wrapped in act` warnings.
  const uploadFile = (words) => {
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });
  };

  const showList = async (ui, words = WORDS) => {
    const utils = render(ui);
    uploadFile(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0));
    vi.useFakeTimers();
    return utils;
  };

  const panel = (grid, extra = {}) => (
    <ThemeSetHost
      grid={grid}
      gridSize={15}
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

  it('upload auto-analyze records its signature: no further call without a grid change', async () => {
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
    expect(args.themeWords).toEqual(WORDS);
    expect(args.existingGrid[0][0]).toBe('X');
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
    expect(suggestSpy.mock.calls[1][0].existingGrid[0][0]).toBe('Y');
  });

  it('a black square added refetches once', async () => {
    const { rerender } = await showList(panel(base));
    rerender(panel(gridWith((g) => { g[3][3].isBlack = true; })));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(suggestSpy.mock.calls[1][0].existingGrid[3][3]).toBe('#');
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
    const { rerender } = render(panel(base));
    vi.useFakeTimers();
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).not.toHaveBeenCalled();
  });

  it('a grid change after a failed analyze fetches nothing', async () => {
    suggestSpy.mockRejectedValueOnce(new Error('boom'));
    const { rerender } = render(panel(base));
    uploadFile(WORDS);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('boom'));
    vi.useFakeTimers();
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS * 3);
    expect(suggestSpy).toHaveBeenCalledTimes(1);
  });

  it('the refetch is silent: no "Found placement suggestions" toast for it', async () => {
    const { rerender } = await showList(panel(base));
    expect(toast.success).toHaveBeenCalledWith('Found placement suggestions for 1 words!');
    toast.success.mockClear();
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(suggestSpy).toHaveBeenCalledTimes(2);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a failed refetch toasts the error, keeps the old list, and leaves it superseded', async () => {
    const { rerender } = await showList(panel(base));
    suggestSpy.mockRejectedValueOnce(new Error('refetch down'));
    rerender(panel(letterChanged('X')));
    await advance(SUGGESTION_REFETCH_DEBOUNCE_MS);
    expect(toast.error).toHaveBeenCalledWith('refetch down');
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
    api.themeUpload.mockResolvedValue({
      words,
      count: 3,
      validation: { valid: true, errors: [], warnings: [] },
    });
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
        onApplyPlacement: (next) => {
          onApply(next);
          setG(next);
          return APPLIED;
        },
      });
    };
    await showList(<Host />, words);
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
  const UPLOAD_OK = (words) => ({
    words,
    count: words.length,
    validation: { valid: true, errors: [], warnings: [] },
  });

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

  // `blacks`: the black squares App reports writing for each reply.
  const Host = ({ initial, blacks = 0 }) => {
    const [g, setG] = useState(initial);
    const onApply = (next) => {
      setG(next);
      return { applied: true, addedBlackSquares: blacks };
    };
    return <ThemeSetHost grid={g} gridSize={15} onApplyPlacement={onApply} onClose={vi.fn()} />;
  };

  const showList = async (words, overrides, { initial = createEmptyGrid(15), blacks } = {}) => {
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({
      suggestions: listFor(words, overrides),
    });
    const utils = render(<Host initial={initial} blacks={blacks} />);
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0));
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
    expect(await summaries(toast.success)).toEqual([
      'Applied 1 theme words successfully! Skipped: ' +
        'ALPHA (skipped due to conflicts: ALPHA at (0,0) overlaps R); ' +
        'BETA (boom); GAMMA (Could not reach the server)',
    ]);
    expect(requested).toEqual(['ALPHA', 'BETA', 'GAMMA', 'DELTA']);
  });

  it('two conflict details read as the first plus (+1 more)', async () => {
    answerApply({
      ALPHA: { status: 400, body: { error: 'Placement conflicts detected', conflicts: ['a', 'b'] } },
    });
    await showList(['ALPHA', 'BETA']);
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual([
      'Applied 1 theme words successfully! Skipped: ALPHA (skipped due to conflicts: a (+1 more))',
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
    expect(await summaries(toast.error)).toEqual([
      'Could not apply any theme words Skipped: ' +
        'ALPHA (skipped due to conflicts: ALPHA at (0,0) overlaps R); ' +
        'BETA (boom); GAMMA (Could not reach the server); DELTA (Failed to apply placement)',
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
    expect(await summaries(toast.success)).toEqual([
      'Applied 1 theme words successfully! Skipped: ' +
        'ONE (no valid placement); TWO (skipped due to conflicts: WARNING: crosses R)',
    ]);
    expect(requested).toEqual(['THREE']);
  });

  it('one placement applied earlier by Apply This Placement is not counted by the Apply All that follows', async () => {
    const words = ['ALPHA', 'BETA'];
    const suggestSpy = vi.spyOn(api, 'themeSuggestPlacements');
    suggestSpy.mockResolvedValueOnce({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: gridWith(1) })
      .mockResolvedValueOnce({ grid: gridWith(2) });
    render(<Host initial={createEmptyGrid(15)} />);
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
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
    expect(summariesNow(toast.success)).toEqual(['Applied 1 theme words successfully!']);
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
      'Applied 1 theme words successfully! Skipped: BETA (already on grid)',
    ]);
    expect(requested).toEqual(['ALPHA']);
  });

  it('the same letters typed but not locked are applied, since the apply is what locks them', async () => {
    answerApply({});
    await showList(['BETA', 'ALPHA'], undefined, { initial: withWord('BETA', { locked: false }) });
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual(['Applied 2 theme words successfully!']);
    expect(requested).toEqual(['BETA', 'ALPHA']);
  });

  it('only every word already on the grid: the summary lists each, and nothing is sent', async () => {
    answerApply({});
    await showList(['BETA'], undefined, { initial: withWord('BETA', { locked: true }) });
    await clickApplyAll();
    expect(await summaries(toast.error)).toEqual([
      'Could not apply any theme words Skipped: BETA (already on grid)',
    ]);
    expect(requested).toEqual([]);
  });

  // spec 0.2.24 §3.8 (#104): the summary totals the black squares App reports writing.
  it('the summary carries the total of black squares added across the words', async () => {
    answerApply({});
    await showList(['ALPHA', 'BETA'], undefined, { blacks: 2 });
    await clickApplyAll();
    expect(await summaries(toast.success)).toEqual([
      'Applied 2 theme words successfully (added 4 black squares)!',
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
    expect(await summaries(toast.success)).toEqual([
      'Applied 2 theme words successfully! Left 2 entries shorter than 3 letters at (8, 4), (1, 14)-(1, 15): black them out before filling.',
    ]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].black_squares).toEqual([[1, 5], [2, 5]]);
    expect(bodies[0].grid).toEqual(gridWith(2));
  });

  it('a failed last word: the check runs on the grid the user has now (Greptile, PR #137)', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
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
    const ui = (g) => <ThemeSetHost grid={g} gridSize={15} onApplyPlacement={onApply} onClose={vi.fn()} />;
    const { rerender } = render(ui(createEmptyGrid(15)));
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBeGreaterThan(0));
    await clickApplyAll();
    await waitFor(() => expect(failBeta).toBeDefined());
    // while BETA's request is out, the user blacks out the square ALPHA's warning would name
    const edited = gridWith(1);
    edited[4][3] = { ...edited[4][3], isBlack: true };
    rerender(ui(edited));
    await act(async () => failBeta(new Error('network down')));
    await summaries(toast.success);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0][0].grid[4][3].isBlack).toBe(true);
    expect(check.mock.calls[0][0].blackSquares).toEqual([[3, 3]]);
  });

  it('no word applied: no short-entries check', async () => {
    answerApply({ ALPHA: 'network' });
    const bodies = shortEntriesRoute([[[7, 3]]]);
    await showList(['ALPHA']);
    await clickApplyAll();
    await summaries(toast.error);
    expect(bodies).toHaveLength(0);
  });

  // spec 0.2.24 §3.8 (#106): hovering a suggestion previews nothing, so the help text says so by
  // not promising it.
  it('the suggestions help text names the Apply button and promises no hover preview', async () => {
    await showList(['ALPHA']);
    expect(
      screen.getByText('Click "Apply This Placement" to place a word and lock it.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/hover/i)).toBeNull();
  });
});

/**
 * Task 6.16 (novice-readiness spec 0.2.8 §3.8, PD-6-G12; review F1, F4, Greptile #77):
 * what the panel hands App, when it stops sending, and the request/signature snapshot.
 */
describe('ThemeWordsPanel applies against the grid it sent (Task 6.16)', () => {
  const UPLOAD_OK = (words) => ({
    words,
    count: words.length,
    validation: { valid: true, errors: [], warnings: [] },
  });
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
  const upload = (words) =>
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });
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

  it('single Apply hands App the grid it sent and the docId the request was sent under', async () => {
    const words = ['ALPHA'];
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: gridWith(1) });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    const sent = createEmptyGrid(15);
    render(
      <ThemeSetHost grid={sent} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(1));
    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply.mock.calls[0][2].sentGrid).toBe(sent);
    expect(onApply.mock.calls[0][2].docId).toBe('doc-1');
  });

  it('Apply All: each word is sent the previous reply, and that reply is its sentGrid', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const r1 = gridWith(1);
    const r2 = gridWith(2);
    vi.spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: r1 })
      .mockResolvedValueOnce({ grid: r2 });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    const sent = createEmptyGrid(15);
    render(
      <ThemeSetHost grid={sent} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(2));
    expect(onApply.mock.calls[0][0]).toBe(r1);
    expect(onApply.mock.calls[0][2].sentGrid).toBe(sent);
    expect(onApply.mock.calls[1][0]).toBe(r2);
    expect(onApply.mock.calls[1][2].sentGrid).toBe(r1);
    expect(onApply.mock.calls[1][2].docId).toBe('doc-1');
  });

  // spec 0.2.24 §3.8 (#104): App counts what it wrote, so the panel passes the server's list on.
  it('both apply paths hand App the reply\'s added_black_squares; a reply without it hands []', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement')
      .mockResolvedValueOnce({ grid: gridWith(1), added_black_squares: [[0, 4], [10, 6]] })
      .mockResolvedValueOnce({ grid: gridWith(1), added_black_squares: [[2, 5]] })
      .mockResolvedValueOnce({ grid: gridWith(2) });
    const onApply = vi.fn().mockReturnValue(APPLIED);
    render(
      <ThemeSetHost grid={createEmptyGrid(15)} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
    );
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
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
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const first = deferred();
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue({ grid: gridWith(2) });
    const { unmount } = render(
      <ThemeSetHost
        grid={createEmptyGrid(15)}
        gridSize={15}
        docId="doc-1"
        onApplyPlacement={vi.fn().mockReturnValue(APPLIED)}
        onClose={vi.fn()}
      />
    );
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(3));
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
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const first = deferred();
    const applySpy = vi
      .spyOn(api, 'themeApplyPlacement')
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue({ grid: gridWith(2) });
    const props = { gridSize: 15, docId: 'doc-1', onApplyPlacement: vi.fn().mockReturnValue(APPLIED), onClose: vi.fn() };
    const { rerender } = render(<ThemeSetHost grid={createEmptyGrid(15)} {...props} />);
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    expect(applySpy).toHaveBeenCalledTimes(1);

    const live = createEmptyGrid(15); // BETA typed and locked at its suggestion, (2, 0) across
    [...'BETA'].forEach((letter, c) => {
      live[2][c] = { ...live[2][c], letter, isThemeLocked: true };
    });
    rerender(<ThemeSetHost grid={live} {...props} />);
    await act(async () => {
      first.resolve({ grid: gridWith(1) });
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Applied 1 theme words successfully! Skipped: BETA (already on grid)',
        { id: 'apply-all' }
      )
    );
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  it('Apply All skips a word the chained reply holds locked in place even if the live grid does not', async () => {
    const words = ['ALPHA', 'BETA'];
    vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    const reply = gridWith(1); // ALPHA's reply also holds BETA locked at (2, 0) across
    [...'BETA'].forEach((letter, c) => {
      reply[2][c] = { ...reply[2][c], letter, isThemeLocked: true };
    });
    const applySpy = vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: reply });
    render(
      <ThemeSetHost grid={createEmptyGrid(15)} gridSize={15} docId="doc-1" onApplyPlacement={vi.fn().mockReturnValue(APPLIED)} onClose={vi.fn()} />
    );
    upload(words);
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(2));
    await act(async () => {
      screen.getByRole('button', { name: /apply all best placements/i }).click();
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Applied 1 theme words successfully! Skipped: BETA (already on grid)',
        { id: 'apply-all' }
      )
    );
    expect(applySpy).toHaveBeenCalledTimes(1);
  });

  it('a grid edit while themeUpload is pending: the list lands superseded and one refetch runs', async () => {
    const words = ['ALPHA'];
    const up = deferred();
    vi.spyOn(api, 'themeUpload').mockReturnValue(up.promise);
    const firstReply = deferred();
    const suggest = vi
      .spyOn(api, 'themeSuggestPlacements')
      .mockImplementationOnce(() => firstReply.promise)
      .mockResolvedValue({ suggestions: listFor(words) });
    const applySpy = vi.spyOn(api, 'themeApplyPlacement').mockResolvedValue({ grid: gridWith(1) });
    const gridA = createEmptyGrid(15);
    const gridB = createEmptyGrid(15);
    gridB[7][7].letter = 'Q';
    const props = { gridSize: 15, docId: 'doc-1', onApplyPlacement: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<ThemeSetHost grid={gridA} {...props} />);
    upload(words);
    await flush();
    rerender(<ThemeSetHost grid={gridB} {...props} />); // edited while themeUpload is pending
    await act(async () => {
      up.resolve(UPLOAD_OK(words));
    });
    // The reply lands after the host has committed the words the upload loaded.
    await act(async () => {
      firstReply.resolve({ suggestions: listFor(words) });
    });
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(1));
    expect(suggest).toHaveBeenCalledTimes(1);

    await act(async () => {
      screen.getByRole('button', { name: /apply this placement/i }).click();
    });
    await flush();
    expect(toast).toHaveBeenCalledWith('Suggestions updated for the changed grid.');
    expect(applySpy).not.toHaveBeenCalled();

    await act(async () => {
      await sleep(SUGGESTION_REFETCH_DEBOUNCE_MS + 150);
    });
    expect(suggest).toHaveBeenCalledTimes(2);
    expect(suggest.mock.calls[1][0].existingGrid[7][7]).toBe('Q');
  });

  // novice-readiness spec 0.2.8 §3.8 (PD-6-G12): onApplyPlacement returns false when
  // App dropped the reply; the panel honours it and never re-derives App's gates.
  describe('when onApplyPlacement returns false (reply dropped by App)', () => {
    const setup = async (words, onApply) => {
      vi.spyOn(api, 'themeUpload').mockResolvedValue(UPLOAD_OK(words));
      vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
      const applySpy = vi
        .spyOn(api, 'themeApplyPlacement')
        .mockImplementation(async () => ({ grid: gridWith(1) }));
      const panel = (g) => (
        <ThemeSetHost grid={g} gridSize={15} docId="doc-1" onApplyPlacement={onApply} onClose={vi.fn()} />
      );
      const { rerender } = render(panel(createEmptyGrid(15)));
      showGrid = (g) => rerender(panel(g)); // App's write of the grid it kept
      upload(words);
      await waitFor(() =>
        expect(document.querySelectorAll('.apply-btn').length).toBe(words.length)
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
      const summary = (fn) => fn.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all');
      // only the "Applying..." loading toast carries the id; no success/error summary
      expect(summary(toast.success)).toEqual([]);
      expect(summary(toast.error)).toEqual([]);
      expect(toast.dismiss).toHaveBeenCalledWith('apply-all'); // the loading toast does not linger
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
      const summary = (fn) => fn.mock.calls.filter((c) => c[1] && c[1].id === 'apply-all');
      expect(summary(toast.success)).toEqual([]);
      expect(summary(toast.error)).toEqual([]);
    });

    it('Apply All: a first-word drop sends nothing further and counts nothing', async () => {
      const onApply = vi.fn().mockReturnValue(false);
      const applySpy = await setup(['ALPHA', 'BETA'], onApply);
      await applyAll();
      await flush();
      await flush();
      expect(applySpy).toHaveBeenCalledTimes(1);
      expect(toast.success).not.toHaveBeenCalledWith(
        expect.stringContaining('Applied'),
        expect.anything()
      );
      expect(toast.error).not.toHaveBeenCalledWith(
        expect.stringContaining('Could not apply'),
        expect.anything()
      );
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
  const upload = () =>
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File([words.join('\n')], 'theme.txt', { type: 'text/plain' })] },
    });

  const EMPTY = createEmptyGrid(15);
  // `events` records the order of batch signals, host replies and API requests.
  const setup = async (onApply) => {
    const events = [];
    vi.spyOn(api, 'themeUpload').mockResolvedValue({
      words,
      count: words.length,
      validation: { valid: true, errors: [], warnings: [] },
    });
    vi.spyOn(api, 'themeSuggestPlacements').mockResolvedValue({ suggestions: listFor(words) });
    vi.spyOn(api, 'themeApplyPlacement').mockImplementation(async () => {
      events.push('request');
      return { grid: createEmptyGrid(15) };
    });
    const onBatchBegin = vi.fn(() => events.push('begin'));
    const onBatchEnd = vi.fn(() => events.push('end'));
    const ui = (docId, grid = EMPTY) => (
      <ThemeSetHost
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
    upload();
    await waitFor(() => expect(document.querySelectorAll('.apply-btn').length).toBe(3));
    return {
      events,
      onBatchBegin,
      onBatchEnd,
      unmount,
      switchDoc: (id) => rerender(ui(id)),
      editGrid: (g) => rerender(ui('doc-1', g)),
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
    const applyAll = (c) => c[1] && c[1].id === 'apply-all';
    expect(toast.success.mock.calls.filter(applyAll)).toHaveLength(0);
    expect(toast.error.mock.calls.filter(applyAll)).toHaveLength(0);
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

  it('the batch closes before the short-entries check, once', async () => {
    const { events, onBatchEnd } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    expect(onBatchEnd).toHaveBeenCalledTimes(1);
    expect(events.slice(-2)).toEqual(['end', 'check']);
    expect(summary()).toHaveLength(0);
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(summary()).toHaveLength(1));
    expect(summary()[0][0]).toContain('Left 1 entry shorter than 3 letters at (8, 4)');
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
  });

  it('a document switch during the check drops the warning from the summary', async () => {
    const { events, switchDoc } = await setup(() => APPLIED);
    const { check, answer } = pendingCheck(events);
    await click(/apply all best placements/i);
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    switchDoc('doc-2');
    await answer({ short_entries: [[[7, 3]]] });
    await waitFor(() => expect(summary()).toHaveLength(1));
    expect(summary()[0][0]).toBe('Applied 3 theme words successfully!');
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
    await waitFor(() => expect(summary()).toHaveLength(1));
    expect(summary()[0][0]).toBe('Applied 3 theme words successfully!');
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
