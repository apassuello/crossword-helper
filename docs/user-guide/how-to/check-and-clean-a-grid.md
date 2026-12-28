# Check and clean a grid

## Goal

Find the entries in your grid that are not valid words, and remove the letters that make them invalid without
losing the good words around them. Use this after an autofill, or any time you have typed a lot by hand.

## Prerequisites

- A grid with some letters in it ([Autofill a grid](autofill-a-grid.md) or typing by hand).
- The app is online (the top-bar status reads `online`); both buttons are disabled when the backend is offline.

## Steps

### 1. Verify the words

Click `Verify words` in the top bar. The app checks every slot against the word lists ticked in Autofill's Word Lists section, and against the
grid's [theme list](use-your-own-word-lists.md#6-the-theme-list):

- A completely filled slot is **invalid** if that exact word is in none of them.
- A partly filled slot is **unfillable** if no word of theirs fits the letters you have.
- An empty slot is skipped.

If everything passes, a message reads `All N words valid!`. Otherwise it reads, for example,
`7 of 42 words flagged — 7 invalid: STEFAR, ITKINS, …`, and unfillable slots are listed too, with `_` for
each blank. The letters of flagged words turn red on the grid.

![A filled grid after Verify words: flagged letters in red and the list of invalid words](../images/verify-flagged.png)

Verify and Clean use the lists ticked in Autofill's Word Lists (the shipped `Comprehensive Dictionary` by default, and
also when none is ticked) and the open grid's [theme list](use-your-own-word-lists.md#6-the-theme-list), ticked or not. It holds the words of
your theme set. An entry you have set aside is not in it ([which entries are](../reference/file-formats.md#theme-list-file)).
To have a word that exists only in another list of your own count as valid, tick that list there first.

Both write the theme list before they check. If that fails, nothing is checked, and `Failed to verify words:` or
`Failed to clean grid:` says why.

They do not read [`My verdicts`](reject-a-word.md). A word you rejected still passes when one of these lists holds it. A
word you approved there that none of them holds is flagged, and `Clean grid` erases it.

### 2. Clean the grid

Click `Clean grid`. It clears exactly the squares Verify marks red, except theme-locked squares, which it
never blanks. Before it removes any letters, the app asks `Clean will remove N letters`. Click `Clean` to
go ahead or `Cancel` to leave the grid as it is. `Undo` reverses a clean in one step.

If the saved grid was full, the save after a clean goes to a new saved grid, and
[the full one stays as it was](save-open-and-recover.md#a-full-saved-grid-stays-full).

![The confirmation Clean will remove N letters, with Clean and Cancel](../images/clean-confirm.png)

*The confirm appears in the tool panel and names how many letters will go.*

If there is nothing to remove, you get a message instead: `Grid is clean — all words are valid!`, or
`Nothing removed: theme-locked letters are kept.` when the only flagged letters are locked.

A word that crosses a cleared square is left partly filled, not removed. Autofill is what puts letters back.

![Diagram: start autofill, keep or reset the result, verify, clean the flagged letters and run again](../images/diagram-autofill-loop.svg)

### 3. Verify again

Run `Verify words` once more to refresh the red marks. After a clean, red marks can remain on words that
crossed a removed word until you verify again.

### 4. Review the finished entries

Click `Review` in the left rail. Its panel lists the grid's finished entries, worst first: those that are neither in a
list ticked in Autofill's Word Lists nor in `My verdicts`, marked `in no list`, then the others by their score, lowest
first ([which list's score a word gets](use-your-own-word-lists.md#4-which-lists-score-a-word-gets)). An entry of
your theme set comes last, marked `theme`, since a theme word is often in no list on purpose. Above
them, under `Repeated`, is each word the grid uses more than once, with its entries. Click an entry to select it on the
grid, ready for typing.

Beside an entry, `never` [rejects its word for good](reject-a-word.md), and the review is asked again. The entry stays
in the grid, shows the score 0 and is marked `obscure` and `rejected`. An entry of your theme set has no such button.

Under its first line the panel says how many entries are obscure and, if two of them cross, on how many squares, such as
`15 obscure words, 9 squares where two cross.` With no obscure entry there is no such line. Each obscure entry is also marked
`obscure` after its score.
Between `Repeated` and the entries, the panel has one line for each square where two obscure entries cross, such as
`ESNE (12 Across) and ANOA (5 Down) cross at row 3, column 5. A solver who knows neither cannot get that square.` Rows
and columns count from 1. Click the line to select that square. With no such square there is no line. An entry is
obscure when neither a ticked list nor `My verdicts` holds its word, or when the score it shows comes from one of them
and is under 40; an
entry of your theme set is never obscure, and neither is a word that is scored only by its letters. The 40 cannot be
changed on the screen.

Every finished entry is listed, whatever minimum score the fill used: a low score is shown, not left out.

The panel asks for the review when it opens, when you click `Review again` and after a `never`. An edit, or a change of the ticked lists
or of the theme set, does not ask again: the first line reads `The grid has changed since this review.` and the
line that counts the obscure words is greyed with the lists until you click `Review again`.

## Final Result

`Verify words` reports `All N words valid!`, or the only flagged entries are ones you have chosen to keep.

## Known problems

The count in the toast after a clean can be larger than the number of squares actually emptied, because it
counts locked letters that clean keeps; the confirm's count is the right one. Both this and the stale red marks
are listed under "Known Limitations" in the [README](../../../README.md).

## Next Steps

- Remove the whole fill and keep the theme words, not only the flagged entries:
  [Start a second fill](set-up-the-grid.md#start-a-second-fill-from-your-theme-words).
- Fill the cleared squares again: [Autofill a grid](autofill-a-grid.md).
- Where the buttons are: [Web app reference](../reference/web-app.md).
