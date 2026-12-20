/**
 * The button under the grid that marks or unmarks the selected word as a theme word. It says which
 * of the two a click will do, and it never takes the focus out of the grid.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ThemeWordButton from '../ThemeWordButton';
import { createEmptyGrid } from '../../../__tests__/fixtures/gridFixtures';

const gridWith = (word, locked) => {
  const grid = createEmptyGrid(5);
  [...word].forEach((letter, c) => {
    grid[0][c] = { ...grid[0][c], letter, isThemeLocked: locked };
  });
  grid[1][1] = { ...grid[1][1], isBlack: true };
  return grid;
};
const show = (over = {}) => {
  const props = {
    grid: gridWith('CRANE', false),
    selectedCell: { row: 0, col: 2, direction: 'across' },
    paused: false,
    onToggle: vi.fn(),
    ...over,
  };
  render(<ThemeWordButton {...props} />);
  return { ...props, button: screen.getByRole('button') };
};

describe('ThemeWordButton', () => {
  it.each([
    ['a word that is not locked', gridWith('CRANE', false), 'Mark as theme word'],
    ['a word with empty squares', gridWith('CR', false), 'Mark as theme word'],
    ['a fully locked word', gridWith('CRANE', true), 'Unmark theme word'],
  ])('%s', (_name, grid, label) => {
    expect(show({ grid }).button).toHaveTextContent(label);
  });

  it('a click passes the selected square and direction', () => {
    const { button, onToggle } = show();
    fireEvent.click(button);
    expect(onToggle.mock.calls).toEqual([[0, 2, 'across']]);
  });

  it('a mouse press is stopped, so the grid keeps the focus', () => {
    expect(fireEvent.mouseDown(show().button)).toBe(false);
  });

  it.each([
    ['nothing is selected', { selectedCell: null }],
    ['a black square is selected', { selectedCell: { row: 1, col: 1, direction: 'across' } }],
    ['editing is paused', { paused: true }],
  ])('off when %s: greyed, not `disabled`, and a click does nothing', (_name, over) => {
    const { button, onToggle } = show(over);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('is not greyed when a click will act or say why not', () => {
    expect(show({ grid: gridWith('CR', false) }).button).not.toHaveAttribute('aria-disabled');
  });
});
