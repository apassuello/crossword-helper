/**
 * gridEdits — pure grid writers (novice-readiness spec 0.2.7 §3.7 (S5); §2.3
 * "Red cells").
 *
 * Common rule: every cell a writer WRITES is a new object with
 * `isAutofilled: false` (the user, not autofill, now owns it — even when the
 * letter is unchanged) and `isBlocked: false` (an edit clears red on the edited
 * cell only). Cells a writer does not write are the input's own objects. No
 * writer mutates its input grid or its cells; a writer that writes nothing
 * returns its input grid (same reference).
 */
import { normalizeCell } from '../api/gridCodec';
import { mirrorOf } from '../hooks/useGridGeometry';

/** A user-written copy of `cell`: `changes` applied, autofill and red cleared. */
function written(cell, changes) {
  return { ...cell, ...changes, isAutofilled: false, isBlocked: false };
}

/** Copy of `grid` with the cells at `updates` ([row, col, newCell]) replaced. */
function withCells(grid, updates) {
  const next = grid.map((row) => [...row]);
  for (const [r, c, cell] of updates) next[r][c] = cell;
  return next;
}

/** Type a letter (or erase with ''). A black cell is not written. */
export function writeLetter(grid, row, col, letter) {
  if (grid[row][col].isBlack) return grid;
  return withCells(grid, [
    [row, col, written(grid[row][col], { letter: letter.toUpperCase() })],
  ]);
}

/**
 * novice-readiness spec 0.2.7 §3.3 (G7): false when the cell, or with symmetry
 * its mirror partner, is theme-locked. Out of range -> false. With symmetry off
 * the partner is never consulted; the centre cell's partner is itself.
 */
export function canToggleBlack(grid, row, col, symmetryEnabled) {
  const at = (r, c) => grid[r] && grid[r][c];
  const cell = at(row, col);
  if (!cell || cell.isThemeLocked) return false;
  if (symmetryEnabled) {
    const [pr, pc] = mirrorOf(row, col, grid.length);
    const partner = at(pr, pc);
    if (!partner || partner.isThemeLocked) return false;
  }
  return true;
}

/**
 * novice-readiness spec 0.2.7 §3.2 (#55): true if any cell has a letter or is
 * black. A null grid -> false. (Whether replacing the document would lose work is
 * `documentHasContent`.)
 */
export function gridHasContent(grid) {
  if (!grid) return false;
  return grid.some((row) => row.some((cell) => cell.letter || cell.isBlack));
}

/**
 * Implements Decision 5 (clue-authoring spec 0.1.4, section 1), section 4.5 "Replacement
 * confirm": true if the grid has content or there is at least one clue, i.e. replacing the
 * document would lose work. An absent clue map counts as `{}`. A theme set counts as content too
 * (Decision 6, milestone-1 spec, section 3: a theme change is unsaved work); a `theme` that is no
 * set (Decision 7) does not.
 */
export function documentHasContent(grid, clues, theme) {
  return gridHasContent(grid) || Object.keys(clues || {}).length > 0 || themeSetOf(theme) !== null;
}

/**
 * Implements Decision 7 (milestone-1 spec, section 3): a `theme` is a set only when it is an object
 * whose `entries` is a non-empty array of objects that each hold a string `text`. Anything else is
 * no set, and `themeSetOf` answers `null` for it; a valid value is returned as it is, so keys a
 * later slice adds to the object ride along.
 */
export function themeSetOf(theme) {
  if (theme === null || typeof theme !== 'object' || Array.isArray(theme)) return null;
  const { entries } = theme;
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const wellFormed = entries.every(
    (e) => e !== null && typeof e === 'object' && typeof e.text === 'string'
  );
  return wellFormed ? theme : null;
}

/** The words of a theme set, in loading order; `[]` for no set. */
export function themeWordsOf(themeSet) {
  return themeSet ? themeSet.entries.map((e) => e.text) : [];
}

/**
 * Decision 1 (milestone-1 spec, section 3): the set a loaded list becomes, one object per word,
 * in loading order; no set for an empty list.
 */
