# Your first crossword: build, fill, save and export an 11x11 puzzle

## Introduction

In this tutorial you build a small crossword in the Crossword Helper web app. You start from an empty
11×11 grid, place black squares, type one word, look up words by pattern, let the app fill the rest, check
the result, write three clues, save the puzzle, and export it as a page you can print.

At the end you have two things: a puzzle saved in your browser, and a file named `crossword-puzzle.html` on your
computer with the empty grid and your clues.

You will also see something the app does not hide: autofill can finish with entries that are not valid
words. This tutorial shows you how to see them. Your grid will not match the examples letter for letter,
because autofill gives different results from run to run. Every step still works whatever it returns.

What you learn: how the main parts of the web app fit together, in the order you use them. Each part has a
how-to guide linked at the end for when you want to go further.

## Prerequisites

- The app is installed and running. If it is not, follow
  [Install Crossword Helper](../how-to/install-on-macos.md) first, then come back.
- The app is open in your browser at <http://localhost:5000> (or the port you started it on).
- A grid you do not need to keep. If the current one has letters, black squares, clues or a theme set, step 2 asks
  `Replace the current grid? Unsaved changes are lost.`: click `Replace`, or `Cancel` and save it first.

## Step-by-step implementation

### 1. Check that the app is online

Look at the top bar. A status label reads `online`. The top bar also has the buttons `Undo`, `Redo`,
`Verify words`, `Clean grid` and `Save grid`.

On the left is the tool rail: Grid, Search, Autofill, Clues, Theme, Assistant, Review, Lists, Import and Export. This tutorial uses
Grid, Search, Autofill, Review, Clues and Export, and reads one line in Assistant.

The app starts with an empty 15×15 grid.

![The app on first start, with its five areas numbered](../images/app-overview.png)

*(1) top bar, (2) tool rail, (3) Symmetry, Fill check and the GRID block, (4) the grid, (5) the panel of the tool you picked.*

**You should see:** `online` in the top bar and an empty grid in the middle of the page.

If the label does not read `online`, see [Troubleshoot common problems](../how-to/troubleshoot.md).

### 2. Start an 11×11 grid

1. Click **Grid** in the tool rail. The right-hand panel is titled `Grid`.
2. Under `New grid`, click `11×11`.

**You should see:** a smaller, empty grid. In the GRID block on the left, `Total` reads 121 and `Black`
reads `0/20`: no black squares yet, and 20 is the usual maximum for this size.

### 3. Check that Symmetry is on

In the tool rail, under VIEW, find the `Symmetry` toggle. It is on by default and shows highlighted when on.

With Symmetry on, every black square you place also turns the square on the opposite side of the grid
(turned 180 degrees) black.

![Diagram: a black square and its partner on the opposite side of the grid](../images/diagram-symmetry.svg)

**You should see:** `Symmetry` highlighted. Leave it on.

### 4. Place the black squares

To make a square black: click it, then press Space.

Squares are given as row and column, counted from 1 at the top-left corner. Row 1 is the top row and
column 1 is the left column. Click, then press Space, on each of these squares:

| Square | Row | Column |
| ------ | --- | ------ |
| 1 | 1 | 5 |
| 2 | 2 | 5 |
| 3 | 3 | 5 |
| 4 | 4 | 1 |
| 5 | 4 | 6 |
| 6 | 4 | 7 |
| 7 | 4 | 8 |
| 8 | 5 | 1 |
| 9 | 5 | 8 |
| 10 | 6 | 4 |

Do not click the opposite squares yourself. After square 1 (row 1, column 5), the square at row 11,
column 7 turns black on its own.

If you black out a wrong square, click `Undo`, or press Cmd+Z on macOS (Ctrl+Z on Linux). `Undo` steps
back one edit at a time.

**You should see:** in the GRID block, `Black` reads `20/20` and `Words` reads 42. The grid has black
squares in the pattern shown by the table and its mirror image.

