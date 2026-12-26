# The theme file as the home of the set

**Proposed.** Option F of the design page of 2026-12-26 for the theme list file: the file on disk is the puzzle's one
theme set, and every saved version reads it when it is opened. A word added in one version is in all of them, and when
a save and the file differ, the file wins.

**Why not.** A word taken out in a later version would turn red in an earlier one, where it is still on the grid.
Opening a save could change it. A word list file cannot hold the set as typed (`Tina Fey` is skipped as
`not letters only`), so the marks, the title and the typed spelling would need a second file. The Theme tool would need
the backend. And replacing the set on a load goes against "a file's lines are added"
([note](theme-file-load-replacing-the-list.md)). Claude recommended option M, where the set stays in the grid and the
file follows it, and the owner answered "1 M" (2026-12-26, 18:56): Decision 1 of the
[theme list file design](../superpowers/specs/2026-12-26-theme-list-file-design.md).

**What would change this.** Wanting one set across the versions of a puzzle often enough that adding a word to each
version by hand costs more than a word going red in an older one.

**Came up.** 2026-12-26.
