# A button on each place the assistant proposes

**Proposed.** When the assistant proposes places for several theme words in one answer, each card has its own `Place`, so
that the constructor takes some of the words and leaves the others. Claude put it to the owner as the second of two options.

**Why not.** The words are tried together on one copy of the grid, and the figures of every card hold for all of them
together. After the first click they would describe a grid that is not there, and the constructor would have to ask again.
One button, `Place all`, writes exactly what was tried, as one Undo step (Decision 1 of the
[assistant-while-building design](../superpowers/specs/2026-12-21-assistant-while-building-design.md)). Claude recommended
it and the owner answered "go A, A" (2026-12-23, 00:09).

It is not [placing the set's short entries in one go](theme-short-entries-placed-in-one-go.md), which was set aside on
2026-12-22: there the app would have chosen the places and written them unseen.

**Came up.** 2026-12-23.
