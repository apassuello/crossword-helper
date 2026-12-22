import { gridHasContent } from './gridEdits';

/**
 * Whether what a command of the assistant needs is there (theme-assistant spec, section 4.6): `text`
 * typed, a theme `set` that is not empty, a `grid` with a letter or a black square in it, or an `area`
 * chosen on the grid. `next`, the step the app names, needs nothing. The view's buttons and the sending of
 * a turn both ask here; the turn route decides again for itself.
 */
export function hasWhatItNeeds(command, { draft, themeSet, grid, area }) {
  if (command?.next) return true;
  // An entry that is set aside is not in the set, as the Set view counts it.
  if (command?.needs === 'set') return (themeSet?.entries ?? []).some((entry) => entry.aside !== true);
  if (command?.needs === 'grid') return gridHasContent(grid);
  if (command?.needs === 'area') return Boolean(area);
  return draft.trim() !== '';
}
