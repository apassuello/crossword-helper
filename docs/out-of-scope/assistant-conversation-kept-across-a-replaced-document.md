# The assistant's conversation kept when the document is replaced

**Proposed.** Up to version 0.1.4 the theme-assistant spec said nothing on New grid, Open saved or an import
while a conversation exists, so by its silence the conversation, a running turn and the candidate rows
stayed. Claude put it to the owner as the other option on 2026-12-14.

**Why not.** A candidate row's facts are true of the set its turn sent. Kept across a replacement, a row
could be added to another puzzle's set with a status that no longer holds. Milestone 1 already rules that a
list load answering after the document was replaced is dropped. Claude recommended a new conversation at
each replacement and the owner answered "Accept all" (2026-12-14, 11:54): Decision 36 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**What was built instead.** Each puzzle keeps its own conversation in the browser tab: put away when the
document is replaced, back when that puzzle is opened again, and kept over a reload. A `Save as text` button
downloads it. The reason above still holds, so no conversation is shown on another puzzle. The owner took
the recommendation with "go with recommendations" (2026-12-26, 14:27): Decision 61 of the same specification,
which amends Decision 36.

**Came up.** 2026-12-14; 2026-12-26.
