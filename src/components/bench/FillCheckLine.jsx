// Milestone 2 core plan (docs/superpowers/plans/2026-12-17-milestone-2-core.md): the line
// under the grid that reports the live fill check. The check proves that no fill exists and
// never that one does, so the line says "No dead end found." and never "fillable". A dead end
// names the first entry the proof emptied (`_first_emptied`), which can still have words of its
// own: the line says the grid cannot be filled, never that no word fits that entry.

const DIRECTION = { across: 'Across', down: 'Down' };

// Shared with what the assistant's view says of a try (AssistantView), which has its own numbers.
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

function oneOf(labels) {
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}`;
}

/**
 * The line's text for a check as useFillCheck returns it; '' when there is nothing to say.
 * With a `minScore` the line says which words the check counted.
 */
export function fillCheckMessage({ status, entry, takeBack = [] }, grid, minScore = null) {
  if (status === 'clear') return minScore === null ? NO_DEAD_END : `No dead end found, with words of ${minScore} or more.`;
  if (status === 'unchecked') return 'Not checked.';
  if (status !== 'dead' || !entry) return '';
  const cannot = minScore === null ? 'as it stands' : `with words of ${minScore} or more`;
  const dead = `This grid can't be filled ${cannot}: the words run out at ${entryLabel(entry, grid)}.`;
  if (takeBack.length === 0) return dead;
  return `${dead} Taking back ${oneOf(takeBack.map((word) => entryLabel(word, grid)))} would free it.`;
}

export default function FillCheckLine({ check, grid, minScore = 30, atMinScore = false, onAtMinScoreChange }) {
  if (check.status === 'off') return null;
  return (
    <>
      <p className="xw-fill-check" role="status" data-status={check.status}>
        {fillCheckMessage(check, grid, atMinScore ? minScore : null)}
      </p>
      <label className="xw-fill-check-min">
        <input
          type="checkbox"
          checked={atMinScore}
          onChange={(e) => onAtMinScoreChange && onAtMinScoreChange(e.target.checked)}
        />{' '}
        Count only words of {minScore} or more
      </label>
    </>
  );
}
