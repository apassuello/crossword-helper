# ADR-0005: The goal is the end state; milestones follow the workflow

- **Status:** Proposed
- **Date:** 2026-12-08
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner

## Decision

**Proposed, not ruled: the milestones are ordered by workflow stage, and the goal is what is true when the last
one lands.** The first half is Claude's proposal. The second half follows the owner's correction: "For
milestone 1, isn't it more the end goal ? And the milestones are how we get there ?" (2026-12-08).

The milestones themselves are in the [roadmap](../roadmap.md).

## Context

A first roadmap named "end to end in the app" as milestone 1: the smallest set of features that makes the
goal's sentence literally true, by closing the three places where the constructor must leave the app today. It
left five more milestones after the goal. The owner's question above pointed at the error: the scope asks that
every stage either does the work or helps, "Instead of doing everything by hand", and a thin path with blocks
and fill still done by hand does not meet that.

## Candidates

### A. Workflow order (proposed)
- Theme set, then the grid, then the fill, then finishing; grids from patterns after those.
- The owner is the first user. He can construct a real puzzle alongside, and each milestone carries him one
  stage further. Until its milestone lands, a later stage works as it does today.
- Cost: the stages the app has nothing for at the end of the workflow (test-solving, a submission file) come
  late.

### B. Empty stages first
- Theme development, checks and test-solving, and a submission file first; the middle stages deepened after.
- Put to the owner on 2026-12-08 as the alternative, with a recommendation against it: it gives an export
  before there is a puzzle worth exporting. He did not rule on the order.

## Consequences

- The first thing to build is the same under both candidates: the theme workbench.
- Grids from patterns comes last although it belongs to the black-squares stage, because it needs a pattern
  library and a search design that do not exist yet, and blocks by hand already cover the stage.

## Re-evaluation Triggers

- The owner rules on the order.
- A milestone turns out to need something from a later one.
