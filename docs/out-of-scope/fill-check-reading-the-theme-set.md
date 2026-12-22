# A fill check that reads the theme set

**Proposed.** Let `check-fill` read the puzzle's theme set and not judge an entry that can still become one of its words, so
that a theme word in no list does not turn amber, and red, while it is typed by hand.

**Why not.** It changes the propagation itself and what the page sends, for a mark that goes at the word's last letter. A
theme word written whole, by `Place` or `Apply`, never has it. Sparing the squares marked as theme squares is not possible:
a word with empty squares cannot be marked ([record](theme-word-marked-before-it-is-finished.md)). The approved answer is to
accept it and say so in the guide ([red-square design](../superpowers/specs/2026-12-22-red-square-and-letters-design.md),
Decision 6; approved 2026-12-22).

**What would change this.** Theme words typed by hand being the usual way to enter them.

**Came up.** 2026-12-21 (proposed as the alternative), 2026-12-22 (not chosen).
