/**
 * The review list (docs/specs/CLI_SPEC.md, `review`): the grid's finished entries, worst first, and
 * the words it repeats, from POST /api/grid/review. The list in the real App is in
 * src/__tests__/App.review.test.jsx.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ReviewList from '../ReviewList';
import { api } from '../../../api/client';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const grid = gridFromRows(['SEA', '###', '...']);
const place = (number, row, col, direction = 'across') => ({ number, direction, row, col });
const entry = (number, row, col, word, score, theme = false) => ({
  ...place(number, row, col),
  word,
  score,
  in_lists: score !== null,
  theme,
});
const ANSWER = {
  success: true,
  open: 3,
  entries: [entry(3, 2, 0, 'ZZQ', null), entry(8, 6, 4, 'TAR', 10), entry(1, 0, 0, 'SEA', 35), entry(7, 6, 0, 'OAK', null, true)],
  repeats: [{ word: 'SEA', entries: [place(1, 0, 0), place(5, 4, 0)] }],
};

function show(answer = ANSWER, props = {}) {
  const ask = vi.spyOn(api, 'reviewGrid').mockResolvedValue(answer);
  const onSelectEntry = vi.fn();
  render(
    <ReviewList grid={grid} gridSize={3} wordlists={['comprehensive']} theme={null} onSelectEntry={onSelectEntry} {...props} />
  );
  return { ask, onSelectEntry };
}

// The buttons of the entries: an entry may have a `never` beside it.
const rows = () =>
  within(screen.getByRole('list', { name: 'Worst first' })).getAllByRole('button', { name: /^\d+ (Across|Down)/ });

describe('ReviewList', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for the review of the grid as it stands, with the ticked lists', async () => {
    const { ask } = show();
    await screen.findByText('3 entries still open');
    expect(ask).toHaveBeenCalledWith({
      grid: [['S', 'E', 'A'], ['#', '#', '#'], ['.', '.', '.']],
      size: 3,
      wordlists: ['comprehensive'],
    });
  });

  it('sends the theme set when the document has one', async () => {
    const theme = { entries: [{ text: 'OAK' }] };
    const { ask } = show(ANSWER, { theme });
    await screen.findByText('3 entries still open');
    expect(ask.mock.calls[0][0].theme).toEqual(theme);
  });

  it.each([
    [0, 'Every entry is finished.'],
    [1, '1 entry still open'],
    [12, '12 entries still open'],
  ])('%i open entries read "%s"', async (open, text) => {
    show({ ...ANSWER, open });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('lists the entries in the order of the answer, worst first', async () => {
    show();
    await screen.findByText('3 entries still open');
    expect(rows().map((b) => b.textContent)).toEqual([
      '3 AcrossZZQin no list',
      '8 AcrossTAR10',
      '1 AcrossSEA35',
      '7 AcrossOAKin no listtheme',
    ]);
  });

  it('names each repeated word with its entries', async () => {
    show();
    const repeats = await screen.findByRole('list', { name: 'Repeated' });
    expect(repeats.textContent).toBe('SEA1 Across5 Across');
  });

  it('has no repeat list when nothing repeats', async () => {
    show({ ...ANSWER, repeats: [] });
    await screen.findByText('3 entries still open');
    expect(screen.queryByRole('list', { name: 'Repeated' })).toBeNull();
  });

  it('says so when no entry is finished', async () => {
    show({ success: true, open: 4, entries: [], repeats: [] });
    expect(await screen.findByText('No entry is finished yet.')).toBeInTheDocument();
  });

  it('a click on an entry selects it on the grid', async () => {
    const { onSelectEntry } = show();
    await screen.findByText('3 entries still open');
    fireEvent.click(rows()[1]);
    expect(onSelectEntry).toHaveBeenCalledWith(6, 4, 'across');
  });

  it('a click on a repeated entry selects it on the grid', async () => {
    const { onSelectEntry } = show();
    const repeats = await screen.findByRole('list', { name: 'Repeated' });
    fireEvent.click(within(repeats).getByRole('button', { name: '5 Across' }));
    expect(onSelectEntry).toHaveBeenCalledWith(4, 0, 'across');
  });

  it('a word in no list does not claim a score', async () => {
    show();
    await screen.findByText('3 entries still open');
    expect(within(rows()[0]).getByText('in no list')).toHaveAttribute('title', 'No ticked list holds this word');
    expect(within(rows()[1]).getByText('10')).toHaveAttribute('title', "The word's score in its list");
  });

  it('a score worked out from the letters does not claim to be from a list', async () => {
    show({
      ...ANSWER,
      entries: [
        { ...entry(8, 6, 4, 'TAR', 10), scored_by: 'letters' },
        { ...entry(1, 0, 0, 'SEA', 35), scored_by: 'list' },
      ],
    });
    await screen.findByText('3 entries still open');
    expect(within(rows()[1]).getByText('35')).toHaveAttribute('title', "The word's score in its list");
    expect(within(rows()[0]).getByText('10')).toHaveAttribute(
      'title',
      "Worked out from the word's letters: no ticked list gives it a score"
    );
  });

  // His ruling "2. b)" of 2026-12-14 (docs/out-of-scope/theme-suggestions-fetched-while-typing.md): a list
  // he works through does not move while he edits. A change outdates the review; a button asks again.
  it('an edit does not ask again: the list stays, marked as out of date', async () => {
    const ask = vi.spyOn(api, 'reviewGrid').mockResolvedValue(ANSWER);
    const props = { gridSize: 3, wordlists: ['comprehensive'], theme: null, onSelectEntry: vi.fn() };
    const { rerender } = render(<ReviewList grid={grid} {...props} />);
    await screen.findByText('3 entries still open');
    rerender(<ReviewList grid={gridFromRows(['SEA', '###', 'TAR'])} {...props} />);
    expect(await screen.findByText('The grid has changed since this review.')).toBeInTheDocument();
    expect(rows()).toHaveLength(4);
    await new Promise((r) => setTimeout(r, 400));
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('Review again asks about the grid as it is now and shows the new answer', async () => {
    let answerNext;
    const ask = vi
      .spyOn(api, 'reviewGrid')
      .mockResolvedValueOnce(ANSWER)
      .mockReturnValueOnce(new Promise((resolve) => { answerNext = resolve; }));
    const props = { gridSize: 3, wordlists: ['comprehensive'], theme: null, onSelectEntry: vi.fn() };
    const { rerender } = render(<ReviewList grid={grid} {...props} />);
    await screen.findByText('3 entries still open');
    rerender(<ReviewList grid={gridFromRows(['SEA', '###', 'TAR'])} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review again' }));
    expect(await screen.findByText('Reviewing the grid…')).toBeInTheDocument();
    expect(rows()).toHaveLength(4);
    expect(ask.mock.calls[1][0].grid[2]).toEqual(['T', 'A', 'R']);
    answerNext({ ...ANSWER, open: 0 });
    expect(await screen.findByText('Every entry is finished.')).toBeInTheDocument();
  });

  it('Review again cannot be pressed while an autofill runs', async () => {
    show(ANSWER, { editingPaused: true });
    await screen.findByText('3 entries still open');
    expect(screen.getByRole('button', { name: 'Review again' })).toBeDisabled();
  });

  it('says why when the review fails', async () => {
    vi.spyOn(api, 'reviewGrid').mockRejectedValue(new Error('Unknown wordlist(s): x'));
    render(<ReviewList grid={grid} gridSize={3} wordlists={['x']} theme={null} onSelectEntry={vi.fn()} />);
    expect(await screen.findByText('The review failed: Unknown wordlist(s): x')).toBeInTheDocument();
  });
});
