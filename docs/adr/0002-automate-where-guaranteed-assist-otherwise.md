# ADR-0002: Automate where the result can be guaranteed, assist otherwise

- **Status:** Accepted
- **Date:** 2026-12-08
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** not stated by the owner
- **Whose words:** the decision is the owner's where it quotes him or cites the signed scope. Context,
  Consequences and Re-evaluation Triggers are Claude's reading of it.

## Decision

**The app automates a step only when efficiency or quality can be guaranteed; everywhere else it assists and
the constructor chooses.** The owner's words: "The goal is to offer automation when efficiency/quality can be
guaranteed, and only 'assist' otherwise. How is ours to figure out. Instead of doing everything by hand"
(2026-12-08).

## Context

The craft sources say what a good result is at each stage. They do not say how software should get there, and
the constructors they quote disagree about how much to hand to a tool: two use automatic fill as a test of
whether a grid can be filled, one calls it poor at lively fill, one declines it altogether, one shares the fill
with the software. The principle settles which side of that line each feature of this app sits on.

## Consequences

- Every option in the design carries a call: "automate", "assist", or a note where neither applies (the option
  needs outside data, is engine work, or lies outside the scope). As of 2026-12-08 the owner has assigned no
  stage and no option; the calls in the design document are Claude's proposal.
- A working test for "guaranteed", proposed by Claude and not ruled: the result is arithmetic, a fixed rule, or
  a proof. Counting words, mirroring a block, pairing entries by length and proving that no fill exists pass it.
  Ranking, suggesting and anything involving taste do not.
- A proof that holds in one direction only is automated in that direction only. The fillability check can prove
  that no fill exists; when it finds no such proof, that promises nothing about a good fill.
- Automatic fill is on the "assist" side: [ADR-0004](0004-autofill-is-a-helper-inside-stages.md).

## Re-evaluation Triggers

- A stage where neither call fits, or where the owner assigns a call that differs from the proposed one.
- "Guaranteed" needs a sharper definition than the working test above.
