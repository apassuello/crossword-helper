# Theme placements left out of the suggestions by the fill proof

**Proposed.** Run the fill check (`check-fill`) on the grid each suggested theme placement would give, and leave out, or
mark, those it proves unfillable. Approved on 2026-12-18 as answer 5B of
[the plan of counts, area fill and placement](../superpowers/plans/2026-12-18-counts-area-fill-placement.md), part C.

**Why not.** The proof judges the grid as it stands, and a theme is placed before the black squares are. Until they are in,
most rows and columns run the full width, few words are that long, and two or three letters rule them all out. Measured on
2026-12-19 with the five entries of the dry run and `crossword_nexus.dict`:

- With one entry on an empty 15x15, it refuted 17 of the 20 best remaining places that leave no entry under three letters.
- It refutes the theme as the dry run placed it by hand, and does not once that grid's black squares are in.

So it would hide good places and say nothing about bad ones. The live check under the grid still reports a dead end after
every edit. The owner ruled "1A", "leave it out, and record why", on 2026-12-19 at 18:46.

**What would change this.** A check that takes the missing black squares into account, or a moment when they are in.

**Came up.** 2026-12-18 (approved), 2026-12-19 (dropped).
