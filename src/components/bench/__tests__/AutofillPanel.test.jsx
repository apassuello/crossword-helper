/**
 * Tests for AutofillPanel (Task 11B) — the ported Constructor's Bench autofill panel.
 *
 * Presentational-ish: owns only local UI state for the options form + the
 * wordlist fetch on mount. All lifecycle (start/cancel/reset/progress) comes
 * from `machine`, shaped exactly like `useAutofillMachine()`'s return value
 * (Task 11A) — see `src/hooks/useAutofillMachine.js`. This component does not
 * know about SSE/EventSource/the API client directly except for
 * `api.getWordlists()`.
 *
 * Grid fixtures reuse `gridFromRows` from the hooks test suite (same helper
 * `useGridGeometry.test.jsx` / `useNumbering.test.jsx` / `useAutofillMachine.test.jsx`
 * already share) so slot/empty-count semantics match production exactly.
 */

import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AutofillPanel, getThemeEntries } from '../AutofillPanel';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

vi.mock('../../../api/client', () => ({
  api: {
    getWordlists: vi.fn(),
  },
}));

/**
 * Flush the mount-time `api.getWordlists()` microtask inside `act()` so its
 * resolution (however uninteresting to a given test) never lands outside
 * React's batching — avoids the "not wrapped in act" warning without every
 * test needing to care about the wordlist fetch.
 */
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

const ALL_BLACK_4 = ['####', '####', '####', '####'];
const OPEN_4 = ['....', '....', '....', '....'];

function themedGrid() {
  const grid = gridFromRows(OPEN_4);
  // Theme-locked "ABCD" across row 0 (the whole slot, spec 0.2.7 section 2.3 Theme entries);
  // the rest stays empty/unlocked.
  'ABCD'.split('').forEach((letter, c) => {
    grid[0][c] = { ...grid[0][c], letter, isThemeLocked: true };
  });
  return grid;
}

/** Lock the listed [row, col] cells of `grid` as theme-locked (letters already in the rows). */
function lockCells(grid, cells) {
  cells.forEach(([r, c]) => {
    grid[r][c] = { ...grid[r][c], isThemeLocked: true };
  });
  return grid;
}

function baseMachine(overrides = {}) {
  return {
    state: 'idle',
    taskId: null,
    progress: 0,
    message: '',
    errorCard: null,
    start: vi.fn(),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    reset: vi.fn(),
    keepFill: vi.fn(),
    offer: null,
    cancelPending: false,
    pausePending: false,
    pausable: true,
    gridChangedSincePause: false,
    ...overrides,
  };
}

const WORDLISTS_RESPONSE = {
  wordlists: [
    { key: 'comprehensive', name: 'Comprehensive', category: 'core', word_count: 44000 },
    { key: 'custom/my_theme', name: 'My Theme List', category: 'custom', word_count: 120 },
  ],
};

beforeEach(() => {
  api.getWordlists.mockReset();
  api.getWordlists.mockResolvedValue(WORDLISTS_RESPONSE);
});

