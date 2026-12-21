# The area fill trying the theme set's words first

**Proposed.** `Fill this area` (the Autofill tool's area fill) starts from the set's entries that fit the area before the
words of the lists. Option 1C of the plan of 2026-12-20 for the theme entries still in the set once the black squares are in.

**Why not.** It changes how the area fill picks its starting words, and no count of how many of the set it places can be
promised. The build he approved (Arthur, 2026-12-21, 13:29: "yes") is option 1A: the list of the set's entries with their
places, each written by hand. When `rank-words` came to list the set's words first (2026-12-21), the area fill, which calls
the same ranking (`ranked` in `cli/src/core/fill_area.py`), was left to pass no set, so it ranks its starting words as before.

**What would change this.** The set's short entries being left unplaced in areas he fills, often enough that the list alone
does not serve.

**Came up.** 2026-12-20 (proposed), 2026-12-21 (not in the approved build; kept apart from the ranked list's change).
