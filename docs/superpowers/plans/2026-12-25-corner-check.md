# The check under the grid searches the corners

2026-12-25 · the owner approved the design that day ("sure"). Written before the tests and the code, which come from
separate contexts.

**Why.** The line under the grid says `No dead end found.` over a corner that the area search proves to have no fill. The
proof is there today only for someone who marks that corner. The
[milestone 3 design](../specs/2026-12-22-milestone-3-fill-with-help-design.md), section 3, left the check as it is; this page
changes that for the corners.

## Decisions

- The app searches the corners by itself and names one that has no fill; it says so when one is not settled in time
  (owner, 2026-12-24, "1 A", over rewording the line only and over dropping it).
- `List where they fit` does not search corners: the word is placed, the line then names the corner, one Undo takes it back.
  This is Claude's recommendation, taken as the default: "sure" answered a question that offered it and its alternative, a
  search before each place is offered, at up to half a second a place.
- The corners are searched once the black squares are in, by the rule of the `Next:` line (`pattern_in`,
  `cli/src/core/grid_report.py`): no open entry runs from edge to edge, or the black squares are at the usual maximum of the
  size. Claude's default, 2026-12-25, after a walk in the browser: on a blank 15x15 the line said that all four corners can't
  be filled, which is true and of no use to anyone.
- Left out: the middle and the sides, what would free a dead corner, the theme assistant.

## The question

"Has this corner any fill of its own?": words for its entries that leave every entry crossing them a word. Not "a fill that leaves no dead end elsewhere", which `search-area` asks. A corner
without a fill of its own proves that the grid has none. A fill of its own promises nothing: it can still clash with the rest
of the grid.

Measured on 2026-12-24 and 2026-12-25 on invented grids with random words. On the finished pattern of the user guide's example every corner was
settled within 0.2 s, where the question of `search-area` left a third open after 10 s. On random patterns of 11, 15 and 21
squares a side, 2 s a corner settled 83% of the corners and found 840 of the 891 dead ones that 10 s found.

## What must be true

**The command: `check-fill --corners`**

1. A corner is the square of `min(7, size // 2)` rows and columns at each corner of the grid. Its entries are the open
   entries through its empty squares, each filled to its end, as in `search-area`.
2. The answer gains `corners`: `null` when `refuted` is true, and while the black squares are not in (a black square counts
   towards the maximum, and an entry is open when it has an empty square, as for `pattern_in`), else four objects in the order top left, top right, bottom
   left, bottom right: `{"corner": "top left", "row", "col", "size", "state"}`. `row` and `col` are its first square, counted
   from 0, and `size` its number of rows.
3. `state` is `full` (no open entry runs through it), `fill` (a fill was found), `no_fill` (every word was tried and there is
   none) or `not_settled` (its time passed). Each corner has two seconds of its own. A fill leaves each entry that crosses
   the corner's entries a word, also where it crosses them outside the corner: a corner whose entries can be filled only by leaving
   such an entry without a word is `no_fill`.
4. The words are those of the check: the same lists, `--min-score` and `--any-score-up-to`; no word twice and none that is in
   the grid already. A fill found is not put through the check of the whole grid.
5. Without `--corners` the answer is what it is today, without the key.

**The adapter and the route**

6. `check_fill(..., corners=False)` passes `--corners` when true. `POST /api/grid/check-fill` reads `corners`, false when
   absent; anything but true or false is a 400 `INVALID_REQUEST` with `'corners' must be true or false`. The answer is relayed
   unchanged.
7. It ends no area search, and no area search ends it. A newer check with corners ends the one before it, if that is still
   running, as a newer area search ends an older one: the older request answers 409 `SEARCH_REPLACED`. A check without corners
   ends nothing and is ended by nothing.

**The page**

8. An answer with no dead end is shown at once, as today. The hook then asks again with `corners: true`, by the rules of its
   second question at a dead end: the same token, so it is dropped after any change, and a failure leaves the line as it was.
   So does `null`. The page does not judge the black squares itself. When the same question is asked again (the check switched
   off and on, a letter typed and undone, the same grid in another document), what was said of the corners stays until the new
   answer on them is in, and stays if that fails.
9. `useFillCheck` returns `corners`: the list, and `[]` until it is in and in every status but `clear`. `status` stays `clear`
   over a dead corner, so the counts, the letters and the lists go on. `deadCells` then holds the empty squares of every corner
   with `no_fill`, which the grid draws in amber as it draws a dead entry.
10. The line. `<words>` is `with words of 40 or more`, as `wordsCounted` gives it, or `as the grid stands` when every word
    counts.

| The corners | The line |
|---|---|
| one `no_fill` | `The bottom right corner can't be filled <words>.` |
| several `no_fill` | `The top left and bottom right corners can't be filled <words>.`; of three, `The top left, top right and bottom left corners …` |
| no `no_fill`, some `not_settled` | today's sentence, then ` The top left corner was not settled.`; of several, ` The top left and top right corners were not settled.` |
| only `fill` and `full`, at least one `fill` | today's sentence, then ` Each corner has a fill of its own.` |
| all `full`, or not in yet | today's sentence alone |

11. Over a dead corner the line has `data-status="dead"`, so that it looks as it does at a dead end.

## Order

Tests by a separate agent, seen to fail. The code, in the repo's order: command, adapter, route, page. Then the user guide,
`CLI_SPEC.md`, `openapi.yaml` and `API_REFERENCE.md`. A walk in the browser on an invented grid. One review of the branch.