![The 11×11 grid after step 4, with JAZZ typed in step 5](../images/tutorial-grid.png)

*The grid after steps 4 and 5: twenty black squares, JAZZ in the top row, and the GRID block reading Black 20/20 and Words 42.*

Below the grid, a hint line lists the keys that work in the grid: "Type letters · Arrows move · Space or .
black square · Enter switch direction · Tab next word · Backspace clear".

No VIOLATIONS block appears on the left. Twenty black squares is the usual maximum for 11x11, and a line
such as "22 black squares: the usual maximum for 11x11 is 20." shows only above it. Such a line is only a
warning: it never stops you.

### 5. Type your first word

1. Click the top-left square (row 1, column 1).
2. Type J, A, Z, Z.

**You should see:** the four squares of the first across word fill with J A Z Z, and `Filled` in the GRID
block reads 4.0%.

About a second later, small numbers appear in some squares, as in the picture above. Each is the number of words in
your word list that still fit the entry starting there: `▾7` under the first Z means seven words are left for
3-Down. Under `TIGHTEST` on the left, the app names the entry with the fewest, here `3 Down`, `7 words`. The line
under the grid reads "No dead end found. Each corner has a fill of its own.": the app sees no entry that has run out of
words, and it found words for each of the four corners, each tried by itself. Neither is a promise that the grid can be
filled.

### 6. Check the word with Verify words

Click `Verify words` in the top bar.

**You should see:** a message reading "All 5 words valid!".

![The message All 5 words valid! below the top bar](../images/verify-all-valid.png)

This is the check you will use again in step 9, when the grid is full.

### 7. Look up words by pattern

1. Click **Search** in the tool rail.
2. Under `Pattern Search`, in the field with the placeholder "Enter pattern (e.g., ?I?A)", type `C?T`. The `?` stands for one
   unknown letter.
3. Click `Search`.

**You should see:** a list headed `Results (7)`. Each entry shows a word, a score and "3 letters", with
the word list named "comprehensive". The words are CAT, CIT, COT, CRT, CST (score 31), then CDT and CUT
(score 26).

![Diagram: the pattern C?T and the seven words it matches](../images/diagram-pattern.svg)

The word list is large, and not every entry in it is an everyday word: CRT and CST are in the list too.
Keep that in mind when you check the filled grid in step 9.

Searching does not change the grid, and you have used `Search` only to look. (Clicking a result would write that word into the grid from the selected square; [Find words by pattern](../how-to/find-words-by-pattern.md) covers that.)

### 8. Run autofill

Autofill picks words for the empty squares. Your JAZZ stays.

1. Click **Autofill** in the tool rail. The heading `Autofill` is followed by a count of empty slots.
   With only JAZZ typed, it reads 41 empty slots (a slot is one across or down entry that is not yet
   completely filled). Leave `Choose an area` at the top of the panel alone: it fills one part of a grid, and
   here you fill all of it.
2. Leave `Algorithm` on `Repair (Recommended)`.
3. Set `Timeout` to `1 min`. The options run from 1 min to 30 min, and the default is 5 min. A shorter
   timeout keeps the tutorial short.
4. Leave everything else as it is: `Min Score: 30`, the boxes `Adaptive mode`, `Partial fill` and
   `Cleanup invalid words` unticked, and `Comprehensive Dictionary` ticked under Word Lists.
5. Click `Start Autofill`.

**You should see, while it runs:** the text "Editing is paused while autofill runs." above the grid, a
progress bar with a percentage, `Pause` and `Cancel` buttons, and changing messages such as "Filling:
14/42 slots (500 steps)" and "Repairing 8 invalid words". Do not click in the grid until the run ends.

![Autofill running: the grid paused, a progress bar, and Pause and Cancel buttons](../images/autofill-running.png)

*A run in progress. The letters appearing in the grid change as the run goes; yours will differ.*

