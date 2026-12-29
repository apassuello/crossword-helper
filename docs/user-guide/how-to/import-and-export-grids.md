# Import and export grids

## Goal

Bring a grid into the app from a file or pasted text, and take a grid out as a file you can keep, print or
share. Use import to load a grid file you exported earlier or received, and export to print or back up a
puzzle outside the browser.

## Prerequisites

- The app is running ([Install the app](install-on-macos.md)).
- For import: a JSON file or JSON text in the format below.

## Import a grid

### 1. Check the file

The JSON must have a `size` (a number) and a `grid` (a list of rows, each a list of one-character strings).
Each cell is `#` for a black square, `.` for an empty square, or a letter A-Z. The grid must be square,
`size` rows of `size` cells, with `size` from 3 to 25. The Export tool's JSON has this shape; extra keys in a file are
ignored, except `clues`, which the app checks, `theme`, the theme words, which the app keeps, and `theme_cells`, the
theme-locked squares, which the app checks and keeps (see [File formats](../reference/file-formats.md)).

```json
{"size": 3, "grid": [["C", "A", "T"], [".", ".", "."], [".", ".", "."]]}
```

### 2. Load it

Open the **Import** tool in the left rail and pick a method:

- `Upload File`: choose a `.json` file. Any other extension is rejected with
  `Invalid file type. Please select a .json file.`
- `Paste JSON`: paste the text into `Paste JSON Data` and click `Validate JSON`.

The app checks the shape, shows a `Preview` with the grid's statistics, and reports the first problem after
`Error:`, for example `Grid row 2 must have 15 columns, got 14` or `Invalid cell value at (0, 1): 'x'. Must be
'#', '.', '' or A-Z.` (row and column numbers in these messages count from 0). A theme lock in the file on a black
square, on an empty square or outside the grid is reported there too, for example
`Invalid theme mark at (2, 0): the square is empty`.

![The Import panel with pasted JSON and its Preview](../images/import-preview.png)

*Paste JSON after Validate JSON: the Preview gives the grid's size, cell count and filled count before you import.*

### 3. Import it

Click `Import Grid`. If the current grid has letters, black squares, clues or a theme set (entries, or a title),
the app first asks `Replace the current grid? Unsaved changes are lost.`; click `Replace` to continue. `Clear`
throws the preview away instead. An import starts a new document: `Undo` cannot step back across it, so save the
grid you were working on first ([Save, reopen and recover your work](save-open-and-recover.md)).

The imported grid is not a saved grid yet, so the label by `Save grid` reads `unsaved changes`. Click `Save grid` to
save it under a name. Otherwise the app saves it under a suggested name, about 30 seconds after your first edit or
[when you leave the page](save-open-and-recover.md#what-is-saved-when-you-leave-the-page), edited or not. If you
replace it before that, with a new grid, a saved one or another import, it is not saved.

If the file has a `clues` entry, the app checks the clues before it imports anything. A clue that breaks the
rules stops the import and the message appears in the panel, for example `Invalid clue "0,0,across": text must
be 1 to 200 characters.`; nothing is imported. The imported clues are shown in the Clues tool
([Write clues](write-clues.md)).

An import replaces the grid's theme words with the file's `theme`, or with none when the file has no `theme`.
The imported words appear in the Theme tool the next time you open it
([Add theme words](add-theme-words.md)).

## Export a grid

1. Open the **Export** tool.
2. Choose `Export Format`:
    - `JSON (for reimport)` downloads `crossword.json`: the grid, its numbers, your clues, your theme set when the grid
      has one, and the theme locks on squares that hold a letter. The Import tool reads it back.
    - `Puzzle (printable)` downloads `crossword-puzzle.html`: your title, the empty numbered grid, and your clues under
      Across and Down.
    - `Solution (printable)` downloads `crossword-solution.html`: the same grid with your letters.
    - `Text (simple)` downloads `crossword.txt`, a plain-text grid with `■` for black squares.
3. Click `Export` to download the file. For JSON and text, `Preview` shows it in the panel first.

![The Export panel with Puzzle (printable) chosen](../images/export-panel.png)

The files go wherever your browser saves downloads. The JSON export carries your clues, your theme words and your
theme locks; the text export holds the grid only.

When you import the JSON file, the locked squares are locked again. A lock on an empty square is not in the file;
`Save grid` keeps it. A JSON file exported by an earlier version of the app has no locks: lock its words again
([Add theme words](add-theme-words.md#8-mark-a-word-you-typed-yourself)).

## Print the puzzle

1. Export `Puzzle (printable)`, and `Solution (printable)` if you want the answers on paper too.
2. If a yellow box appears in the panel, read it: it names the entries to look at. The file is downloaded all the same.
3. Open the file in your browser and print it, or choose "Save as PDF" in the print window. The black squares print
   black with the browser's usual settings.

What the yellow box can say:

- `No clue:` the entry is printed as a number with nothing after it.
- `Clue written for other letters:` the clue is printed as you wrote it, though the entry's letters have changed since.
- `Clue contains its answer:` the clue is printed as you wrote it, though it holds its answer or a part of it
  ([what counts](write-clues.md#check-what-is-still-missing)).
- `Not printed, its entry is gone:` the clue belongs to an entry that is no longer in the grid.

The `Clues` tool is where you fix them: [Write clues](write-clues.md).

![The exported puzzle page opened in Chrome](../images/export-html-page.png)

*crossword-puzzle.html opened in a browser. An entry with no clue yet, such as 5 Across, shows only its
number.*

The heading is the `Title` of your theme set ([Add theme words](add-theme-words.md)), or "Crossword Puzzle" when it
is empty. A 15×15 puzzle and its clues fit one A4 page unless the clues are long; on US Letter paper the last few
clues can fall on a second page, and a 21×21 puzzle takes two.

## Final Result

After an import, the grid appears in the editor and the GRID block shows its size. After an export, the file is
in your browser's downloads folder.

## Next Steps

- Writing the clues that the JSON export carries: [Write clues](write-clues.md).
- File layouts: [File formats](../reference/file-formats.md).
- Every export and import control: [Web app reference](../reference/web-app.md).
