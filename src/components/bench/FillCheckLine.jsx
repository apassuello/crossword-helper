// Milestone 2 core plan (docs/superpowers/plans/2026-12-17-milestone-2-core.md): the line
// under the grid that reports the live fill check. The check proves that no fill exists and
// never that one does, so the line says "No dead end found." and never "fillable". A dead end
// names the first entry the proof emptied (`_first_emptied`), which can still have words of its
// own: the line says the grid cannot be filled, never that no word fits that entry. Where the check finds
// nothing, the line names the corners that a search found to have no fill
// (docs/superpowers/plans/2026-12-25-corner-check.md).

const DIRECTION = { across: 'Across', down: 'Down' };

// Shared with what the assistant's view says of a try (AssistantView), which has its own numbers; a place
// with no dead end (FitPlaces) starts with NO_DEAD_END too.
export const NO_DEAD_END = 'No dead end found.';
export const numberLabel = (number, direction) => `${number} ${DIRECTION[direction]}`;

/**
 * "23 Across": the number on the entry's first cell and its direction. A cell without a
 * number (numbering not in yet) gives the place of that cell instead, counted from 1.
 */
export function entryLabel(entry, grid) {
  const number = grid?.[entry.row]?.[entry.col]?.number;
  if (number) return numberLabel(number, entry.direction);
  return `the ${entry.direction} entry at row ${entry.row + 1}, column ${entry.col + 1}`;
}

function listed(labels, joint) {
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(', ')} ${joint} ${labels[labels.length - 1]}`;
}

const oneOf = (labels) => listed(labels, 'or');

/** The names of the corners in this state. */
export const cornersIn = (corners, state) => corners.filter((corner) => corner.state === state).map(({ corner }) => corner);

/** "The top left corner", "The top left and bottom right corners". */
const cornersLabel = (names) => `The ${listed(names, 'and')} corner${names.length > 1 ? 's' : ''}`;

/** "The top left corner can't be filled as the grid stands.": `how` ends the sentence. */
export const cornersCannot = (names, how) => `${cornersLabel(names)} can't be filled ${how}.`;

/**
 * What the corners add to a verdict that found no dead end and no corner without a fill, with its leading
 * space; '' when they add nothing.
 */
export function cornersNote(corners) {
  const open = cornersIn(corners, 'not_settled');
  if (open.length > 0) return ` ${cornersLabel(open)} ${open.length > 1 ? 'were' : 'was'} not settled.`;
  return cornersIn(corners, 'fill').length > 0 ? ' Each corner has a fill of its own.' : '';
}

/** The line's text where the check found no dead end: what the search of the corners adds to it, or puts in its place. */
function clearMessage(corners, minScore, anyScoreUpTo) {
  const dead = cornersIn(corners, 'no_fill');
  if (dead.length > 0) {
    return cornersCannot(dead, minScore === null ? 'as the grid stands' : wordsCounted(minScore, anyScoreUpTo));
  }
  const clear = minScore === null ? NO_DEAD_END : `No dead end found, ${wordsCounted(minScore, anyScoreUpTo)}.`;
  return `${clear}${cornersNote(corners)}`;
}

/**
 * "row 3, column 1, 4 or 5": squares of one entry, counted from 1. The number they share comes first.
 */
function placesIn(entry, squares) {
  const row = `row ${oneOf([...new Set(squares.map((square) => square.row + 1))])}`;
  const column = `column ${oneOf([...new Set(squares.map((square) => square.col + 1))])}`;
  return entry.direction === 'across' ? `${row}, ${column}` : `${column}, ${row}`;
}

/**
 * Which words a check counted, as it is said after "filled" or "found": "with words of 50 or more", and with a
 * short-entry cut-off "(any score in entries of up to 4 letters)". `anyScoreUpTo` is 0 or null for none.
 */
export function wordsCounted(minScore, anyScoreUpTo = 0) {
  const cutOff = anyScoreUpTo > 0 ? ` (any score in entries of up to ${anyScoreUpTo} letters)` : '';
  return `with words of ${minScore} or more${cutOff}`;
}

