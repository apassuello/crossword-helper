# ADR-0003: Three ways to do the black-squares stage

- **Status:** Accepted
- **Date:** 2026-12-08
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner
- **Whose words:** the decision is the owner's where it quotes him or cites the signed scope. Context,
  Consequences and Re-evaluation Triggers are Claude's reading of it.

## Decision

**The black-squares stage is supported in three ways: blocks placed by hand on a blank grid, a grid pattern
chosen from a library, and a pattern search of our own.** The owner's words: "Blank grid, blocks by hand (A),
Grid pattern from a library (B) and we'll implement our own Software searches patterns for placements (C)"
(2026-12-08).

## Context

The research drew several ways of building a whole puzzle and showed them to the owner as sketches. They differ
mostly in how the grid's black squares come to be. The owner ruled on each.

## Candidates

### Blank grid, blocks by hand
- Kept. It is what the app does today, with 180-degree symmetry.

### Grid pattern from a library, chosen by the lengths of the theme entries
- Kept. The research holds no worked account of a constructor doing it; several tool documents describe a
  pattern library or a search over published grids.

### Software searches patterns for placements
- Kept, as our own implementation. One tool document describes scanning patterns for ones a short list of theme
  words fits.

### Designing the grid and filling it as one activity
- Set aside: every way of building brings value "except number 1" (it was the first route in the sketch).
  Recorded in [docs/out-of-scope/grid-and-fill-as-one-activity.md](../out-of-scope/grid-and-fill-as-one-activity.md).

### Themeless puzzles
- "deferred": not rejected, not scheduled. Recorded in
  [docs/out-of-scope/themeless-puzzles.md](../out-of-scope/themeless-puzzles.md).

## Consequences

- The grid stage needs a source of patterns. Which library, and under what licence, is not yet specified.
- A pattern search of our own is new engine work. Nothing about how it searches is decided.
- By hand remains a full path, so the two new ways add to the stage and do not replace it.

## Re-evaluation Triggers

- No pattern library can be used under an acceptable licence.
- The pattern search proves too slow at 21x21 (nothing is measured as of 2026-12-08).
