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

  const oneUnlocked = () => {
    const grid = gridWith('CRA', true);
    grid[0][2] = { ...grid[0][2], isThemeLocked: false };
    return grid;
  };

  // The entry of row 0 is five squares long, so a run of two or three in it leaves it unfinished.
  it.each([
    ['a locked run of three, on it', gridWith('CRA', true), 1, 'Unmark theme word'],
    ['a locked run of three, on the empty square after it', gridWith('CRA', true), 3, 'Unmark theme word'],
    ['a locked run of three, with an empty square between', gridWith('CRA', true), 4, 'Mark as theme word'],
    ['a locked run of two, on it', gridWith('CR', true), 1, 'Mark as theme word'],
    ['a locked run of two, on the empty square after it', gridWith('CR', true), 2, 'Mark as theme word'],
    ['a run with one square unlocked, on it', oneUnlocked(), 1, 'Mark as theme word'],
    ['a run with one square unlocked, on the empty square after it', oneUnlocked(), 3, 'Mark as theme word'],
  ])('%s', (_name, grid, col, label) => {
    expect(show({ grid, selectedCell: { row: 0, col, direction: 'across' } }).button).toHaveTextContent(label);
  });

  it('a locked run going down, on the empty square under it', () => {
    const grid = createEmptyGrid(5);
    [0, 1, 2].forEach((r) => {
      grid[r][0] = { ...grid[r][0], letter: 'CRA'[r], isThemeLocked: true };
    });
    const { button } = show({ grid, selectedCell: { row: 3, col: 0, direction: 'down' } });
    expect(button).toHaveTextContent('Unmark theme word');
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
    ['a black square with no letter before it is selected', { selectedCell: { row: 1, col: 1, direction: 'across' } }],
    ['editing is paused', { paused: true }],
  ])('off when %s: greyed, not `disabled`, and a click does nothing', (_name, over) => {
    const { button, onToggle } = show(over);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onToggle).not.toHaveBeenCalled();
  });

  /** A 5×5 of `rows`: a capital is a locked letter, a small one a letter that is not, `#` a black square. */
  const gridOf = (...rows) => {
    const grid = createEmptyGrid(5);
    rows.forEach((text, r) =>
      [...text].forEach((ch, c) => {
        if (ch === '#') grid[r][c] = { ...grid[r][c], isBlack: true };
        else if (ch !== '.') {
          grid[r][c] = { ...grid[r][c], letter: ch.toUpperCase(), isThemeLocked: ch === ch.toUpperCase() };
        }
      })
    );
    return grid;
  };

  it.each([
    ['after a locked word', gridOf('CRA#.'), [0, 3, 'across'], 'Unmark theme word'],
    ['after a word that is not locked', gridOf('cra#.'), [0, 3, 'across'], 'Mark as theme word'],
    ['after a locked run that stops short on its other side', gridOf('.CRA#'), [0, 4, 'across'], 'Unmark theme word'],
    ['after two letters', gridOf('ab#..'), [0, 2, 'across'], 'Mark as theme word'],
    ['under a locked word', gridOf('C', 'R', 'A', '#'), [3, 0, 'down'], 'Unmark theme word'],
    ['under a letter, going down', gridOf('.r...', '.#...'), [1, 1, 'down'], 'Mark as theme word'],
  ])('a black square %s counts as that letter', (_name, grid, [row, col, direction], label) => {
    const { button, onToggle } = show({ grid, selectedCell: { row, col, direction } });
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveTextContent(label);
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another black square', gridOf('cra##'), [0, 4]],
    ['an empty square', gridOf('CR.#.'), [0, 3]],
    ['the edge', gridOf('#cra.'), [0, 0]],
  ])('off on a black square with %s before it', (_name, grid, [row, col]) => {
    const { button, onToggle } = show({ grid, selectedCell: { row, col, direction: 'across' } });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveTextContent('Mark as theme word');
    fireEvent.click(button);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('is not greyed when a click will act or say why not', () => {
    expect(show({ grid: gridWith('CR', false) }).button).not.toHaveAttribute('aria-disabled');
  });
});
