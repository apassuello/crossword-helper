# Build a themed crossword, from idea to printed page

This page takes one 15×15 puzzle from a list of theme entries to two sheets of paper: the puzzle with its clues, and
its solution. Follow it with the example to see every step work, or put your own entries in its place and use it as a
checklist.

The example is called "Weather report". Two everyday phrases end in a kind of weather, `Brainstorm` and `Second wind`,
and `Under the weather` across the middle gives the joke away.

![The finished puzzle page: the title Weather report, an empty numbered grid, and the clues in three columns](../images/recipe-printed-puzzle.png)

*What you print at the end.*

**Before you start:** the app is installed and open in your browser ([Install the app](../how-to/install-on-macos.md)),
and the top bar reads `online`. If you have never used the app, the
[small first puzzle](first-crossword.md) shows you around it first.

The order matters: theme first, then black squares, then the fill, then the clues. Each step limits the next, so a
change of mind is cheapest early.

## 1. Load a large word list

You do this once. The app starts with a general word list. The project also comes with a larger one made for
crosswords, where every word has a score for how good it is in a puzzle.

1. Click **Lists** in the left rail, then `Upload Wordlist`.
2. Type a name, such as `Crossword Nexus`. Under `Select File:` choose `crossword_nexus.dict`. It is in the project folder,
   in `data/wordlists/external`.
3. Click `Upload`. After a few seconds a `Preview` shows how many words were read. Click `Confirm`.
4. Wait for the message that the list `is now ticked for Search and Autofill`. If you go on before it appears, the list can be
   missing from the next step; open the tool again and it is there.
5. Click **Autofill**. Under Word Lists, untick `Comprehensive Dictionary`, so that only your new list counts.

**You should see:** `Crossword Nexus` ticked, under Custom, and no other list.

## 2. Start the grid and name it

1. Click **Grid**, then `15×15`.
2. Click `Save grid`, type a name, and click `Save`.

From then on the app saves your changes by itself, about half a minute after you make them. The saved grid lives in this
browser only; step 9 makes a copy you can keep elsewhere.

## 3. Choose the theme entries

1. Click **Theme**. Type the puzzle's `Title`: it is printed at the top of the page.
2. In the box under `Add`, type one entry per line, then click `Add`. The example has `Brainstorm`, `Second wind`,
   `Under the weather` and `Purple rain`.
3. Read the line above the entries. Theme entries sit opposite each other in the grid, so each needs a partner of the
   same length, except one that goes alone in the middle row.
4. On the entry for the middle, click `Centre`. Its length must be odd. On the entry that explains the theme, click
   `Revealer`. In the example both are `Under the weather`.
5. Click `Set aside` on entries that are left over. `Purple rain` is a third entry of ten letters, with nothing to face it.

![The Theme panel: Brainstorm and Second wind read pairs, Under the weather reads centre, fits, and Purple rain is set aside](../images/recipe-theme-list.png)

**You should see:** `pairs` under two entries and `centre, fits` under the third.

> **Your own theme.** For a first puzzle take three entries: a pair of 8 to 11 letters and one for the middle. Every
> further entry makes the grid harder to fill. The optional chat, under `Assistant` in the left rail, can suggest entries:
> see [Use the theme assistant](../how-to/use-the-theme-assistant.md).

## 4. Place the theme entries

**The middle one.** Click `Find placements`. Point at a suggestion to see it on the grid; nothing is written until you click.
The first suggestion for the middle entry is the middle row, here `Row 8, Col 1 (across)`: click `✓ Apply This Placement`. Its
letters get a red corner, which means that they are locked.

**The pair.** The usual places are the third row from the top, against the left edge, and the third row from the bottom,
against the right edge. The app does not always suggest them, so type these two:

1. Close the Theme panel with `×`. Click the first square of row 3 and type `BRAINSTORM`.
2. Press `.` straight away. The cursor is already on the next square, and the dot makes it black. The square opposite turns
   black too, because `Symmetry` is on.
3. Click the first letter of the word, then `Mark as theme word` under the grid. The word is locked.
4. Click row 13, column 6, and type `SECONDWIND`. Click its first letter and mark it the same way.

If your letters run downwards, press `Enter`, which switches between across and down. Clicking a square that is already
selected switches too. `Undo` takes back what went wrong.

**The squares above.** The black square at the end of `BRAINSTORM` leaves two white squares above it, and no word has two
letters. Make them black: row 1 and row 2, column 11. Their opposites follow.

