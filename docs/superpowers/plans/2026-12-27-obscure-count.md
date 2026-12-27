# How many obscure words, said before the grid is full

2026-12-27 · the owner was shown a design page that day with two choices and a recommendation for each, and answered
"go" (17:19, lane 1's tab). That "go" takes the recommendations is Claude's reading: he named no option. Written before
the tests and the code, which come from separate contexts.

**Why.** At 100% on his first full 21x21 the owner asked "Not too many obscure words ?" (2026-12-26). The app could have
told him sooner. Run on 2026-12-27 on an invented 15x15, filled by `fill --min-score 10` with a list that has scores of
its own and then half emptied: `review` named 11 obscure entries among the 30 finished ones that are not theme entries,
and 7 squares where two obscure entries cross, with 39 entries still open. On the same grid `grid-report --state` said
`Next: fill. The tightest entry is 11 Down, 1 word left.`, and on the full one `Next: review the full grid.` The
`Review` panel lists every finished word with its score and gives no count; nothing on a row says the word is obscure.

## Decisions

His words first; what beat what; then Claude's defaults, which he saw on the page and did not rule on.

- **What is obscure.** Already his (2026-12-22, 17:45; Decision 9 of the
  [milestone-3 design](../specs/2026-12-22-milestone-3-fill-with-help-design.md)): what `review` marks `obscure`. This
  plan adds no second meaning, no figure of its own and no setting.
- **Where the count shows.** In the block under the grid that the procedure plan builds
  (`2026-12-26-procedure-visible.md`, beside this page once `feat/procedure-visible` is merged), from the fill step on,
  with a click to `Review`; and in
  `Review`, which says the count and marks its rows. It beat [`Review` alone](../../out-of-scope/obscure-count-in-review-only.md)
  and [a tint on the grid](../../out-of-scope/obscure-words-tinted-on-the-grid.md).
- **The fill tools say nothing of their own for now.** After a fill the count moves. It beat
  [a count on each way of `Fill this area`](../../out-of-scope/area-fill-ways-with-their-obscure-count.md).

Claude's defaults:

- The Autofill tool's `Min Score` keeps its starting value, which is under the line of 40: a fill at that value places
  words that `review` then marks. Raising it is another change.
- The box `Count only words of … or more` under the grid is not touched. It decides which words the dead-end check
  counts; it says nothing of the words already in. The notes on it stand
  ([one](../../out-of-scope/checks-minimum-score-without-the-box.md),
  [two](../../out-of-scope/checks-minimum-score-two-signals.md)).
- The count is read off `review`'s answer and never worked out a second way. So a word scored only by its letters is
  never counted, and with a list that has no scores of its own the line may never show.
- Where no finished entry is obscure, nothing is said.
- One review of the branch at the end, none of this page.

## Slices

1. **`Review` says how many, and which** (this page pins it). Page and documents only: the command, the route and the
   adapter do not change.
2. **The figures in the state and the block.** After slice 1 of the procedure plan is on `main`. `grid-report --state`
   gains the two figures, from the function `review` uses and not a second rule; the route passes them; the block's
   `Current step` row says them from the fill step on, and a click on them opens `Review`. The state the assistant is
   given carries them with no new behaviour asked of it. Values when it is next. The paragraph of
   `docs/specs/CLI_SPEC.md` under `review` that says what the web app shows gains the count and the mark there. Built by
   the procedure lane, whose files these are (the coordinator, 2026-12-27).

## What must be true in slice 1

1. With an answer in which at least one item of `entries` has `obscure` true, the panel shows one line under its first
   line and above `Review again`:
   `15 obscure words, 9 squares where two cross.`
   The first figure is the number of items of `entries` whose `obscure` is true; the second is the length of
   `obscure_crossings`. With one: `1 obscure word`, `1 square where two cross`. With no such square the line ends after
   the words: `15 obscure words.`
2. With no obscure entry there is no such line, whatever the number of entries.
3. In `Worst first`, each entry whose `obscure` is true carries the mark `obscure`, inside its button, after the score,
   as an entry of the theme set carries `theme`. Its title is
   `In none of your lists, or under 40 in a list's own scores`. No other entry carries it. The page never works out
   what is obscure: it reads the field.
4. While the first line says `The grid has changed since this review.`, the line of rule 1 is greyed with the lists
   below it. While there is no answer yet there is no line.
5. Nothing else of the panel changes: the first line and its texts, `Repeated`, the lines of the crossings, the order
   of the entries, `never` and `rejected`.

Settled after the tests were written (Claude's defaults, 2026-12-27), where rules 1 to 5 said nothing:

- The line is shown whenever the lists below it are, and from the same answer: so also while the panel asks again
  with an earlier answer still on the screen.
- An answer with no `obscure_crossings` counts no square.
- `never` and `rejected` stay where they are, outside the entry's button; the mark is inside it.
- The tests hold that the line stays when the grid has changed; that it is greyed is seen in the browser walk, since
  the page's tests tell an outdated panel by its first line only.

**The names the tests use**

- `ReviewList` (`src/components/bench/ReviewList.jsx`) with the props it has today. The line of rule 1 is a paragraph
  of class `xw-review-obscure`; it is no live region, so that the first line stays the panel's only `status`. The mark
  of rule 3 is a `span` of class `xw-review-obscure-mark`.
- The tests go in `src/components/bench/__tests__/ReviewList.count.test.jsx`, with answers written in the test as
  `ReviewList.obscure.test.jsx` writes them.

**Tests and documents**

6. Tests from an agent that sees this page, `docs/specs/CLI_SPEC.md` (`review`) and the existing test files, and not
   `ReviewList.jsx`: rules 1 to 5, each form of the line, an answer with obscure entries and no crossing, an answer with
   none, an outdated answer.
7. Made incomplete, corrected in the same branch: `docs/user-guide/reference/web-app.md` (`Review tool`),
   `docs/user-guide/how-to/check-and-clean-a-grid.md` (its section on the review), the built pages of the guide, and
   the rows of `docs/diataxis/claims.md` that quote them. `docs/specs/CLI_SPEC.md` is left to slice 2: no output of
   the command changes here, what its paragraph on the web app says stays true, and each branch that edits that file
   takes a version of it (the coordinator, 2026-12-27).
8. Walked in a browser on an invented grid before it is called done.
