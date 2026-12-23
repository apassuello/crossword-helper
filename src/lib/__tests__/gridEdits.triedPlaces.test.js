/**
 * The writer of the places the assistant tried (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md,
 * section C, point 25), under the common rule of gridEdits.js. Places count from 0.
 */
import { describe, it, expect } from 'vitest';
import { writeTriedPlaces } from '../gridEdits';

/** A grid of `size` as the app holds it, with `edits` by "row,col". */
const gridOf = (edits = {}, size = 7) =>
  Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => ({
      letter: '',
      isBlack: false,
      isThemeLocked: false,
      isAutofilled: false,
      isBlocked: false,
      number: null,
      ...edits[`${row},${col}`],
    }))
  );
const place = (word, row, col, direction, blackSquares = []) => ({ word, row, col, direction, black_squares: blackSquares });

/** Every square that holds a letter or is black, as "letter", "letter!" when theme locked, or "#". */
function held(grid) {
  const found = {};
  grid.forEach((cells, row) =>
    cells.forEach((cell, col) => {
      if (cell.isBlack) found[`${row},${col}`] = '#';
      else if (cell.letter || cell.isThemeLocked) found[`${row},${col}`] = `${cell.letter}${cell.isThemeLocked ? '!' : ''}`;
    })
  );
  return found;
}

describe('writeTriedPlaces', () => {
  it.each([
    ['across', place('HAIL', 1, 2, 'across'), { '1,2': 'H!', '1,3': 'A!', '1,4': 'I!', '1,5': 'L!' }],
    ['down', place('HAIL', 1, 2, 'down'), { '1,2': 'H!', '2,2': 'A!', '3,2': 'I!', '4,2': 'L!' }],
  ])('writes a word %s with a theme lock on every letter', (_, tried, expected) => {
    expect(held(writeTriedPlaces(gridOf(), [tried]))).toEqual(expected);
  });

  it('writes every word and every black square, and no black square that was not listed', () => {
    const after = writeTriedPlaces(gridOf(), [
      // No listed square is the mirror square of another: the writer mirrors nothing.
      place('HAIL', 1, 2, 'down', [[0, 2], [5, 2]]),
      place('FOG', 6, 0, 'across', [[6, 3]]),
    ]);
    expect(held(after)).toEqual({
      '1,2': 'H!',
      '2,2': 'A!',
      '3,2': 'I!',
      '4,2': 'L!',
      '6,0': 'F!',
      '6,1': 'O!',
      '6,2': 'G!',
      '0,2': '#',
      '5,2': '#',
      '6,3': '#',
    });
  });

  it('writes a letter two words share once, and both words whole', () => {
    const after = writeTriedPlaces(gridOf(), [place('CAT', 0, 0, 'across'), place('TEA', 0, 2, 'down')]);
    expect(held(after)).toEqual({ '0,0': 'C!', '0,1': 'A!', '0,2': 'T!', '1,2': 'E!', '2,2': 'A!' });
  });

  it('writes the letters that stood there already too: locked, the user’s own, and no longer red', () => {
    const before = gridOf({ '1,2': { letter: 'H', isAutofilled: true, isBlocked: true }, '1,3': { isBlocked: true } });
    const after = writeTriedPlaces(before, [place('HAIL', 1, 2, 'across', [[1, 6]])]);
    for (const [row, col] of [[1, 2], [1, 3], [1, 4], [1, 5], [1, 6]]) {
      expect(after[row][col], `square ${row},${col}`).not.toBe(before[row][col]);
      expect(after[row][col], `square ${row},${col}`).toMatchObject({ isAutofilled: false, isBlocked: false });
    }
    expect(after[1][2]).toMatchObject({ letter: 'H', isThemeLocked: true });
    expect(after[1][6]).toMatchObject({ isBlack: true, letter: '' });
  });

  it('leaves the other squares as the objects they were, and does not touch the grid it was given', () => {
    const before = gridOf({ '4,4': { letter: 'Q', isAutofilled: true, number: 3 } });
    const copy = structuredClone(before);
    const after = writeTriedPlaces(before, [place('HAIL', 1, 2, 'across', [[6, 6]])]);
    expect(before).toEqual(copy);
    expect(after).not.toBe(before);
    const written = new Set(['1,2', '1,3', '1,4', '1,5', '6,6']);
    before.forEach((cells, row) =>
      cells.forEach((cell, col) => {
        if (!written.has(`${row},${col}`)) expect(after[row][col], `square ${row},${col}`).toBe(cell);
      })
    );
  });

  it('with no place gives back the grid it was given', () => {
    const before = gridOf();
    expect(writeTriedPlaces(before, [])).toBe(before);
  });
});