export function themeSetFromWords(words) {
  return Array.isArray(words) && words.length > 0 ? { entries: words.map((text) => ({ text })) } : null;
}

/** Flip black on (row, col) and, with symmetry, on its 180-degree partner. */
export function writeToggleBlack(grid, row, col, symmetryEnabled) {
  const size = grid.length;
  const isBlack = !grid[row][col].isBlack;
  const toggled = (cell) =>
    written(cell, { isBlack, letter: isBlack ? '' : cell.letter });
  const updates = [[row, col, toggled(grid[row][col])]];
  if (symmetryEnabled) {
    const symRow = size - 1 - row;
    const symCol = size - 1 - col;
    updates.push([symRow, symCol, toggled(grid[symRow][symCol])]);
  }
  return withCells(grid, updates);
}

/** Flip the theme lock on (row, col). A black cell is not written. */
export function writeToggleThemeLock(grid, row, col) {
  const cell = grid[row][col];
  if (cell.isBlack) return grid;
  return withCells(grid, [
    [row, col, written(cell, { isThemeLocked: !cell.isThemeLocked })],
  ]);
}

/**
 * novice-readiness spec 0.2.7 §3.5 (#62, G6): place a Search result. Walks
 * `word[i]` along `selectedCell.direction` from (row, col), stopping at the first
 * black square or the grid edge. A theme-locked cell is skipped (it keeps its
 * content and consumes `word[i]`) and the walk continues past it. Every other
 * cell is written as a new object (the common rule above); the input grid and its
 * cells are never mutated. Nothing written -> the input grid itself.
 */
export function writePatternWord(grid, selectedCell, word) {
  const { row, col, direction } = selectedCell;
  const size = grid.length;
  const updates = [];
  for (let i = 0; i < word.length; i++) {
    const r = direction === 'across' ? row : row + i;
    const c = direction === 'across' ? col + i : col;
    if (r >= size || c >= size) break;
    const cell = grid[r][c];
    if (cell.isBlack) break;
    if (cell.isThemeLocked) continue;
    updates.push([r, c, written(cell, { letter: word[i] })]);
  }
  return updates.length ? withCells(grid, updates) : grid;
}

/** The fields a theme apply writes: `letter`, `isBlack`, `isThemeLocked`. */
function themeCellDiffers(a, b) {
  return (
    (a.letter || '') !== (b.letter || '') ||
    !!a.isBlack !== !!b.isBlack ||
    !!a.isThemeLocked !== !!b.isThemeLocked
  );
}

/**
 * novice-readiness spec 0.2.8 §3.8 (F4, F1b): merge the apply-theme route's reply
 * against the grid the request was built from. A cell is written only where the
 * reply differs from `sentGrid` (`letter`, `isBlack` or `isThemeLocked`) **and**
 * the live grid (`prevGrid`) still equals `sentGrid` there; a cell the user changed
 * since the send keeps its live object. Under Apply All `sentGrid` is the chained
 * previous reply, so an edit made during earlier words is kept even inside a later
 * word's own cells. When the three grids are not all the same size the live grid
 * is returned unchanged (never throws).
 */
export function writeAppliedTheme(prevGrid, replyGrid, sentGrid) {
  const size = prevGrid.length;
  if (replyGrid.length !== size || sentGrid.length !== size) return prevGrid;
  return prevGrid.map((row, r) =>
    row.map((live, c) => {
      const reply = replyGrid[r] && replyGrid[r][c];
      const sent = sentGrid[r] && sentGrid[r][c];
      if (!reply || !sent) return live;
      return themeCellDiffers(reply, sent) && !themeCellDiffers(live, sent)
        ? written(normalizeCell(reply), {})
        : live;
    })
  );
}

/**
 * novice-readiness spec 0.2.24 §3.8 (#104): how many of `cells` ([row, col] pairs, the
 * apply-theme route's `added_black_squares`) `writeAppliedTheme(prevGrid, replyGrid,
 * sentGrid)` writes, by the writer's own rule. A listed cell the user changed since the
 * send is not written, so the server's list can overstate what reached the grid. Counts 0
 * where the writer writes nothing: mismatched sizes, or a cell out of range.
 */
