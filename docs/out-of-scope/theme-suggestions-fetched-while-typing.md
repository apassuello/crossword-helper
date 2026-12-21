# Placement suggestions fetched while the set is typed

**Proposed.** Two forms. On a document opened with no entry, fetch the placement suggestions unasked once,
after the first report on the entries typed into it. Or refetch them after every change of the set, as a live
view.

**Why not.** The first makes suggestions appear after a first paste and vanish at the next change, the only
case where typing fetches anything. The second sends a placement request for every change and moves the
suggestions while the constructor edits, against W8's rule that a change drops them. Claude recommended that
a document opened empty gets its suggestions from "Find placements" only, and the owner answered "2. b)"
(2026-12-14, 16:31): ruling D of the
[milestone-1 spec, section 6.6](../superpowers/specs/2026-12-11-milestone-1-theme-set-design.md).

**2026-12-21: the same for the list of the set's entries not on the grid.** That list (`List where they fit`, at the foot
of the Theme panel) is asked for by its button, and any change of the grid, of the set's entries or of the ticked word lists drops it,
placing a word among them; a live list was left out of the build he approved on 2026-12-21 (option 3 of the plan of
2026-12-20), by this ruling.

**Came up.** 2026-12-14, 2026-12-20 (the list of the set's entries not on the grid, proposed), 2026-12-21 (not in the
approved build).