/**
 * The line's text for a check as useFillCheck returns it; '' when there is nothing to say.
 * With a `minScore` the line says which words the check counted, and with `anyScoreUpTo` which entries
 * counted every word.
 */
export function fillCheckMessage({ status, entry, takeBack = [], freeSquares = [], corners = [] }, grid, minScore = null, anyScoreUpTo = 0) {
  if (status === 'clear') return clearMessage(corners, minScore, anyScoreUpTo);
  if (status === 'unchecked') return 'Not checked.';
  if (status !== 'dead' || !entry) return '';
  const cannot = minScore === null ? 'as it stands' : wordsCounted(minScore, anyScoreUpTo);
  const dead = `This grid can't be filled ${cannot}: the words run out at ${entryLabel(entry, grid)}.`;
  const words = takeBack.length ? ` Taking back ${oneOf(takeBack.map((word) => entryLabel(word, grid)))} would free it.` : '';
  if (freeSquares.length === 0) return dead + words;
  const places = placesIn(entry, freeSquares);
  if (words) return `${dead}${words} So would a black square at ${places}, with its mirror.`;
  return `${dead} A black square at ${places}, with its mirror, would free it.`;
}

/**
 * What is said of the selected empty square (useSquareLetters): the letters it can hold, '' when there is nothing
 * to say. Letters are tried in turn, so when the time ran out the ones not tried are not ruled out.
 */
export function lettersMessage(status, held) {
  if (status === 'dead') return 'Letters are not shown while a dead end stands.';
  if (!held) return '';
  if (held.letters === '') return held.timedOut ? '' : 'No letter fits here.';
  return `This square can hold${held.timedOut ? ' at least' : ''}: ${[...held.letters].join(' ')}`;
}

// The choices of the short-entry cut-off: none, and the lengths the shipped lists leave without a word at a high minimum.
const CUT_OFFS = [3, 4];

/**
 * The line, and below it the minimum-score box. The box stays while the check is off: the Theme list, the Search
 * list and the assistant count by it all the same.
 */
export default function FillCheckLine({
  check,
  grid,
  minScore = 30,
  atMinScore = false,
  onAtMinScoreChange,
  anyScoreUpTo = 0,
  onAnyScoreUpToChange,
  onEmptySquare = false,
  squareLetters = null,
}) {
  // A remembered length that is not one of the choices is still shown, not replaced by another.
  const lengths = CUT_OFFS.includes(anyScoreUpTo) || anyScoreUpTo === 0 ? CUT_OFFS : [...CUT_OFFS, anyScoreUpTo].sort((a, b) => a - b);
  const deadCorner = check.status === 'clear' && cornersIn(check.corners ?? [], 'no_fill').length > 0;
  return (
    <>
      {check.status !== 'off' && (
        <>
          <p className="xw-fill-check" role="status" data-status={deadCorner ? 'dead' : check.status}>
            {fillCheckMessage(check, grid, atMinScore ? minScore : null, atMinScore ? anyScoreUpTo : 0)}
          </p>
          <p className="xw-square-letters">{onEmptySquare ? lettersMessage(check.status, squareLetters) : ''}</p>
        </>
      )}
      <div className="xw-fill-check-min">
        <label>
          <input
            type="checkbox"
            checked={atMinScore}
            onChange={(e) => onAtMinScoreChange && onAtMinScoreChange(e.target.checked)}
          />{' '}
          Count only words of {minScore} or more
        </label>{' '}
        <label>
          except in entries of up to{' '}
          <select
            value={anyScoreUpTo}
            disabled={!atMinScore}
            onChange={(e) => onAnyScoreUpToChange && onAnyScoreUpToChange(Number(e.target.value))}
          >
            <option value={0}>{'\u2014'}</option>
            {lengths.map((length) => (
              <option key={length} value={length}>
                {length} letters
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