describe('AutofillPanel (mounted, controlled)', () => {
  it('renders idle state with the options panel, Start disabled when 0 empty slots', async () => {
    const machine = baseMachine();
    const { getByRole, getByText } = render(<AutofillPanel machine={machine} grid={gridFromRows(ALL_BLACK_4)} />);
    await flush();

    expect(getByText('Algorithm')).toBeInTheDocument();
    expect(getByText('Timeout')).toBeInTheDocument();
    expect(getByText(/Min Score/)).toBeInTheDocument();
    expect(getByText('Adaptive mode')).toBeInTheDocument();
    expect(getByText('Partial fill')).toBeInTheDocument();
    expect(getByText('Cleanup invalid words')).toBeInTheDocument();
    expect(getByText('Word Lists')).toBeInTheDocument();

    const startBtn = getByRole('button', { name: /start autofill/i });
    expect(startBtn).toBeDisabled();
  });

  it('Start click passes the docId prop to machine.start as the second argument', async () => {
    const machine = baseMachine();
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="doc-9" />);
    await flush();

    fireEvent.click(getByRole('button', { name: /start autofill/i }));

    expect(machine.start).toHaveBeenCalledTimes(1);
    expect(machine.start).toHaveBeenCalledWith(
      expect.objectContaining({ themeEntries: { '(0,0,across)': 'ABCD' } }),
      'doc-9'
    );
  });

  it('Start click calls machine.start with options + themeEntries merged in', async () => {
    const machine = baseMachine();
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    fireEvent.click(getByRole('button', { name: /start autofill/i }));

    expect(machine.start).toHaveBeenCalledTimes(1);
    const arg = machine.start.mock.calls[0][0];
    expect(arg).toMatchObject({
      algorithm: 'repair',
      timeout: 300,
      minScore: 30,
      wordlists: ['comprehensive'],
      adaptiveMode: false,
      maxAdaptations: 3,
      partialFill: false,
      cleanup: false,
      themeEntries: { '(0,0,across)': 'ABCD' },
    });
  });

  // Guards the "Theme List designation is dropped before the request goes out"
  // defect, which the field-report ledger records as fixed with NO regression
  // test. The designation only earns its keep if it survives all the way into
  // machine.start — useAutofillMachine forwards it verbatim as `themeList`.
  it('designating a custom wordlist as priority theme passes themeList to machine.start', async () => {
    const machine = baseMachine();
    const { getByRole, getByLabelText, getByText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );
    await flush();

    // The priority-theme radio only appears once the custom list is selected.
    fireEvent.click(getByLabelText(/My Theme List/i));
    fireEvent.click(getByLabelText(/Priority theme list/i));

    expect(getByText(/Theme List Active:/i)).toBeInTheDocument();

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start).toHaveBeenCalledTimes(1);
    expect(machine.start.mock.calls[0][0]).toMatchObject({
      themeList: 'custom/my_theme',
    });
  });

  // Deselecting the wordlist must clear the designation too, or the request
  // carries a themeList pointing at a list it no longer sends.
  it('deselecting the designated wordlist clears themeList', async () => {
    const machine = baseMachine();
    const { getByRole, getByLabelText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );
    await flush();

    fireEvent.click(getByLabelText(/My Theme List/i));
    fireEvent.click(getByLabelText(/Priority theme list/i));
    fireEvent.click(getByLabelText(/My Theme List/i));

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start.mock.calls[0][0].themeList).toBeNull();
  });

  it('has no preferPersonalWords field in the rendered options or in the machine.start call', async () => {
    const machine = baseMachine();
    const { getByRole, queryByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(queryByText(/prefer personal/i)).toBeNull();

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    const arg = machine.start.mock.calls[0][0];
    expect(arg).not.toHaveProperty('preferPersonalWords');
  });

  it('algorithm select offers exactly repair/hybrid/beam/trie, trie labeled "Classic CSP"', async () => {
    const machine = baseMachine();
    const { container } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    const select = Array.from(container.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((o) => o.value === 'repair')
    );
    const options = Array.from(select.options);
    expect(options.map((o) => o.value)).toEqual(['repair', 'hybrid', 'beam', 'trie']);
    expect(options.find((o) => o.value === 'trie').textContent).toBe('Classic CSP');
    expect(options.find((o) => o.value === 'csp')).toBeUndefined();
  });

  it('timeout select offers exactly 60/120/300/600/1800 seconds (1/2/5/10/30 min)', async () => {
    const machine = baseMachine();
    const { container } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    const select = Array.from(container.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((o) => o.value === '300')
    );
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toEqual(['60', '120', '300', '600', '1800']);
  });

  it('running state renders the progress bar at machine.progress% with machine.message, and Cancel calls machine.cancel', async () => {
    const machine = baseMachine({ state: 'running', progress: 42, message: 'Filling grid…' });
    const { container, getByRole, getByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByText('Filling grid…')).toBeInTheDocument();
    const fill = container.querySelector('.xw-progress-fill');
    expect(fill).not.toBeNull();
    expect(fill.style.width).toBe('42%');

    fireEvent.click(getByRole('button', { name: /cancel/i }));
    expect(machine.cancel).toHaveBeenCalledTimes(1);
  });

  // novice-readiness spec 0.2.7 §3.1 (#54): the button is not rendered.
  it('renders no "Suggest Black Square" button in running state; Cancel remains', async () => {
    const machine = baseMachine({ state: 'running', progress: 10, message: 'Working…' });
    const { getByRole, queryByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(queryByRole('button', { name: /suggest black square/i })).toBeNull();
    expect(getByRole('button', { name: /cancel/i })).toBeInTheDocument();
  });

  it('renders no "Suggest Black Square" button in idle state with empty slots; Start Autofill remains', async () => {
    const machine = baseMachine();
    const { getByRole, queryByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(queryByRole('button', { name: /suggest black square/i })).toBeNull();
    expect(getByRole('button', { name: /start autofill/i })).toBeInTheDocument();
  });

  it('submitting state shows Cancel and the click calls machine.cancel (spec 0.2.7 section 2.4)', async () => {
    const machine = baseMachine({ state: 'submitting', progress: 0, message: 'Starting autofill…' });
    const { getByRole, getByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByText('Starting autofill…')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /cancel/i }));
    expect(machine.cancel).toHaveBeenCalledTimes(1);
  });

  it('running with cancelPending: Cancel is shown and disabled', async () => {
    const machine = baseMachine({ state: 'running', progress: 10, message: 'Working…', cancelPending: true });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByRole('button', { name: /cancel/i })).toBeDisabled();
  });

  it('submitting with cancelPending: Cancel is shown and disabled', async () => {
    const machine = baseMachine({ state: 'submitting', message: 'Starting autofill…', cancelPending: true });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByRole('button', { name: /cancel/i })).toBeDisabled();
  });

  it('running without cancelPending: Cancel is enabled', async () => {
    const machine = baseMachine({ state: 'running', progress: 10, message: 'Working…' });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByRole('button', { name: /cancel/i })).toBeEnabled();
  });

  it('failed state renders machine.errorCard.message and Reset calls machine.reset', async () => {
    const machine = baseMachine({ state: 'failed', errorCard: { message: 'No solution found' } });
    const { getByText, getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByText('No solution found')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /reset/i }));
    expect(machine.reset).toHaveBeenCalledTimes(1);
  });

  it('done state renders the final message and Reset calls machine.reset', async () => {
    const machine = baseMachine({ state: 'done', progress: 100, message: 'Successfully filled 16/16 slots!' });
    const { getByText, getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByText('Successfully filled 16/16 slots!')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /reset/i }));
    expect(machine.reset).toHaveBeenCalledTimes(1);
  });

  it('paused state (#52): the message, Resume with the form options, and Discard', async () => {
    const machine = baseMachine({ state: 'paused', message: 'Paused at 3/16 slots.' });
    const { getByText, getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    expect(getByText('Paused at 3/16 slots.')).toBeInTheDocument();
    expect(getByText(/continues from where the fill stopped/)).toBeInTheDocument();

    fireEvent.click(getByRole('button', { name: 'Resume' }));
    expect(machine.resume).toHaveBeenCalledTimes(1);
    const [options, docId] = machine.resume.mock.calls[0];
    expect(docId).toBe('d');
    expect(options).toMatchObject({ algorithm: 'repair', minScore: 30, wordlists: ['comprehensive'] });
    expect(options.themeEntries).toEqual(getThemeEntries(themedGrid()));

    fireEvent.click(getByRole('button', { name: 'Discard' }));
    expect(machine.reset).toHaveBeenCalledTimes(1);
  });

  it('paused after a grid edit (#52): Resume is disabled and the note says why', async () => {
    const machine = baseMachine({ state: 'paused', message: 'Paused.', gridChangedSincePause: true });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByRole('button', { name: 'Resume' })).toBeDisabled();
    expect(getByRole('note')).toHaveTextContent(/changed the grid since the pause/);
  });

  it('running (#52): Pause calls machine.pause and shows Pausing… while pending', async () => {
    const machine = baseMachine({ state: 'running', message: 'Filling', progress: 40 });
    const { getByRole, rerender } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    fireEvent.click(getByRole('button', { name: 'Pause' }));
    expect(machine.pause).toHaveBeenCalledTimes(1);

    rerender(<AutofillPanel machine={{ ...machine, pausePending: true }} grid={themedGrid()} />);
    expect(getByRole('button', { name: 'Pausing…' })).toBeDisabled();
  });

  it('Pause is disabled, with the reason as its title, for an adaptive run (#52)', async () => {
    const machine = baseMachine({ state: 'running', pausable: false });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();
    const pause = getByRole('button', { name: 'Pause' });
    expect(pause).toBeDisabled();
    expect(pause).toHaveAttribute('title', 'A run in adaptive mode cannot be paused');
  });

  it('Pause is disabled while submitting and while a cancel is pending (#52)', async () => {
    const { getByRole, rerender } = render(
      <AutofillPanel machine={baseMachine({ state: 'submitting' })} grid={themedGrid()} />
    );
    await flush();
    expect(getByRole('button', { name: 'Pause' })).toBeDisabled();

    rerender(<AutofillPanel machine={baseMachine({ state: 'running', cancelPending: true })} grid={themedGrid()} />);
    expect(getByRole('button', { name: 'Pause' })).toBeDisabled();
  });

  it('Cancel is disabled while a pause is pending (#52 review, finding 5)', async () => {
    const machine = baseMachine({ state: 'running', pausePending: true });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();
    expect(getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('paused (#52 review, finding 4): the hint says which options a resumed run uses', async () => {
    const machine = baseMachine({ state: 'paused', message: 'Paused.' });
    const { getByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();
    expect(
      getByText(
        'Resume continues from where the fill stopped. A run paused under Classic CSP carries on as Classic CSP, ' +
          'whatever Algorithm says; any other run restarts the selected algorithm from the paused grid.'
      )
    ).toBeInTheDocument();
  });

  it('renders wordlist checkboxes from api.getWordlists() (built-in + custom, labeled sections) and toggling updates the Start payload', async () => {
    const machine = baseMachine();
    const { findByText, getByText, getByRole, getByLabelText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );

    await findByText(/Comprehensive/);
    expect(getByText('Built-in')).toBeInTheDocument();
    expect(getByText('Custom')).toBeInTheDocument();
    expect(getByLabelText(/My Theme List/)).toBeInTheDocument();

    fireEvent.click(getByLabelText(/My Theme List/));
    fireEvent.click(getByRole('button', { name: /start autofill/i }));

    const arg = machine.start.mock.calls[0][0];
    expect(arg.wordlists).toEqual(['comprehensive', 'custom/my_theme']);
  });

  it('theme-list radio appears only once its custom wordlist is selected, and designating it forwards themeList through start()', async () => {
    const machine = baseMachine();
    const { findByText, getByText, getByLabelText, getByRole, queryByLabelText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );
    await findByText(/My Theme List/);

    // Not selected yet -> no theme-designation radio.
    expect(queryByLabelText('Priority theme list')).toBeNull();

    fireEvent.click(getByLabelText(/My Theme List/));
    expect(getByLabelText('Priority theme list')).toBeInTheDocument();

    fireEvent.click(getByLabelText('Priority theme list'));
    expect(getByText('Theme List Active: My Theme List')).toBeInTheDocument();

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    const arg = machine.start.mock.calls[0][0];
    expect(arg.themeList).toBe('custom/my_theme');
  });

  it('deselecting the wordlist designated as the theme list clears themeList too', async () => {
    const machine = baseMachine();
    const { findByText, getByLabelText, getByRole } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );
    await findByText(/My Theme List/);

    fireEvent.click(getByLabelText(/My Theme List/)); // select the custom wordlist
    fireEvent.click(getByLabelText('Priority theme list')); // designate it as theme
    fireEvent.click(getByLabelText(/My Theme List/)); // deselect it again

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    const arg = machine.start.mock.calls[0][0];
    expect(arg.themeList).toBeNull();
    expect(arg.wordlists).not.toContain('custom/my_theme');
  });

  it('failed state is orange-banded (--warn), a DIFFERENT surface from the red toast; done/cancelled use --good with no band', async () => {
    const failedMachine = baseMachine({ state: 'failed', errorCard: { message: 'No solution found' } });
    const { getByText: getFailedText, container: failedContainer } = render(
      <AutofillPanel machine={failedMachine} grid={themedGrid()} />
    );
    await flush();
    expect(getFailedText('No solution found')).toHaveStyle({ color: 'var(--warn)' });
    const failedPanel = failedContainer.querySelector('.xw-af-progress-panel');
    expect(failedPanel).toHaveClass('xw-af-failed');

    const doneMachine = baseMachine({ state: 'done', message: 'Successfully filled 16/16 slots!' });
    const { getByText: getDoneText, container: doneContainer } = render(
      <AutofillPanel machine={doneMachine} grid={themedGrid()} />
    );
    await flush();
    expect(getDoneText('Successfully filled 16/16 slots!')).toHaveStyle({ color: 'var(--good)' });
    const donePanel = doneContainer.querySelector('.xw-af-progress-panel');
    expect(donePanel).not.toHaveClass('xw-af-failed');
  });

  it('does not import ProgressIndicator (grep-level check)', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(path.join(here, '../AutofillPanel.jsx'), 'utf-8');
    const importLines = source.split('\n').filter((line) => /^\s*import\b/.test(line));
    expect(importLines.join('\n')).not.toMatch(/ProgressIndicator/);
  });
});

