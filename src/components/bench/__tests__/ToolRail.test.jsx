/**
 * Tests for ToolRail (Task 6, U2) — the ported Constructor's Bench tool navigation rail.
 *
 * Fully controlled: no internal state. `viewToggles` + `onToggleView(which)` replace the
 * bundle's two separate onToggleSym/onToggleHeatmap callbacks with a single handler
 * (per the plan's public prop API).
 */

import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { ToolRail } from '../ToolRail';

// clue-authoring spec 0.1.4 §5.1: the Clues tool sits between Autofill and Theme. The Review tool
// (docs/specs/CLI_SPEC.md, `review`) comes after Theme. The assistant's own place is between Theme and
// Review (plan of 2026-12-22, section A, point 8); its id is not decided there.
const TOOL_IDS = ['edit', 'search', 'autofill', 'clues', 'theme', expect.any(String), 'review', 'lists', 'import', 'export'];
const TOOL_LABELS = ['Grid', 'Search', 'Autofill', 'Clues', 'Theme', 'Assistant', 'Review', 'Lists', 'Import', 'Export'];

function baseProps(overrides = {}) {
  return {
    tool: 'edit',
    onSelectTool: vi.fn(),
    viewToggles: { symmetry: false },
    onToggleView: vi.fn(),
    stats: { total: 225, black: 36, blackPct: 16, fillPct: 42, words: 78 },
    ...overrides,
  };
}

