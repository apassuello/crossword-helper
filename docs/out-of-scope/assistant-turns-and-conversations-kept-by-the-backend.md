# The backend keeping the assistant's turns and conversations

**Proposed.** In version 0.1.1 of the theme-assistant spec a message took three requests: one to start a
turn, which answered with a turn id; one to listen to that turn's events; one to stop it. The backend kept
the 20 most recently used conversations in memory, each under an id, held a turn's events until a listener
came, kept the last event for a listener that came late, and stopped a turn nobody had listened to for 30
seconds. It refused an unknown conversation and an unknown turn with 404, and a second turn on a
conversation with 409. This copied how autofill reports its progress. Claude proposed it on 2026-12-13.

**Why not.** A reading of the spec for what could be cut (2026-12-13) found that each of those parts exists
only because sending and listening are separate requests, and that a page reload lost the stored
conversation anyway. Claude recommended one request for a turn, with the reply streamed back on it and the
conversation held by the view, and the owner answered "as your recommend" (2026-12-13, 18:37): Decisions 25
and 26 of the [theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md). Keeping a
single conversation in the backend was the smaller cut shown beside it. It would still need a way for the
view to learn that a restart had lost the conversation.

**What would bring it back.** Stage 2 of the spec starts by proving the one-request stream on the project's
own server. If that proof fails, this is the design to return to.

**Since 2026-12-26** a reload no longer loses the conversation: the view keeps it in the tab's own storage
(Decision 61 of the same specification), and the backend still keeps none. The reason above against the three
requests stands without that half.

**Came up.** 2026-12-13.
