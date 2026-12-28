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
import { mirrorOf, slotAt } from '../hooks/useGridGeometry';

/** A user-written copy of `cell`: `changes` applied, autofill and red cleared. */
export function written(cell, changes) {
  return { ...cell, ...changes, isAutofilled: false, isBlocked: false };
}

/** Copy of `grid` with the cells at `updates` ([row, col, newCell]) replaced. */
export function withCells(grid, updates) {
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
 * its mirror partner, is theme-locked, or, when the toggle opens (the cell is
 * black), is a black square where a marked theme word ends (`endsMarkedThemeWord`,
 * #206). Out of range -> false. With symmetry off the partner is never consulted;
 * the centre cell's partner is itself.
 */
export function canToggleBlack(grid, row, col, symmetryEnabled) {
  const at = (r, c) => grid[r] && grid[r][c];
  const opens = Boolean(at(row, col)?.isBlack);
  const refused = (r, c) => {
    const cell = at(r, c);
    return !cell || cell.isThemeLocked || (opens && endsMarkedThemeWord(grid, r, c));
  };
  if (refused(row, col)) return false;
  return !symmetryEnabled || !refused(...mirrorOf(row, col, grid.length));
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
 * set (Decision 28, milestone-1 spec, section 6) does not.
 */
export function documentHasContent(grid, clues, theme) {
  return gridHasContent(grid) || Object.keys(clues || {}).length > 0 || themeSetOf(theme) !== null;
}

/**
 * Implements Decision 28 (milestone-1 spec, section 6), which replaces Decision 7: a `theme` is well
 * formed when it is an object, its `entries`, when present, is an array of objects that each hold a
 * string `text` and no `centre`, `revealer`, `aside` or `must` other than `true` or `false`, and its `title`,
 * when present, is a string. A well-formed `theme` is a set when it has an entry or a title that is
 * non-empty once trimmed; the value itself is returned, so keys the interface does not know ride
 * along. Anything else is no set, and `themeSetOf` answers `null` for it.
 */
export function themeSetOf(theme) {
  if (theme === null || typeof theme !== 'object' || Array.isArray(theme)) return null;
  const { entries, title } = theme;
  if (entries !== undefined) {
    if (!Array.isArray(entries)) return null;
    const wellFormed = entries.every(
      (e) =>
        e !== null &&
        typeof e === 'object' &&
        typeof e.text === 'string' &&
        THEME_MARKS.every((k) => e[k] === undefined || typeof e[k] === 'boolean')
    );
    if (!wellFormed) return null;
  }
  if (title !== undefined && typeof title !== 'string') return null;
  return hasEntryOrTitle(theme) ? theme : null;
}

// ---- The operations on a theme set (milestone-1 spec, section 6) ----
// Each takes a set (a value `themeSetOf` answers as a set) or `null` and returns a new set, or `null`
// when the result has no entry and no title that is non-empty once trimmed (Decision 27: `null` is the
// interface's value for no set, and any key the interface did not know goes with it). Only `true` is
// written; a `false` mark read from a file is dropped from every entry on the first change; unknown keys
// stay; every key keeps its place, and a key that is added goes last (Decisions 27 and 30). An index
// out of range is no change: the set comes back as it was.

const THEME_MARKS = ['centre', 'revealer', 'aside', 'must'];

const hasEntryOrTitle = (theme) =>
  (Array.isArray(theme.entries) && theme.entries.length > 0) ||
  (typeof theme.title === 'string' && theme.title.trim() !== '');

/** A copy of `obj` without the named keys, the other keys in the order read. */
const withoutKeys = (obj, keys) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

/** An entry without its marks that read `false`. */
const withoutFalseMarks = (entry) =>
  Object.fromEntries(Object.entries(entry).filter(([k, v]) => !(THEME_MARKS.includes(k) && v === false)));

const cleanedEntries = (themeSet) => ((themeSet && themeSet.entries) || []).map(withoutFalseMarks);

const validIndex = (themeSet, index) =>
  themeSet !== null && Number.isInteger(index) && index >= 0 && index < (themeSet.entries || []).length;

/** The next set: `entries` in place of the old ones (or after the last key), the title as given if `title` is passed. */
function nextThemeSet(themeSet, entries, title) {
  const next = { ...(themeSet || {}), entries };
  if (title !== undefined) {
    if (title.trim() === '') delete next.title;
    else next.title = title;
  }
  return hasEntryOrTitle(next) ? next : null;
}

/** `entries` with `change` applied to the entry at `index`, every entry cleaned of `false` marks. */
const changedEntries = (themeSet, index, change) =>
  cleanedEntries(themeSet).map((e, i) => (i === index ? change(e) : e));

/**
 * Decision 20 (milestone-1 spec, section 6): split `text` on newlines, trim each line, drop the blank
 * ones, and append one `{text}` entry per line, in order, duplicates kept. No line: the set is unchanged.
 */
export function addThemeLines(themeSet, text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter((l) => l !== '');
  if (lines.length === 0) return themeSet;
  return nextThemeSet(themeSet, [...cleanedEntries(themeSet), ...lines.map((t) => ({ text: t }))]);
}

/** Decision 35 (milestone-1 spec, section 6): whether a file chosen for the set is JSON, by its content. `trim` drops a byte order mark too. */
export const themeFileIsJson = (text) => /^[{[]/.test(String(text).trim());

// `COMET;100`, or `comet,50` as some word lists write it; `April 1, 2020` and `10,000` hold no score.
const LINE_SCORE = /\s*;\s*\d+(\.\d+)?$|(?<!\d),\d+$/;

/**
 * Decision 35 (milestone-1 spec, section 6): the entries of a text file. A comment is `#` alone or before a blank:
 * `#9 Dream` is an entry of a word list we ship.
 */
export function themeFileLines(text) {
  return String(text)
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !/^#(\s|$)/.test(line))
    .map((line) => line.replace(LINE_SCORE, ''))
    .filter((line) => line !== '');
}

/**
 * Decision 35 (milestone-1 spec, section 6): append the entries of another set with their marks. One entry at
 * most is the centre: the set's own, else the first the file marks.
 */
export function addThemeEntries(themeSet, entries) {
  if (entries.length === 0) return themeSet;
  const own = cleanedEntries(themeSet);
  let hasCentre = own.some((e) => e.centre === true);
  const added = entries.map(withoutFalseMarks).map((e) => {
    if (e.centre !== true) return e;
    if (hasCentre) return withoutKeys(e, ['centre']);
    hasCentre = true;
    return e;
  });
  return nextThemeSet(themeSet, [...own, ...added]);
}

/** Decision 36 (milestone-1 spec, section 6): the set without its entries, or `null` when it has no title. */
export const removeAllThemeEntries = (themeSet) => nextThemeSet(themeSet, []);

/**
 * Decision 36 (milestone-1 spec, section 6): `removed`, the set as it was before `removeAllThemeEntries`, with the title
 * of `themeSet`. Its keys keep their order, so that a set put back as it was saved reads as saved.
 */
export function putThemeEntriesBack(themeSet, removed) {
  const now = themeSet || {};
  if (now.entries && now.entries.length > 0) return themeSet;
  return nextThemeSet({ ...removed, ...now }, removed.entries, now.title || '');
}

/** Decision 24 (milestone-1 spec, section 6): delete the entry at `index`, at once. */
export function removeThemeEntry(themeSet, index) {
  if (!validIndex(themeSet, index)) return themeSet;
  return nextThemeSet(themeSet, cleanedEntries(themeSet).filter((_, i) => i !== index));
}

/**
 * Decision 22 (milestone-1 spec, section 6): the entry holds `"aside": true` and loses `centre` and `revealer`,
 * and `must` (docs/superpowers/plans/2026-12-26-procedure-visible.md).
 */
export function setThemeEntryAside(themeSet, index) {
  if (!validIndex(themeSet, index)) return themeSet;
  return nextThemeSet(
    themeSet,
    changedEntries(themeSet, index, (e) => {
      const kept = withoutKeys(e, ['centre', 'revealer', 'must']);
      return kept.aside === true ? kept : { ...kept, aside: true };
    })
  );
}

/** Decision 22 (milestone-1 spec, section 6): a set-aside entry loses `aside`, keeps its place, and has no mark. */
export function bringThemeEntryBack(themeSet, index) {
  if (!validIndex(themeSet, index) || themeSet.entries[index].aside !== true) return themeSet;
  return nextThemeSet(
    themeSet,
    changedEntries(themeSet, index, (e) => withoutKeys(e, THEME_MARKS))
  );
}

/**
 * The set with the marked `word` (its letters as the grid holds them) in it. `forms` are the theme
 * report's entries: the CLI's `normalized` form beside each `text`. They are matched by text, never
 * by index, because the set can have changed while the report was out. An entry of the word in use is
 * no change; one set aside comes back; else the word goes last.
 */
export function withMarkedThemeWord(themeSet, word, forms) {
  const spellings = new Set([word, ...forms.filter((f) => f.normalized === word).map((f) => f.text)]);
  const entries = (themeSet && themeSet.entries) || [];
  const own = entries.map((e, i) => ({ i, e })).filter(({ e }) => spellings.has(e.text));
  if (own.some(({ e }) => e.aside !== true)) return themeSet;
  return own.length > 0 ? bringThemeEntryBack(themeSet, own[0].i) : addThemeLines(themeSet, word);
}

/**
 * Decision 23 (milestone-1 spec, section 6): `mark` on the entry at `index` when off, off when on;
 * other entries' marks are untouched. A set-aside entry cannot be marked (Decision 22).
 */
function toggledMark(themeSet, index, mark) {
  const entry = themeSet.entries[index];
  const isOn = entry[mark] === true;
  if (!isOn && entry.aside === true) return themeSet;
  return nextThemeSet(
    themeSet,
    changedEntries(themeSet, index, (e) => (isOn ? withoutKeys(e, [mark]) : { ...e, [mark]: true }))
  );
}

/** Decision 23 (milestone-1 spec, section 6): the revealer mark on if off, off if on. */
export function toggleThemeRevealer(themeSet, index) {
  return validIndex(themeSet, index) ? toggledMark(themeSet, index, 'revealer') : themeSet;
}

/** The `must` mark on if off, off if on (docs/superpowers/plans/2026-12-26-procedure-visible.md). */
export function toggleThemeMust(themeSet, index) {
  return validIndex(themeSet, index) ? toggledMark(themeSet, index, 'must') : themeSet;
}

/**
 * Decision 23 (milestone-1 spec, section 6): the centre mark on if off, off if on; putting it on
 * takes it off every other entry, a set-aside one read from a file included.
 */
export function toggleThemeCentre(themeSet, index) {
  if (!validIndex(themeSet, index)) return themeSet;
  const next = toggledMark(themeSet, index, 'centre');
  if (next === themeSet || next === null || next.entries[index].centre !== true) return next;
  return {
    ...next,
    entries: next.entries.map((e, i) => (i === index ? e : withoutKeys(e, ['centre']))),
  };
}

/** Decisions 23 and 27 (milestone-1 spec, section 6): write `title` as typed; one empty once trimmed removes the key. */
export function setThemeTitle(themeSet, title) {
  return nextThemeSet(themeSet, cleanedEntries(themeSet), String(title));
}

/** The set as `theme fit` and `rank-words` read it: no title, so a title change asks nothing again (as Decision 25). */
export function themeForCommands(themeSet) {
  if (!themeSet) return null;
  const { title: _title, ...read } = themeSet;
  return read;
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

/**
 * Blacken `squares` ([row, col] pairs). A square whose own cell or whose 180-degree partner holds a letter
 * or a theme lock is left out, so that a pair goes in whole or not at all, as `grid-report --add` does it.
 */
export function writeBlackSquares(grid, squares) {
  const inTheWay = (cell) => !cell.isBlack && (cell.letter || cell.isThemeLocked);
  const updates = [];
  for (const [r, c] of squares) {
    const cell = grid[r]?.[c];
    if (!cell || cell.isBlack) continue;
    const [pr, pc] = mirrorOf(r, c, grid.length);
    if (inTheWay(cell) || inTheWay(grid[pr][pc])) continue;
    updates.push([r, c, written(cell, { isBlack: true, letter: '' })]);
  }
  return updates.length ? withCells(grid, updates) : grid;
}

/** Open `squares` ([row, col] pairs): a black square becomes an empty one. Any other square is not written. */
export function writeOpenSquares(grid, squares) {
  const updates = squares
    .filter(([r, c]) => grid[r]?.[c]?.isBlack)
    .map(([r, c]) => [r, c, written(grid[r][c], { isBlack: false, letter: '' })]);
  return updates.length ? withCells(grid, updates) : grid;
}

/**
 * The squares of a try of the assistant, in one write: `opened` are opened and `blacked` are blackened as
 * `writeBlackSquares` does it. The two lists share no square (`grid-report` refuses a pair named in both).
 * A try that opens squares goes in whole or not at all: when a square to blacken is left out, or a square
 * to open ends a marked theme word (#206; each judged on `grid`, before any square opens), `grid` is
 * returned as it was, since half a move is another pattern than the one tried.
 */
export function writeTriedSquares(grid, opened, blacked) {
  if (opensMarkedThemeWordEnd(grid, opened)) return grid;
  const after = writeBlackSquares(writeOpenSquares(grid, opened), blacked);
  const whole = blacked.every(([r, c]) => after[r]?.[c]?.isBlack);
  return opened.length === 0 || whole ? after : grid;
}

/**
 * The places the assistant tried, in one write: each of `places` ({word, row, col, direction, black_squares}, from 0)
 * writes every letter with a theme lock, those that stood there too, and its black squares. These are the ones the
 * try added, mirror squares among them, so none is mirrored here.
 */
export function writeTriedPlaces(grid, places) {
  const updates = places.flatMap(({ word, row, col, direction, black_squares: blacks }) => [
    ...[...word].map((letter, at) => {
      const [r, c] = direction === 'down' ? [row + at, col] : [row, col + at];
      return [r, c, written(grid[r][c], { letter, isThemeLocked: true })];
    }),
    ...blacks.map(([r, c]) => [r, c, written(grid[r][c], { isBlack: true, letter: '' })]),
  ]);
  return updates.length ? withCells(grid, updates) : grid;
}

/** Whether any of `squares` is a black square of `grid` where a marked theme word ends (`endsMarkedThemeWord`). */
export function opensMarkedThemeWordEnd(grid, squares) {
  return squares.some(([r, c]) => endsMarkedThemeWord(grid, r, c));
}

/**
 * Take a word back: `squares` ([row, col] pairs) become empty. With a theme lock on one of them nothing is written:
 * the word stays whole until its owner unlocks it.
 */
export function writeTakenBack(grid, squares) {
  if (holdsThemeLock(grid, squares)) return grid;
  return withCells(grid, squares.map(([r, c]) => [r, c, written(grid[r][c], { letter: '' })]));
}

/** Whether any of `squares` ([row, col] pairs) has a theme lock. */
export function holdsThemeLock(grid, squares) {
  return squares.some(([r, c]) => grid[r][c].isThemeLocked);
}

/** Flip the theme lock on (row, col). A black cell is not written. */
export function writeToggleThemeLock(grid, row, col) {
  const cell = grid[row][col];
  if (cell.isBlack) return grid;
  return withCells(grid, [
    [row, col, written(cell, { isThemeLocked: !cell.isThemeLocked })],
  ]);
}

const THEME_WORD_MIN = 3;

const allLocked = (grid, cells) => cells.every(([r, c]) => grid[r][c].isThemeLocked);

/**
 * What marking would meet at (row, col) in `dir`: `none` (a black square), `short` (under three
 * letters), `marked` (every square locked, empty ones too, so that it can be unmarked),
 * `unfinished` (an empty square) or `open`. `word` is its letters, '' unless `open` or `marked`.
 */
export function themeWordAt(grid, row, col, dir) {
  const { cells, pattern, length } = slotAt(grid, row, col, dir);
  if (length === 0) return { status: 'none', word: '', cells };
  if (length < THEME_WORD_MIN) return { status: 'short', word: '', cells };
  if (allLocked(grid, cells)) return { status: 'marked', word: pattern, cells };
  if (pattern.includes('?')) return { status: 'unfinished', word: '', cells };
  return { status: 'open', word: pattern, cells };
}

/**
 * The square that marking at (row, col) goes by: typing leaves the cursor on the square after the last letter,
 * empty or black, and that one stands for the letter before it.
 */
export function letterSquareAt(grid, row, col, dir) {
  const [r, c] = dir === 'down' ? [row - 1, col] : [row, col - 1];
  return !grid[row][col].letter && grid[r]?.[c]?.letter ? [r, c] : [row, col];
}

/**
 * The run of letters through (row, col) in `dir`, up to an empty square, a black one or the edge on either
 * side; null where the square has no letter. `marked`: long enough for a theme word and every square locked,
 * as a marked word is once a square at its end has been opened.
 */
export function letterRunAt(grid, row, col, dir) {
  const { cells, pattern } = slotAt(grid, row, col, dir);
  const at = cells.findIndex(([r, c]) => r === row && c === col);
  if (at < 0 || pattern[at] === '?') return null;
  const start = pattern.lastIndexOf('?', at) + 1;
  const end = `${pattern}?`.indexOf('?', at);
  const run = cells.slice(start, end);
  return {
    placement: { word: pattern.slice(start, end), row: run[0][0], col: run[0][1], direction: dir },
    cells: run,
    marked: run.length >= THEME_WORD_MIN && allLocked(grid, run),
  };
}

/** Whether a black square at either end of the entry over `cells` has a mirror square that is not black. */
export function endsMissMirror(grid, cells, dir) {
  const [dr, dc] = dir === 'down' ? [1, 0] : [0, 1];
  const [first, last] = [cells[0], cells[cells.length - 1]];
  return [[first[0] - dr, first[1] - dc], [last[0] + dr, last[1] + dc]].some(([r, c]) => {
    if (!grid[r]?.[c]?.isBlack) return false;
    const [mr, mc] = mirrorOf(r, c, grid.length);
    return !grid[mr][mc].isBlack;
  });
}

/** What the user can see of `grid`'s squares, as text: numbers and the solver's marks are no part of it. */
export function squaresSigOf(grid) {
  return JSON.stringify(
    (grid || []).map((row) => row.map((c) => `${c.isBlack ? '#' : c.letter || '.'}${c.isThemeLocked ? '!' : ''}`))
  );
}

/**
 * Whether (row, col) is a black square where a `marked` word (`themeWordAt`) stops, on any of its four
 * sides: opened, it would make that word longer. Theme words are read by their locks, not by the theme
 * set (owner's ruling on #206, 2026-12-21: the set is the CLI's to read); one lock from a crossing word
 * does not make a word marked.
 */
export function endsMarkedThemeWord(grid, row, col) {
  if (!grid[row]?.[col]?.isBlack) return false;
  return [[0, -1, 'across'], [0, 1, 'across'], [-1, 0, 'down'], [1, 0, 'down']].some(([dr, dc, dir]) => {
    const next = grid[row + dr]?.[col + dc];
    return Boolean(next) && !next.isBlack && themeWordAt(grid, row + dr, col + dc, dir).status === 'marked';
  });
}

/**
 * Lock every square of an `open` word, or unlock a `marked` one. No document records which squares
 * belong to which theme word, so a square stays locked when the word crossing it is marked too.
 */
export function writeToggleThemeWord(grid, row, col, dir) {
  const { status, cells: entry } = themeWordAt(grid, row, col, dir);
  const run = status === 'unfinished' ? letterRunAt(grid, row, col, dir) : null;
  if (status !== 'open' && status !== 'marked' && !run?.marked) return grid;
  const lock = status === 'open';
  const cells = run ? run.cells : entry;
  const crossing = dir === 'across' ? 'down' : 'across';
  const changed = cells.filter(([r, c]) =>
    lock ? !grid[r][c].isThemeLocked : themeWordAt(grid, r, c, crossing).status !== 'marked'
  );
  if (changed.length === 0) return grid;
  return withCells(
    grid,
    changed.map(([r, c]) => [r, c, written(grid[r][c], { isThemeLocked: lock })])
  );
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
 * The squares, as "row,col", of every across and down run of `grid` that holds one of `squares` ([row, col]
 * pairs): where a write takes Verify's red away (novice-readiness spec 0.2.27 §3.5, #79).
 */
export function runsThrough(grid, squares) {
  const size = grid.length;
  const found = new Set();
  const walk = (r, c, dr, dc) => {
    for (let rr = r, cc = c; rr >= 0 && cc >= 0 && rr < size && cc < size; rr += dr, cc += dc) {
      if (grid[rr][cc].isBlack) break;
      found.add(`${rr},${cc}`);
    }
  };
  for (const [r, c] of squares) {
    walk(r, c, 0, 1);
    walk(r, c, 0, -1);
    walk(r, c, 1, 0);
    walk(r, c, -1, 0);
  }
  return found;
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
  const blanked = new Set(blanks.map(([r, c]) => `${r},${c}`));
  const unflag = runsThrough(prevGrid, blanks);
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
