/**
 * The review list's count of obscure words and the mark on their rows (plan of 2026-12-27, obscure count,
 * "What must be true in slice 1", rules 1 to 5). The panel reads `obscure` and `obscure_crossings` from the
 * answer (docs/specs/CLI_SPEC.md, `review`); it does not work out what is obscure.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import ReviewList from '../ReviewList';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const grid = gridFromRows(['SEA', '###', '...']);
const entry = (number, direction, row, col, word, score, extra = {}) => ({
  number,
  direction,
  row,
  col,
  word,
  score,
  scored_by: score === null ? null : 'list',
  in_lists: score !== null,
  theme: false,
  rejected: false,
  obscure: false,
  ...extra,
});
const crossing = (row, col, letter, across, down) => ({ row, col, letter, across, down });
const answerOf = (entries, obscure_crossings = []) => ({
  success: true,
  open: 3,
  entries,
  repeats: [],
  obscure_crossings,
});

const ESNE = entry(12, 'across', 2, 2, 'ESNE', 35, { obscure: true });
const ANOA = entry(5, 'down', 1, 4, 'ANOA', 30, { obscure: true });
const ALEE = entry(20, 'across', 8, 6, 'ALEE', 25, { obscure: true });
const ERNE = entry(15, 'down', 5, 9, 'ERNE', 20, { obscure: true });
const SEA = entry(1, 'across', 0, 0, 'SEA', 70);
const TAR = entry(8, 'across', 6, 4, 'TAR', 55);
const OAK = entry(7, 'across', 6, 0, 'OAK', null, { theme: true });
const FIRST_CROSSING = crossing(2, 4, 'N', ESNE, ANOA);
const SECOND_CROSSING = crossing(8, 9, 'E', ALEE, ERNE);

// Four obscure words among seven entries, two squares.
const ANSWER = answerOf([ERNE, ALEE, ANOA, ESNE, TAR, SEA, OAK], [FIRST_CROSSING, SECOND_CROSSING]);
const LINE = '4 obscure words, 2 squares where two cross.';

// `count` obscure words and `squares` squares, among three words that are not obscure.
function generated(count, squares) {
  const letter = (i) => String.fromCharCode(65 + i);
  const obscure = Array.from({ length: count }, (_, i) =>
    entry(100 + i, i % 2 ? 'down' : 'across', i, 0, `QQ${letter(i)}`, 10 + i, { obscure: true })
  );
  const crossings = Array.from({ length: squares }, (_, i) =>
    crossing(i, i + 1, 'Q', obscure[0], obscure[1])
  );
  return answerOf([...obscure, TAR, SEA, OAK], crossings);
}

const PROPS = { gridSize: 3, wordlists: ['comprehensive'], theme: null };

async function show(answer) {
  const ask = vi.spyOn(api, 'reviewGrid').mockResolvedValue(answer);
  const props = { ...PROPS, onSelectEntry: vi.fn() };
  const view = render(<ReviewList grid={grid} {...props} />);
  await screen.findByText('3 entries still open');
  const outdate = async () => {
    view.rerender(<ReviewList grid={gridFromRows(['SEA', '###', 'TAR'])} {...props} />);
    await screen.findByText('The grid has changed since this review.');
  };
  return { ...view, ask, outdate };
}

const textOf = (element) => (element ? element.textContent.replace(/\s+/g, ' ').trim() : null);
const countLines = (container) => [...container.querySelectorAll('p.xw-review-obscure')];
const countLine = (container) => countLines(container)[0] ?? null;
const marks = (element) => [...element.querySelectorAll('span.xw-review-obscure-mark')];
const follows = (earlier, later) => Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

const worstFirst = () => screen.getByRole('list', { name: 'Worst first' });
// The buttons of the entries: an entry may have a `never` beside it.
const rows = () => within(worstFirst()).getAllByRole('button', { name: /^\d+ (Across|Down)/ });
const rowOf = (word) => within(worstFirst()).getByText(word).closest('button');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReviewList, the line that counts the obscure words', () => {
  it.each([
    ['several words and several squares', 4, 2, '4 obscure words, 2 squares where two cross.'],
    ['two-figure counts', 15, 9, '15 obscure words, 9 squares where two cross.'],
    ['one word in the singular', 1, 0, '1 obscure word.'],
    ['two words in the plural, one square in the singular', 2, 1, '2 obscure words, 1 square where two cross.'],
    ['obscure words and no square', 3, 0, '3 obscure words.'],
  ])('says %s', async (_case, words, squares, sentence) => {
    const { container } = await show(generated(words, squares));
    expect(countLines(container).map(textOf)).toEqual([sentence]);
  });

  it('counts an obscure word once for each entry that holds it', async () => {
    const again = entry(30, 'across', 10, 0, 'ESNE', 35, { obscure: true });
    const { container } = await show(answerOf([ESNE, again, SEA]));
    expect(textOf(countLine(container))).toBe('2 obscure words.');
  });

  it('takes the number of squares from obscure_crossings, whatever the entries suggest', async () => {
    const squares = [FIRST_CROSSING, SECOND_CROSSING, crossing(10, 3, 'A', ESNE, ANOA)];
    const { container } = await show(answerOf([ESNE, TAR, SEA], squares));
    expect(textOf(countLine(container))).toBe('1 obscure word, 3 squares where two cross.');
  });

  it('counts by the obscure field alone, not by the score or the lists', async () => {
    const unlisted = entry(3, 'across', 4, 0, 'ZZQ', null);
    const weak = entry(4, 'across', 5, 0, 'ADO', 5);
    const strong = entry(9, 'across', 7, 0, 'EEL', 90, { obscure: true });
    const { container } = await show(answerOf([unlisted, weak, strong]));
    expect(textOf(countLine(container))).toBe('1 obscure word.');
  });

  it('stands under the first line, above Review again and above the lists', async () => {
    const { container } = await show(ANSWER);
    const line = countLine(container);
    expect(line).not.toBeNull();
    expect(follows(screen.getByRole('status'), line)).toBe(true);
    expect(screen.getByRole('status').contains(line)).toBe(false);
    expect(follows(line, screen.getByRole('button', { name: 'Review again' }))).toBe(true);
    expect(follows(line, worstFirst())).toBe(true);
    expect(worstFirst().contains(line)).toBe(false);
  });

  it('is not a live region', async () => {
    const { container } = await show(ANSWER);
    const line = countLine(container);
    expect(line).not.toBeNull();
    expect(line.closest('[role="status"], [role="alert"], [role="log"], [aria-live], output')).toBeNull();
    expect(line.querySelector('[role="status"], [role="alert"], [role="log"], [aria-live], output')).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('leaves the first line as the only status of the panel', async () => {
    await show(ANSWER);
    expect(screen.getAllByRole('status').map(textOf)).toEqual(['3 entries still open']);
  });

  it.each([
    ['entries that are not obscure', answerOf([TAR, SEA, OAK])],
    [
      'many entries, weak and unlisted ones among them, none marked obscure',
      answerOf([
        entry(3, 'across', 4, 0, 'ZZQ', null),
        ...Array.from({ length: 20 }, (_, i) => entry(40 + i, 'down', i, 1, `AB${String.fromCharCode(65 + i)}`, 10 + i)),
      ]),
    ],
    ['no entry at all', answerOf([])],
  ])('is absent for an answer with %s', async (_case, answer) => {
    const { container } = await show(answer);
    expect(countLines(container)).toHaveLength(0);
    expect(screen.queryByText(/obscure word/)).toBeNull();
  });

  it('is absent while there is no answer yet', () => {
    vi.spyOn(api, 'reviewGrid').mockReturnValue(new Promise(() => {}));
    const { container } = render(<ReviewList grid={grid} {...PROPS} onSelectEntry={vi.fn()} />);
    expect(countLines(container)).toHaveLength(0);
    expect(screen.queryByText(/obscure word/)).toBeNull();
  });

  it('is absent when the review fails and there is no answer', async () => {
    vi.spyOn(api, 'reviewGrid').mockRejectedValue(new Error('no list'));
    const { container } = render(<ReviewList grid={grid} {...PROPS} onSelectEntry={vi.fn()} />);
    await screen.findByText('The review failed: no list');
    expect(countLines(container)).toHaveLength(0);
    expect(screen.queryByText(/obscure word/)).toBeNull();
  });

  it('counts no square for an answer without obscure_crossings', async () => {
    const { obscure_crossings: _absent, ...answer } = answerOf([ESNE, ANOA, SEA]);
    const { container } = await show(answer);
    expect(countLines(container).map(textOf)).toEqual(['2 obscure words.']);
  });

  it('stays, with the lists, while the panel asks again', async () => {
    const { container, ask } = await show(ANSWER);
    ask.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'Review again' }));
    await screen.findByText('Reviewing the grid…');
    expect(ask).toHaveBeenCalledTimes(2);
    expect(countLines(container).map(textOf)).toEqual([LINE]);
    expect(rows()).toHaveLength(7);
  });

  it('stays, with the lists, when the grid has changed since the review', async () => {
    const { container, ask, outdate } = await show(ANSWER);
    await outdate();
    expect(countLines(container).map(textOf)).toEqual([LINE]);
    expect(follows(screen.getByRole('status'), countLine(container))).toBe(true);
    expect(follows(countLine(container), worstFirst())).toBe(true);
    expect(rows()).toHaveLength(7);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('ReviewList, the mark on an obscure entry', () => {
  const UNLISTED = entry(3, 'across', 4, 0, 'ZZQ', null, { obscure: true });
  const MARKED = answerOf([UNLISTED, ERNE, TAR, ESNE, SEA, OAK]);

  it('is on each obscure entry and on no other', async () => {
    const { container } = await show(MARKED);
    expect(rows().map((row) => marks(row).length)).toEqual([1, 1, 0, 1, 0, 0]);
    expect(marks(container)).toHaveLength(3);
  });

  it('reads "obscure" and says in its title what that means', async () => {
    await show(MARKED);
    const [mark] = marks(rowOf('ESNE'));
    expect(mark?.textContent).toBe('obscure');
    expect(mark).toHaveAttribute('title', "In none of your lists, or under 40 in a list's own scores");
  });

  it.each([
    ['ESNE', '35'],
    ['ZZQ', 'in no list'],
  ])('stands inside the button of %s, after its score "%s"', async (word, score) => {
    await show(MARKED);
    const row = rowOf(word);
    const [mark] = marks(row);
    expect(mark).toBeDefined();
    expect(follows(within(row).getByText(score), mark)).toBe(true);
  });

  it('follows the obscure field, not the score or the lists', async () => {
    const unlisted = entry(3, 'across', 4, 0, 'ZZQ', null);
    const weak = entry(4, 'across', 5, 0, 'ADO', 5);
    const strong = entry(9, 'across', 7, 0, 'EEL', 90, { obscure: true });
    await show(answerOf([unlisted, weak, strong]));
    expect(rows().map((row) => marks(row).length)).toEqual([0, 0, 1]);
  });

  it('stays on the entries when the grid has changed since the review', async () => {
    const { outdate } = await show(MARKED);
    await outdate();
    expect(rows().map((row) => marks(row).length)).toEqual([1, 1, 0, 1, 0, 0]);
  });
});

describe('ReviewList, what the count and the mark leave as it was', () => {
  it('keeps the first line, Repeated, the crossing lines, the order and the theme mark', async () => {
    const place = ({ number, direction, row, col }) => ({ number, direction, row, col });
    const { container } = await show({ ...ANSWER, repeats: [{ word: 'SEA', entries: [place(SEA), place(TAR)] }] });
    expect(textOf(screen.getByRole('status'))).toBe('3 entries still open');
    expect(screen.getByRole('list', { name: 'Repeated' }).textContent).toBe('SEA1 Across8 Across');
    // The innermost elements that read as the line: a line counts once, however it is wrapped.
    const sentence =
      'ESNE (12 Across) and ANOA (5 Down) cross at row 3, column 5. A solver who knows neither cannot get that square.';
    const found = screen.queryAllByText((_, element) => textOf(element) === sentence);
    expect(found.filter((e) => !found.some((other) => other !== e && e.contains(other)))).toHaveLength(1);
    expect(screen.getByText(/ALEE \(20 Across\) and ERNE \(15 Down\) cross at row 9, column 10\./)).toBeInTheDocument();
    expect(rows().map((row) => row.textContent.match(/ERNE|ALEE|ANOA|ESNE|TAR|SEA|OAK/)[0])).toEqual(
      ['ERNE', 'ALEE', 'ANOA', 'ESNE', 'TAR', 'SEA', 'OAK']
    );
    expect(within(rowOf('OAK')).getByText('theme')).toBeInTheDocument();
    expect(marks(rowOf('OAK'))).toHaveLength(0);
    expect(countLines(container).map(textOf)).toEqual([LINE]);
  });

  it('keeps never and rejected on obscure entries, with the mark outside never', async () => {
    const rejected = entry(2, 'across', 3, 0, 'SELES', -5, { obscure: true, rejected: true });
    await show(answerOf([rejected, ESNE]));
    const never = screen.getByRole('button', { name: 'Never offer ESNE again' });
    expect(never.textContent).toBe('never');
    expect(screen.queryByRole('button', { name: 'Never offer SELES again' })).toBeNull();
    expect(within(rowOf('SELES').closest('li')).getByText('rejected')).toBeInTheDocument();
    expect(marks(never)).toHaveLength(0);
    expect(marks(rowOf('ESNE'))).toHaveLength(1);
  });
});

describe('ReviewList, the status of an outdated answer', () => {
  it('leaves the first line as the only status of the outdated panel', async () => {
    const { outdate } = await show(ANSWER);
    await outdate();
    expect(screen.getAllByRole('status').map(textOf)).toEqual(['The grid has changed since this review.']);
  });
});
