/**
 * Tests for CrosswordGrid (Task 5) — the ported Constructor's Bench SVG grid.
 *
 * Fully controlled: no internal grid state. Interaction tests here REPLACE the old
 * src/__tests__/components/GridEditor.test.jsx interaction tests (GridEditor deleted).
 *
 * The old GridEditor.test.jsx had no heatmap-fetch tests (the constraint fetch lived
 * inside GridEditor.jsx and is dropped — heatmap is now a controlled prop), so there is
 * nothing to describe.skip for Task 22.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import toast from 'react-hot-toast';
import CrosswordGrid, { dispatchGridKey } from '../CrosswordGrid';
import { allSlots } from '../../../hooks/useGridGeometry';
import { createEmptyGrid } from '../../../__tests__/fixtures/gridFixtures';

vi.mock('react-hot-toast', () => ({ default: vi.fn() }));

// Clickable interaction rects are the only rects with fill="transparent"
const hitRects = (container) => container.querySelectorAll('rect[fill="transparent"]');

function baseProps(overrides = {}) {
  return {
    grid: createEmptyGrid(5),
    focus: { row: 0, col: 0 },
    selectedDir: 'across',
    heatmap: null,
    onFocus: vi.fn(),
    onSetLetter: vi.fn(),
    onToggleBlack: vi.fn(),
    onToggleLock: vi.fn(),
    onToggleThemeWord: vi.fn(),
    onRotateDir: vi.fn(),
    onMoveFocus: vi.fn(),
    ...overrides,
  };
}

describe('dispatchGridKey (pure key dispatch)', () => {
  const grid = createEmptyGrid(5);
  const state = (over = {}) => ({
    grid,
    size: 5,
    focus: { row: 0, col: 0 },
    selectedDir: 'across',
    slots: allSlots(grid),
    ...over,
  });

  it('typing a letter sets it and advances focus in selectedDir (across)', () => {
    const { actions } = dispatchGridKey({ key: 'c' }, state());
    expect(actions).toContainEqual({ type: 'setLetter', row: 0, col: 0, ch: 'C' });
    expect(actions).toContainEqual({ type: 'moveFocus', row: 0, col: 1 });
  });

  it('typing a letter advances downward when selectedDir is down', () => {
    const { actions } = dispatchGridKey({ key: 'x' }, state({ selectedDir: 'down' }));
    expect(actions).toContainEqual({ type: 'setLetter', row: 0, col: 0, ch: 'X' });
    expect(actions).toContainEqual({ type: 'moveFocus', row: 1, col: 0 });
  });

  it('typing is blocked on a black cell', () => {
    const g = createEmptyGrid(5);
    g[0][0].isBlack = true;
    const { actions } = dispatchGridKey({ key: 'a' }, state({ grid: g }));
    expect(actions.find((a) => a.type === 'setLetter')).toBeUndefined();
  });

  it('typing is blocked on a theme-locked cell', () => {
    const g = createEmptyGrid(5);
    g[0][0].isThemeLocked = true;
    const { actions } = dispatchGridKey({ key: 'a' }, state({ grid: g }));
    expect(actions.find((a) => a.type === 'setLetter')).toBeUndefined();
  });

  it('Space toggles black on an unlocked cell', () => {
    const { actions } = dispatchGridKey({ key: ' ' }, state());
    expect(actions).toContainEqual({ type: 'toggleBlack', row: 0, col: 0 });
  });

  it('Space does not toggle black on a theme-locked cell', () => {
    const g = createEmptyGrid(5);
    g[0][0].isThemeLocked = true;
    const { actions } = dispatchGridKey({ key: ' ' }, state({ grid: g }));
    expect(actions.find((a) => a.type === 'toggleBlack')).toBeUndefined();
  });

  it('Enter rotates direction', () => {
    const { actions } = dispatchGridKey({ key: 'Enter' }, state());
    expect(actions).toContainEqual({ type: 'rotateDir' });
  });

  it('ArrowDown moves focus down AND switches direction to down', () => {
    const { actions } = dispatchGridKey({ key: 'ArrowDown' }, state({ selectedDir: 'across' }));
    expect(actions).toContainEqual({ type: 'moveFocus', row: 1, col: 0 });
    expect(actions).toContainEqual({ type: 'rotateDir' });
  });

  it('Tab jumps to the next across word start (empty grid)', () => {
    const { actions } = dispatchGridKey({ key: 'Tab' }, state());
    // On an empty 5x5, across slots start at (0,0),(1,0),... — next after (0,0) is (1,0)
    expect(actions).toContainEqual({ type: 'moveFocus', row: 1, col: 0 });
    expect(actions.find((a) => a.type === 'rotateDir')).toBeUndefined();
  });

  it('Tab switches to down slots after the last across slot', () => {
    // focus on the last across slot start (4,0); next wraps to first down slot (0,0) as "down"
    const { actions } = dispatchGridKey({ key: 'Tab' }, state({ focus: { row: 4, col: 0 } }));
    expect(actions).toContainEqual({ type: 'moveFocus', row: 0, col: 0 });
    expect(actions).toContainEqual({ type: 'rotateDir' });
  });

  it('Shift+Tab goes to the previous word start', () => {
    const { actions } = dispatchGridKey({ key: 'Tab', shiftKey: true }, state({ focus: { row: 2, col: 0 } }));
    expect(actions).toContainEqual({ type: 'moveFocus', row: 1, col: 0 });
  });

  it.each([
    ['Ctrl+L', { key: 'l', ctrlKey: true }],
    ['Cmd+L', { key: 'l', metaKey: true }],
  ])('%s marks or unmarks the word in the selected direction', (_name, key) => {
    const { preventDefault, actions } = dispatchGridKey(key, state({ selectedDir: 'down' }));
    expect(preventDefault).toBe(true);
    expect(actions).toEqual([{ type: 'toggleThemeWord', row: 0, col: 0, dir: 'down' }]);
  });

  it('a held Ctrl+L acts once: its repeats are swallowed', () => {
    expect(dispatchGridKey({ key: 'l', ctrlKey: true, repeat: true }, state())).toEqual({
      preventDefault: true,
      actions: [],
    });
  });

  it('Backspace clears a filled cell', () => {
    const g = createEmptyGrid(5);
    g[0][1].letter = 'A';
    const { actions } = dispatchGridKey({ key: 'Backspace' }, state({ grid: g, focus: { row: 0, col: 1 } }));
    expect(actions).toContainEqual({ type: 'setLetter', row: 0, col: 1, ch: '' });
  });

  it('Backspace on an EMPTY cell steps focus backward without clearing (across->col-1, down->row-1)', () => {
    // Distinct from "Backspace clears a filled cell": here the focused cell has no letter,
    // so Backspace must STEP BACK (moveFocus) rather than emit a setLetter clear.
    const across = dispatchGridKey(
      { key: 'Backspace' },
      state({ focus: { row: 0, col: 2 }, selectedDir: 'across' })
    ).actions;
    expect(across).toContainEqual({ type: 'moveFocus', row: 0, col: 1 });
    expect(across.find((a) => a.type === 'setLetter')).toBeUndefined();

    const down = dispatchGridKey(
      { key: 'Backspace' },
      state({ focus: { row: 2, col: 0 }, selectedDir: 'down' })
    ).actions;
    expect(down).toContainEqual({ type: 'moveFocus', row: 1, col: 0 });
    expect(down.find((a) => a.type === 'setLetter')).toBeUndefined();
  });

  it('preventDefault is true for handled keys and false for unhandled keys', () => {
    // Handled keys must swallow the browser default.
    expect(dispatchGridKey({ key: 'a' }, state()).preventDefault).toBe(true);
    expect(dispatchGridKey({ key: ' ' }, state()).preventDefault).toBe(true);
    expect(dispatchGridKey({ key: 'Tab' }, state()).preventDefault).toBe(true);
    expect(dispatchGridKey({ key: 'ArrowDown' }, state()).preventDefault).toBe(true);
    // Unhandled keys must NOT preventDefault (let the browser handle them).
    expect(dispatchGridKey({ key: 'F1' }, state()).preventDefault).toBe(false);
    expect(dispatchGridKey({ key: 'Escape' }, state()).preventDefault).toBe(false);
  });
});

describe('CrosswordGrid (mounted, controlled)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders one interaction rect per cell', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    expect(hitRects(container).length).toBe(25);
  });

  it('click focuses a cell via onFocus(r,c)', () => {
    const props = baseProps({ focus: null });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.click(hitRects(container)[6]); // (1,1)
    expect(props.onFocus).toHaveBeenCalledWith(1, 1);
  });

  it('Shift+Click toggles a black square', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.click(hitRects(container)[0], { shiftKey: true });
    expect(props.onToggleBlack).toHaveBeenCalledWith(0, 0);
  });

  it('right-click toggles the theme lock', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.contextMenu(hitRects(container)[0]);
    expect(props.onToggleLock).toHaveBeenCalledWith(0, 0);
  });

  it('Ctrl+L calls onToggleThemeWord once while it is held, and never the single lock', () => {
    const props = baseProps({ focus: { row: 1, col: 2 }, selectedDir: 'down' });
    const { container } = render(<CrosswordGrid {...props} />);
    const el = container.querySelector('.xw-grid-focus');
    fireEvent.keyDown(el, { key: 'l', ctrlKey: true });
    fireEvent.keyDown(el, { key: 'l', ctrlKey: true, repeat: true });
    expect(props.onToggleThemeWord.mock.calls).toEqual([[1, 2, 'down']]);
    expect(props.onToggleLock).not.toHaveBeenCalled();
  });

  it('typing advances focus in selectedDir', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'C' });
    expect(props.onSetLetter).toHaveBeenCalledWith(0, 0, 'C');
    expect(props.onMoveFocus).toHaveBeenCalledWith(0, 1);
  });

  it('ArrowDown moves focus and rotates direction (both fire in one event)', () => {
    const props = baseProps({ selectedDir: 'across' });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'ArrowDown' });
    expect(props.onMoveFocus).toHaveBeenCalledWith(1, 0);
    expect(props.onRotateDir).toHaveBeenCalled();
  });

  it('Tab jumps to the next word start', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'Tab' });
    expect(props.onMoveFocus).toHaveBeenCalledWith(1, 0);
  });

  it('Space toggles black via the onToggleBlack callback', () => {
    const props = baseProps();
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: ' ' });
    expect(props.onToggleBlack).toHaveBeenCalledWith(0, 0);
  });

  it('renders black squares with the ink fill', () => {
    const g = createEmptyGrid(5);
    g[2][2].isBlack = true;
    const props = baseProps({ grid: g });
    const { container } = render(<CrosswordGrid {...props} />);
    const black = container.querySelectorAll('rect[fill="var(--ink)"]');
    expect(black.length).toBeGreaterThan(0);
  });

  it('renders heatmap shading on a high-tension, non-focused, non-highlighted cell', () => {
    // focus (0,0) across highlights row 0; pick (2,2) for tension so precedence
    // (black > focus > highlight > tension) leaves the tension fill visible.
    const heatmap = createEmptyGrid(5).map((row) => row.map(() => 0));
    heatmap[2][2] = 0.9;
    const props = baseProps({ heatmap, focus: { row: 0, col: 0 }, selectedDir: 'across' });
    const { container } = render(<CrosswordGrid {...props} />);
    const shaded = container.querySelectorAll('rect[fill="rgba(220, 80, 60, 0.14)"]');
    expect(shaded.length).toBe(1);
  });

  it('does not render heatmap shading when heatmap prop is null', () => {
    const props = baseProps({ heatmap: null });
    const { container } = render(<CrosswordGrid {...props} />);
    const shaded = container.querySelectorAll('rect[fill="rgba(220, 80, 60, 0.14)"]');
    expect(shaded.length).toBe(0);
  });

  it('rebinds to live focus + fresh handlers after rerender (no stale closure, no duplicate listener)', () => {
    // The keydown listener is attached exactly once (empty-deps effect) and reads live
    // state/handlers through stateRef.current. This guards two regressions at once:
    //   - reverting to a one-time stale-closure capture (would target the OLD focus and
    //     call the OLD onSetLetter mock), and
    //   - re-adding grid/state to the effect deps without a clean cleanup (would attach a
    //     duplicate live listener and fire the callback twice).
    const propsA = baseProps({ focus: { row: 0, col: 0 } });
    const { container, rerender } = render(<CrosswordGrid {...propsA} />);

    // Rerender the SAME instance with a DIFFERENT focus AND a fresh set of mock handlers.
    const propsB = baseProps({ focus: { row: 2, col: 3 } });
    rerender(<CrosswordGrid {...propsB} />);

    // Re-query the (same) container node after rerender, then fire exactly ONE keydown.
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'q' });

    // (a) The letter targets the NEW focus cell via the live handler set — not a stale one.
    expect(propsB.onSetLetter).toHaveBeenCalledWith(2, 3, 'Q');
    // (b) Exactly once — a duplicate listener from a deps-reversion would fire it twice.
    expect(propsB.onSetLetter).toHaveBeenCalledTimes(1);
    // A stale mount-time closure would instead have called the OLD handler set.
    expect(propsA.onSetLetter).not.toHaveBeenCalled();
  });
});

describe('CrosswordGrid says why a locked square does not change', () => {
  const LOCKED =
    'This square is locked. Right-click it to unlock it. Cmd+L or Ctrl+L unmarks a whole theme word.';
  const press = (key, over = {}) => {
    const grid = createEmptyGrid(5);
    grid[0][0] = { ...grid[0][0], letter: 'C', isThemeLocked: true };
    grid[0][1] = { ...grid[0][1], isBlack: true };
    const props = baseProps({ grid, ...over });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('[tabindex]'), { key });
    return props;
  };
  beforeEach(() => toast.mockClear());

  it.each(['a', ' ', '.', 'Backspace', 'Delete'])('key %j on a locked square', (key) => {
    const props = press(key);
    // One id, so holding a key down shows one message and not a stack of them.
    expect(toast.mock.calls).toEqual([[LOCKED, { id: 'locked-square' }]]);
    expect(props.onSetLetter).not.toHaveBeenCalled();
    expect(props.onToggleBlack).not.toHaveBeenCalled();
    expect(props.onMoveFocus).not.toHaveBeenCalled();
  });

  it.each([
    ['an arrow on a locked square', 'ArrowDown', {}],
    ['a letter on an open square', 'a', { focus: { row: 2, col: 2 } }],
    ['a letter on a black square', 'a', { focus: { row: 0, col: 1 } }],
    ['a letter on a locked square while editing is paused', 'a', { editingPaused: true }],
  ])('%s says nothing', (_, key, over) => {
    press(key, over);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('CrosswordGrid red (isBlocked) rendering', () => {
  it('renders exactly one data-blocked rect for two blocked cells, one of them black', () => {
    const grid = createEmptyGrid(5);
    grid[1][1] = { ...grid[1][1], isBlocked: true };
    grid[2][2] = { ...grid[2][2], isBlack: true, isBlocked: true };
    const { container } = render(<CrosswordGrid {...baseProps({ grid })} />);
    const reds = container.querySelectorAll('[data-blocked="true"]');
    expect(reds).toHaveLength(1);
    expect(reds[0].getAttribute('fill')).toBe('var(--danger)');
  });

  it('renders none when no cell is blocked', () => {
    const { container } = render(<CrosswordGrid {...baseProps()} />);
    expect(container.querySelectorAll('[data-blocked="true"]')).toHaveLength(0);
  });
});

// Milestone 2 core plan: the entry the live fill check found impossible is amber. It comes in
// as a prop, never as a cell field: cell fields go into undo and the saved grid.
describe('CrosswordGrid amber (deadCells) rendering', () => {
  it('renders one amber rect per dead cell, in the warning colour', () => {
    const { container } = render(<CrosswordGrid {...baseProps({ deadCells: new Set(['2-0', '2-1', '2-2']) })} />);
    const amber = container.querySelectorAll('[data-dead-end="true"]');
    expect(amber).toHaveLength(3);
    expect(amber[0].getAttribute('fill')).toBe('var(--warn)');
    expect(amber[0].getAttribute('pointer-events')).toBe('none');
  });

  it('renders none without the prop, and none on a black cell', () => {
    const grid = createEmptyGrid(5);
    grid[2][2] = { ...grid[2][2], isBlack: true };
    expect(render(<CrosswordGrid {...baseProps()} />).container.querySelectorAll('[data-dead-end="true"]')).toHaveLength(0);
    const { container } = render(<CrosswordGrid {...baseProps({ grid, deadCells: new Set(['2-2']) })} />);
    expect(container.querySelectorAll('[data-dead-end="true"]')).toHaveLength(0);
  });

  it('amber and the red of a blocked cell can sit on the same cell, the red on top', () => {
    const grid = createEmptyGrid(5);
    grid[1][1] = { ...grid[1][1], isBlocked: true };
    const { container } = render(<CrosswordGrid {...baseProps({ grid, deadCells: new Set(['1-1']) })} />);
    const [red] = container.querySelectorAll('[data-blocked="true"]');
    const [amber] = container.querySelectorAll('[data-dead-end="true"]');
    expect(amber.compareDocumentPosition(red) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// The square whose letter made the dead end (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 4).
describe('CrosswordGrid red square (redSquare) rendering', () => {
  it('draws the one square red, in place of the amber its entry has', () => {
    const deadCells = new Set(['1-0', '1-1', '1-2']);
    const { container } = render(<CrosswordGrid {...baseProps({ deadCells, redSquare: { row: 1, col: 1 } })} />);
    const red = container.querySelectorAll('[data-went-dead="true"]');
    expect(red).toHaveLength(1);
    expect(red[0].getAttribute('fill')).toBe('var(--danger)');
    expect(red[0].getAttribute('pointer-events')).toBe('none');
    expect(red[0].parentElement.querySelector('[data-dead-end="true"]')).toBeNull();
    expect(container.querySelectorAll('[data-dead-end="true"]')).toHaveLength(2);
  });

  it('draws none on a black square', () => {
    const grid = createEmptyGrid(5);
    grid[1][1] = { ...grid[1][1], isBlack: true };
    const { container } = render(<CrosswordGrid {...baseProps({ grid, redSquare: { row: 1, col: 1 } })} />);
    expect(container.querySelectorAll('[data-went-dead="true"]')).toHaveLength(0);
  });

  it('draws none without the prop', () => {
    const { container } = render(<CrosswordGrid {...baseProps()} />);
    expect(container.querySelectorAll('[data-went-dead="true"]')).toHaveLength(0);
  });
});

// Task 4.4 — D1 writer gate (novice-readiness spec 0.2.6 section 2.3).
describe('dispatchGridKey while editingPaused', () => {
  const grid = createEmptyGrid(5);
  const state = (over = {}) => ({
    grid,
    size: 5,
    focus: { row: 1, col: 1 },
    selectedDir: 'across',
    slots: allSlots(grid),
    ...over,
  });
  const PAUSED = { preventDefault: true, actions: [] };

  it.each([
    ['a letter', { key: 'A' }],
    ['Backspace', { key: 'Backspace' }],
    ['Delete', { key: 'Delete' }],
    ['Space', { key: ' ' }],
    ['period', { key: '.' }],
    ['Ctrl+L', { key: 'l', ctrlKey: true }],
    ['Cmd+L', { key: 'L', metaKey: true }],
  ])('%s prevents default and emits no action', (_name, key) => {
    expect(dispatchGridKey(key, state({ editingPaused: true }))).toEqual(PAUSED);
  });

  it('Backspace on a filled cell would write when not paused (control)', () => {
    const g = createEmptyGrid(5);
    g[1][1].letter = 'Q';
    const live = dispatchGridKey({ key: 'Backspace' }, state({ grid: g, slots: allSlots(g) }));
    expect(live.actions).toContainEqual({ type: 'setLetter', row: 1, col: 1, ch: '' });
    expect(
      dispatchGridKey({ key: 'Backspace' }, state({ grid: g, slots: allSlots(g), editingPaused: true }))
    ).toEqual(PAUSED);
  });

  it.each([
    ['ArrowRight', {}],
    ['ArrowDown', {}],
    ['Tab', {}],
    ['Tab', { shiftKey: true }],
    ['Enter', {}],
  ])('%s behaves as today (regression pin)', (k, extra) => {
    const key = { key: k, ...extra };
    const live = dispatchGridKey(key, state({ editingPaused: false }));
    expect(live.actions.length).toBeGreaterThan(0);
    expect(dispatchGridKey(key, state({ editingPaused: true }))).toEqual(live);
  });
});

describe('CrosswordGrid while editingPaused (mounted)', () => {
  beforeEach(() => vi.clearAllMocks());
  const STATUS = 'Editing is paused while autofill runs.';

  it('renders the status text inside .xw-grid-wrap', () => {
    const { container } = render(<CrosswordGrid {...baseProps({ editingPaused: true })} />);
    const status = container.querySelector('.xw-grid-wrap [role="status"]');
    expect(status).not.toBeNull();
    expect(status.textContent).toBe(STATUS);
  });

  it('renders no status element when the prop is absent', () => {
    const { container } = render(<CrosswordGrid {...baseProps()} />);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('Shift+click calls no onToggleBlack; Alt+click neither', () => {
    const props = baseProps({ editingPaused: true });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.click(hitRects(container)[0], { shiftKey: true });
    fireEvent.click(hitRects(container)[0], { altKey: true });
    expect(props.onToggleBlack).not.toHaveBeenCalled();
  });

  it('right-click prevents default and calls no onToggleLock', () => {
    const props = baseProps({ editingPaused: true });
    const { container } = render(<CrosswordGrid {...props} />);
    const notCancelled = fireEvent.contextMenu(hitRects(container)[0]);
    expect(notCancelled).toBe(false);
    expect(props.onToggleLock).not.toHaveBeenCalled();
  });

  it('a plain click still focuses', () => {
    const props = baseProps({ editingPaused: true, focus: null });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.click(hitRects(container)[6]);
    expect(props.onFocus).toHaveBeenCalledWith(1, 1);
  });

  it('typing through the mounted listener calls no onSetLetter', () => {
    const props = baseProps({ editingPaused: true });
    const { container } = render(<CrosswordGrid {...props} />);
    fireEvent.keyDown(container.querySelector('.xw-grid-focus'), { key: 'C' });
    expect(props.onSetLetter).not.toHaveBeenCalled();
    expect(props.onMoveFocus).not.toHaveBeenCalled();
  });
});

// Plan of 2026-12-18, item A: an open entry with few words left carries its count in its first
// cell. A prop, as deadCells is: it follows each edit and is no part of the document.
describe('CrosswordGrid entry counts (entryCounts)', () => {
  const marks = (c) => [...c.querySelectorAll('[data-entry-count]')];

  it('draws the count of an entry in its first cell, marked with its direction', () => {
    const entryCounts = [
      { row: 1, col: 0, direction: 'across', count: 12 },
      { row: 0, col: 2, direction: 'down', count: 7 },
    ];
    const { container } = render(<CrosswordGrid {...baseProps({ entryCounts })} />);
    const found = marks(container).map((m) => [m.getAttribute('data-entry-count'), m.textContent]);
    expect(found).toEqual([
      ['down', '▾7'],
      ['across', '12▸'],
    ]);
    // Cells are 38 wide behind a pad of 12. Down, row 0 column 2: bottom left of its cell, read
    // from the left. Across, row 1 column 0: bottom right of its cell, read from the right.
    const [down, across] = marks(container);
    const place = (m) => [Number(m.getAttribute('x')), Number(m.getAttribute('y')), m.getAttribute('text-anchor')];
    expect(place(down)).toEqual([12 + 2 * 38 + 3, 12 + 38 - 3, null]);
    expect(place(across)).toEqual([12 + 38 - 3, 12 + 2 * 38 - 3, 'end']);
  });

  it('a cell that starts two entries carries both counts', () => {
    const entryCounts = [
      { row: 0, col: 0, direction: 'across', count: 3 },
      { row: 0, col: 0, direction: 'down', count: 40 },
    ];
    const { container } = render(<CrosswordGrid {...baseProps({ entryCounts })} />);
    expect(marks(container).map((m) => m.textContent).sort()).toEqual(['3▸', '▾40']);
  });

  it('shows nothing for an entry with 100 words or more', () => {
    const entryCounts = [
      { row: 0, col: 0, direction: 'across', count: 99 },
      { row: 1, col: 0, direction: 'across', count: 100 },
      { row: 2, col: 0, direction: 'across', count: 4354 },
    ];
    const { container } = render(<CrosswordGrid {...baseProps({ entryCounts })} />);
    expect(marks(container).map((m) => m.textContent)).toEqual(['99▸']);
  });

  it('highlights an entry with one word left, and no other', () => {
    const entryCounts = [
      { row: 0, col: 0, direction: 'across', count: 1 },
      { row: 1, col: 0, direction: 'across', count: 2 },
    ];
    const { container } = render(<CrosswordGrid {...baseProps({ entryCounts })} />);
    const [one, two] = marks(container);
    expect(one.getAttribute('class')).toContain('xw-cell-count-one');
    expect(two.getAttribute('class')).not.toContain('xw-cell-count-one');
  });

  it('draws none without the prop, and the marks take no click from the cell', () => {
    expect(marks(render(<CrosswordGrid {...baseProps()} />).container)).toHaveLength(0);
    const entryCounts = [{ row: 0, col: 0, direction: 'across', count: 5 }];
    const { container } = render(<CrosswordGrid {...baseProps({ entryCounts })} />);
    expect(marks(container)[0].getAttribute('pointer-events')).toBe('none');
  });
});

// The grey letters of an area fill not yet accepted (plan of 2026-12-18, item B, 4A). A prop, as
// deadCells is: the letters are no part of the grid until Accept writes them.
describe('CrosswordGrid preview letters (previewLetters)', () => {
  const previews = (c) => [...c.querySelectorAll('[data-preview]')];

  it('draws each letter in grey in its empty cell, where a typed letter would stand', () => {
    const previewLetters = new Map([['0-1', 'B'], ['2-3', 'Q']]);
    const { container } = render(<CrosswordGrid {...baseProps({ previewLetters })} />);

    const found = previews(container);
    expect(found.map((m) => m.textContent)).toEqual(['B', 'Q']);
    expect(found.every((m) => m.classList.contains('xw-cell-preview'))).toBe(true);
    // Cells are 38 wide behind a pad of 12; a letter is centred in its cell.
    expect([Number(found[0].getAttribute('x')), found[0].getAttribute('text-anchor')]).toEqual([12 + 38 + 19, 'middle']);
  });

  it('draws nothing over a cell that holds a letter, nor on a black square', () => {
    const grid = createEmptyGrid(5);
    grid[0][1] = { ...grid[0][1], letter: 'Z' };
    grid[2][3] = { ...grid[2][3], isBlack: true };
    const previewLetters = new Map([['0-1', 'B'], ['2-3', 'Q'], ['4-4', 'K']]);
    const { container } = render(<CrosswordGrid {...baseProps({ grid, previewLetters })} />);

    expect(previews(container).map((m) => m.textContent)).toEqual(['K']);
  });

  it('draws none without the prop', () => {
    const { container } = render(<CrosswordGrid {...baseProps()} />);

    expect(previews(container)).toEqual([]);
  });
});

describe('CrosswordGrid squares a preview would open (previewEmptied)', () => {
  // Cells are 38 wide behind a pad of 12.
  const blacks = (c) =>
    [...c.querySelectorAll('rect[fill="var(--ink)"]')].map((m) => [
      Math.floor((Number(m.getAttribute('y')) - 12) / 38),
      Math.floor((Number(m.getAttribute('x')) - 12) / 38),
    ]);
  const twoBlacks = () => {
    const grid = createEmptyGrid(5);
    grid[1][2] = { ...grid[1][2], isBlack: true };
    grid[3][2] = { ...grid[3][2], isBlack: true };
    return grid;
  };

  it('draws a black square named in it as an open one until it is named no more, and leaves the cell as it is', () => {
    const grid = twoBlacks();
    const { container, rerender } = render(<CrosswordGrid {...baseProps({ grid })} />);
    expect(blacks(container)).toEqual([[1, 2], [3, 2]]);

    rerender(<CrosswordGrid {...baseProps({ grid, previewEmptied: new Set(['1-2']) })} />);
    expect(blacks(container)).toEqual([[3, 2]]);
    expect(grid[1][2].isBlack).toBe(true);

    rerender(<CrosswordGrid {...baseProps({ grid })} />);
    expect(blacks(container)).toEqual([[1, 2], [3, 2]]);
  });
});

describe('CrosswordGrid placement preview (placementPreview)', () => {
  const squares = (c, kind) =>
    [...c.querySelectorAll(`[data-placement="${kind}"]`)].map((m) => [
      (Number(m.getAttribute('y')) - 12.5) / 38,
      (Number(m.getAttribute('x')) - 12.5) / 38,
    ]);
  const letters = (c) => [...c.querySelectorAll('[data-preview]')].map((m) => m.textContent);
  const placementPreview = { letters: new Map([['1-0', 'C'], ['1-1', 'A'], ['1-2', 'T']]), blacks: new Set(['1-3', '3-1']) };

  it("colours the word's squares, greys its letters, and marks the black squares it would add", () => {
    const { container } = render(<CrosswordGrid {...baseProps({ placementPreview })} />);

    expect(squares(container, 'word')).toEqual([[1, 0], [1, 1], [1, 2]]);
    expect(letters(container)).toEqual(['C', 'A', 'T']);
    expect(squares(container, 'black')).toEqual([[1, 3], [3, 1]]);
  });

  it('colours a square that already holds a letter, and leaves that letter alone', () => {
    const grid = createEmptyGrid(5);
    grid[1][1] = { ...grid[1][1], letter: 'A' };
    const { container } = render(<CrosswordGrid {...baseProps({ grid, placementPreview })} />);

    expect(squares(container, 'word')).toEqual([[1, 0], [1, 1], [1, 2]]);
    expect(letters(container)).toEqual(['C', 'T']);
  });

  it("stands in front of an area fill's letters on its own squares only", () => {
    const previewLetters = new Map([['1-1', 'X'], ['1-3', 'Y'], ['4-4', 'Z']]);
    const { container } = render(<CrosswordGrid {...baseProps({ placementPreview, previewLetters })} />);

    expect(letters(container)).toEqual(['C', 'A', 'T', 'Z']);
  });

  it('lets clicks through to the squares under it', () => {
    const { container } = render(<CrosswordGrid {...baseProps({ placementPreview })} />);

    const marks = [...container.querySelectorAll('[data-placement], [data-preview]')];
    expect(marks).toHaveLength(8);
    expect(marks.every((m) => m.getAttribute('pointer-events') === 'none')).toBe(true);
  });

  it('draws none without the prop', () => {
    const { container } = render(<CrosswordGrid {...baseProps()} />);

    expect(container.querySelectorAll('[data-placement]')).toHaveLength(0);
  });
});

// Fill an area (plan of 2026-12-18, option 3A): while an area is being chosen a drag draws a
// rectangle of cells; otherwise the grid answers clicks as it always does. The drawing is 5 cells of
// 38 with a margin of 12 and shown at half size here, so cell (r, c) has its middle at
// (12 + 38c + 19) / 2 from the left.
describe('choosing an area by dragging', () => {
  const middle = (r, c) => ({ clientX: 100 + (12 + 38 * c + 19) / 2, clientY: 50 + (12 + 38 * r + 19) / 2, pointerId: 1 });
  const outline = (c) => c.querySelector('[data-area-outline]');
  const spanOf = (el) => ['x', 'y', 'width', 'height'].map((a) => Number(el.getAttribute(a)));
  let box;

  beforeEach(() => {
    box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50, width: 107, height: 107 });
  });
  afterEach(() => box.mockRestore());

  const choosing = (over = {}) => {
    const props = baseProps({ onAreaChosen: vi.fn(), ...over });
    const view = render(<CrosswordGrid {...props} />);
    return { ...view, props, sheet: view.container.querySelector('[data-area-sheet]') };
  };

  it('gives the rectangle between press and release, whichever way it is dragged', () => {
    const { container, props, sheet } = choosing();

    fireEvent.pointerDown(sheet, middle(3, 4));
    fireEvent.pointerMove(sheet, middle(1, 2));
    expect(spanOf(outline(container))).toEqual([12 + 38 * 2, 12 + 38 * 1, 38 * 3, 38 * 3]);
    expect(props.onAreaChosen).not.toHaveBeenCalled();
    fireEvent.pointerUp(sheet, middle(1, 2));

    expect(props.onAreaChosen).toHaveBeenCalledTimes(1);
    expect(props.onAreaChosen).toHaveBeenCalledWith({ top: 1, left: 2, bottom: 3, right: 4 });
    expect(props.onFocus).not.toHaveBeenCalled();
  });

  it('stays inside the grid when the pointer leaves it', () => {
    const { props, sheet } = choosing();

    fireEvent.pointerDown(sheet, middle(3, 3));
    fireEvent.pointerUp(sheet, { clientX: 900, clientY: 900, pointerId: 1 });

    expect(props.onAreaChosen).toHaveBeenCalledWith({ top: 3, left: 3, bottom: 4, right: 4 });
  });

  it('a move or a release without a press does nothing, and a broken-off drag chooses nothing', () => {
    const { container, props, sheet } = choosing();

    fireEvent.pointerMove(sheet, middle(1, 1));
    fireEvent.pointerUp(sheet, middle(1, 1));
    fireEvent.pointerDown(sheet, middle(0, 0));
    fireEvent.pointerCancel(sheet, middle(2, 2));
    fireEvent.pointerUp(sheet, middle(2, 2));

    expect(props.onAreaChosen).not.toHaveBeenCalled();
    expect(outline(container)).toBeNull();
  });

  it('outlines the chosen area and leaves the cells clickable', () => {
    const { container, props, sheet } = choosing({ onAreaChosen: null, area: { top: 0, left: 1, bottom: 1, right: 2 } });

    expect(sheet).toBeNull();
    expect(spanOf(outline(container))).toEqual([12 + 38, 12, 76, 76]);
    fireEvent.click(hitRects(container)[6]);
    expect(props.onFocus).toHaveBeenCalledWith(1, 1);
  });
});