![The three theme entries in the grid, locked, with six black squares, and the line This grid can't be filled as it stands: the words run out at 1 Across](../images/recipe-theme-placed.png)

**You should see:** three locked entries and `Black 6/38` on the left.

The line under the grid may now say that the grid can't be filled as it stands. **That is normal here.** The rows are still far too long.
It matters once the black squares are in.

## 5. Add the black squares

Click a square and press `.` to make it black; press `.` again to take it back. Only do one of each pair, since the opposite
square follows. Work from the middle outwards. (Some constructors start at the edges instead.)

| Where | Row, then columns |
|---|---|
| Around the middle | Row 7: columns 4 and 10. Row 6: columns 1, 2, 3, 4, 5 and 9 |
| Further out | Row 5: columns 6, 7, 13, 14 and 15. Row 4: column 8 |
| At the top | Rows 1 and 2: column 5 |

![The finished pattern: 38 black squares, 76 words, and the line No dead end found](../images/recipe-pattern.png)

**You should see:** `Black 38/38`, `Words 76/78`, `3-letter 10/20`, and `No dead end found.` under the grid.

> **Your own pattern.** Watch three things. The figures on the left show the usual maximum after the slash. `VIOLATIONS`, below
> them, names any word that is too short. The line under the grid must end on `No dead end found.` If it names an
> entry, put a black square in or near that entry, or move one. Aim for words of 3 to 8 letters around your theme.

> **Short theme words.** This recipe has none, but if your set has some (`FOG`, `HAIL`), now is the time to place them:
> in the Theme panel, click `List where they fit`. Each word comes with the open entries it fits and what it would leave
> the entries that cross it; `Place` writes one. See [Add theme words](../how-to/add-theme-words.md), step 9.

## 6. Fill the grid

1. Click **Autofill**. Move `Min Score` to 50, which keeps out the weaker words.
2. Click `Choose an area`. Drag from the top left corner of the grid to the bottom right, to take all of it.
3. Click `Fill this area` and wait. The first fill appears in grey, in under a minute on the computer this was written on.
4. When the search ends, compare the fills with `Previous` and `Next`. Click `Accept` on the one you like best.

![The whole grid filled in grey, with Previous, Next, Accept and Discard in the panel](../images/recipe-fill.png)

**You should see:** `Filled 100.0%`. The example used the second of two fills. Yours can differ.

**If it finds no fill,** move `Min Score` down to 30 and try again. This is common: with other black squares around the same theme, most
grids tried had no fill at 50, and all had one at 30. If 30 finds nothing either, change the black squares near the entry named under
`TIGHTEST`, or use fewer theme entries.

Use `Choose an area` for this, not `Start Autofill` at the bottom of the panel. That one can leave entries that are not words.

## 7. Improve the weak spots

The app knows whether a word is in the list, not whether you would enjoy meeting it. Read every entry. Look for names that few
people know, and for words that repeat: the example has `END`, `ENDO` and `ENDOR` in one corner, and the app does not
point that out.

To try other words in a corner:

1. Clear it: click a square and press `Backspace`, for each letter you want to replace. Locked theme letters stay.
2. In **Autofill**, check `Min Score`: it goes back to 30 when you change tools.
3. `Choose an area` around the empty squares, then `Fill this area`. A small area takes seconds.
4. `Accept` a better one. If none is better, click `Discard`, then `Undo` until the old letters are back. In the example, nothing beat
   the first fill.

To choose a single word yourself, see [Pick a word for an entry](../how-to/pick-a-word-for-an-entry.md).

When you are happy, click `Verify words` at the top.

**You should see:** `All 76 words valid!`

## 8. Write the clues

Click **Clues**. Type a clue for each entry and press `Enter`, which takes you to the next one. This is the longest step, and you can
stop at any time: the clues are saved with the grid.

- If you change a word later, its clue shows `Written for` and the old letters. Rewrite the clue, or click `Keep` if it still fits.
- A clue that contains its own answer is marked `Contains its answer:`, and the line under the counts says how many
  entries still need a clue. Some good clues are marked too: leave those as they are.

## 9. Print the puzzle and keep a copy

Click **Export** and take three files, one after the other. They go to your browser's downloads folder.

| `Export Format` | What it is for |
|---|---|
| `Puzzle (printable)` | The page for your solver: title, empty grid, clues |
| `Solution (printable)` | The answers, on a page of their own |
| `JSON (for reimport)` | Your backup: the grid, the clues and the theme list. **Import** reads it back |

Open the first two in your browser and print them. If a yellow box appears in the panel, read it: it names the entries
whose clue is missing, was written for other letters or contains its answer, and any clue left out because its entry
is gone.

**You should see:** the page at the top of this guide, on one sheet of A4.

Before you give the puzzle away, solve it on paper yourself, or ask someone who has not seen it. The app cannot yet do that for you.

## Where to go next

- Every tool in detail: the [user manual](../README.md#user-manual).
- Something looks wrong: [Troubleshoot common problems](../how-to/troubleshoot.md).
