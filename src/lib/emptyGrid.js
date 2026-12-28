/**
 * Emptying the grid of its fill, of the black squares too, or inside an area
 * (docs/superpowers/plans/2026-12-28-empty-the-fill.md). Pure; a theme word is a marked one (`themeWordAt`) or one
 * of `kept`, the places `crossword theme placed` gave for the words of the set.
 */
import { allSlots, mirrorOf } from '../hooks/useGridGeometry';
import { endsMarkedThemeWord, runsThrough, themeWordAt, withCells, writeOpenSquares, written } from './gridEdits';

const keyOf = (r, c) => `${r},${c}`;
const nameOf = ({ row, col, direction }) => `${row},${col},${direction}`;
const stepOf = (direction) => (direction === 'down' ? [1, 0] : [0, 1]);
const squaresOf = ({ row, col, direction, length }) => {
  const [dr, dc] = stepOf(direction);
  return Array.from({ length }, (_, i) => [row + i * dr, col + i * dc]);
};
const squaresWhere = (grid, test) =>
  grid.flatMap((row, r) => row.flatMap((cell, c) => (test(cell, r, c) ? [[r, c]] : [])));

/**
 * Rule A of the plan: the black squares that stay, as keys. Those that end a theme word, then those without which
 * an entry of one or two squares would be left, until none is. With symmetry, a black mirror square stays too.
 */
function neededBlacks(grid, kept, symmetryEnabled) {
  const needed = new Set();
  const keep = (r, c) => {
    if (!grid[r]?.[c]?.isBlack) return false;
    const before = needed.size;
    for (const [sr, sc] of symmetryEnabled ? [[r, c], mirrorOf(r, c, grid.length)] : [[r, c]]) {
      if (grid[sr][sc].isBlack) needed.add(keyOf(sr, sc));
    }
    return needed.size > before;
  };

  squaresWhere(grid, (_, r, c) => endsMarkedThemeWord(grid, r, c)).forEach(([r, c]) => keep(r, c));
  for (const place of kept) {
    const [dr, dc] = stepOf(place.direction);
    keep(place.row - dr, place.col - dc);
    keep(place.row + place.length * dr, place.col + place.length * dc);
  }

  const across = grid.map((row, r) => row.map((_, c) => [r, c]));
  const lines = [...across, ...across[0].map((_, c) => across.map((row) => row[c]))];
  let changed = true;
  while (changed) {
    changed = false;
    for (const line of lines) {
      let run = [];
      // The `null` closes the run that reaches the edge.
      for (const square of [...line, null]) {
        if (square && !needed.has(keyOf(...square))) {
          run.push(square);
          continue;
        }
        if (run.length === 1 || run.length === 2) {
          for (const [r, c] of run) if (keep(r, c)) changed = true;
        }
        run = [];
      }
    }
  }
  return needed;
}

/** The places of the marked words of `grid`. */
function markedPlaces(grid) {
  return Object.entries(allSlots(grid)).flatMap(([direction, slots]) =>
    slots
      .map(({ cells: [[row, col]], length }) => ({ row, col, direction, length }))
      .filter(({ row, col }) => themeWordAt(grid, row, col, direction).status === 'marked')
  );
}

/**
 * What emptying would do, or `null` when no square would change. `rect` `{ top, left, bottom, right }`, ends
 * included, empties inside it only and leaves the black squares, whatever `blacks` says.
 */
export function planEmpty(grid, { kept = [], blacks = false, rect = null, symmetryEnabled } = {}) {
  const inRect = ([r, c]) => !rect || (r >= rect.top && r <= rect.bottom && c >= rect.left && c <= rect.right);
  const keptSquares = new Set(kept.flatMap(squaresOf).map(([r, c]) => keyOf(r, c)));
  const emptied = squaresWhere(
    grid,
    (cell, r, c) =>
      !cell.isBlack && cell.letter && !cell.isThemeLocked && !keptSquares.has(keyOf(r, c)) && inRect([r, c])
  );
  const needed = blacks && !rect ? neededBlacks(grid, kept, symmetryEnabled) : null;
  const opened = needed ? squaresWhere(grid, (cell, r, c) => cell.isBlack && !needed.has(keyOf(r, c))) : [];
  if (emptied.length === 0 && opened.length === 0) return null;

  const marked = markedPlaces(grid);
  const markedNames = new Set(marked.map(nameOf));
  const lettersOf = (place) => squaresOf(place).map(([r, c]) => grid[r][c].letter).join('').toUpperCase();
  // By place: two entries of one word are given the same one.
  const unmarked = new Map(
    kept
      .filter((place) => !markedNames.has(nameOf(place)) && squaresOf(place).some(inRect))
      .map((place) => [nameOf(place), lettersOf(place)])
  );
  return {
    emptied,
    opened,
    keptBlacks: needed ? needed.size : 0,
    words: marked.filter((place) => squaresOf(place).some(inRect)).length + unmarked.size,
    unmarked: [...unmarked.values()],
  };
}

/**
 * `plan` written, under the common rule of `gridEdits`. Verify's red goes too, as after Clean, from every run of the
 * new grid that holds a written square; a square only unflagged is not the user's, so it keeps its autofill mark.
 */
export function writeEmptied(grid, { emptied, opened }) {
  const erased = emptied.map(([r, c]) => [r, c, written(grid[r][c], { letter: '' })]);
  const after = writeOpenSquares(erased.length ? withCells(grid, erased) : grid, opened);
  const unflagged = [...runsThrough(after, [...emptied, ...opened])]
    .map((key) => key.split(',').map(Number))
    .filter(([r, c]) => after[r][c].isError)
    .map(([r, c]) => [r, c, { ...after[r][c], isError: false }]);
  return unflagged.length ? withCells(after, unflagged) : after;
}

const squares = (count, kind = '') => `${count} ${kind}square${count === 1 ? '' : 's'}`;

const deeds = ({ emptied, opened }, empty, open) =>
  [
    emptied.length > 0 && `${empty} ${squares(emptied.length)}`,
    opened.length > 0 && `${open} ${squares(opened.length, 'black ')}`,
  ]
    .filter(Boolean)
    .join(' and ');

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The text of the confirm. */
export function emptyQuestion(plan) {
  const { keptBlacks, words, unmarked } = plan;
  const blacksToo = keptBlacks > 0 ? `, and ${squares(keptBlacks, 'black ')}` : '';
  return [
    `${capital(deeds(plan, 'empty', 'open'))}?`,
    words > 0 && `${words} theme word${words === 1 ? ' stays' : 's stay'}${blacksToo}.`,
    unmarked.length > 0 && `Kept though not marked: ${unmarked.join(', ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** The text of the toast once `plan` is written. */
export const emptiedMessage = (plan) => `${capital(deeds(plan, 'emptied', 'opened'))}.`;
