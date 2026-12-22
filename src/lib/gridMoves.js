/**
 * gridMoves: the repair moves, pure functions on the grid and its clue map together
 * (docs/superpowers/plans/2026-12-22-swap-and-flip.md, points 1 to 9). An entry they answer with is
 * `{ row, col, direction, word }`, from its first square. A refused move answers with the grid and the clues
 * it was given and the entries that stand in its way in `blocked`.
 */
import { allSlots, slotAt } from '../hooks/useGridGeometry';
import { clueKey, parseClueKey } from './clues';
import { themeWordAt, withCells, written } from './gridEdits';

const CROSSING = { across: 'down', down: 'across' };
const TURNED = { 'top-bottom': 'down', 'left-right': 'across' };
const SHORTEST_WORD = 3;

const entryOf = ({ cells, pattern }, direction) => ({
  row: cells[0][0],
  col: cells[0][1],
  direction,
  word: pattern,
});

const keyOf = ({ row, col, direction }) => clueKey(row, col, direction);

const inReadingOrder = (a, b) =>
  a.row - b.row || a.col - b.col || (a.direction === b.direction ? 0 : a.direction === 'across' ? -1 : 1);

/** The marked, finished word through (row, col), or null. */
export function finishedThemeWord(grid, row, col, direction) {
  const { status, word, cells } = themeWordAt(grid, row, col, direction);
  return status === 'marked' && !word.includes('?') ? entryOf({ cells, pattern: word }, direction) : null;
}

/** Point 1: the words the selected one can change places with. */
export function swapChoices(grid, row, col, direction) {
  const selected = finishedThemeWord(grid, row, col, direction);
  if (!selected) return [];
  const { across, down } = allSlots(grid);
  return [...across.map((slot) => entryOf(slot, 'across')), ...down.map((slot) => entryOf(slot, 'down'))]
    .filter(
      (entry) =>
        entry.word.length === selected.word.length &&
        keyOf(entry) !== keyOf(selected) &&
        finishedThemeWord(grid, entry.row, entry.col, entry.direction)
    )
    .sort(inReadingOrder);
}

/** `clues` with each key of `moves` (old key to new key) renamed; the same map when none of them has a clue. */
function withMovedClues(clues, moves) {
  if (!Object.keys(clues).some((key) => moves.has(key))) return clues;
  const next = {};
  for (const [key, clue] of Object.entries(clues)) if (!moves.has(key)) next[key] = clue;
  for (const [from, to] of moves) if (from in clues) next[to] = clues[from];
  return next;
}

/** Points 2 to 5: two marked, finished words of one length change places, or the entries that forbid it. */
export function swapThemeWords(grid, clues, first, second) {
  const [a, b] = [first, second].map(({ row, col, direction }) => {
    const slot = slotAt(grid, row, col, direction);
    return { ...entryOf(slot, direction), cells: slot.cells };
  });
  const asEntry = ({ cells: _cells, ...entry }) => entry;
  const refused = (entries) => ({ grid, clues, blocked: entries.sort(inReadingOrder) });

  const letters = new Map();
  for (const [place, word] of [[a, b.word], [b, a.word]]) {
    for (const [i, [r, c]] of place.cells.entries()) {
      const key = `${r},${c}`;
      if (letters.has(key) && letters.get(key).letter !== word[i]) return refused([asEntry(a), asEntry(b)]);
      letters.set(key, { r, c, letter: word[i], crossing: CROSSING[place.direction] });
    }
  }
  const changed = [...letters.values()].filter(({ r, c, letter }) => grid[r][c].letter.toUpperCase() !== letter);

  const theTwo = new Set([keyOf(a), keyOf(b)]);
  const inTheWay = new Map();
  for (const { r, c, crossing } of changed) {
    const slot = slotAt(grid, r, c, crossing);
    const entry = entryOf(slot, crossing);
    if (slot.length < 2 || theTwo.has(keyOf(entry))) continue;
    const typed = slot.cells.some(([rr, cc]) => grid[rr][cc].letter && !grid[rr][cc].isThemeLocked);
    if (typed || finishedThemeWord(grid, r, c, crossing)) inTheWay.set(keyOf(entry), entry);
  }
  if (inTheWay.size > 0) return refused([...inTheWay.values()]);

  return {
    grid: withCells(grid, changed.map(({ r, c, letter }) => [r, c, written(grid[r][c], { letter })])),
    clues: withMovedClues(clues, new Map([[keyOf(a), keyOf(b)], [keyOf(b), keyOf(a)]])),
    blocked: [],
  };
}

/** Points 6 to 8: the grid mirrored top to bottom or left to right, or the finished words it would turn backwards. */
export function flipGrid(grid, clues, axis) {
  const last = grid.length - 1;
  const mirrored = axis === 'top-bottom' ? (r, c) => [last - r, c] : (r, c) => [r, last - c];
  const slots = allSlots(grid);

  const blocked = slots[TURNED[axis]]
    .filter(({ pattern, length }) => {
      const backwards = [...pattern].reverse().join('');
      return length >= SHORTEST_WORD && !pattern.includes('?') && backwards !== pattern;
    })
    .map((slot) => entryOf(slot, TURNED[axis]));
  if (blocked.length > 0) return { grid, clues, blocked };

  // An entry's clue is written after the clues without an entry, so that it wins a shared key.
  const moves = new Map();
  for (const key of Object.keys(clues)) {
    const at = parseClueKey(key);
    if (at && at.row <= last && at.col <= last) moves.set(key, clueKey(...mirrored(at.row, at.col), at.dir));
  }
  for (const direction of ['across', 'down']) {
    for (const { cells } of slots[direction]) {
      const start = direction === TURNED[axis] ? cells[cells.length - 1] : cells[0];
      const key = clueKey(...cells[0], direction);
      moves.delete(key);
      moves.set(key, clueKey(...mirrored(...start), direction));
    }
  }

  return {
    grid: grid.map((row, r) =>
      row.map((here, c) => {
        const [fromRow, fromCol] = mirrored(r, c);
        return { ...grid[fromRow][fromCol], number: here.number, isError: false, isBlocked: false };
      })
    ),
    clues: withMovedClues(clues, moves),
    blocked: [],
  };
}