// allSlots (src/hooks/useGridGeometry.js) assumes a square grid, so each 1xN / Nx1 case from the
// brief is embedded in a black-padded square grid; the padding adds no slot.
describe('getThemeEntries (spec 0.2.7 section 2.3 Theme entries)', () => {
  it('1x5 row: a full theme-locked slot CAT then a black cell yields CAT, the lone white cell none', () => {
    const grid = lockCells(gridFromRows(['CAT#.', '#####', '#####', '#####', '#####']), [[0, 0], [0, 1], [0, 2]]);
    expect(getThemeEntries(grid)).toEqual({ '(0,0,across)': 'CAT' });
  });

  it('1x5 row: a partial theme-locked run (CAT then empty white cells) yields no entry', () => {
    const grid = lockCells(gridFromRows(['CAT..', '#####', '#####', '#####', '#####']), [[0, 0], [0, 1], [0, 2]]);
    expect(getThemeEntries(grid)).toEqual({});
  });

  it('1x3 row fully theme-locked but with an empty cell yields no entry', () => {
    const grid = lockCells(gridFromRows(['C.T', '###', '###']), [[0, 0], [0, 1], [0, 2]]);
    expect(getThemeEntries(grid)).toEqual({});
  });

  it('3x1 column fully theme-locked DOG yields a down entry', () => {
    const grid = lockCells(gridFromRows(['D##', 'O##', 'G##']), [[0, 0], [1, 0], [2, 0]]);
    expect(getThemeEntries(grid)).toEqual({ '(0,0,down)': 'DOG' });
  });
});

