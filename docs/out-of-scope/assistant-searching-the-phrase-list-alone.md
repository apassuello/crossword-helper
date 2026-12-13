# The assistant searching `broda.owl` alone

**Proposed.** The chat's tools would search `data/wordlists/external/broda.owl` and no other list, which
takes the list names out of a turn. Claude leaned to it on 2026-12-13, after measuring the default list
only.

**Why not.** Measured the same day over every `.txt` list under `data/wordlists/`: the default list is
almost wholly inside `broda.owl`, but the large raw lists and the themed lists hold many entries it lacks,
and the foreign-words list nearly all of its own. To measure again, count for each list the grid forms that
`broda.owl` does not hold. Asked to choose between `broda.owl` with the lists selected for autofill (a) and
`broda.owl` alone (b), the owner answered "3. a" (2026-12-13, 19:48): Decision 21 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
