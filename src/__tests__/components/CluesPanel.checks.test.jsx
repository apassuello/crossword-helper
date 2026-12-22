/**
 * CluesPanel with the `checks` prop (plan 2026-12-22-clue-checks, points 6 and 7, "What you see"
 * and "Names"): the line under the counts, its two buttons, and the mark under a flagged row.
 */
import React, { useState } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fromCliStrings } from '../../api/gridCodec';
import { clueStatuses } from '../../lib/clues';
import CluesPanel from '../../components/CluesPanel';

const DOT = '·';
const ALL_WELL = 'Every entry has a clue, and none contains its answer.';
const NOT_CHECKED = 'Clues not checked.';
const ANY_LINE = /no clue|contain|for letters|Every entry has a clue|Clues not checked/i;

// 3x3 all white: across rows 0, 1, 2 then down columns 0, 1, 2 (inputs 0 to 5).
const white3 = () => fromCliStrings([['.', '.', '.'], ['.', '.', '.'], ['.', '.', '.']]);
// Black centre. Panel order: 0,0 across; 2,0 across; 0,0 down; 0,2 down (inputs 0 to 3).
const ring = () => fromCliStrings([['.', '.', '.'], ['.', '#', '.'], ['.', '.', '.']]);
const black3 = () => fromCliStrings([['#', '#', '#'], ['#', '#', '#'], ['#', '#', '#']]);

const checksOf = ({ unclued = [], containsAnswer = {}, notCompared = [], marks = containsAnswer } = {}) => ({
  unclued,
  containsAnswer,
  notCompared,
  marks,
});

const keys = (n) => ['0,0,across', '1,0,across', '2,0,across', '0,0,down', '0,1,down', '0,2,down'].slice(0, n);
const flags = (n) => Object.fromEntries(keys(n).map((k) => [k, ['cat']]));

function textOf(text) {
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  return screen.queryAllByText((_, el) => {
    if (norm(el.textContent) !== text) return false;
    return !Array.from(el.children).some((ch) => norm(ch.textContent) === text);
  });
}

const inputs = () => screen.queryAllByPlaceholderText('Write a clue…');
const rowOf = (input) => input.closest('.xw-clue-row');
const button = (name) => screen.getByRole('button', { name });

function props(grid, over = {}) {
  const clues = over.clues || {};
  return {
    grid,
    clues,
    displayStatuses: clueStatuses(grid, clues),
    selectedCell: null,
    editingPaused: false,
    onCommit: vi.fn(() => ({ error: null })),
    onKeep: vi.fn(),
    onDelete: vi.fn(),
    onSelect: vi.fn(),
    ...over,
  };
}

/** The panel with the selection App would keep for it. */
function Walker({ grid, checks, start = null, onSelect }) {
  const [selectedCell, setSelectedCell] = useState(start);
  return (
    <CluesPanel
      {...props(grid, { checks })}
      selectedCell={selectedCell}
      onSelect={(row, col, direction) => {
        onSelect(row, col, direction);
        setSelectedCell({ row, col, direction });
      }}
    />
  );
}

function walk(grid, checks, start) {
  const onSelect = vi.fn();
  const user = userEvent.setup();
  render(<Walker grid={grid} checks={checks} start={start} onSelect={onSelect} />);
  /** Click a part of the line and expect the cursor in input `index`, its entry selected. */
  const click = async (name, index, at) => {
    await user.click(button(name));
    expect(inputs()[index]).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith(...at);
  };
  return { user, onSelect, click };
}

let originalScroll;
beforeEach(() => {
  originalScroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  Element.prototype.scrollIntoView = originalScroll;
});

