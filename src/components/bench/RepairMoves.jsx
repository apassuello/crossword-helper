// The repair moves of the Grid tool (docs/superpowers/plans/2026-12-22-swap-and-flip.md): the grid mirrored
// either way, and the selected theme word swapped with another of its length.
import { finishedThemeWord, swapChoices } from '../../lib/gridMoves';
import { entryLabel } from './FillCheckLine';

const NAMED_AT_MOST = 3;

const KEPT_BY = { 'top-bottom': 'Top to bottom keeps Across words only.', 'left-right': 'Left to right keeps Down words only.' };

const wordAndLabel = (entry, grid) => `${entry.word} (${entryLabel(entry, grid)})`;

function listed(names) {
  if (names.length === 1) return names[0];
  const shown = names.slice(0, NAMED_AT_MOST);
  const lastPart = names.length > NAMED_AT_MOST ? `${names.length - NAMED_AT_MOST} more` : shown.pop();
  return `${shown.join(', ')} and ${lastPart}`;
}

/** `selected` is one of the two words; it stands in its own way only when they cross and disagree. */
export function swapRefusal(blocked, grid, selected) {
  const crossing = blocked.some(
    ({ row, col, direction }) => row === selected.row && col === selected.col && direction === selected.direction
  );
  if (crossing) {
    const two = listed(blocked.map((entry) => wordAndLabel(entry, grid)));
    return `Not swapped: ${two} cross, and the square they share would need two different letters.`;
  }
  const names = listed(blocked.map((entry) => entryLabel(entry, grid)));
  const advice =
    blocked.length === 1
      ? "Clear that word's other letters first (unmark it if it is a theme word)."
      : "Clear those words' other letters first (unmark them if they are theme words).";
  return `Not swapped: it would change a letter in ${names}. ${advice}`;
}

export function flipRefusal(blocked, grid, axis) {
  const names = listed(blocked.map((entry) => wordAndLabel(entry, grid)));
  return `Not flipped: ${names} would read backwards. ${KEPT_BY[axis]}`;
}

function Swap({ grid, selectedCell, paused, onSwap }) {
  const { row, col, direction } = selectedCell || {};
  const selected = selectedCell ? finishedThemeWord(grid, row, col, direction) : null;
  if (!selected) return <p className="xw-repair-line">To swap two theme words, select a marked one on the grid.</p>;
  const choices = swapChoices(grid, row, col, direction);
  if (choices.length === 0) {
    return <p className="xw-repair-line">{`No other marked theme word has ${selected.word.length} letters.`}</p>;
  }
  return (
    <>
      <p className="xw-repair-line">{`Swap ${wordAndLabel(selected, grid)} with:`}</p>
      <div className="xw-grid-panel-actions xw-repair-choices">
        {choices.map((choice) => (
          <button
            key={`${choice.row},${choice.col},${choice.direction}`}
            type="button"
            className="xw-ghost-btn"
            disabled={paused}
            onClick={() => onSwap(selected, choice)}
          >
            {wordAndLabel(choice, grid)}
          </button>
        ))}
      </div>
    </>
  );
}

export default function RepairMoves({ grid, selectedCell, paused, onSwap, onFlip }) {
  return (
    <>
      <h4 className="xw-grid-panel-sub">Repair moves</h4>
      <div className="xw-grid-panel-actions">
        <button type="button" className="xw-ghost-btn" disabled={paused} onClick={() => onFlip('top-bottom')}>
          Flip top to bottom
        </button>
        <button type="button" className="xw-ghost-btn" disabled={paused} onClick={() => onFlip('left-right')}>
          Flip left to right
        </button>
      </div>
      <Swap grid={grid} selectedCell={selectedCell} paused={paused} onSwap={onSwap} />
    </>
  );
}
