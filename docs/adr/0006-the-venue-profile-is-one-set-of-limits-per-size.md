# ADR-0006: The venue profile is one set of limits per size

- **Status:** Accepted
- **Date:** 2026-12-11
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner

## Decision

**The venue profile is one set of limits for each grid size the app offers. A check finds it from the grid's
size. It is not saved with the grid, and the constructor does not choose it.**

The owner's part, in two answers of 2026-12-11:

- Claude proposed to "look the profile up by size, drop U5" in the cut of milestone 1 (U5 was the unit that
  let the constructor choose a profile), because with one profile per size "there is nothing to choose and
  nothing to save". Asked "Shall I revise the cut file this way?", he answered "yes".
- Asked what the venue profile covers, with the options "a. One set of limits per size. b. Venues you choose
  between; the profile then becomes a saved field and the chooser unit returns", he answered "accept both",
  which took option a here and the recommended option of a second question, on how the work is run.

Which values each set holds is not part of this decision.

## Context

Two checks hard-code a block limit today and disagree: the CLI's standards check and the backend's grid check.
The work package proposed a venue profile that both would read, and its first text had the profile saved with
the grid and chosen when a grid is started. A simplicity review of the milestone-1 cut pointed out that with
one profile per size the profile is a function of the size, which the grid document already holds: saving it
adds a second field to carry wherever a grid is written, and a chooser with one option per size.

## Candidates

### A. One set of limits per size, looked up (accepted)
- Nothing to save and nothing to choose. The two checks read the same set.
- Cost: a constructor aiming at a venue whose limits differ from the default for its size cannot say so in the
  app.

### B. Venues the constructor chooses between
- Several sets per size, each named for a venue; the choice is saved with the grid.
- What the package's first text implied. Set aside: the craft sources disagree by venue and the values are not
  sourced yet, and the choice costs a document field and a unit of interface work before any limit is in use.

## Consequences

- Milestone 1 adds no profile field to the grid document and no profile chooser.
- The CLI's limit and the backend's become one value per size. Which of today's two survives is not known
  until the values are sourced from the craft statements; the owner sees them, with their sources, before the
  profile is built.
- The 11x11 size gets a set too, so that today's check keeps working there. This is Claude's default, not part
  of the owner's answer.

## Re-evaluation Triggers

- The owner wants to construct for a venue whose limits differ from the default for its size.
- Milestone 4's report or export needs to name a venue.