describe('ToolRail (mounted, controlled)', () => {
  it('renders every tool and the Symmetry toggle', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    TOOL_LABELS.forEach((label) => {
      expect(getByText(label)).toBeInTheDocument();
    });
    expect(getByText('Symmetry')).toBeInTheDocument();
  });

  // novice-readiness spec 0.2.7 §3.1 (#50): the Heatmap toggle is still not rendered. The Clues
  // tool (#53) is, since clue-authoring spec 0.1.4 §5.1 and §6.2 "Rail".
  it('does not render the Heatmap toggle', () => {
    const props = baseProps();
    const { queryByText } = render(<ToolRail {...props} />);
    expect(queryByText('Heatmap')).toBeNull();
  });

  it('renders the Clues tool', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    expect(getByText('Clues')).toBeInTheDocument();
    expect(getByText('Clues').closest('button')).toHaveAttribute('title', 'Clues');
  });

  // §5.1: "between Autofill and Theme". The tool ids are not rendered, so the order is read by
  // clicking the tool buttons top to bottom and collecting the ids they select.
  it('lists the tools in order, with clues between autofill and theme', () => {
    const props = baseProps();
    const { container } = render(<ToolRail {...props} />);
    const buttons = Array.from(container.querySelectorAll('.xw-toolrail-top button'));
    buttons.forEach((b) => fireEvent.click(b));
    const ids = props.onSelectTool.mock.calls.map((c) => c[0]);
    expect(ids).toEqual(TOOL_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(props.onSelectTool.mock.calls.map((c) => c[0]).slice(2, 5)).toEqual([
      'autofill',
      'clues',
      'theme',
    ]);
  });

  it('the Review tool draws an icon', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    const svg = getByText('Review').closest('button').querySelector('svg');
    expect(svg.children.length).toBeGreaterThan(0);
  });

  it('the Clues tool draws an icon', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    const svg = getByText('Clues').closest('button').querySelector('svg');
    expect(svg.children.length).toBeGreaterThan(0);
  });

  it('the Clues icon is three horizontal strokes, the last one shorter (spec 5.1)', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    const svg = getByText('Clues').closest('button').querySelector('svg');
    const lines = Array.from(svg.querySelectorAll('line'));
    expect(lines.map((l) => [l.getAttribute('y1'), l.getAttribute('y2')])).toEqual([
      ['4', '4'],
      ['8', '8'],
      ['12', '12'],
    ]);
    expect(lines.map((l) => [l.getAttribute('x1'), l.getAttribute('x2')])).toEqual([
      ['2', '14'],
      ['2', '14'],
      ['2', '9'],
    ]);
  });

  it('ignores a heatmap key in viewToggles (still renders no Heatmap)', () => {
    const props = baseProps({ viewToggles: { symmetry: false, heatmap: true } });
    const { queryByText } = render(<ToolRail {...props} />);
    expect(queryByText('Heatmap')).toBeNull();
  });

  TOOL_IDS.forEach((id, i) => {
    it(`clicking ${TOOL_LABELS[i]} calls onSelectTool('${id}')`, () => {
      const props = baseProps();
      const { getByText } = render(<ToolRail {...props} />);
      fireEvent.click(getByText(TOOL_LABELS[i]));
      expect(props.onSelectTool).toHaveBeenCalledWith(id);
    });
  });

  it('the active tool has the "on" class', () => {
    const props = baseProps({ tool: 'theme' });
    const { getByText } = render(<ToolRail {...props} />);
    expect(getByText('Theme').closest('button')).toHaveClass('on');
    expect(getByText('Grid').closest('button')).not.toHaveClass('on');
  });

  it('clicking Symmetry calls onToggleView("symmetry")', () => {
    const props = baseProps();
    const { getByText } = render(<ToolRail {...props} />);
    fireEvent.click(getByText('Symmetry'));
    expect(props.onToggleView).toHaveBeenCalledWith('symmetry');
  });

  it('viewToggles.symmetry:true puts "on" on the Symmetry button', () => {
    const props = baseProps({ viewToggles: { symmetry: true } });
    const { getByText } = render(<ToolRail {...props} />);
    expect(getByText('Symmetry').closest('button')).toHaveClass('on');
  });

  // Milestone 2 core plan: "a switch beside Symmetry (on by default)" for the live fill check.
  it('renders the Fill check switch right after Symmetry, in the VIEW block', () => {
    const props = baseProps({ viewToggles: { symmetry: false, fillCheck: true } });
    const { container } = render(<ToolRail {...props} />);
    const labels = Array.from(container.querySelectorAll('.xw-toolrail-bottom button')).map((b) => b.textContent);
    expect(labels).toEqual(['Symmetry', 'Fill check']);
  });

  it('clicking Fill check calls onToggleView("fillCheck") and not the symmetry handler\'s argument', () => {
    const props = baseProps({ viewToggles: { symmetry: false, fillCheck: true } });
    const { getByText } = render(<ToolRail {...props} />);
    fireEvent.click(getByText('Fill check'));
    expect(props.onToggleView.mock.calls).toEqual([['fillCheck']]);
  });

  it('viewToggles.fillCheck sets "on" and aria-pressed on the Fill check button only', () => {
    const on = render(<ToolRail {...baseProps({ viewToggles: { symmetry: false, fillCheck: true } })} />);
    expect(on.getByText('Fill check').closest('button')).toHaveClass('on');
    expect(on.getByText('Fill check').closest('button')).toHaveAttribute('aria-pressed', 'true');
    expect(on.getByText('Symmetry').closest('button')).not.toHaveClass('on');
    on.unmount();
    const off = render(<ToolRail {...baseProps({ viewToggles: { symmetry: true, fillCheck: false } })} />);
    expect(off.getByText('Fill check').closest('button')).not.toHaveClass('on');
    expect(off.getByText('Fill check').closest('button')).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders the GRID stats block (total/black/blackPct/fillPct/words)', () => {
    const props = baseProps({ stats: { total: 225, black: 36, blackPct: 16, fillPct: 42, words: 78 } });
    const { container } = render(<ToolRail {...props} />);
    const rows = Array.from(container.querySelectorAll('.xw-rail-stat')).map((el) => el.textContent);
    expect(rows).toEqual(['Total225', 'Black36·16%', 'Filled42%', 'Words78']);
  });

  // --- VIOLATIONS section (Task 8D, F2) ---

  it('renders a .xw-rail-violation row per violation when violations are present', () => {
    const props = baseProps({ violations: ['2-letter word at R3C4', 'Isolated region'] });
    const { container, getByText } = render(<ToolRail {...props} />);
    expect(getByText('2-letter word at R3C4')).toBeInTheDocument();
    expect(getByText('Isolated region')).toBeInTheDocument();
    expect(container.querySelectorAll('.xw-rail-violation')).toHaveLength(2);
    // Label present, no "(unverified)" suffix when unverified is default (false).
    expect(getByText('VIOLATIONS')).toBeInTheDocument();
  });

  it('renders no VIOLATIONS section when violations is empty', () => {
    const props = baseProps({ violations: [] });
    const { container, queryByText } = render(<ToolRail {...props} />);
    expect(container.querySelector('.xw-rail-violation')).toBeNull();
    expect(queryByText(/VIOLATIONS/)).toBeNull();
  });

  it('appends the "(unverified)" suffix to the VIOLATIONS label when unverified is true', () => {
    const props = baseProps({ violations: ['2-letter word at R3C4'], unverified: true });
    const { getByText } = render(<ToolRail {...props} />);
    expect(getByText(/VIOLATIONS/)).toHaveTextContent('(unverified)');
  });
});

