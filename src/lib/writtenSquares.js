/**
 * The squares written since the grid last had no dead end, which the fill check walks back through to
 * name the one that made it (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 4).
 *
 * A chain is `{ sig, squares }`: `squares` holds `[row, col, before]` in the order of their last write,
 * `before` being the letter the square held when there was no dead end, and `sig` is the grid the last
 * write left. Any other edit (a black square, an undo, an autofill, another document) leaves a grid
 * with another signature, so the chain is unknown for it with nothing having to say so.
 *
 * Grids are rows of '#', '.' and letters, as `toCliStrings` gives them.
 */
const sigOf = (rows) => rows.map((row) => row.join('')).join('/');

export const NOTHING_WRITTEN = { sig: null, squares: [] };

/** The chain of a grid the check has just found no dead end in. */
export function noDeadEndAt(rows) {
  return { sig: sigOf(rows), squares: [] };
}

/** `chain` after a write of letters turned `before` into `after`. A write that changes black squares too starts again. */
export function afterLetters(chain, before, after) {
  const known = chain.sig === sigOf(before);
  const held = new Map(known ? chain.squares.map((square) => [`${square[0]},${square[1]}`, square]) : []);
  const changed = [];
  let sameBlacks = before.length === after.length;
  after.forEach((row, r) =>
    row.forEach((ch, c) => {
      const was = before[r]?.[c];
      if (ch === was) return;
      if (ch === '#' || was === '#') sameBlacks = false;
      if (ch !== '#') changed.push([r, c, was === '.' || was === '#' || was === undefined ? '' : was]);
    })
  );
  if (!sameBlacks) held.clear();
  const again = changed.map((square) => {
    const key = `${square[0]},${square[1]}`;
    const first = held.get(key) || square;
    held.delete(key);
    return first;
  });
  return { sig: sigOf(after), squares: [...held.values(), ...again] };
}

/** The squares written up to the grid `rows`, or null when another edit made it. */
export function writtenFor(chain, rows) {
  return chain.sig === sigOf(rows) ? chain.squares : null;
}