describe('the line under the counts (point 6)', () => {
  it.each([
    [
      'all three parts, plural',
      { unclued: keys(5), containsAnswer: flags(2), notCompared: keys(3) },
      `5 entries have no clue ${DOT} 2 clues contain their answer ${DOT} 3 clues wait for letters`,
    ],
    [
      'all three parts, singular',
      { unclued: keys(1), containsAnswer: flags(1), notCompared: keys(1) },
      `1 entry has no clue ${DOT} 1 clue contains its answer ${DOT} 1 clue waits for letters`,
    ],
    ['only the entries with no clue', { unclued: keys(2) }, '2 entries have no clue'],
    ['only the flagged clues', { containsAnswer: flags(3) }, '3 clues contain their answer'],
    ['only the waiting clues', { notCompared: keys(2) }, '2 clues wait for letters'],
    [
      'no flagged clue',
      { unclued: keys(1), notCompared: keys(4) },
      `1 entry has no clue ${DOT} 4 clues wait for letters`,
    ],
    ['nothing to report', {}, ALL_WELL],
  ])('reads %s', (_name, given, line) => {
    render(<CluesPanel {...props(white3(), { checks: checksOf(given) })} />);
    expect(textOf(line)).toHaveLength(1);
  });

  it('sits under the counts, above the rows', () => {
    render(<CluesPanel {...props(white3(), { checks: checksOf() })} />);
    const [counts] = textOf(`3 across ${DOT} 3 down`);
    const [line] = textOf(ALL_WELL);
    const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(counts, line)).toBe(true);
    expect(follows(line, inputs()[0])).toBe(true);
  });

  it('makes buttons of the first two parts and not of the third', () => {
    const checks = checksOf({ unclued: keys(2), containsAnswer: flags(1), notCompared: keys(3) });
    render(<CluesPanel {...props(white3(), { checks })} />);
    expect(button('2 entries have no clue')).toBeInTheDocument();
    expect(button('1 clue contains its answer')).toBeInTheDocument();
    expect(textOf(`2 entries have no clue ${DOT} 1 clue contains its answer ${DOT} 3 clues wait for letters`)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /for letters/ })).toBeNull();
  });

  it('counts the flagged clues of the last answer, marked or not', () => {
    const checks = checksOf({ containsAnswer: flags(2), marks: {} });
    const { container } = render(<CluesPanel {...props(white3(), { checks })} />);
    expect(textOf('2 clues contain their answer')).toHaveLength(1);
    expect(container.textContent).not.toContain('Contains its answer');
  });

  it('is absent with no entry in the grid', () => {
    const checks = checksOf();
    const { container, rerender } = render(<CluesPanel {...props(white3(), { checks })} />);
    expect(textOf(ALL_WELL)).toHaveLength(1);
    rerender(<CluesPanel {...props(black3(), { checks })} />);
    expect(container.textContent).not.toMatch(ANY_LINE);
    rerender(<CluesPanel {...props(black3(), { checks: { failed: true } })} />);
    expect(container.textContent).not.toMatch(ANY_LINE);
  });

  it.each([
    ['without the checks prop', {}],
    ['when checks is null', { checks: null }],
  ])('is absent, with every mark, %s', (_name, over) => {
    const clues = { '0,0,across': { text: 'A cat', answer: '???' } };
    const { container } = render(<CluesPanel {...props(white3(), { clues, ...over })} />);
    expect(container.textContent).not.toMatch(ANY_LINE);
  });

  it('reads Clues not checked. after a failure, with no mark', () => {
    const clues = { '0,0,across': { text: 'A cat', answer: '???' } };
    const { container } = render(<CluesPanel {...props(white3(), { clues, checks: { failed: true } })} />);
    expect(textOf(NOT_CHECKED)).toHaveLength(1);
    expect(container.textContent).not.toContain('Contains its answer');
    expect(container.textContent).not.toMatch(/no clue|for letters|Every entry/);
  });
});

describe('the mark under a row', () => {
  const clues = {
    '0,0,across': { text: 'Rose and rose, Rose', answer: '???' },
    '2,0,across': { text: 'Primrose', answer: '???' },
  };

  it('names what the clue holds, under its own row only, and leaves the clue as typed', () => {
    const checks = checksOf({ containsAnswer: { '2,0,across': ['Primrose'] } });
    const { container } = render(<CluesPanel {...props(white3(), { clues, checks })} />);
    const [mark] = textOf('Contains its answer: Primrose');
    expect(rowOf(inputs()[2])).toContainElement(mark);
    expect(container.textContent.match(/Contains its answer/g)).toHaveLength(1);
    expect(inputs()[2]).toHaveValue('Primrose');
  });

  it('is read out with its own field and no other', () => {
    const checks = checksOf({ containsAnswer: { '0,0,across': ['Rose'], '2,0,across': ['Primrose'] } });
    render(<CluesPanel {...props(white3(), { clues, checks })} />);
    expect(inputs()[0]).toHaveAccessibleDescription('Contains its answer: Rose');
    expect(inputs()[2]).toHaveAccessibleDescription('Contains its answer: Primrose');
    expect(inputs()[1]).not.toHaveAttribute('aria-describedby');
  });

  it('stays while a new text is typed and not committed', async () => {
    const checks = checksOf({ containsAnswer: { '2,0,across': ['Primrose'] } });
    render(<CluesPanel {...props(white3(), { clues, checks })} />);
    await userEvent.setup().type(inputs()[2], ' path');
    expect(inputs()[2]).toHaveValue('Primrose path');
    expect(rowOf(inputs()[2]).textContent).toContain('Contains its answer: Primrose');
  });

  it('joins several names with a comma and a space', () => {
    const checks = checksOf({ containsAnswer: { '0,0,across': ['Rose', 'rose'] } });
    render(<CluesPanel {...props(white3(), { clues, checks })} />);
    const [mark] = textOf('Contains its answer: Rose, rose');
    expect(rowOf(inputs()[0])).toContainElement(mark);
  });

  it('is read from marks, not from containsAnswer', () => {
    const checks = checksOf({
      containsAnswer: { '0,0,across': ['Rose'], '2,0,across': ['Primrose'] },
      marks: { '2,0,across': ['Primrose'] },
    });
    const { container } = render(<CluesPanel {...props(white3(), { clues, checks })} />);
    expect(rowOf(inputs()[2]).textContent).toContain('Contains its answer: Primrose');
    expect(rowOf(inputs()[0]).textContent).not.toContain('Contains its answer');
    expect(container.textContent.match(/Contains its answer/g)).toHaveLength(1);
  });
});

