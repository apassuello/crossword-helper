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
4. Wait for the message that the list `is now ticked for Search and Autofill`.
5. In the list underneath, untick `Comprehensive Dictionary`, so that only your new list counts.

**You should see:** `Crossword Nexus` ticked, at the end of the list and marked `scores of its own`, and no other list ticked.

> **Several lists?** In a puzzle of your own you can keep more than one ticked. A word then takes its score from the first list you
> ticked that gives it one: see [Which list's score a word gets](../how-to/use-your-own-word-lists.md#4-which-lists-score-a-word-gets).
> The example counts on this one list.

## 2. Start the grid and name it

1. Click **Grid**, then `15×15`.
2. Click `Save grid`, type a name, and click `Save`.

From then on the app saves your changes by itself, about half a minute after you make them. The saved grid lives in this
browser only; step 9 makes a copy you can keep elsewhere.

Not sure what comes next, now or later? Click **Assistant**. The line at the top of its panel starts with `Next:` and names the
next step. The app works it out from your grid: it needs no key and costs nothing. `×` closes the panel. Without opening
anything, `Current step`, `Now` and `Next step` under the grid tell you the same.

**You should see:** `Next: a theme. Add its entries under Theme, or start on the black squares.`

> **The rest of that panel is optional.** It is a chat with Claude, Anthropic's AI model, and Anthropic bills you for each answer.
> Nothing on this page needs it, and until you set it up the panel only says what is missing. The lines below that start with
> **Assistant:** say which of its buttons helps at that point in a puzzle of your own.
> [Set it up](../how-to/use-the-theme-assistant.md#set-it-up-once) if you want them, or pass over them. On the example keep to the
> steps, since the assistant can choose other places and words.

## 3. Choose the theme entries

1. Click **Theme**. Type the puzzle's `Title`: it is printed at the top of the page.
2. In the box under `Add`, type one entry per line, then click `Add`. The example has `Brainstorm`, `Second wind`,
   `Under the weather` and `Purple rain`.
3. Read the line above the entries, here `4 in the set · 3×10, 1×15 · 45 theme letters · 1 without a partner`. Theme entries sit
   opposite each other in the grid, so each needs a partner of the same length, except one that goes alone in the middle row.
4. On the entry for the middle, click `Centre`. Its length must be odd. On the entry that explains the theme, click
   `Revealer`. In the example both are `Under the weather`.
5. Click `Set aside` on entries that are left over. `Purple rain` is a third entry of ten letters, with nothing to face it.
6. Click `What the guides say for 15 wide` to compare the size of your theme with what published guides ask for. The example has
   35 theme letters, fewer than most of them want. For a first puzzle that is fine, and the grid is easier to fill.

![The Theme panel: Brainstorm and Second wind read pairs, Under the weather reads centre, fits, and Purple rain is set aside](../images/recipe-theme-list.png)

**You should see:** `3 in the set · 2×10 · 35 theme letters`, with `pairs` under two entries and `centre, fits` under the third.

> **Your own theme.** For a first puzzle take three entries: a pair of 8 to 11 letters and one for the middle. Every
> further entry makes the grid harder to fill.

> **Assistant:** `Expand` proposes entries for an idea you type, and `Repair` looks for a partner of the length you lack
> ([Find entries](../how-to/use-the-theme-assistant.md#find-entries-expand)).

## 4. Place the theme entries

**The middle one.** Click `Find placements`. Point at a suggestion to see it on the grid; nothing is written until you click.
The first suggestion for the middle entry is the middle row, here `Row 8, Col 1 (across)`: click `✓ Apply This Placement`. Its
letters get a red corner, which means that they are locked.

**The pair.** The app suggests two places for the pair as well, which face each other (`Mirrors SECONDWIND`), here on rows 4 and
12. This puzzle takes the usual places instead: the third row from the top, against the left edge, and the third row from the
bottom, against the right edge. You type one word, and the app offers the place that faces it:

1. Close the Theme panel with `×`. Click the first square of row 3 and type `BRAINSTORM`.
2. Click `Mark as theme word` under the grid. The word is locked, and the app adds the black square that ends it, with the one
   opposite.
3. The row that faces it lights up, and a line under the grid reads `Faces BRAINSTORM:`. Point at `SECONDWIND` to see the word
   there, then click it.

![BRAINSTORM locked in row 3, and in row 13 the lit place that faces it, with SECONDWIND in grey; under the grid, the line Faces BRAINSTORM with the button SECONDWIND](../images/recipe-theme-faces.png)

If your letters run downwards, press `Enter`, which switches between across and down. Clicking a square that is already
selected switches too. `Undo` takes back what went wrong.

> **Rather the other way round?** In a puzzle of your own, now is the time to exchange the two words: once other words are in the grid,
> the app refuses a swap that would spoil one. Click a letter of `BRAINSTORM` and open **Grid**. Under `Repair moves`, `Swap BRAINSTORM
> (17 Across) with:` makes them change places. If you try it on the example, click `Undo` after: the next steps need the words where
> they were.

**The squares above.** The black square at the end of `BRAINSTORM` leaves two white squares above it, and no word has two
letters. `VIOLATIONS`, on the left, says so. Make them black: click row 1, column 11 and press `.`, then the same for row 2. The
squares opposite follow, because `Symmetry` is on.

![The three theme entries in the grid, locked, with six black squares, and the line This grid can't be filled as it stands: the words run out at 1 Across](../images/recipe-theme-placed.png)

**You should see:** three locked entries and `Black 6/38` on the left.

The line under the grid now says that the grid can't be filled as it stands. **That is normal here.** The rows are still far too
long. It matters once the black squares are in.

> **Assistant:** `Place theme` proposes a place for each entry, with the reason, and tries them together on a copy of the grid.
> `Place all` writes them ([Place the entries](../how-to/use-the-theme-assistant.md#place-the-entries-place-theme)).

## 5. Add the black squares

First say how good the words must be, so that the app checks your pattern against the words you will fill it with:

1. Click **Autofill** and move `Min Score` to 50, which keeps out the weaker words.
2. Tick the box under the grid, `Count only words of 50 or more`.

Then the black squares. Click a square and press `.` to make it black; press `.` again to take it back. Only do one of each pair,
since the opposite square follows. Work from the middle outwards. (Some constructors start at the edges instead.)

| Where | Row, then columns |
|---|---|
| Around the middle | Row 7: columns 4 and 10. Row 6: columns 1, 2, 3, 4, 5 and 9 |
| Further out | Row 5: columns 6, 7, 13, 14 and 15. Row 4: column 8 |
| At the top | Rows 1 and 2: column 5 |

While you work, the line under the grid says that the grid can't be filled with words of 50 or more, and names an entry where the
words run out. In the example that ends with the square in row 4: from there on it finds no dead end. At that square the line
can add that two corners were not settled, which the squares at the top change.

![The finished pattern: 38 black squares, 76 words, and the line No dead end found, with words of 50 or more. Each corner has a fill of its own](../images/recipe-pattern.png)

**You should see:** `Black 38/38`, `Words 76/78`, `3-letter 10/20`, and `No dead end found, with words of 50 or more. Each corner has a fill of its own.` under the grid.
`TIGHTEST`, on the left, names the entry with the fewest words left: `26 Down`, with 23.

The second sentence comes a moment after the first. Once the black squares are in, the app also tries to fill each corner by
itself ([what it does and does not promise](../how-to/catch-a-dead-end.md#4-read-what-it-says-of-the-corners)).

> **Your own pattern.** Watch three things. The figures on the left show the usual maximum after the slash. `VIOLATIONS`, below
> them, names any word that is too short. The line under the grid must start with `No dead end found`. If it
> names a corner that can't be filled, change a black square in that corner. If it names an
> entry, put a black square in or near that entry, or move one; sometimes the line says which squares would do. Aim for words
> of 3 to 8 letters around your theme.

> **Short theme words.** This recipe has none, but if your set has some (`FOG`, `HAIL`), now is the time to place them:
> in the Theme panel, click `List where they fit`. Each word comes with the open entries it fits and what it would leave
> the entries that cross it; `Place` writes one. See [Add theme words](../how-to/add-theme-words.md), step 9.

> **Assistant:** `Black squares` proposes the next few squares, tried on a copy of the grid first, and one click adds them
> ([Start the black squares](../how-to/use-the-theme-assistant.md#start-the-black-squares-black-squares)).

## 6. Fill the grid

1. Click **Autofill**. `Min Score` still reads 50.
2. Click `Choose an area`. Drag from the top left corner of the grid to the bottom right, to take all of it.
3. Click `Fill this area` and wait. The first fill appears in grey, in under a minute on the computer this was written on.
4. When the search ends, compare the fills with `Previous` and `Next`. Click `Accept` on the one you like best.

![The whole grid filled in grey, with Previous, Next, Accept and Discard in the panel](../images/recipe-fill.png)

**You should see:** `Filled 100.0%`. The example used the second of two fills. Yours can differ.

**If it finds no fill,** move `Min Score` down to 30 and try again. This is common: with other black squares around the same theme, most
grids tried had no fill at 50, and all had one at 30. If 30 finds nothing either, change the black squares near the entry named under
`TIGHTEST`, or use fewer theme entries.

Use `Choose an area` for this, not `Start Autofill` at the bottom of the panel. That one can leave entries that are not words.

> **Assistant:** its own `Fill this area` fills one corner at a time and says which fill it would take. When a corner has none, it
> looks for what would free it: a word to take back, a black square, a lower score
> ([Fill a corner](../how-to/use-the-theme-assistant.md#fill-a-corner-fill-this-area)).

## 7. Improve the weak spots

The app knows whether a word is in the list, not whether you would enjoy meeting it. So read every entry yourself. The app shows
you where to look first, and which words could go there instead.

**Keep the first fill.** Click `Save grid`, then `Save`: the fill is now stored under its name. Click `Save grid` again, type a second
name, such as `Weather report 2`, and click `Save`. From here on you change the second grid, and the first stays as it is. To go
back to it, click **Grid**, then `Open saved`. The second grid is full too, so when you empty a corner below, the app
[keeps it full](../how-to/save-open-and-recover.md#a-full-saved-grid-stays-full): a message names a third grid, and you go on in
that one.

**Find the weak words.** Click **Review**. It lists every entry, worst first. Above the list it names any word the grid uses twice, and
any square where two obscure words cross; the example has neither. Click an entry to select it on the grid.

![The Review panel: every entry is finished, and the list, worst first, starts with ten entries of score 50, ENDO among them](../images/recipe-review.png)

In the example, look at `ENDO`. It has a score of 50, and in the grid it stands beside `END` and `ENDOR`: three words alike in one
corner. The app does not point that out.

**Empty the corner.** In the example, empty the four words across `ELOPE`, `DONOVAN`, `ENDO` and `REAR`. Click the last letter of a
word. If the grid shades the entry that runs down, press `Enter`. Then press `Backspace` until the word is empty, and no further:
the key goes on into the word before it. Locked theme letters stay.

**Ask for better words.** You can be choosier in one corner than in a whole grid. In **Autofill**, move `Min Score` to 70. The box under
the grid follows.

**Try a letter, if you like.** Click row 12, column 9. Under the grid, `This square can hold: D L P R T` gives the letters after which
the app finds no dead end. Type a `Q` instead: the square turns red, and the line names the entry where the words run out. `Undo`
takes it back.

**Choose from the words that work:**

1. Click **Search**, then `Choose an area`, and drag from row 11, column 9 to row 15, column 15.
2. Click row 12, column 9. The heading reads `Words for 56 Across`; if it names a Down entry, press `Enter`. Under
   `With a fill of the marked area behind them` stand three words: `POINTER`, `DONOVAN` and `POINTED`. Below them,
   `These are all of them, theme words aside.` means that no other word of 70 or more leads to a finished corner.
3. Point at a word to see, in grey, one way it finishes the corner. Click `POINTER`. Only that word is written.
4. Do the same for `48 Across`, `63 Across` and `66 Across`. Each list now has one word: `RUSSO`, `ELSE` and `DEER`.

![The empty corner marked as an area, with POINTER pointed at in the list and the corner it leads to in grey: RUSSO, POINTER, ELSE, DEER](../images/recipe-corner.png)

When you are happy, click `Verify words` at the top.

**You should see:** `All 76 words valid!`

> **Your own corner.** `There may be others.` under the words means that the search stopped before it had tried them all. If no word
> has a fill, lower `Min Score` by ten, or empty one more word. More about this list: [Pick a word for an
> entry](../how-to/pick-a-word-for-an-entry.md#in-a-corner-mark-the-area).

> **A word you never want to see again?** `never`, beside each word in these lists, rejects it for all your puzzles. `My verdicts`, at the
> top of **Lists**, takes it back. See [Reject a word for good](../how-to/reject-a-word.md).

> **Assistant:** `Ask`, beside `Next: review the full grid.`, asks Claude what to look at in your grid.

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
| `JSON (for reimport)` | Your backup: the grid, the clues, the theme set and the theme locks. **Import** reads it back |

Open the first two in your browser and print them. If a yellow box appears in the panel, read it: it names the entries
whose clue is missing, was written for other letters or contains its answer, and any clue left out because its entry
is gone.

**You should see:** the page at the top of this guide, on one sheet of A4.

Before you give the puzzle away, solve it on paper yourself, or ask someone who has not seen it. The app cannot yet do that for you.

## Where to go next

- Every tool in detail: the [user manual](../README.md#user-manual).
- Something looks wrong: [Troubleshoot common problems](../how-to/troubleshoot.md).
