# `theme find` reading lists with the fill loader's reader

**Proposed.** A reading of the theme-assistant spec for what it could reuse (2026-12-13) proposed that
`theme find` read list lines with `WordList.parse_line`, the fill loader's reader, plus a step that removes
surrounding quotes, in place of the reader the spec gives it.

**Why not.** `WordList.parse_line` cuts a line at its first separator, so it skips the entries of
`data/wordlists/external/broda.owl` that are quoted and hold a comma. It also removes accents from the text
it returns, and `theme find` shows that text. The quote rule would have to be written either way, so the
reuse removes fewer than half of the reader's rules. Changing `WordList.parse_line` itself would change what
fill loads. Claude recommended keeping the spec's reader and the owner answered "as your recommend"
(2026-12-13, 18:37): Decision 28 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