describe('AutofillPanel Start gating and hints (spec 0.2.7 section 2.3 I5, P18)', () => {
  const NO_LISTS = 'Select at least one word list';
  const NO_SLOTS = 'The grid is full. Empty the fill or an area to run autofill again.';

  it('Start with defaults sends minScore 30, and the slider shows 30', async () => {
    const machine = baseMachine();
    const { getByRole, getByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(getByText(/Min Score/).textContent).toBe('Min Score: 30');
    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start.mock.calls[0][0].minScore).toBe(30);
  });

  it('all word lists unticked: Start disabled, the word-list hint shown, the slot hint not', async () => {
    const machine = baseMachine();
    const { getByRole, getByText, queryByText, findByLabelText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} />
    );
    fireEvent.click(await findByLabelText(/Comprehensive/));

    expect(getByRole('button', { name: /start autofill/i })).toBeDisabled();
    expect(getByText(NO_LISTS)).toBeInTheDocument();
    expect(queryByText(NO_SLOTS)).toBeNull();
  });

  it('with a word list ticked the word-list hint is absent and Start is enabled', async () => {
    const machine = baseMachine();
    const { getByRole, queryByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(queryByText(NO_LISTS)).toBeNull();
    expect(getByRole('button', { name: /start autofill/i })).toBeEnabled();
  });

  it('no empty slot: Start disabled, the slot hint shown, the word-list hint not', async () => {
    const machine = baseMachine();
    const { getByRole, getByText, queryByText } = render(
      <AutofillPanel machine={machine} grid={gridFromRows(['ABCD', 'EFGH', 'IJKL', 'MNOP'])} />
    );
    await flush();

    expect(getByRole('button', { name: /start autofill/i })).toBeDisabled();
    expect(getByText(NO_SLOTS)).toBeInTheDocument();
    expect(queryByText(NO_LISTS)).toBeNull();
  });

  it('with an empty slot the slot hint is absent', async () => {
    const machine = baseMachine();
    const { queryByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();

    expect(queryByText(NO_SLOTS)).toBeNull();
  });

  it('both conditions at once show both hints', async () => {
    const machine = baseMachine();
    const { getByText, findByLabelText } = render(
      <AutofillPanel machine={machine} grid={gridFromRows(['ABCD', 'EFGH', 'IJKL', 'MNOP'])} />
    );
    fireEvent.click(await findByLabelText(/Comprehensive/));

    expect(getByText(NO_LISTS)).toBeInTheDocument();
    expect(getByText(NO_SLOTS)).toBeInTheDocument();
  });
});

describe('AutofillPanel Keep offer (spec 0.2.7 section 2.3 table)', () => {
  it('keepPartialFill with counts: label "Keep partial fill (5/8 slots)", click calls keepFill(docId)', async () => {
    const machine = baseMachine({
      state: 'done',
      message: 'Partial: 5/8 slots (62%)',
      offer: { kind: 'keepPartialFill', slotsFilled: 5, totalSlots: 8 },
    });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    fireEvent.click(getByRole('button', { name: 'Keep partial fill (5/8 slots)' }));
    expect(machine.keepFill).toHaveBeenCalledTimes(1);
    expect(machine.keepFill).toHaveBeenCalledWith('d');
  });

  it('keepPartialFill without counts: label "Keep partial fill"', async () => {
    const machine = baseMachine({
      state: 'cancelled',
      message: 'Cancelled by user',
      offer: { kind: 'keepPartialFill', slotsFilled: null, totalSlots: null },
    });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    expect(getByRole('button', { name: 'Keep partial fill' })).toBeInTheDocument();
  });

  it('keepFill: label "Keep fill"', async () => {
    const machine = baseMachine({
      state: 'done',
      message: 'Filled 8/8 slots',
      offer: { kind: 'keepFill', slotsFilled: null, totalSlots: null },
    });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    expect(getByRole('button', { name: 'Keep fill' })).toBeInTheDocument();
  });

  it('failed with an errorCard and an offer: the card, the Keep button, and the click calls keepFill(docId)', async () => {
    const machine = baseMachine({
      state: 'failed',
      errorCard: { message: 'No word fits the highlighted letters.' },
      offer: { kind: 'keepPartialFill', slotsFilled: 5, totalSlots: 8 },
    });
    const { getByRole, getByText } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    expect(getByText('No word fits the highlighted letters.')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: 'Keep partial fill (5/8 slots)' }));
    expect(machine.keepFill).toHaveBeenCalledWith('d');
  });

  it('no offer: no Keep button', async () => {
    const machine = baseMachine({ state: 'done', message: 'Successfully filled 8/8 slots!' });
    const { queryByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    expect(queryByRole('button', { name: /keep/i })).toBeNull();
  });

  it('paused with an offer: the message, the Keep button and Discard', async () => {
    const machine = baseMachine({
      state: 'paused',
      message: 'Autofill was paused outside the app.',
      offer: { kind: 'keepPartialFill', slotsFilled: null, totalSlots: null },
    });
    const { getByRole } = render(<AutofillPanel machine={machine} grid={themedGrid()} docId="d" />);
    await flush();

    fireEvent.click(getByRole('button', { name: 'Keep partial fill' }));
    expect(machine.keepFill).toHaveBeenCalledWith('d');
    fireEvent.click(getByRole('button', { name: 'Discard' }));
    expect(machine.reset).toHaveBeenCalledTimes(1);
  });
});

