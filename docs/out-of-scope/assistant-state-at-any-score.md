# The grid's state sent to the assistant kept at any score

**Proposed.** Option B, put to Arthur on 2026-12-22: the state of the grid that goes with every message to the theme
assistant keeps counting words of any score, whatever the box beside the line under the grid says. That is how it was
built (2026-12-21), when the checks had no minimum score yet. Its line said "words of any score", so nothing in it was false.

**Why not.** With the box ticked, the state and the assistant's own look at the grid counted different words: the same
entry could have words left in the one and none in the other, inside one answer. Asked whether the state should follow the box,
Arthur answered "go, A, and post the replies after the fix" (2026-12-22, 13:00): it follows it. Built: the state is read
with the minimum and the short-entry cut-off of the turn, and its check line, the line `Sent with it:` and the result of
every look name the words they counted. Decision 55 of the
[theme-assistant specification](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**What would change this.** The assistant calling grids dead ends that hold with weaker words, often enough that it
needs both figures. Then the state could carry two, as the look-ahead does
([why](look-ahead-with-one-figure.md)), rather than the any-score figure alone.

**Came up.** 2026-12-22 (ruled out).
