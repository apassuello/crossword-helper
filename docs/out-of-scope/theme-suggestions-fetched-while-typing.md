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

**Came up.** 2026-12-14.