describe('AutofillPanel word-list selection owned by the parent (#102)', () => {
  it('starts with the passed selection and ticks it, not the default', async () => {
    const machine = baseMachine();
    const onWordlistsChange = vi.fn();
    const { getByRole, getByLabelText } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} wordlists={['custom/my_theme']} onWordlistsChange={onWordlistsChange} />
    );
    await flush();

    expect(getByLabelText(/My Theme List/)).toBeChecked();
    expect(getByLabelText(/^Comprehensive/)).not.toBeChecked();
    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start).toHaveBeenCalledTimes(1);
    expect(machine.start.mock.calls[0][0].wordlists).toEqual(['custom/my_theme']);
  });

  it('reports a tick through onWordlistsChange', async () => {
    const onWordlistsChange = vi.fn();
    const { getByLabelText } = render(
      <AutofillPanel machine={baseMachine()} grid={themedGrid()} wordlists={['comprehensive']} onWordlistsChange={onWordlistsChange} />
    );
    await flush();

    fireEvent.click(getByLabelText(/My Theme List/));
    expect(onWordlistsChange).toHaveBeenCalledWith(['comprehensive', 'custom/my_theme']);
  });

  it('with the minimum score held by the parent, the slider shows it and reports a move, and Start uses it', async () => {
    const machine = baseMachine();
    const onMinScoreChange = vi.fn();
    const { getByRole, getByText, container, rerender } = render(
      <AutofillPanel machine={machine} grid={themedGrid()} minScore={50} onMinScoreChange={onMinScoreChange} />
    );
    await flush();

    expect(getByText(/Min Score/).textContent).toBe('Min Score: 50');
    const slider = container.querySelector('input[type="range"]');
    expect(slider.value).toBe('50');
    fireEvent.change(slider, { target: { value: '70' } });
    expect(onMinScoreChange).toHaveBeenCalledWith(70);
    expect(slider.value).toBe('50');

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start.mock.calls[0][0].minScore).toBe(50);

    rerender(<AutofillPanel machine={machine} grid={themedGrid()} minScore={70} onMinScoreChange={onMinScoreChange} />);
    expect(getByText(/Min Score/).textContent).toBe('Min Score: 70');
  });

  it('without a minimum score from the parent, the slider keeps its own, as before', async () => {
    const machine = baseMachine();
    const { getByRole, getByText, container } = render(<AutofillPanel machine={machine} grid={themedGrid()} />);
    await flush();
    fireEvent.change(container.querySelector('input[type="range"]'), { target: { value: '70' } });
    expect(getByText(/Min Score/).textContent).toBe('Min Score: 70');
    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start.mock.calls[0][0].minScore).toBe(70);
  });

  it('with the selection held by the parent, deselecting the designated wordlist still clears themeList', async () => {
    const machine = baseMachine();
    function Parent() {
      const [wordlists, setWordlists] = useState(['comprehensive']);
      return <AutofillPanel machine={machine} grid={themedGrid()} wordlists={wordlists} onWordlistsChange={setWordlists} />;
    }
    const { getByRole, getByLabelText } = render(<Parent />);
    await flush();

    fireEvent.click(getByLabelText(/My Theme List/i));
    fireEvent.click(getByLabelText(/Priority theme list/i));
    fireEvent.click(getByLabelText(/My Theme List/i));

    fireEvent.click(getByRole('button', { name: /start autofill/i }));
    expect(machine.start.mock.calls[0][0].wordlists).toEqual(['comprehensive']);
    expect(machine.start.mock.calls[0][0].themeList).toBeNull();
  });

  it('drops an id the loaded lists do not offer and reports the pruned selection', async () => {
    const onWordlistsChange = vi.fn();
    render(
      <AutofillPanel machine={baseMachine()} grid={themedGrid()} wordlists={['comprehensive', 'custom/gone']} onWordlistsChange={onWordlistsChange} />
    );
    await flush();

    expect(onWordlistsChange).toHaveBeenCalledWith(['comprehensive']);
  });

  it('regression pin (passes before the fix): a failed fetch prunes nothing', async () => {
    api.getWordlists.mockRejectedValueOnce(new Error('offline'));
    const onWordlistsChange = vi.fn();
    const { queryByText } = render(
      <AutofillPanel machine={baseMachine()} grid={themedGrid()} wordlists={['comprehensive', 'custom/gone']} onWordlistsChange={onWordlistsChange} />
    );
    await flush();
    await flush();

    // the fetch has settled: the panel left its loading state
    expect(queryByText('Loading…')).toBeNull();
    expect(onWordlistsChange).not.toHaveBeenCalled();
  });

  it('regression pin (passes before the fix): an empty list response prunes nothing', async () => {
    api.getWordlists.mockResolvedValueOnce({ wordlists: [] });
    const onWordlistsChange = vi.fn();
    const { queryByText } = render(
      <AutofillPanel machine={baseMachine()} grid={themedGrid()} wordlists={['comprehensive', 'custom/gone']} onWordlistsChange={onWordlistsChange} />
    );
    await flush();
    await flush();

    // the fetch has settled: the panel left its loading state
    expect(queryByText('Loading…')).toBeNull();
    expect(onWordlistsChange).not.toHaveBeenCalled();
  });
});

