# A full grid is never saved over by an emptier one

2026-12-27 · the owner approved it that day ("1A", 20:51, to the design page's choice 1). Written before the tests and the code,
which come from separate contexts.

**Why.** Measured that day on `main`, on an invented 15x15: a full grid saved as `First version`, then `Clean grid`, then no
other act. After 40 seconds the saved `First version` had 62 empty squares. The app saves by itself 30 seconds after an edit,
into the same saved grid, and `Undo` does not outlive the page. The user guide says a named save is how you keep a version.

## What he sees

He empties squares of a full saved grid, by any means. The next save goes to a new saved grid, and a message says:

    "First version" stays full. Your changes are now saved as "First version (2)".

`First version` is as it was. The open grid goes on as `First version (2)`, `Undo` included.

## Decisions

The owner's: the rule holds for any way of emptying squares. It beat a copy made by the coming clear command alone, which would
leave `Clean grid`, Backspace and the rest as they are. He was told the cost: correcting one word of a full grid leaves a
second saved grid when it takes more than 30 seconds.

Claude's defaults:

1. **Full** means: no white square without a letter, and at least one letter. A stored grid that cannot be read as rows of cells
   is not full, and nothing throws.
2. **The rule**, in `writeEntry` (`src/lib/storage.js`), so that the autosave, `Save grid` and leaving the page all have it: the
   stored entry of `doc.id` is full and `doc` is not. Then the entry stays as it is and `doc` is written under a fresh id.
3. **The name** of the new entry. A name chosen in the prompt that differs from the entry's own: that name. Else the entry's own
   name with the first free number: `First version (2)`; from `First version (2)`, `First version (3)`, not `(2) (2)`. Only 2 to 99 is
   read as such a number: `Birthday (2027)` goes on as `Birthday (2027) (2)`. When the
   entry still has its automatic name: a fresh automatic name, so that the first name he gives still renames it; when that very
   name is taken, the number as above, on the entry's name.
4. **`Save grid` under the entry's own name** follows the rule too: a click on the prefilled name is not a decision to lose
   letters. Deleting the full one stays his way to be rid of it.
5. **`Replace the saved grid named "<name>"?`** stays as it is: the app asked, he said yes. That other grid is replaced, full
   or not.
6. **Two tabs.** A `savedAt` that does not match is still the older rule's: `<name> (copy)`. It is read first.
7. **The message** is a toast of kind `info`, on the autosave and on `Save grid`, not on leaving the page, and not when the document
   was replaced before the save ended. A new name he chose himself over an entry with a name
   of its own gives no message: he knows.
8. A full grid saved over by another full grid, and a grid that was not full, are saved in place, as today.

## The names the tests use

- `save` and `saveSync` resolve or return, beside `savedAt`, `id`, `name` and `forked`: `kept`, the name of the full entry left as
  it was when the rule of point 2 made the new entry, else `null`. `forked` is `true` with it. An entry with a name of its
  own, saved under another name he chose, is kept by the rule of 2026-12-22 already: there `kept` is `null`. An entry with
  its automatic name would have been renamed: there the rule makes the new entry, and `kept` is that automatic name.
- `useSaveMachine` calls `onForked({ id, name })`, unchanged, and shows the message from `kept` and `name`.

## Not in this plan

The commands that empty the fill, the black squares or an area, and any comparison of two versions: they wait for the block
under the grid. Saved grids that are nearly full are not covered.