describe('a button selects the next such entry (point 7)', () => {
  const NO_CLUE = '3 entries have no clue';

  it('starts at the top with nothing selected, walks in panel order and wraps', async () => {
    const { click } = walk(ring(), checksOf({ unclued: ['0,2,down', '0,0,down', '2,0,across'] }));
    await click(NO_CLUE, 1, [2, 0, 'across']);
    await click(NO_CLUE, 2, [0, 0, 'down']);
    await click(NO_CLUE, 3, [0, 2, 'down']);
    await click(NO_CLUE, 1, [2, 0, 'across']);
  });

  it('goes on from a selected entry that is not one of them', async () => {
    const checks = checksOf({ unclued: ['0,0,across', '2,0,across'] });
    const { click } = walk(white3(), checks, { row: 1, col: 1, direction: 'across' });
    await click('2 entries have no clue', 2, [2, 0, 'across']);
  });

  it('takes the entry through the selected square, in the selected direction', async () => {
    const checks = checksOf({ unclued: ['0,0,across', '1,0,across', '0,1,down', '0,2,down'] });
    const { click } = walk(white3(), checks, { row: 2, col: 1, direction: 'down' });
    await click('4 entries have no clue', 5, [0, 2, 'down']);
  });

  it('passes from the last Across entry to the first Down one', async () => {
    const checks = checksOf({ unclued: ['0,0,across', '0,1,down'] });
    const { click } = walk(white3(), checks, { row: 0, col: 2, direction: 'across' });
    await click('2 entries have no clue', 4, [0, 1, 'down']);
  });

  it('stays on the only one when it is selected', async () => {
    const checks = checksOf({ unclued: ['1,0,across'] });
    const { user, onSelect } = walk(white3(), checks, { row: 1, col: 1, direction: 'across' });
    await user.click(button('1 entry has no clue'));
    expect(inputs()[1]).toHaveFocus();
    onSelect.mock.calls.forEach((call) => expect(call).toEqual([1, 0, 'across']));
  });

  it('goes through the flagged clues from the other button, each button through its own', async () => {
    const checks = checksOf({
      unclued: ['2,0,across'],
      containsAnswer: { '0,2,down': ['cat'], '0,0,across': ['dog'] },
      marks: {},
    });
    const { click } = walk(ring(), checks);
    await click('2 clues contain their answer', 0, [0, 0, 'across']);
    await click('2 clues contain their answer', 3, [0, 2, 'down']);
    await click('2 clues contain their answer', 0, [0, 0, 'across']);
    await click('1 entry has no clue', 1, [2, 0, 'across']);
  });

  it('starts at the top from a square in no entry', async () => {
    const checks = checksOf({ unclued: ['0,0,across', '0,2,down'] });
    const { click } = walk(ring(), checks, { row: 1, col: 0, direction: 'across' });
    await click('2 entries have no clue', 0, [0, 0, 'across']);
  });

  it('does nothing when none of its entries is left', async () => {
    const checks = checksOf({ unclued: ['0,1,across', '9,9,across'] });
    const { user, onSelect } = walk(ring(), checks);
    await user.click(button('2 entries have no clue'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not stop at a key that is no longer an entry', async () => {
    // 9,9 is off the grid; 0,1 across is the middle of the first entry.
    const checks = checksOf({ unclued: ['0,0,across', '0,1,across', '9,9,across', '2,0,across'] });
    const { click } = walk(ring(), checks);
    await click('4 entries have no clue', 0, [0, 0, 'across']);
    await click('4 entries have no clue', 1, [2, 0, 'across']);
    await click('4 entries have no clue', 0, [0, 0, 'across']);
  });
});