// Fill an area (plan of 2026-12-18, item B): the rectangle dragged on the grid, with the panel's own
// minimum score, algorithm and lists. `areaFill` is shaped like useAreaFill()'s return.
describe('AutofillPanel: Fill an area', () => {
  // Two columns on the left, two on the right, joined by row 2.
  const ROWS = ['..#..', '..#..', '.....', '..#..', '..#..'];
  const LEFT_10 = [0, 1, 2, 3, 4].flatMap((r) => [[r, 0], [r, 1]]);
  const LEFT = { top: 0, left: 0, bottom: 4, right: 1 };
  const ABC = { word: 'AB', letters: [{ row: 0, col: 0, letter: 'A' }, { row: 0, col: 1, letter: 'B' }], seconds: 1 };

  const areaFill = (overrides = {}) => ({
    status: 'idle',
    alternatives: [],
    shown: null,
    index: 0,
    preview: new Map(),
    refuted: false,
    message: null,
    previous: vi.fn(),
    next: vi.fn(),
    start: vi.fn(),
    cancel: vi.fn(),
    discard: vi.fn(),
    ...overrides,
  });
  const found = (alternatives, overrides = {}) => areaFill({ alternatives, shown: alternatives[0] || null, ...overrides });

  const mount = async (props = {}) => {
    const view = render(
      <AutofillPanel
        machine={baseMachine()}
        grid={gridFromRows(ROWS)}
        area={LEFT}
        choosingArea={false}
        onChoosingArea={vi.fn()}
        areaFill={areaFill()}
        onAcceptArea={vi.fn()}
        {...props}
      />
    );
    await flush();
    return { ...view, area: view.container.querySelector('[data-area-fill]') };
  };
  const button = (area, name) => [...area.querySelectorAll('button')].find((b) => b.textContent === name);

  it('asks for the empty cells of the chosen rectangle, with the panel\'s options', async () => {
    const fill = areaFill();
    const { area, getByDisplayValue } = await mount({ areaFill: fill });
    expect(area.textContent).toContain('10 empty cells');

    fireEvent.change(getByDisplayValue('Repair (Recommended)'), { target: { value: 'beam' } });
    fireEvent.click(button(area, 'Fill this area'));

    expect(fill.start).toHaveBeenCalledTimes(1);
    expect(fill.start).toHaveBeenCalledWith({ cells: LEFT_10, wordlists: ['comprehensive'], minScore: 30, algorithm: 'beam' });
  });

  it('fills the area with the minimum score the parent holds', async () => {
    const fill = areaFill();
    const { area } = await mount({ areaFill: fill, minScore: 60, onMinScoreChange: vi.fn() });
    fireEvent.click(button(area, 'Fill this area'));
    expect(fill.start.mock.calls[0][0].minScore).toBe(60);
  });

  it('starts with choosing the area, and the choice can be given up or made again', async () => {
    const onChoosingArea = vi.fn();
    const none = await mount({ area: null, onChoosingArea });
    expect([...none.area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Choose an area']);
    fireEvent.click(button(none.area, 'Choose an area'));
    expect(onChoosingArea).toHaveBeenLastCalledWith(true);
    none.unmount();

    const choosing = await mount({ area: null, choosingArea: true, onChoosingArea });
    expect(choosing.area.textContent).toContain('Drag a rectangle on the grid');
    expect([...choosing.area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Cancel']);
    fireEvent.click(button(choosing.area, 'Cancel'));
    expect(onChoosingArea).toHaveBeenLastCalledWith(false);
    choosing.unmount();

    const chosen = await mount({ onChoosingArea });
    expect([...chosen.area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Fill this area', 'Choose another']);
    fireEvent.click(button(chosen.area, 'Choose another'));
    expect(onChoosingArea).toHaveBeenLastCalledWith(true);
  });

  it('cannot be asked without an empty cell or without a list', async () => {

    const full = await mount({ grid: gridFromRows(['AB#..', 'CD#..', 'EFGHI', 'JK#..', 'LM#..']) });
    expect(button(full.area, 'Fill this area')).toBeDisabled();
    expect(full.area.textContent).toContain('no empty cell');
    full.unmount();

    const noLists = await mount({ wordlists: [], onWordlistsChange: vi.fn() });
    expect(button(noLists.area, 'Fill this area')).toBeDisabled();
  });

  it('while it looks, says so and offers Cancel alone', async () => {
    const fill = areaFill({ status: 'running' });
    const { area } = await mount({ areaFill: fill });

    expect(area.textContent).toContain('Looking for a first fill');
    expect([...area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Cancel']);

    fireEvent.click(button(area, 'Cancel'));
    expect(fill.cancel).toHaveBeenCalledTimes(1);
  });

  it('with a first fill in grey and the search still on, offers Accept, Discard and Cancel', async () => {
    const fill = found([ABC, ABC], { status: 'running' });
    const onAcceptArea = vi.fn();
    const { area } = await mount({ areaFill: fill, onAcceptArea });

    expect(area.textContent).toContain('Fill 1 of 2, shown in grey. Still looking for more.');
    expect([...area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Previous', 'Next', 'Accept', 'Discard', 'Cancel']);

    fireEvent.click(button(area, 'Accept'));
    expect(onAcceptArea).toHaveBeenCalledTimes(1);
    fireEvent.click(button(area, 'Discard'));
    expect(fill.discard).toHaveBeenCalledTimes(1);
  });

  it('steps with Previous and Next, each off at its end', async () => {
    const first = found([ABC, ABC, ABC], { status: 'done' });
    const atFirst = await mount({ areaFill: first });
    expect(button(atFirst.area, 'Previous')).toBeDisabled();
    fireEvent.click(button(atFirst.area, 'Next'));
    expect(first.next).toHaveBeenCalledTimes(1);
    atFirst.unmount();

    const last = found([ABC, ABC, ABC], { status: 'done', index: 2 });
    const atLast = await mount({ areaFill: last });
    expect(atLast.area.textContent).toContain('Fill 3 of 3, shown in grey.');
    expect(button(atLast.area, 'Next')).toBeDisabled();
    fireEvent.click(button(atLast.area, 'Previous'));
    expect(last.previous).toHaveBeenCalledTimes(1);
  });

  it('with one fill found Previous and Next are there but off, so a second one moves no button', async () => {
    const one = await mount({ areaFill: found([ABC], { status: 'done' }) });
    expect(one.area.textContent).toContain('Fill 1 of 1, shown in grey.');
    expect([...one.area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Previous', 'Next', 'Accept', 'Discard']);
    expect(button(one.area, 'Previous')).toBeDisabled();
    expect(button(one.area, 'Next')).toBeDisabled();
  });

  it('says when no fill was found, and when the grid was already a dead end, and can be asked again', async () => {
    const none = await mount({ areaFill: areaFill({ status: 'done' }) });
    expect(none.area.textContent).toContain('No fill found for this area');
    expect(button(none.area, 'Fill this area')).toBeEnabled();
    none.unmount();

    const dead = await mount({ areaFill: areaFill({ status: 'done', refuted: true }) });
    expect(dead.area.textContent).toContain('dead end');
  });

  it('shows why a fill failed, and keeps Accept for a fill that came before', async () => {
    const failed = await mount({ areaFill: areaFill({ status: 'failed', message: 'The area has no empty cell' }) });
    expect(failed.area.textContent).toContain('The area has no empty cell');
    expect(button(failed.area, 'Fill this area')).toBeEnabled();
    failed.unmount();

    const kept = await mount({ areaFill: found([ABC], { status: 'failed', message: 'Lost contact with the fill.' }) });
    expect(kept.area.textContent).toContain('Lost contact with the fill.');
    expect([...kept.area.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Previous', 'Next', 'Accept', 'Discard']);
  });

  it('is not offered while a whole-grid autofill is under way, nor without the hook', async () => {
    const running = await mount({ machine: baseMachine({ state: 'running' }) });
    expect(running.area).toBeNull();
    running.unmount();

    const without = await mount({ areaFill: undefined });
    expect(without.area).toBeNull();
  });
});
