# ADR-0004: Autofill is a helper inside stages, not a stage

- **Status:** Accepted
- **Date:** 2026-12-08
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner
- **Whose words:** the decision is the owner's where it quotes him or cites the signed scope. Context,
  Consequences and Re-evaluation Triggers are Claude's reading of it.

## Decision

**Automatic fill is used inside stages, in small steps the constructor controls.** The owner's words: "autofill
(or its subcomponents) may be used in different steps, for small, controlled leaps to help the user. We'll need
to improve our algorithms/system too" (2026-12-08).

That autofill is therefore not a stage of its own is Claude's reading, recorded in the note under the signed
scope. The owner did not say it in those words.

A companion ruling the same day, on explaining a dead end: "This would be nice, a guided 'walkback' somehow,
identifying the problematic areas". It makes the walkback wanted, not scheduled.

## Context

Today the app fills a whole grid in one run. The craft sources differ on a whole-grid automatic fill: two use
it as a test of whether a grid can be filled at all, one calls it poor at lively fill, one declines it, one
shares the fill with the software. Where they describe filling, it is a sequence of choices made by the
constructor with a tool's help. Under [ADR-0002](0002-automate-where-guaranteed-assist-otherwise.md) the quality
of an automatic fill cannot be guaranteed, so it sits on the "assist" side.

Two earlier specs speak about autofill. The September spec
(`docs/superpowers/specs/2026-09-07-domain-capabilities-design.md`) calls the beam-search autofill "retiring".
The novice spec (`docs/superpowers/specs/2026-10-23-novice-readiness-design.md`) keeps autofill, makes it safe,
and puts solver fill quality beyond its default out of scope. This ruling supersedes neither text by name.

## Consequences

- Filling is designed around choices: candidates for a slot, a region filled on request with alternatives the
  constructor accepts or rejects, and a way back out of a dead end.
- Proposed by Claude, not ruled: whole-grid autofill stays as it is, useful as a test of the grid.
- Work on the fill algorithms is expected. Its scope is not yet specified.

## Re-evaluation Triggers

- Region-sized automatic fill turns out no better controlled than a whole-grid run.
- A later ruling settles how this relates to the September spec's "retiring" and the novice spec's scope.
