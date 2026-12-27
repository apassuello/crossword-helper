# The current step and the next one, under the grid

2026-12-26 · the owner approved the design that day ("Design approved", 20:16, this session's tab) on the vision page
`https://claude.ai/artifact/5sfPzduz2XKt5ECrLn6BK4`, version `1798311859-e192`. Written before the tests and the code,
which come from separate contexts. He approved this page, with the corrections of that day, on 2026-12-27 ("Oh yes,
approved", 16:23, the same lane's tab). One choice is still his and holds slice 4 only: the last section.

**Why.** On his first full 21x21 the owner "was a bit lost and did not understand whether i was making progress or not", and
asked "Is there a "procedure" that we could have followed" (25 and 26 December, relayed). The only guide that names a step is
the `Next:` line at the top of the Assistant panel. With a theme set that is a pool it never leaves the theme: run on the
guide's weather grid with five entries of the set unplaced, it said `Next: 5 theme words still to place: …` with the pattern
in, in the middle of the fill and on the full grid. The
[construction-workflow design](../specs/2026-12-08-construction-workflow-design.md), "Across stages", has the row this page
builds: "A view of where you are in the workflow and what is unmet".

## Decisions

His words first; what beat what; then Claude's defaults, which he has not ruled on.

- **What it answers.** "I guess a mix of b, c and d" (19:00): is the grid getting better with what I just did, what do I do
  now, go on or go back. Then (19:58): "more something like "current step", "next step", etc. (like "placing the first N
  theme words", "placing black cells", "filling this area", etc.)". So the steps are the frame and the three answers sit
  inside the current step.
- **The form.** One block: current step, last change, now, go on or go back, next step. It beat a strip of all the stages
  and a mended `Next:` line with everything else asked of the Assistant ("Design approved", decision 1 of the page).
- **The place.** Under the grid, taking in the dead-end line (decision 2). This overturns "2a" of 2026-12-22 for that line;
  [the note](../../out-of-scope/next-step-line-under-the-grid.md) says what changed.
- **Compared with what.** His last change (decision 3). It beat a point he sets.
- **How far.** Up to the reviewed grid (decision 4). It beat going on to the clues and the printed page.
- **The theme set.** "otherwise go with A" (19:00): a few entries must go in, the rest are a pool that never blocks.
- **Areas of the fill.** "1. a, but on what ground ?" (20:00): the app proposes the area and he can pick another. The ground
  he approved (decision 6) did not hold when measured: see the last section.
- **Not in this plan.** "Remove the 50 words ceiling I saw somewhere" (19:00). Claude's reading, which he has not confirmed:
  `MAX_THEME_WORDS` in `cli/src/core/theme_suggest.py`, not the 50 words a pattern search returns. It is another lane's piece.

Claude's defaults:

- A set in which no entry is marked behaves as today: every theme word is required. So every existing save and every
  pinned text of the `Next:` line stays as it is.
- Five steps, read off the mended line (the table below). The test of the pattern is not a step: nothing is done in it and
  it would pass in one edit. It is the end of the black-squares step. The block never says a grid can be filled
  (`FillCheckLine.jsx` gives the reason).
- The line on his last change is slice 2, not slice 1: it needs a contract of its own in the CLI.
- The `Next:` line stays at the top of the Assistant panel until slice 3. `src/components/AssistantView.jsx` is another
  lane's file and this slice does not touch it.
- One review of the branch at the end, none of this page.

## Slices

1. **The current step and the next one** (this page pins it): the `must` mark, the mended line, `steps` in the state, the
   block with three rows.
2. **Last change.** The CLI is given the grid before and after and says what the change did to the current step's figure:
   one sentence and one word (`better`, `tighter`, `dead end`, `same`). Values when it is next.
3. **Go on or go back.** The block takes in the dead-end sentence and names the ways back that exist (Undo, `Swap … with:`,
   a black square, the area tools). `Ask` moves into the block and the line leaves the Assistant panel, which amends
   Decision 58 of the [theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md). The assistant is then told which
   entries must go in: today the state it is given counts every theme word (`read_state`, `backend/assistant/state.py`). The letters line and the
   minimum-score box stay where they are.
4. **Areas in the fill step,** after his choice below.

Left to others: what counts as a weak word and where it shows before the grid is full; clearing an area and comparing two
versions; the theme list as a file, which keeps the marks in the grid (`design-theme-list-as-word-list-2026-12-26.md`,
choice M).

## What must be true in slice 1

**The mark**

1. An entry of `theme.entries` may hold `"must": true`. `theme report` refuses another type with
   `Invalid theme: "must" must be true or false` and gives each entry `must`, `true` or `false`.
2. A theme word is **required** when it is marked, or when no theme word is marked. The other theme words are the **pool**.
   An entry that is set aside, repeated, too short or too long for the grid is no theme word, as today, and its mark does not
   count: its row in the Theme tool already says why it cannot go in ("Go with a", 2026-12-27 20:02, against a line in the
   block that names the entry). `theme report` still gives the mark as it stands.
3. The mark is inside `theme`, which `CARRIED_KEYS` carries whole. `fill`, `import-grid` and `export` keep it: read in the
   code on 2026-12-27 (`check_theme` in `cli/src/core/grid_file.py` looks only at the type of `theme`), not run. A test
   holds it.

**The line: `next` of `grid-report --state`**

4. `partner`, `place` and `words` read the required theme words only. Their texts do not change. With no mark the answer is
   the one of today, for every grid. Whether a required word is an `orphan` is still read off the whole set, as
   `theme report` gives it: one that has its partner in the pool needs none, so the pool never holds the line at `partner`.

**The steps: `steps` of `grid-report --state`**

5. `steps` is `{"current": {"step", "title", "progress"}, "following": {"step", "title"} or null, "pool": {"on_grid",
   "total"} or null}`. `pool` is `null` when no entry is marked, and when every theme word is
   required, so that the block never says `Pool: 0 of 0`.

   | `step` | Current when `next.step` is | `title` | `progress`, by example |
   |---|---|---|---|
   | `theme` | `theme` | `Enter the theme` | `null` |
   | `place` | `partner`, `place`, `words` | `Place the theme entries that must go in`; with no mark `Place the theme` | `2 of 3 on the grid` |
   | `squares` | `squares`, `mend`; `dead_end` while the fill has not begun | `Place the black squares` | `12 in, 38 is the usual maximum`; for a size with no maximum `12 in` |
   | `fill` | `fill`; `dead_end` once the fill has begun | `Fill the grid` | `17 squares left`, `1 square left` |
   | `review` | `review` | `Review the full grid` | `null` |

6. The fill has begun when a finished entry is not a theme entry. `following` is the step after the current one in the
   table's order, `null` after `review`, with one exception: when `next.step` is `words` it is `fill`, because the black
   squares are already in, or `review` when no square is empty. `place` counts what the line counts, so that the block never shows two figures
   for one step: the long required words for `partner` and `place`, every required word for `words`.
7. Invented case, the guide's weather grid in the middle of the fill, `Brainstorm`, `Under the weather` and `Second wind`
   marked and five more entries in the set: `current` is `fill` with `17 squares left`, `following` is `review`, `pool` is
   `{"on_grid": 0, "total": 5}`, and `next.text` is `Next: fill. The tightest entry is 56 Down, 1 word left.`

**The route and the page**

8. `POST /api/assistant/next-step` adds `steps`, the CLI's, to its answer. Nothing else of it changes.
9. In the Theme tool each row that has `Revealer` and `Centre` gains `Must go in`, pressed or not, off under the same
   conditions as they are. It writes `must: true` or takes the key out.
10. Under the grid, above the fill check's line, a block of three rows, asked for after every change as the line is today
    (half a second after the last one) and whichever tool is open:
    `Current step` with the title, the progress and, when there is a pool, `Pool: 0 of 5 on the grid.`;
    `Now` with `next.text` less its `Next: `, the first letter in capitals;
    `Next step` with the title of `following`, the row left out when there is none.
    A block that is being asked for again is dimmed; one that cannot be read is no block and no error.
    The block asks for itself: the line of the Assistant panel asks only while that panel is open. So with the panel open
    the route is called twice after a change, until slice 3 takes the line away.
    After New, Open or an import there is no block until the answer on the new document is in.
    A change of `My verdicts` counts as a change, as it does for the fill check below: the words left depend on it.
11. Measured 2026-12-26: one `grid-report --state` on a shipped 21x21 pattern with the 567,657-line Crossword Nexus list took
    about 0.4 s from the command line, as `check-fill` did. So the block may be asked for after every change.

**The names the tests use**

- `ProcedureBlock` (`src/components/bench/ProcedureBlock.jsx`), props `line` (the route's answer, or `null`) and `current` (false
  while it is asked for again): `null` without a `line` or without its `steps`; else an element of role `group` named
  `Where you are`, with `aria-busy="true"` while `current` is false. It is no live region. Each row is a term and its text
  (`dt`, `dd`), so for case 7: `Current step` / `Fill the grid. 17 squares left. Pool: 0 of 5 on the grid.`; `Now` /
  `Fill. The tightest entry is 56 Down, 1 word left.`; `Next step` / `Review the full grid`. Without a progress the
  first row is the title and its full stop.
- While editing is paused nothing is asked, as for the line of the Assistant panel, and a block that is there is dimmed.
- `toggleThemeMust(themeSet, index)` beside `toggleThemeCentre`, and the prop `onToggleMust(index)` of `ThemeWordsPanel`. Any
  number of entries may be marked. The button stands before `Revealer`. Setting an entry aside takes the mark off,
  as it takes off `centre` and `revealer`, and it comes back without it.

**Tests and documents**

12. Tests from an agent that sees this page and not the code: the mark and rule 2; rule 4 with and without a mark; each row
    of the table; the route; one real run of the command through the adapter
    (`backend/tests/integration/test_next_step_e2e.py` is the place); the block and the button on the page.
13. Made false, corrected in the same branch: `docs/specs/CLI_SPEC.md` (`theme report`, `grid-report`), the theme-assistant
    spec section 4.7 (the route's answer), `docs/api/openapi.yaml` and `API_REFERENCE.md`, `file-formats.md`,
    `add-theme-words.md`, `web-app.md`, the rows of `docs/diataxis/claims.md` that quote them.
14. Walked in a browser on an invented grid before it is called done.

## His to choose: what an area is

He approved "walls, hardest first" on the promise that it would be measured. Measured 2026-12-26 with a short script, not
app code, on the two shipped 21x21 patterns with their seven longest across entries in:

- Fixed when the fill starts, one area holds 167 of the 306 empty squares on one pattern and 119 of 288 on the other. On
  the weather grid two of the ten areas hold 86 of the 152. A count such as "7 of 10 areas done" would stand still for
  most of the fill.
- Recomputed as the words go in, the number of areas went 8, 8, 7, 6, 4, 4, 4, 3, 3, 5, 6, 4. It is no measure of progress.

| | **a. Squares counted, the area named** (recommended) | **b. A second rule that splits large areas** |
|---|---|---|
| What he sees | `Fill the grid. 17 squares left.` and, in `Now`, the area to work in: the one that holds the tightest entry, by its rows and columns | `Fill the top right area. 5 of 9 areas done.` |
| Cost | No "N of M". An area can be a third of the grid at the start and shrinks as words go in | The rule is not found yet. One candidate: the grid in nine equal parts, which are rectangles as the area tools take them and ignore the pattern. To measure before it is designed |
| When | Slice 4 as it stands | Slice 4 after a measurement |
