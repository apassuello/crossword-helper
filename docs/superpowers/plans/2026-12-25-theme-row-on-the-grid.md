# A Theme row says when its entry is on the grid

2026-12-25 · written before the tests and the code, which come from separate contexts.

**Why.** The owner, that day: "After trying to make progress with the birthday crossword, I have to admit I was a bit lost and
did not understand whether i was making progress or not". A row of the Theme list shows the entry's grid form, its length and
whether it pairs, and reads the same whether or not the word is in the grid. Seen on `main` with an invented set of eight
entries, two of them in the grid.

**What he sees.** `on the grid` in the row of each entry the grid reads, beside `pairs` or `no partner`, and in the rows under
`Set aside` too.

## What must be true

**The command: `theme placed GRID_FILE [--json-output]`** (`placed(document, grid)` in `cli/src/core/theme_placed.py`)

1. It prints `{"success": true, "on_grid": [0, 3]}`, exit 0: the indexes, in the set's order, of the entries whose grid form
   (as `theme report` makes it) a whole entry of the grid of three letters or more reads, across or down. Marked as a theme
   word or typed by hand is the same. An entry set aside, repeated or marked centre is reported like any other. Letters that
   are part of a longer entry, and an entry with an empty square, are not a match. No theme, or no entries: `[]`.
2. A refusal is `{"success": false, "code", "error"}`, exit 1, with `INVALID_GRID` or `INVALID_THEME`, as `theme partner`
   gives them. It writes no file and reads no word list.

**The adapter and the route**

3. `theme_placed(document)` runs the command. `POST /api/theme/placed` takes `{grid, size, theme}`: a `size` that is not a
   whole number is a 400 `INVALID_REQUEST` with `'size' must be a whole number`; a `grid` that is not a list or a `theme` that
   is not an object is a 400 `INVALID_REQUEST` with `'grid' must be a list of rows and 'theme' an object`. The command's
   answer is relayed unchanged, its refusal as a 400 with its own code. A timeout is a 504 `TIMEOUT`, unreadable output a 500
   `INTERNAL_ERROR`.

**The page**

4. `api.themePlaced({ grid, size, theme })` posts those three. The panel sends the grid as `toCliStrings` gives it and a theme
   of the entries' texts alone: `{ entries: [{ text }, …] }`.
5. It asks 400 ms (`SUGGESTION_REFETCH_DEBOUNCE_MS`) after the panel opens on a set with an entry, and 400 ms after the last
   change of a letter, a black square, the size, an entry's text or the document. Setting aside, bringing back, a mark, the
   title and a theme lock ask nothing. It asks nothing with no entries, or while the assistant's panel lies over this one; when that
   panel closes, it asks again.
6. The row of each entry the answer names holds an element of class `theme-entry-on-grid` that reads `on the grid`; no other
   row has one. An entry keeps it through a set-aside, a bring-back and the removal of another row.
7. While a newer question is out, the rows show the last answer. An answer that a newer question has overtaken is not used. An
   answer for a document that has been replaced shows nothing.
8. A request that fails takes the words away and shows no message; the list, its summary and the placements go on as they
   were.

Left out: a count of the entries on the grid, a change of the `Next:` line, and setting many entries aside at once. They wait
for the owner's answer on whether his list holds candidates or words he means to place.
