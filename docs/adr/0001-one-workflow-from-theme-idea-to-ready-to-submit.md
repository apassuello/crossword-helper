# ADR-0001: One workflow, from a theme idea to a puzzle ready to submit

- **Status:** Accepted
- **Date:** 2026-12-08
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner
- **Whose words:** the decision is the owner's where it quotes him or cites the signed scope. Context,
  Consequences and Re-evaluation Triggers are Claude's reading of it.

## Decision

**The app supports one construction workflow: the main path the craft research drew, in ten stages, for
American-style themed puzzles at 15x15 and 21x21.** At each stage the app either does the work or helps the
constructor do it. The work is done when a theme idea becomes a puzzle ready to submit without leaving the app.

The ten stages, in order: target and constraints; theme and theme entries; placing theme entries; black squares;
testing the grid; filling; review of the full grid; clues; checks and test-solving; submission.

## Context

The app grew feature by feature: a grid editor, word lists, word search by pattern, autofill, theme placement, clues. No
document said which way of building a puzzle those features serve, so each new feature was argued on its own.
The owner asked for the reverse order: learn how constructors actually build a puzzle, then build support for
that.

The owner's words, all 2026-12-08 unless dated:

- Goal: "I want to learn about the proper 'workflow' or workflows used/implemented/designed by crossword
  builders to actually build the stuff. So not the mapping algorithms or whatever, but actual know how."
  (2026-12-07)
- The path: "The path is not first blocks by hand. You showed in the figures what the workflow is or can be."
- Done: "Agreed on the 'done', let's not stick to 15x15 though, I'd like to support 21x21 too"
- Users: "it is for me first, then my partner, then the public"

The full signed scope, with its in and out lists, is section 1 of the
[construction-workflow design](../superpowers/specs/2026-12-08-construction-workflow-design.md).

## Consequences

- Every feature is placed at a stage. A feature that serves no stage needs its own argument.
- The parts of the workflow the app does least for are inside the goal: developing the theme (today it only
  loads a finished list), and fact-checking and test-solving (today nothing).
- The app stops at "ready to submit". Sending a puzzle to an editor and tracking the answer are outside (a
  reading of the scope, accepted with the in and out lists as a whole).
- Which ways of building are kept inside this workflow, set aside or deferred is
  [ADR-0003](0003-three-ways-to-do-the-black-squares-stage.md).

## Re-evaluation Triggers

- The owner's partner turns out to build puzzles by another path. How the partner works is not on record.
- Themeless puzzles are taken up (the owner's ruling on them is "deferred").
