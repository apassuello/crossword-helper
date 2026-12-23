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

**2026-12-21: lifted for one list.** The list of theme entries not yet on the grid (`crossword theme fit`) runs the
proof on each place and marks the ones it refutes: the place stays in the list, flagged and sorted last, and no flag is
not a promise that the grid fills. The owner answered "Yes" at 12:48, in the coordinator's tab, to "Should the list mark
a place that would leave a dead end?". What had changed is the moment named above: that list is read once the black
squares are in, and on his own grid that day a short theme word typed beside a theme row left the row next to it
without a word, which the app said only afterwards. The ruling of 2026-12-19 stands for `Find placements` and
`Apply All`, which place the theme before the black squares. That it is lifted for this list **only** is the
coordinator's reading of his "Yes", not his words.

**2026-12-23: the assistant's places.** The places the assistant looks for and tries (`theme_places`, `try_places`) run
the proof too, so the list above is no longer the only one. A place is judged only while no entry that crosses it is open
and runs from edge to edge; otherwise it is shown as not judged, with no figure, and never left out. Claude's default,
not ruled by the owner.

**2026-12-21, 21:35: raised again.** The owner named the theme placement suggestions among the places the letters a square can
hold should reach. The ruling stands
([red-square design](../superpowers/specs/2026-12-22-red-square-and-letters-design.md), Decision 3; approved 2026-12-22): the
list of the paragraph above is the checked one. The "17 of the 20" above was not reproduced that day.

**Came up.** 2026-12-18 (approved), 2026-12-19 (dropped), 2026-12-21 (lifted for the list of entries not yet on the grid;
raised again for the others), 2026-12-22 (stands).
