# A thinner Assistant view: no Stop, no set strip, command texts in the view

**Proposed.** Three cuts, from a reading of the theme-assistant spec for what the owner had not asked for
(2026-12-13). No Stop button, a turn being bounded by its rounds of tools alone. No strip that shows the
set above the conversation. The command buttons' texts held in the view, the backend knowing only the
message.

**Why not.** A turn costs tokens for as long as it runs, and with one request for a turn Stop is the
browser ending that request, which needs no route. The Set view and the Assistant view share one panel, so
without the strip the set cannot be seen while chatting. The command texts name the notes and the tools,
so they are kept beside them, and the owner had asked for "skills or commands to access excerpts of the KB"
(2026-12-13). Claude recommended keeping all three and the owner answered "as your recommend" (2026-12-13,
18:37): Decisions 17, 29 and 31 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
