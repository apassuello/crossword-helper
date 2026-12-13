# Remembering a turn that ended early

**Proposed.** Keeping, in the conversation the model sees next, a turn that was stopped or that hit its
length limit or its limit of tool rounds, cut back to its last finished step, so that the tool work it did
is not lost and not paid for twice.

**Why not.** Anthropic's API takes only a conversation that is complete in form, so a kept turn needs rules
for where to cut it, and those were not checked against the API. Asked to choose between remembering only a
turn that ends normally (a) and keeping an early-ended turn up to its last finished step (b), the owner
answered "5. a" (2026-12-13, 19:48): Decision 18 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**What would bring it back.** Sample tasks in stage 3 of the spec that often end on a limit.

**Came up.** 2026-12-13.
