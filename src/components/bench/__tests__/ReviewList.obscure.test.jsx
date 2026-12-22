/**
 * The review list's lines for obscure entries that cross (plan 6 of milestone 3, "What must be true",
 * point 10). The route gives rows and columns counted from 0; the screen counts them from 1.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ReviewList from '../ReviewList';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const grid = gridFromRows(['SEA', '###', '...']);
const entry = (number, direction, row, col, word, score) => ({
  number,
  direction,
  row,
  col,
  word,
  score,
  scored_by: 'list',
  in_lists: true,
  theme: false,
  obscure: true,
});

const ESNE = entry(12, 'across', 2, 2, 'ESNE', 35);
const ANOA = entry(5, 'down', 1, 4, 'ANOA', 30);
const ALEE = entry(20, 'across', 8, 6, 'ALEE', 25);
const ERNE = entry(15, 'down', 5, 9, 'ERNE', 20);

const FIRST = 'ESNE (12 Across) and ANOA (5 Down) cross at row 3, column 5. A solver who knows neither cannot get that square.';
const SECOND = 'ALEE (20 Across) and ERNE (15 Down) cross at row 9, column 10. A solver who knows neither cannot get that square.';

const ANSWER = {
  success: true,
  open: 3,
  entries: [ERNE, ALEE, ANOA, ESNE],
  repeats: [],
  obscure_crossings: [
    { row: 2, col: 4, letter: 'N', across: ESNE, down: ANOA },
    { row: 8, col: 9, letter: 'E', across: ALEE, down: ERNE },
  ],
};

async function show(answer) {
  vi.spyOn(api, 'reviewGrid').mockResolvedValue(answer);
  const onSelectEntry = vi.fn();
  render(<ReviewList grid={grid} gridSize={3} wordlists={['comprehensive']} theme={null} onSelectEntry={onSelectEntry} />);
  await screen.findByText('3 entries still open');
  return { onSelectEntry };
}

const textOf = (element) => element.textContent.replace(/\s+/g, ' ').trim();

// The innermost elements whose text answers `matches`: a line counts once, however it is wrapped.
function innermost(matches) {
  const found = screen.queryAllByText((_, element) => matches(textOf(element)));
  return found.filter((element) => !found.some((other) => other !== element && element.contains(other)));
}

const linesReading = (sentence) => innermost((text) => text === sentence);
const crossingLines = () => innermost((text) => text.includes('cannot get that square.'));

const follows = (earlier, later) => Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('ReviewList, obscure entries that cross', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // point 10: one line for each crossing, its wording, rows and columns from 1
  it('shows one line for each crossing', async () => {
    await show(ANSWER);
    expect(linesReading(FIRST)).toHaveLength(1);
    expect(linesReading(SECOND)).toHaveLength(1);
    expect(crossingLines()).toHaveLength(2);
  });

  // point 10: above the entries, under the repeated words
  it('shows the lines under the repeated words and above the entries', async () => {
    const place = ({ number, direction, row, col }) => ({ number, direction, row, col });
    await show({ ...ANSWER, repeats: [{ word: 'SEA', entries: [place(ESNE), place(ALEE)] }] });
    const repeated = screen.getByRole('list', { name: 'Repeated' });
    const entries = screen.getByRole('list', { name: 'Worst first' });
    const lines = crossingLines();
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(follows(repeated, line)).toBe(true);
      expect(repeated.contains(line)).toBe(false);
      expect(follows(line, entries)).toBe(true);
      expect(entries.contains(line)).toBe(false);
    }
  });

  // point 10: a click selects the square, which is the first square of neither entry here
  it('selects the square where the two cross when a line is clicked', async () => {
    const { onSelectEntry } = await show(ANSWER);
    expect(linesReading(FIRST)).toHaveLength(1);
    fireEvent.click(linesReading(FIRST)[0]);
    expect(onSelectEntry).toHaveBeenCalledTimes(1);
    expect(onSelectEntry.mock.calls[0].slice(0, 3)).toEqual([2, 4, 'across']);
    fireEvent.click(linesReading(SECOND)[0]);
    expect(onSelectEntry).toHaveBeenCalledTimes(2);
    expect(onSelectEntry.mock.calls[1].slice(0, 3)).toEqual([8, 9, 'across']);
  });

  // point 10: "With none, no line". An answer with no `obscure_crossings` key has none either.
  // Guards: they pass before the feature is built.
  const { obscure_crossings: _crossings, ...withoutTheKey } = ANSWER;
  it.each([
    ['an empty obscure_crossings', { ...ANSWER, obscure_crossings: [] }],
    ['no obscure_crossings key', withoutTheKey],
  ])('shows no line for an answer with %s', async (_case, answer) => {
    await show(answer);
    expect(screen.getByRole('list', { name: 'Worst first' })).toBeInTheDocument();
    expect(crossingLines()).toHaveLength(0);
    expect(screen.queryByText(/cross at row/)).toBeNull();
  });
});
