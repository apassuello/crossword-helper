# Set up the grid

## Goal

Start a new grid of the size you want, shape its black squares, and check the pattern against the app's
warnings.

## Prerequisites

- The app is running ([Install the app](install-on-macos.md)).
- For a puzzle with a theme, start the grid (step 1), then [place the theme words](add-theme-words.md), then come back for
  the black squares.

## Steps

### 1. Start a new grid

Open the **Grid** tool in the left rail. Under **New grid**, click `11×11`, `15×15` or `21×21`.

If the current grid has any content, the app first asks `Replace the current grid? Unsaved changes are lost.`
Click `Replace` to continue or `Cancel` to keep your work. The app opens with an empty 15×15 grid.

A `21×21` grid can be wider than the space between the left rail and the right-hand panel. To make more room, drag the small grip
on the left edge of that panel to the right, or scroll the grid sideways
([Pane widths](../reference/web-app.md#pane-widths)).

### 2. Turn squares black

Click a square, then press `Space` or `.`. Press the same key again to turn it white. The `Black square`
button in the Grid tool does the same for the selected square, and is greyed out when no square is selected
or the square cannot be changed (a theme-locked square cannot be made black, and the black square at either end of
a marked theme word cannot be made white). Turning a square black erases any
letter in it and, with Symmetry on, in its mirror square too; `Undo` brings the letters back.

### 3. Keep the pattern symmetric

Under **VIEW** in the left rail, the `Symmetry` toggle is on by default. While it is on, turning a square
black also turns black the square directly opposite it through the centre of the grid, so you only click
one square of each pair. Click `Symmetry` to turn mirroring off.

![Diagram: a black square and its partner on the opposite side of the grid](../images/diagram-symmetry.svg)

### 4. Read the numbers, stats and advice

Clue numbers appear in the squares where words start and update as you edit.

![Diagram: an across slot and a down slot, with clue numbers in their first squares](../images/diagram-slots.svg)

The **GRID** block in the left
rail shows `Total`, `Black` (count and percentage of the grid), `Filled` and `Words`. Below it, a
**VIOLATIONS** block lists messages about the pattern. Some are limit lines, which appear only on an 11×11,
15×15 or 21×21 grid and only when a count is above the usual maximum for that size, such as "40 black squares:
the usual maximum for 15x15 is 38."; others are warnings about the grid itself, such as isolated white regions
or an entry under three squares. The line of a short entry says where it is, with rows and columns counted from 1, and,
when one change removes it, which squares to turn white or black: select a square named and press `.`; with VIEW > `Symmetry` on, its
mirror follows. None of them stops you from editing,
filling or exporting.

### 5. Move around with the keyboard

The hint under the grid lists the keys: type letters, arrow keys move, `Space` or `.` toggles a black square,
`Enter` switches between across and down, `Tab` jumps to the next word, `Backspace` clears. `Undo` and `Redo`
are in the top bar, on `Cmd+Z` and `Cmd+Shift+Z` (`Ctrl+Z` and `Ctrl+Shift+Z` on Linux).

### 6. Flip the grid

When the shape or the theme rows would sit better the other way up, or mirrored, open the **Grid** tool and click
`Flip top to bottom` or `Flip left to right` under `Repair moves`. The whole grid turns over, clues go with their
entries, and one `Undo` takes it back. Keep an autofill result you want first: a flip withdraws the offer
([Grid tool](../reference/web-app.md#grid-tool)).

Flip early. `Top to bottom` keeps Across words readable and turns Down words round; `Left to right` does the reverse.
A flip is refused, and nothing changes, when a full entry of three letters or more would read differently backwards,
so neither works on a full grid. The message names them, three at most and then how many more. To flip all the same,
clear every such entry (unmark a theme word first), flip, and write them again. A clue on an unfinished entry that was
turned round reads `Written for` ([Handle stale clues](write-clues.md#handle-stale-clues)).

## Start a second fill from your theme words

When a grid is filled and you want another one around the same theme, empty it instead of starting a new grid: a new
grid has no theme words and no theme set.

1. To keep the fill you have, click `Save grid` first. A saved grid that is full
   [stays as it is](save-open-and-recover.md#a-full-saved-grid-stays-full) when you then empty the open one; a fill made
   in the last half minute may not be saved yet, and without that save only `Undo` brings it back. If some white squares
   are still empty, that rule does not apply: save under a name of your own, then `Save grid` again under a second name.
2. Open the **Grid** tool. Under **Empty**, pick one:
   - `Empty the fill` takes every letter that is not part of a theme word. The black squares stay.
   - `Empty the fill and black squares` takes the same letters and turns white the black squares the theme words can do
     without.
3. Read the question above the grid, such as `Empty 150 squares and open 24 black squares? 4 theme words stay, and 10
   black squares.` Click `Empty`, or `Cancel` to change nothing.

A message such as `Emptied 150 squares and opened 24 black squares.` follows. One `Undo` brings everything back.

**What stays:**

- Every theme-locked square that has a letter.
- Every word of your theme set that reads as a whole entry of the grid, across or down, whether you marked it or not,
  unless you have set it aside. The question names the unmarked ones, such as `Kept though not marked: HAIL.`; they stay
  unmarked.
- With `Empty the fill and black squares`, the black squares at the ends of the theme words, and those without which an
  entry of one or two squares would be left. With `Symmetry` on, their mirror squares stay too. A short entry that the
  grid already had stays.
- The clues. A clue whose entry is gone moves under `Orphaned` in the [Clues tool](write-clues.md).

**What to watch for:**

- A theme word you have typed only in part, or that stands inside a longer entry, is emptied unless it is marked. A word
  of your set that stands twice unmarked is kept only once, an across one before a down one.
- If your saved grid was full, the emptied grid is [saved as a new one](save-open-and-recover.md#a-full-saved-grid-stays-full),
  and the full one stays as it was.
- Emptying withdraws the `Keep fill` or `Keep partial fill` offer of an autofill that ended or is paused, and `Undo` does
  not bring it back.
- With no theme word on the grid, `Empty the fill and black squares` turns every black square white.
- The red marks of `Verify words` go from every entry that held an emptied square or an opened black square, so a theme
  word can lose its red where it crosses one. Run `Verify words` again to check what is left.
- The buttons are greyed out while autofill or `Apply All Best Placements` runs, and when the grid has nothing they could
  take. If only words of your theme set are left, a button can still be clickable and says
  `Nothing to empty: every letter is part of a theme word.`
- If the app cannot find your theme words, it says `Nothing was emptied: could not find the theme words on the grid.`

To empty only one part of the grid, [mark an area](fill-an-area.md#empty-the-area-first) and click `Empty the area`.

## Final Result

The **GRID** block reports your black-square count, and the numbers appear in the squares.

## Next Steps

- Put words in: [Find words by pattern](find-words-by-pattern.md), [Add theme words](add-theme-words.md),
  [Autofill a grid](autofill-a-grid.md).
- Keep your work: [Save, reopen and recover your work](save-open-and-recover.md).
- Every control and key: [Web app reference](../reference/web-app.md).