// Plan of 2026-12-18, item A: the grid's counts beside the limits of its size, and the tightest entry.
describe('ToolRail counts against the limits', () => {
  const stat = (container, label) =>
    [...container.querySelectorAll('.xw-rail-stat')].find((row) => row.firstChild.textContent === label);
  const LIMITS_15 = { words: 78, black: 38, threeLetter: 20 };

  it('shows each count beside its limit', () => {
    const stats = { total: 225, black: 36, blackPct: 16, fillPct: 42, words: 76, threeLetter: 18, limits: LIMITS_15 };
    const { container } = render(<ToolRail {...baseProps({ stats })} />);
    expect(stat(container, 'Words').lastChild.textContent).toBe('76/78');
    expect(stat(container, 'Black').lastChild.textContent).toBe('36/38');
    expect(stat(container, '3-letter').lastChild.textContent).toBe('18/20');
    expect(container.querySelectorAll('.xw-rail-stat-over')).toHaveLength(0);
  });

  it('a count above its limit is in the warning colour; one at its limit is not', () => {
    const stats = { total: 225, black: 38, blackPct: 17, fillPct: 0, words: 80, threeLetter: 21, limits: LIMITS_15 };
    const { container } = render(<ToolRail {...baseProps({ stats })} />);
    const over = (label) => stat(container, label).lastChild.classList.contains('xw-rail-stat-over');
    expect([over('Words'), over('Black'), over('3-letter')]).toEqual([true, false, true]);
  });

  it('a limit the size does not have leaves the plain count', () => {
    // 11x11 has a black-square limit alone.
    const stats = {
      total: 121, black: 10, blackPct: 8, fillPct: 0, words: 34, threeLetter: 4,
      limits: { words: null, black: 20, threeLetter: null },
    };
    const { container } = render(<ToolRail {...baseProps({ stats })} />);
    expect(stat(container, 'Words').lastChild.textContent).toBe('34');
    expect(stat(container, 'Black').lastChild.textContent).toBe('10/20');
    expect(stat(container, '3-letter').lastChild.textContent).toBe('4');
  });

  it('a size with no limits shows the plain counts, the black squares with their share as before', () => {
    const stats = { total: 169, black: 40, blackPct: 24, fillPct: 0, words: 66, threeLetter: 37, limits: null };
    const { container } = render(<ToolRail {...baseProps({ stats })} />);
    expect(stat(container, 'Words').lastChild.textContent).toBe('66');
    expect(stat(container, 'Black').lastChild.textContent).toBe('40·24%');
    expect(stat(container, '3-letter').lastChild.textContent).toBe('37');
  });

  it('before the counts are in, the words show a dash and there is no 3-letter row', () => {
    const stats = { total: 225, black: 36, blackPct: 16, fillPct: 42, words: null, threeLetter: null, limits: null };
    const { container } = render(<ToolRail {...baseProps({ stats })} />);
    expect(stat(container, 'Words').lastChild.textContent).toBe('–');
    expect(stat(container, '3-letter')).toBeUndefined();
  });

  it('names the tightest entry, and a click on it asks for that entry', () => {
    const onSelectTightest = vi.fn();
    const tightest = { number: 23, direction: 'across', count: 3 };
    const { getByRole } = render(<ToolRail {...baseProps({ tightest, onSelectTightest })} />);
    const button = getByRole('button', { name: 'Tightest entry: 23 Across, 3 words' });
    fireEvent.click(button);
    expect(onSelectTightest).toHaveBeenCalledTimes(1);
  });

  it('writes one word in the singular and thousands with a comma; without a tightest entry, no line', () => {
    const one = render(<ToolRail {...baseProps({ tightest: { number: 4, direction: 'down', count: 1 } })} />);
    expect(one.getByRole('button', { name: 'Tightest entry: 4 Down, 1 word' })).toBeInTheDocument();
    const many = render(<ToolRail {...baseProps({ tightest: { number: 1, direction: 'across', count: 4354 } })} />);
    expect(many.getByRole('button', { name: 'Tightest entry: 1 Across, 4,354 words' })).toBeInTheDocument();
    const none = render(<ToolRail {...baseProps()} />);
    expect(none.container.querySelector('.xw-rail-tightest')).toBeNull();
  });
});

describe('ToolRail counts waiting for their recount', () => {
  const stat = (container, label) =>
    [...container.querySelectorAll('.xw-rail-stat')].find((row) => row.firstChild.textContent === label);
  const stats = (over = {}) => ({
    total: 225, black: 36, blackPct: 16, fillPct: 42, words: 76, threeLetter: 18,
    limits: { words: 78, black: 38, threeLetter: 20 },
    ...over,
  });

  it('greys the word figures while they are outdated, and not the black squares, counted here', () => {
    const { container } = render(<ToolRail {...baseProps({ stats: stats({ outdated: true }) })} />);
    const pending = (label) => stat(container, label).lastChild.classList.contains('xw-rail-stat-pending');
    expect([pending('Words'), pending('3-letter'), pending('Black')]).toEqual([true, true, false]);
  });

  it('greys nothing when they are current', () => {
    const { container } = render(<ToolRail {...baseProps({ stats: stats() })} />);
    expect(container.querySelectorAll('.xw-rail-stat-pending')).toHaveLength(0);
  });
});
