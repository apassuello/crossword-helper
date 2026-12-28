# Empty the fill, the black squares or an area

2026-12-28 · approved by the owner that day, 00:16 ("yes", to this plan with rule A below). The piece is his choice of 2026-12-27,
20:51 ("1A 2C", choice 2, form C, of the design page). Tests, code and documents come from separate contexts, tests first.

**Why.** Nothing empties a filled grid except one letter at a time, or `New grid`, which takes the theme set too. He wants a second
grid from "a kernel of the current grid".

## What he sees

| Button | Where | What goes |
|---|---|---|
| `Empty the fill` | Grid tool, new heading `Empty` | Every letter that is no theme word's |
| `Empty the fill and black squares` | same | The same letters, and the black squares the theme words can do without |
| `Empty the area` | Search and Autofill, beside the marked area | The same letters, inside the rectangle only. Black squares stay |

Each asks first, above the grid, where `Clean grid` asks. On the invented 15x15:

    Empty 150 squares? 4 theme words stay.
    Empty 150 squares and open 24 black squares? 4 theme words stay, and 10 black squares.
    Empty 150 squares? 4 theme words stay. Kept though not marked: HAIL.

Then one toast (`Emptied 150 squares.`) and one `Undo` step that brings everything back. A full saved grid stays full: the next save
goes to a new one (plan of 2026-12-27, full-grid-kept).

## Which black squares stay: rule A

Tried on 2026-12-28 on the invented 15x15, 34 black squares, four marked theme words, with the app's own functions:

| Rule | Black squares kept, `Symmetry` on (off) | Entries under three letters left |
|---|---|---|
| A. Those that end a theme word, and those without which an entry of one or two squares would be left (chosen) | 10 (8) | 0 (0) |
| B. Only those that end a theme word | 4 (3) | 4 (3) |

The four words stay whole and marked under both. A gives a valid pattern to start from; B is emptier, and he closes the short entries.
A short entry gets back the black squares of the old pattern on it, repeated until none is left. That ends, since each round only puts
old squares back. An entry that was short before stays short. With `Symmetry` on, the mirror of a kept black square stays if it is black.

## Defaults

1. **What stays:** every locked letter, and every word of the theme set that is on the grid unmarked, except one set aside. Such a word
   keeps its end squares too, and stays unmarked.
2. **Where an unmarked word stands** comes from the CLI: `theme placed` says today which entries are on the grid, not where. Its answer
   gains `places`, with `index`, `row`, `col`, `direction` and `length`; `on_grid` is unchanged. If the question fails, an error message
   shows and nothing is emptied. With no theme set nothing is asked.
3. **Clues** stay, as after `Clean grid`. Those whose entry is gone show under `Orphaned`.
4. **The confirm goes away** when the grid, the theme set or `Symmetry` changes, a run starts, or the document is replaced. One confirm at a time,
   that of `Clean grid` included.
5. **Disabled** when nothing would go, during a run and during `Apply All`. The area stays marked afterwards. The assistant gets no button.
6. **Two texts.** Under `no place`, when the grid has no empty square: `The grid is full. Empty the fill to open places for it.` In
   Autofill, `Clear some cells to run autofill again` becomes `The grid is full. Empty the fill or an area to run autofill again.`

## The names the tests use

- **`crossword theme placed`**: `places` has one object per index of `on_grid`, in the same order: `{"index", "row", "col",
  "direction", "length"}`, counted from 0. A word that stands twice is given once, the first in slot order. The route relays it.
- **`planEmpty(grid, { kept, blacks, rect, symmetryEnabled })`** (`src/lib/emptyGrid.js`). `kept` is a list of such places (default none),
  `blacks` a boolean (default false), `rect` `{ top, left, bottom, right }`, ends included, or null (default); with a `rect`, `blacks`
  is not read. It answers `null` when no square would change, else `{ emptied, opened, keptBlacks, words, unmarked }`: two lists of
  `[row, col]` in reading order, the number of black squares that stay (0 unless `blacks`), the number of theme words that stay, and the
  letters of those that are in `kept` and not marked, in the order of `kept`. With a `rect`, `words` and `unmarked` have only words with a
  square in it. A word marked and in `kept` counts once. `emptied` has the squares that hold an unlocked letter outside `kept`.
