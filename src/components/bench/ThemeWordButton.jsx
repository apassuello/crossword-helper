import React from 'react';
import { letterRunAt, letterSquareAt, themeWordAt } from '../../lib/gridEdits';

/** The button under the grid that marks or unmarks the selected word; its text says which it will do. */
export default function ThemeWordButton({ grid, selectedCell, paused = false, onToggle }) {
  const { row, col, direction } = selectedCell || {};
  const square = selectedCell ? letterSquareAt(grid, row, col, direction) : null;
  const status = square ? themeWordAt(grid, ...square, direction).status : 'none';
  const marked = status === 'marked' || (status === 'unfinished' && letterRunAt(grid, ...square, direction)?.marked);
  const off = paused || status === 'none';
  return (
    <div className="xw-mark-word">
      <button
        type="button"
        className="xw-ghost-btn"
        title="Cmd+L or Ctrl+L"
        // Not `disabled`: a click on a disabled button takes the focus out of the grid.
        aria-disabled={off ? 'true' : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!off) onToggle(row, col, direction);
        }}
      >
        {marked ? 'Unmark theme word' : 'Mark as theme word'}
      </button>
    </div>
  );
}
