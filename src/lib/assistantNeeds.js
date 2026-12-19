/**
 * Whether what a command of the assistant needs is there (theme-assistant spec, section 4.6): `text`
 * typed, a theme `set` that is not empty, or a `grid` with a letter or a black square in it. The view's
 * buttons and the sending of a turn both ask here; the turn route decides again for itself.
 */
export function hasWhatItNeeds(command, { draft, themeSet, grid }) {
  // An entry that is set aside is not in the set, as the Set view counts it.
  if (command?.needs === 'set') return (themeSet?.entries ?? []).some((entry) => entry.aside !== true);
  if (command?.needs === 'grid') return (grid ?? []).some((row) => row.some((cell) => cell.isBlack || cell.letter));
  return draft.trim() !== '';
}
