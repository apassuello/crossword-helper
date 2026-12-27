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

`No dead end found, with words of 50 or more. Each corner has a fill of its own.`

The second sentence is about the corners ([step 4](#4-read-what-it-says-of-the-corners)).

A word you have already typed counts whatever its score. Untick the box to see the answer with every word again.

A list's scores can leave its shortest words under your minimum: in the shipped `Comprehensive Dictionary` no word of
three or four letters reaches 50. With the box ticked, `except in entries of up to` counts every word in the entries of
three, or four, letters or fewer, whatever the minimum:

`No dead end found, with words of 50 or more (any score in entries of up to 4 letters). Each corner has a fill of its own.`

The box, the figure and that choice are kept when you change tool or reload. They apply to the check, the counts on the
grid, the words in the Search tool, its `Where does a word fit?`, the Theme panel's `List where they fit`, the theme
assistant and the block under the grid that says where you are; the last five go by them also while VIEW > `Fill check`
is off. The cut-off for short entries does not change how the Autofill tool fills.

### 3. Type, and watch the line under the grid

About half a second after you stop, the line under the grid reads `No dead end found.` or names an entry:

`This grid can't be filled as it stands: the words run out at 23 Across.`

With the box ticked it reads `This grid can't be filled with words of 50 or more: the words run out at 23 Across.`
That entry turns amber on the grid. The check has proved that your lists cannot complete the grid as it stands,
and this is the first entry it ran out of words for. Words can still match the entry's own letters, and Pattern
Search shows them: none of them can be part of a finished grid.

`No dead end found.` is not a promise. The check proves that a grid cannot be filled; it never proves that one
can. Once the black squares are in, a moment later the line says more, about the corners (step 4).

When letters you typed or put in made the dead end, one square turns red a moment later: the letter after which the grid
could no longer be filled. After a word typed fast, or written with one click, it is one letter of that word. The red
square can stand far from the amber entry. Change that letter first.

If you correct it and the grid is still stuck because of a letter you typed since, the red moves to that letter. No square
turns red when the grid was stuck before your letters, or after an undo, a black square or an autofill.

### 4. Read what it says of the corners

The check can miss a corner that has no fill. So once the black squares are in, the app also searches each of the four
corners by itself. The black squares are in when no unfinished entry runs from one edge of the grid to the other, or when
you have reached the usual maximum (the figure after the slash beside `Black`). Until then nothing is said of the corners.

A corner is the square of seven rows and seven columns in a 15×15 or a 21×21, and of five in an 11×11. The app tries to
fill every entry that has an empty square in the corner, each to its end, with the words the line counts.

The line shows its first sentence at once. A moment later, or after a few seconds when a corner is hard, it adds to that
sentence, or names a corner in its place:

| What the line says | What it means |
|---|---|
| `No dead end found. Each corner has a fill of its own.` | Words were found for every corner that still has empty squares. This is no promise: each corner is tried alone, so its fill can clash with the rest of the grid, or with another corner's. The middle and the sides are not searched |
| `No dead end found. The top left corner was not settled.` | The app gave that corner two seconds and had no answer. The corner may have a fill or none. It is tried again after your next change |
| `The bottom right corner can't be filled with words of 30 or more.` | Every word was tried. No set of words fills the corner and still leaves a word for each entry that crosses them, so the grid cannot be filled as it is. With the box unticked the line ends `as the grid stands`. It can name several corners |
| Only the first sentence | The black squares are not in, the corners are not searched yet, every corner is already full, or the search failed |

A corner that cannot be filled shows its empty squares in amber. The line names no word to take back and no square to make
black, and no square turns red. Try one of these; the line answers again after each:

- Take back the last word you put in that corner, or press `Undo`.
- Lower the minimum: move `Min Score` down, or untick the box.
- Change a black square there. Adding one can free the corner. [?] *Opening or moving one may too; that was not seen
  when this page was tried.*

The small numbers on the grid and `This square can hold` stay. They come from the check, which does not look at a corner by
itself, so a letter listed there can still leave the corner without a fill.

`List where they fit`, in the Theme tool, does not judge a place by the corners. A place can read `No dead end found.`, and
the line then names a corner once the word is in. One `Undo` takes the word back. `Where does a word fit?`, in the Search
tool, does search the corners, for one word at a time:
[Find the places for a word](pick-a-word-for-an-entry.md#find-the-places-for-a-word).

### 5. Take a word back

A moment after an entry turns amber, the line can add up to three finished entries:

`This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down or 20 Across would free it.`

Each of them is enough on its own. Pick one and clear its letters, leaving those that a crossing finished
entry also uses. The amber goes at once, and the next check tells you whether another entry is stuck: one
entry is shown at a time. When an entry named is a marked theme word,
[swapping it](add-theme-words.md#10-swap-two-theme-words) with another of its length may free the grid instead.

If no entry is named, no single finished entry is enough on its own, or the search for one stopped before it
found any. Often the amber entry is the cause itself: letters typed in it that no word has in those places.
Change the red letter or the letters you typed last, or use `Undo`.

### 6. Or add a black square

When one black square in the amber entry is enough, the line names up to three to choose from:

`This grid can't be filled as it stands: the words run out at 29 Across. A black square at row 15, column 9, 10 or 11, with its mirror, would free it.`

Rows are counted from the top and columns from the left, starting at 1. Select the square and press `.`; with VIEW >
`Symmetry` on, its mirror square turns black with it. No square named goes over a letter, leaves an entry of one or two
squares or cuts the grid in two. Often none is named: no single black square in that entry is enough, the grid is in
separate pieces already, or the search stopped before it found one.

### 7. Go on

Before you type in an empty square, select it and wait a moment: under the first line, `This square can hold: A E I O` gives
the letters that make no dead end. `No letter fits here.` means that the grid is stuck at that square, although the check
found no dead end.

The check runs after a change of black squares too. While autofill runs, it is off.

## Final Result

The line under the grid starts with `No dead end found`, and nothing on the grid is amber.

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
