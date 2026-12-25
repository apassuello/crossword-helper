// The limits and standard widths of the left and right panes, in pixels
// (plan 2026-12-25-pane-widths, points 5 to 8).

const LEFT_MIN = 92;
const LEFT_MAX = 240;
const RIGHT_MIN = 320;
const GRID_MIN = 320;

const clamp = (width, min, max) => Math.min(Math.max(width, min), max);

/** The kept width in a stored string, or null (the standard width) for anything that is not one. */
export function parsePaneWidth(raw) {
  const width = JSON.parse(raw);
  return typeof width === 'number' && width > 0 ? Math.round(width) : null;
}

/** The width shown and its limits, for each pane; a kept width of null stands for the standard one. */
export function paneWidths(windowWidth, keptLeft, keptRight) {
  const standard = windowWidth <= 1200 ? { left: 92, right: 380 } : { left: 112, right: 460 };
  const left = clamp(keptLeft ?? standard.left, LEFT_MIN, LEFT_MAX);
  const rightMax = Math.max(RIGHT_MIN, windowWidth - left - GRID_MIN);
  return {
    left: { width: left, min: LEFT_MIN, max: LEFT_MAX },
    right: { width: clamp(keptRight ?? standard.right, RIGHT_MIN, rightMax), min: RIGHT_MIN, max: rightMax },
  };
}
