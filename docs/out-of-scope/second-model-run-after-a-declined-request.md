# Running a declined request again on another model

**Proposed.** Anthropic's API can run a request that its safety filter declines again on another of its
models, chosen by the kind of decline and billed at that model's price. It is a beta setting on the request
(Anthropic's guide "Refusals and fallback", read 2026-12-13). Version 0.1.1 of the theme-assistant spec
proposed turning it on (proposal 20).

**Why not.** With it, a reply holds a block that marks the hand-over and must be sent back in its place,
while some of the blocks before it must be left out. The spec's loop sends every block back as it came, and
had no text for any of this. A conversation that was handed over also stays on the other model for about an
hour. The gain is for a theme request declined by mistake, which Claude expects to be rare and has not
measured. Claude recommended ending the turn and the owner answered "as your recommend" (2026-12-13,
18:37): Decision 20 of the [theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
