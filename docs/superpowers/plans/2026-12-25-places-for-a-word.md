# The places that work for one word

2026-12-25 · the owner approved it that day ("yes", 22:52, to the three choices as recommended). Written before the tests
and the code, which come from separate contexts.

**Why.** The owner, that day: "Would be nice to have a tool that, for a given word, helps us find locations that work". Of three
readings put to him he chose "A" and "C together": any one word he picks, and a verdict he can trust. `List where they fit`
runs for the whole theme set at once, only for words in it, and says `No dead end found` over a corner that has no fill.

**What was measured**, 2026-12-25, on the files of `main` after #244, on invented grids (the guide's pattern, the 15x15 and
21x21 samples; empty and partly filled; words of 4 to 8 letters; Min Score 50; two lists; four runs at a time):

- On partly filled grids whose corners all had a fill, 37 of 798 places said to have no dead end leave a corner without one. On empty patterns, 3 of 1111.
- Where a corner had no fill before the word, all 94 places were still said to have no dead end.
- The search of the four corners took 0.3 s a place on a 15x15 and 0.6 s on a 21x21 (medians), 3.3 s at most. For all the
  places of one word: at most 8 s on a 15x15; on a 21x21 more than 10 s for 33 of 84 words, 30 s at most.

## What he sees

In the Search tool, under the words for the selected entry, a box `Where does a word fit?` and a button `Find places`:

    SUNRISE (7 letters) · 6 places
    23 Across   [Place]   No dead end found. Each corner has a fill of its own. Tightest crossing: 41 words.
    8 Down      [Place]   No dead end found. The top left corner was not settled. Tightest crossing: 12 words.
    51 Across   [Place]   The bottom right corner can't be filled with the word here.
    40 Down     [Place]   Dead end: the grid can't be filled with the word here.

## Decisions

The owner's: one word of his choice; places in the entries that exist; each judged with the corner search. And, by his "yes"
to them as recommended:

1. **Where.** The Search tool, for any word of 3 letters up to the grid's width, in the theme set, in the lists, or in neither
   (over the Theme tool, where it would read as being for theme words only).
2. **`Place`.** A word of the theme set is written, marked and locked, as in the Theme tool. Any other word is written as a
   click on a listed word writes it: not marked, not locked; `Cmd+L` marks it. One Undo takes either back (over always
   marking, which would add fill words to the set).
3. **Which places get the corner search.** Those with no dead end, the most room first, for ten seconds in all. The rest say
   `Corners not searched.` One answer comes when all is done (over searching every place, up to about 40 s on a 21x21).

Claude's defaults, listed to him with the plan:

4. While the black squares are not in, by the rule of the line under the grid, no corner is searched and a line says so.
5. A corner with no fill before the word is said once above the places.
6. Unchanged: the crossings' counts, the minimum score and its cut-off, the first five places with `Show all`, the preview on
   the grid, and the list of the whole set in the Theme tool, which gets no corner search (its words times these seconds).

Claude's defaults, taken while writing this page:

7. An entry of the set that is set aside does not make the word one of the theme set for `Place`.
8. A newer search for a word ends the one before it, as a newer check of the corners does.

Left out: positions before the black squares are in (`docs/out-of-scope/word-positions-before-the-black-squares.md`), places
over letters of the fill, the middle and the sides of the grid.

## What must be true

**The command: `theme fit --word WORD`** (`fit(document, grid, index, *, word=None, min_score=0, budget_seconds=…,
corners_budget_seconds=…, clock=…)`, which calls `corner_states` by that name in its own module)

1. The word's grid form is the one an entry of a theme set has (`Tina Fey` is `TINAFEY`). The file's `theme` is not read, so
   a set that `theme report` refuses is no refusal here. `entries` or `on_grid` has that word alone, with the keys of today
   (`index` 0), and `counts` counts it alone. A form under three letters is refused with `The word needs three letters or
   more`, one longer than the grid is wide with `The word is longer than the grid is wide`, and one of a length the grid
   can take that holds a character outside A to Z with `The word can only have the letters A to Z` (a theme set may hold
   such an entry; `theme place` refuses it): code `INVALID_WORD`, exit 1.
2. The answer gains `pattern_in`, whether the black squares are in, as `grid-report --state` gives it; `corners`, what
   `check-fill --corners` answers for the grid as it stands (four objects, or `null` when `refuted` is true or `pattern_in`
   false); and `corners_timed_out`.
3. Each place gains `corners`: those four objects for the grid with the word written in, at the same minimum, or `null` when
   the place was not searched. A place is searched when its `dead_end` is `false` and `pattern_in` is true, in the order of
   today's list, until ten seconds have passed since the first of them began; a place that has begun is finished.
   `corners_timed_out` is true when a place was left out for the time alone.
4. Order: the places with no dead end and no `no_fill` corner, the most room first; then those not tried; then those with a
   `no_fill` corner; the dead ends last.
