# The checks' minimum score for short entries taken from the fill algorithm

**Proposed.** Two other answers to a list whose shortest words score under the minimum (in the shipped `comprehensive`
no word of three letters scores over 36, none of four over 48): a switch between the flat minimum and Beam search's
rule, under which entries of three letters or fewer count every word; or the checks using the selected algorithm's own
rule.

**Why not.** Beam's rule frees three-letter entries only, so four-letter ones still have no word at 50 on
`comprehensive`, and the default algorithm, Repair, uses one flat minimum for every length. Asked on 2026-12-21 whether
the checks should keep the flat minimum, Arthur answered "Flat and configurable too" (20:18); asked what "configurable"
should change, among a cut-off for short entries, a figure of the checks' own and a switch to Beam's rule, he chose
"Short-entry cut-off". Built: `except in entries of up to` beside the box below the line under the grid, `—` (the flat
minimum, the default), 3 or 4 letters; it applies to the checks, and the Autofill tool's fills keep their own rules.

**What would change this.** The checks and the fill disagreeing on short entries in practice, for someone filling with
Beam or Hybrid.

**Came up.** 2026-12-21.