**You should see, when it ends:** a message like "Filled 42/42 slots — 7 entries may be invalid or repeated
(use Verify Words to check for invalid ones)", with two buttons, `Keep fill` and `Reset`. Your numbers will differ.

![The Autofill panel after a run, with Keep fill and Reset](../images/autofill-result.png)

The grid still shows only JAZZ at this point. The fill is held back until you accept it.

6. Click `Keep fill`.

**You should see:** the grid full of letters, with JAZZ still in the top row. In the GRID block, `Filled`
reads 100.0% in the run this page was written from.

> **Autofill is imperfect.** It can return a fill that contains entries which are not valid words. The
> message above says so: "entries may be invalid or repeated". That is why the next step exists. For open autofill
> issues, see [Known Limitations](../../../README.md#known-limitations) in the README.

If your run ends with `Successfully filled N/M slots!`, the fill is already in the grid and there is no `Keep fill`
button: click `Reset` and carry on.

If you click `Cancel` during the run, the panel reads `Cancelled by user` and the grid goes back to JAZZ alone. Click
`Reset`, then `Start Autofill` to try again; leave `Keep partial fill` alone if it is offered. [?] *The other endings are listed in
[Autofill a grid](../how-to/autofill-a-grid.md#3-read-the-result); none came up when this page was tried.*

### 9. See which words are invalid, and which are weak

1. Click `Verify words` in the top bar.

**You should see:** a message like "7 of 42 words flagged — 7 invalid: CEEPIA, JDE, ZUTCF, SEOA, RNF, ESPIA,
NETPTY". The flagged words differ in every run. If nothing is flagged, you see "All N words valid!"
instead, with N the number of words checked.

The flagged words are marked on the grid: their letters turn red and get a short red underline.
A word can hold red letters and still be valid: in the picture below, the J of JAZZ is red because the word going down
from it is flagged. The message has the list.

![A filled grid after Verify words: flagged letters in red and the list of invalid words](../images/verify-flagged.png)

*One filled grid after Verify words. Your fill, and so your flagged words, will differ.*

2. Click **Assistant** in the tool rail. The line at the top of its panel names the next step.

**You should see:** a line like "Next: review the full grid. 7 words are in none of your lists."

The app works this line out itself, at every stage of a puzzle, so look at it whenever you wonder what comes next. The
block under the grid shows the same, with your current step and the next one, while the panel is closed too. The rest of the
panel is a chat with an AI model. It is optional, it costs money, and this tutorial does not use it: until it is set up, the panel
only says what is missing.

3. Click **Review** in the tool rail.

**You should see:** a list headed `Worst first`: the flagged words, marked `in no list`, then your other entries by their score, lowest
first. Above it, a line such as `7 obscure words.` counts the flagged words, and each carries the mark `obscure`: a solver may not
know a word that is in no list. Where two of them cross, the line also says on how many squares. If nothing was flagged, there is
no such line.

`JAZZ` stands near the top with a score of 1. This word list has no scores of its own, so the app works them out from the letters, and
J and Z are rare. Click an entry to select it on the grid.

You do not need to fix anything to finish this tutorial. The how-to guide
[Check and clean a grid](../how-to/check-and-clean-a-grid.md) covers what to do with these words, and the
`Clean grid` button in the top bar belongs to that guide.

### 10. Write three clues

1. Click **Clues** in the tool rail. The panel has one row for each entry, the across entries first. Each row shows the
   entry's number, its letters, and a field with the text "Write a clue…".
2. In the first row, JAZZ, click the field and type `New Orleans music`.
3. Press Enter. The clue is kept, and the cursor moves to the next row.
4. Pick two more words that step 9 did not flag, and write a clue for each in the same way. In the picture they are
   RAMONE and SPIRIT; yours will differ.

![The Clues panel with a clue for JAZZ, RAMONE and SPIRIT](../images/tutorial-clues.png)

**You should see:** your three clues in their rows. When you click a field, its entry is highlighted in the grid. The line
under the counts says how many entries have no clue yet.

A finished puzzle has a clue for every entry. Three are enough to see how they print.

### 11. Save the grid

1. Click `Save grid` in the top bar.
2. A prompt titled "Name this grid" opens. The name field is filled in with a suggestion of the form
   `11×11 2026-12-20 19:47` (your date and time). Keep it.
3. Click `Save`.

![The Name this grid prompt under the Save grid button](../images/save-prompt.png)

**You should see:** a label next to the button reading `saved locally · just now`.

The grid and its clues are saved in your browser, not in the project folder. To see it, click **Grid** in the tool rail,
then click `Open saved` under `Saved grids`. Your grid is in the list. Do not click `Delete` on it.

### 12. Export the puzzle to print it

1. Click **Export** in the tool rail.
2. In `Export Format`, choose `Puzzle (printable)`.
3. Click `Export`.

**You should see:** your browser downloads a file named `crossword-puzzle.html`, and a yellow box in the panel starts with
"Exported. Before you share it:" and lists the entries with no clue. That is every entry but your three.

Find the file where your browser saves downloads, and open it. It is the page you would give a solver: the empty
numbered grid, and under it the clues, Across and then Down. Your three clues stand beside their numbers; the other
numbers have nothing after them. The heading is `Crossword Puzzle`, until you type a `Title` in the Theme tool. Print
it from the browser.

The grid with its letters is the other export, `Solution (printable)`, a file named `crossword-solution.html`.

## Final result review

You now have:

- an 11×11 puzzle with black squares placed symmetrically,
- the word JAZZ in 1-Across, kept through the autofill,
- a fill from autofill that you accepted, with its doubtful entries listed by `Verify words`,
- three clues, kept with the grid,
- the puzzle saved in your browser, listed under `Open saved`,
- a `crossword-puzzle.html` file you can open and print.

Along the way you used the parts of the app you will use for any puzzle: the Grid tool for the grid, the
GRID block for its numbers, `Search` to look up words, `Autofill` to fill, `Verify words` and `Review` to check,
`Clues` to write the clues, `Save grid` to keep your work, and `Export` to take it out of the app.

## Next steps

For a whole puzzle with a theme, go on to
[Build a themed crossword, from idea to printed page](themed-crossword.md).

Each guide below goes deeper on one thing you just did:

- Step 2 to 4, the grid: [Set up the grid](../how-to/set-up-the-grid.md)
- Step 7, finding words: [Find words by pattern](../how-to/find-words-by-pattern.md)
- Step 8, filling: [Autofill a grid](../how-to/autofill-a-grid.md)
- Step 9, checking: [Check and clean a grid](../how-to/check-and-clean-a-grid.md)
- Step 10, clues: [Write clues](../how-to/write-clues.md)
- Step 11, saving: [Save, open and recover your work](../how-to/save-open-and-recover.md)
- Step 12, exporting: [Import and export grids](../how-to/import-and-export-grids.md)
- Every button and option: [Web app reference](../reference/web-app.md)
- Something went wrong: [Troubleshoot common problems](../how-to/troubleshoot.md)
- Open autofill and other issues: [Known Limitations](../../../README.md#known-limitations)

## Complete example

Everything you entered, in one place:

| Item | Value |
| ---- | ----- |
| New grid | `11×11` |
| Symmetry | on (default) |
| Black squares (row, column) | (1,5) (2,5) (3,5) (4,1) (4,6) (4,7) (4,8) (5,1) (5,8) (6,4) |
| Typed word | JAZZ, from row 1, column 1, across |
| Search pattern | `C?T` |
| Autofill | `Repair (Recommended)`, `Timeout` `1 min`, other options as they were |
| Clues | JAZZ: "New Orleans music", and two of your own |
| Export | `Puzzle (printable)`, file `crossword-puzzle.html` |
