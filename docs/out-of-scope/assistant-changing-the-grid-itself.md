# The assistant changing the grid itself

**Proposed.** On request the assistant applies the steps it has tried, squares or words, to the grid while it answers,
each as an Undo step, with no click by the constructor. Claude put it to the owner as the third option on 2026-12-21.

**Why not.** Tools only read, and the grid changes when the constructor clicks (theme-assistant spec, section 4.1).
[ADR-0002](../adr/0002-automate-where-guaranteed-assist-otherwise.md) has the app automate a step only where the result
can be guaranteed, and a choice of squares or of a place is not. The grid also lives in the browser, so changes made
during an answer would need a path of their own. Claude recommended that every change stay one click on what was
tried, and the owner answered "Default to all" (2026-12-21, 13:46, as the coordinator session reports it) to nine
questions that each showed one recommended option: Decision 50 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-21.