- **`writeEmptied(grid, plan)`** follows the common rule of `src/lib/gridEdits.js`: new cells for the squares it writes, the input's own
  objects elsewhere, no input changed.
- **`emptyQuestion(plan)`** is the text of the confirm, each part only when it has something to say:
  `Empty 1 square?`, `Open 24 black squares?`, `Empty 150 squares and open 24 black squares?`; then `1 theme word stays.` or
  `4 theme words stay.`, with `, and 10 black squares` (`, and 1 black square`) before the full stop; then
  `Kept though not marked: HAIL, SNOW.` The confirm's buttons are `Empty` and `Cancel`.
- **Toasts**, kind `info`: `Emptied 150 squares.`, `Opened 24 black squares.`, `Emptied 150 squares and opened 24 black squares.` (`1 square`,
  `1 black square`). When the set's answer leaves nothing to empty: `Nothing to empty: every letter is part of a theme word.` When it
  fails, kind `error`: `Nothing was emptied: could not find the theme words on the grid.`
- **The buttons** carry the names of the table. `Empty the area` shows only while an area is marked and none is being chosen.

## Settled after the tests were written

- The buttons go by the grid alone, so they can be enabled though only words of the set are left: hence the `Nothing to empty` toast.
- An answer about the theme words is dropped, with no message, when the squares, the set, `Symmetry` or the document changed since it
  was asked, or a run or `Apply All` has started. The confirm goes away for the same reasons. An automatic save that makes a new
  saved grid is none of them. A set without entries in use is not asked about.
- On a full grid the new sentence under `no place` takes the place of the old one.
- `ThemeFitList` and `WordPlaces` take a `docEpoch` prop. The saved grids are read again on a new `docId` only while the prompt is open.
- **Red marks of `Verify words`** (seen in the browser: they stayed, on empty squares too). `writeEmptied` clears `isError` as `Clean grid`
  does (spec 0.2.27, #79): on every square of each run, across and down, that holds a square it wrote. The runs are those of the grid
  after it. Such a square is a new object only when it was red. So a flagged theme word loses its red where emptied entries cross it, until
  the next `Verify words`, as after `Clean grid`.

## Two gaps of the last piece, closed here

Both come from an automatic save that makes a new saved grid, which changes `docId` though the document is the same.

- **The `Save grid` prompt closes while he types a name.** It will close on `docEpoch`, which only a replaced document changes. On a new
  `docId` it stays open with the typed name, and reads the saved grids again.
  A box in which nothing was typed takes the new grid's name (branch review: it kept the old one, and `Save` then offered to replace
  the full grid).
- **An answer of `Verify words`, `Clean grid` or a theme word placement is dropped.** `handleVerifyWords`, `handleCleanGrid` and
  `handleThemeWordApplied` will compare `docEpoch`. `From file` says when it drops a file, and stays as it is.
  `Apply All Best Placements` stops at such a save, without its summary and with words left out (Greptile on #260, comment
  5069039843). So the third argument of `onApplyPlacement` carries `docEpoch` in place of `docId`, from every caller: the Theme panel's
  two buttons, the `Place` buttons (`applyThemeWord`) and `placePartner`. The panel's own check of short entries (`warningStillFits`)
  compares `docEpoch` too.

## Order of work

1. `theme placed` with `places`: CLI, route test, `CLI_SPEC.md`, `openapi.yaml`.
2. `src/lib/emptyGrid.js`, pure: `planEmpty(grid, { kept, blacks, rect, symmetryEnabled })` answers the squares to empty and to open, or
   `null` when there are none; `writeEmptied(grid, plan)` writes them.
3. `Empty the fill`, from the button to `Undo`, seen in the browser. Then the black squares, then the area.
4. The two texts, the two gaps, the spec (novice-readiness 0.2.39, sections 3.4, 3.5 and 3.9), the guide, the claims from V-149.
5. A walk in the browser on the invented grid and an empty 21x21, one review by a fresh agent, one full run of both suites.

## Not in this plan

The figures in `Open saved` (3A), a swap list that names dead ends, opening black squares inside an area, and choosing theme words to drop.