export function countAppliedThemeCells(prevGrid, replyGrid, sentGrid, cells) {
  const size = prevGrid.length;
  if (replyGrid.length !== size || sentGrid.length !== size) return 0;
  return cells.filter(([r, c]) => {
    const live = prevGrid[r] && prevGrid[r][c];
    const reply = replyGrid[r] && replyGrid[r][c];
    const sent = sentGrid[r] && sentGrid[r][c];
    return !!(live && reply && sent) && themeCellDiffers(reply, sent) && !themeCellDiffers(live, sent);
  }).length;
}

/** Imported cells are canonical and every imported letter counts as typed. */
export function writeImportedGrid(importedGrid) {
  return importedGrid.map((row) =>
    row.map((cell) => written(normalizeCell(cell), {}))
  );
}

/**
 * novice-readiness spec 0.2.7 §2.3 (S1): Verify's response as a functional update.
 * A new grid in which only `isError` changes (true for a "row,col" key in
 * `errorKeys`, false elsewhere); letters, locks and provenance are `prev`'s.
 */
export function applyVerifyErrors(prev, errorKeys) {
  return prev.map((row, r) =>
    row.map((cell, c) => ({ ...cell, isError: errorKeys.has(`${r},${c}`) }))
  );
}

/**
 * novice-readiness spec 0.2.7 §3.5 (G5) and §2.3 (S1): the cells Clean may
 * blank, judged against `prev`, the grid as it is when the response lands.
 * `sentLetters` / `cleanedLetters` are string[][] ('' for blank or black). A
 * cell qualifies when the request carried a letter there, the server removed
 * it, `prev` still holds that same letter (a letter typed since is the user's),
 * and the cell is white and not theme-locked.
 */
export function planClean(prev, sentLetters, cleanedLetters) {
  const blanks = [];
  prev.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (
        sentLetters[r][c] &&
        !cleanedLetters[r][c] &&
        !cell.isBlack &&
        !cell.isThemeLocked &&
        cell.letter === sentLetters[r][c]
      ) {
        blanks.push([r, c]);
      }
    })
  );
  return { blanks };
}

/**
 * novice-readiness spec 0.2.27 §3.5 (G5 step 2, #79): apply Clean's response. The
 * cells in `blanks` (from `planClean`) are written, each as a new object with the
 * server's letter (always '' for a blank), `isError`, `isAutofilled` and
 * `isBlocked` cleared. `isError` is also cleared on every cell of each across and
 * down run that holds a blanked cell: that run lost a letter, so it is no longer
 * the word Verify flagged. Every other cell is `prevGrid`'s own object, its
 * `isError` as it was. `isBlack` never changes: `cleanedGrid`'s is not applied.
 */
export function writeCleanedGrid(prevGrid, cleanedGrid, blanks) {
  if (!blanks.length) return prevGrid;
  const size = prevGrid.length;
  const blanked = new Set(blanks.map(([r, c]) => `${r},${c}`));
  const unflag = new Set();
  const walk = (r, c, dr, dc) => {
    for (let rr = r, cc = c; rr >= 0 && cc >= 0 && rr < size && cc < size; rr += dr, cc += dc) {
      if (prevGrid[rr][cc].isBlack) break;
      unflag.add(`${rr},${cc}`);
    }
  };
  for (const [r, c] of blanks) {
    walk(r, c, 0, 1);
    walk(r, c, 0, -1);
    walk(r, c, 1, 0);
    walk(r, c, -1, 0);
  }
  const updates = [];
  for (const key of unflag) {
    const [r, c] = key.split(',').map(Number);
    const cell = prevGrid[r][c];
    if (blanked.has(key)) {
      updates.push([r, c, written(cell, { letter: cleanedGrid[r][c].letter || '', isError: false })]);
    } else if (cell.isError) {
      updates.push([r, c, { ...cell, isError: false }]);
    }
  }
  return withCells(prevGrid, updates);
}

/** novice-readiness spec 0.2.7 §3.5 (G5 step 3, #63): a new grid with `isError` false everywhere. */
export function clearAllErrors(prev) {
  return prev.map((row) => row.map((cell) => ({ ...cell, isError: false })));
}