5. Without `--word` the answer is what it is today, without the new keys, and no corner is searched.

**The adapter and the route**

6. `theme_fit(..., word=None)` passes `--word WORD` when `word` is not `None`, and then runs as a check with corners does: a
   newer search for a word ends the one before it, if that is still running, and never the list of the whole set.
   `POST /api/theme/fit` reads `word`: anything but a string is a 400 `INVALID_REQUEST` with `'word' must be a string`; a
   search that a newer one ended is a 409 `SEARCH_REPLACED` with `A newer search for a word replaced this one`; the command's
   refusal is a 400 with its own code. The answer is relayed unchanged. A search for a word can last as long as the
   trials, the corners of the grid as it stands, the ten seconds and one more place: the adapter waits
   `THEME_FIT_WORD_TIMEOUT` for it, and the list of the whole set keeps `THEME_FIT_TIMEOUT`, unchanged.

**The page**

7. A new component beside `ThemeFitList`, named `WordPlaces`, in the Search tool between the words for the entry and
   `Pattern Search`. Heading `Where does a word fit?`; a text box labelled `A word to place`; a button `Find places`, off
   while the box is empty, which Enter in the box presses too. It asks `api.themeFit` with `word` as typed, trimmed, and
   without `theme`; while it waits, `Looking for places…`; a refusal shows the command's message. Props: `grid`, `gridSize`,
   `themeSet`, `wordlists`, `minScore`, `anyScoreUpTo`, `docId`, `onApplyPlacement`, `onWriteWord`, `onPreviewPlacement`,
   `editingPaused`. The rows are those of `ThemeFitList`, shared, not copied, and the words about the corners come from the
   functions of `FillCheckLine.jsx`.
8. Above the places, and only when the word has a place, each only when it applies, in this order: `Counted with words of 50 or more.`; today's line for a grid
   that is already a dead end; `Not every place was checked.`; for a `no_fill` corner of the grid as it stands, the sentence
   of the line under the grid and then ` Nearly every place below is ruled out for that reason.`; when `pattern_in` is false,
   `The corners are searched once the black squares are in.`
9. A place's verdict is the first row that applies:

| The place | Verdict, and its `data-verdict` |
|---|---|
| not tried | `Not checked.` (`untried`) |
| a dead end | today's sentences (`dead`) |
| a corner is `no_fill` | `The bottom right corner can't be filled with the word here.`; of several, `The top left and bottom right corners can't be filled with the word here.` (`corner`) |
| the word finishes a crossing entry as letters in no list, or as a word under the minimum | today's sentences (`nonword`, `under`) |
| else | `No dead end found.`, then what the corners add, then ` Tightest crossing: 41 words.` as today (`holds`) |

   What the corners add: ` The top left corner was not settled.` (of several, ` The top left and top right corners were not
   settled.`) when one is `not_settled`; ` Each corner has a fill of its own.` when all are `fill` or `full` and one is `fill`;
   ` Corners not searched.` when `corners` is `null` and `pattern_in` is true; else nothing. A place of the Theme tool's list
   has no `corners` key and says what it says today.
10. `Place`, when an entry of the set that is not set aside has the word's grid form: `api.themeApplyPlacement` and
    `onApplyPlacement`, as `ThemeFitList` does. Else `onWriteWord(word, { row, col, direction })`, which is what a click on
    a listed word calls. Either way the message `Placed SUNRISE at 23 Across`. The list's help line, where `ThemeFitList`
    has it and only when there is a place, says `Place writes it and marks it as a theme word; one Undo takes it back.` for
    the first and `Place writes it; one Undo takes it back.` for the second, between the two sentences it has today.
    The grid forms of the set's entries are the command's to give: the section asks `api.themeReport` for the set as it
    stands, as `addMarkedWord` in `App.jsx` does, when a list is shown and when the set changes, and asks nothing when no
    entry is in use. Until that answer is in, and when it is refused or fails, the word is taken as not of the set.
11. A change of the grid, the word, the ticked lists or the minimum drops the list; the word stays in the box. A word on the
    grid already gives `SUNRISE is on the grid, at 23 Across.`, and one with no place `No open entry of the grid takes it as
    the grid stands.` A change of the set keeps the list. The box and the button stay above the result, the button off
    while the section waits. The line `On the grid: …` of the Theme tool's list is not shown. A change of `My verdicts`
    (a word rejected or scored: App's `verdictsEpoch`, a twelfth prop, which is not sent) drops the list for good. Apart
    from that the list of an earlier question shows again when the question comes back (an Undo, the same word typed
    again), as the Theme tool's list does.

## Order

Tests by separate agents, seen to fail: the command, a contract test on the arguments, one real run from the route to the
command, the page. Then the code in the repo's order: command, adapter, route, page. Then `CLI_SPEC.md`, `openapi.yaml`,
`API_REFERENCE.md` and the user guide, a walk in the browser on an invented grid, one review of the branch, the full suites
once.
