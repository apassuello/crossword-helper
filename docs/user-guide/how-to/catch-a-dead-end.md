# Catch a dead end while you fill by hand

## Goal

See, as you type, when the grid can no longer be completed, and which word to take back to free it. Use this
while you place words by hand, before you have built on a corner that cannot be finished.

## Prerequisites

- A grid with its black squares in place ([Set up the grid](set-up-the-grid.md)).
- The app is online (the top-bar status reads `online`).
- VIEW > `Fill check` is on in the left rail. It is on by default.

## Steps

### 1. Choose the word lists

The check uses the lists ticked in the Autofill tool's Word Lists section, the shipped
`Comprehensive Dictionary` by default. Tick your own list there if your words should count
([Use your own word lists](use-your-own-word-lists.md)). Words of any score count, until you tick the box below,
except those you have [rejected](reject-a-word.md).

### 2. Choose the words that count

Below the line under the grid, `Count only words of 30 or more` makes the check count only the words that score at
least the Autofill tool's `Min Score` (30 at first). Tick it when your list's scores are ones you trust and you fill at
that minimum: the check then tells you what a fill at your minimum would meet, and the line names the score:

`No dead end found, with words of 50 or more.`

A word you have already typed counts whatever its score. Untick the box to see the answer with every word again.

A list's scores can leave its shortest words under your minimum: in the shipped `Comprehensive Dictionary` no word of
three or four letters reaches 50. With the box ticked, `except in entries of up to` counts every word in the entries of
three, or four, letters or fewer, whatever the minimum:

`No dead end found, with words of 50 or more (any score in entries of up to 4 letters).`

The box, the figure and that choice are kept when you change tool or reload. They apply to the check, the counts on the
grid, the words in the Search tool, the Theme panel's `List where they fit` and the theme assistant; the last three go by
them also while VIEW > `Fill check` is off. The cut-off for short entries does not change how the Autofill tool fills.

### 3. Type, and watch the line under the grid

About half a second after you stop, the line under the grid reads `No dead end found.` or names an entry:

`This grid can't be filled as it stands: the words run out at 23 Across.`

With the box ticked it reads `This grid can't be filled with words of 50 or more: the words run out at 23 Across.`
That entry turns amber on the grid. The check has proved that your lists cannot complete the grid as it stands,
and this is the first entry it ran out of words for. Words can still match the entry's own letters, and Pattern
Search shows them: none of them can be part of a finished grid.

`No dead end found.` is not a promise. The check proves that a grid cannot be filled; it never proves that one
can.

When letters you typed or put in made the dead end, one square turns red a moment later: the letter after which the grid
could no longer be filled. After a word typed fast, or written with one click, it is one letter of that word. The red
square can stand far from the amber entry. Change that letter first.

If you correct it and the grid is still stuck because of a letter you typed since, the red moves to that letter. No square
turns red when the grid was stuck before your letters, or after an undo, a black square or an autofill.

### 4. Take a word back

A moment after the amber, the line can add up to three finished entries:

`This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down or 20 Across would free it.`

Each of them is enough on its own. Pick one and clear its letters, leaving those that a crossing finished
entry also uses. The amber goes at once, and the next check tells you whether another entry is stuck: one
entry is shown at a time. When an entry named is a marked theme word,
[swapping it](add-theme-words.md#10-swap-two-theme-words) with another of its length may free the grid instead.

If no entry is named, no single finished entry is enough on its own, or the search for one stopped before it
found any. Often the amber entry is the cause itself: letters typed in it that no word has in those places.
Change the red letter or the letters you typed last, or use `Undo`.

### 5. Or add a black square

When one black square in the amber entry is enough, the line names up to three to choose from:

`This grid can't be filled as it stands: the words run out at 29 Across. A black square at row 15, column 9, 10 or 11, with its mirror, would free it.`

Rows are counted from the top and columns from the left, starting at 1. Select the square and press `.`; with VIEW >
`Symmetry` on, its mirror square turns black with it. No square named goes over a letter, leaves an entry of one or two
squares or cuts the grid in two. Often none is named: no single black square in that entry is enough, the grid is in
separate pieces already, or the search stopped before it found one.

### 6. Go on

Before you type in an empty square, select it and wait a moment: under the first line, `This square can hold: A E I O` gives
the letters that make no dead end. `No letter fits here.` means that the grid is stuck at that square, although the check
found no dead end.

The check runs after a change of black squares too. While autofill runs, it is off.

## Final Result

The line under the grid reads `No dead end found.`, and no entry is amber.

## Known problems

- `Not checked.` appears when the check fails or takes more than five seconds. The first check with a large
  list is slower, because the list is prepared and saved; type another letter and it is checked again.
- A word that is in none of your lists (a theme word, a name), or one you have rejected, can turn amber, with a red letter, while you type it: at that
  letter no word of the lists fits any more. Both go when you type its last letter, unless one of its letters leaves a
  crossing entry stuck. When the letters before the last one still fit a word of the lists, the word never turns amber.
- Red and amber speak of the grid with the black squares it has now. A new black square can free it, also one the line does
  not name: only the amber entry is searched, one square with its mirror at a time.
- After a reload the amber comes back and the red does not.
- A finished entry is never amber, even when it is not a word. Use
  [Check and clean a grid](check-and-clean-a-grid.md) to find those.

## Next Steps

- Choose words that do not block the grid: [Pick a word for an entry](pick-a-word-for-an-entry.md).
- See a few ways to fill one corner: [Fill an area](fill-an-area.md).
- Let the app fill the rest: [Autofill a grid](autofill-a-grid.md).
- What each message means: [Web app reference](../reference/web-app.md#fill-check).
