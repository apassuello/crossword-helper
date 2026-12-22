# Autofill reading the letters a square can hold

**Proposed.** The fill engines of the Autofill tool read the letter sets of the dead-end check, so that a run never
writes a letter no fill can hold. Raised by Arthur on 2026-12-21 (19:47: "that list should be provided to whichever
tool fills cells or helps with the grid (the assistant but also somehow autofill or idk)"), to be decided "at the
end" (21:35).

**Why not.** Arthur, 2026-12-22, 13:13: "But let's drop autofill, I don't necessarily need it"; 13:14: "I'd rather
have robust, reliable and capable suggestions in the other tabs and tools (search, the assistant, the grid
verification, etc)". The change would touch each of the five algorithms `fill` offers (`--algorithm`: regex, trie,
beam, repair, hybrid).

**Not ruled out with it.** Help with filling an area. Arthur, 13:17: "The "choose an area" assistance should come from
the assistant, who may use our tools to assess the viability of the candidates it explores."

**What would change this.** Him needing Autofill to finish a grid.

**Came up.** 2026-12-21 (asked for; decided "at the end"), 2026-12-22 (dropped).
