# Pick a word for an entry

## Goal

Fill one entry by hand from a list of the words that fit it, best first, without the words that would make the
grid impossible to finish.

## Prerequisites

- A grid with its black squares in place ([Set up the grid](set-up-the-grid.md)).
- The app is online (the top-bar status reads `online`).

## Steps

### 1. Choose the word lists

The list uses the ticked word lists, the shipped `Comprehensive Dictionary` by default. The ticks are lower in the
same panel, under `Pattern Search`, and are the same ones as in Autofill. To use your own, see
[Use your own word lists](use-your-own-word-lists.md). A list with scores of its own gives a better order: the
shipped one has none, and the app guesses them from how common the letters are. Your list's scores are used even
with the shipped list still ticked ([which list's score a word gets](use-your-own-word-lists.md#4-which-lists-score-a-word-gets)).

### 2. Select the entry

Click **Search** in the left rail, then click any square of the entry. Press `Enter` to turn from across to
down. The panel's first heading names the entry, for example `Words for 23 Across`, and the words that fit its
letters and the entries crossing it appear under it.

### 3. Read the list

Each row shows the word, its score, and a figure such as `leaves 12`: of all the entries crossing
this one, the one left with the fewest words would still have 12. The order is by score in steps of ten (the
90s, then the 80s), and inside a step the words that leave the most room come first. A word that is already in
the grid is not listed.

With `Count only words of 50 or more` ticked under the grid ([Catch a dead end](catch-a-dead-end.md), step 2), the
list holds only the words of that score or more, `leaves N` counts only those, and a last line says
`Words under 50 are not shown.` An entry no longer than the cut-off chosen beside the box lists every word, and has no
such line.

The words of the theme set that fit the entry come first, marked `THEME`, when the app finds no dead end with the
word written in and every crossing entry keeps a word. Their figure is counted with the word written in, and a word
that no ticked list holds shows no score. They come first whatever their own score, even under the minimum, and
the line under the list then adds `Theme words are shown whatever their score.` A word of the set that fails that test keeps its place by score, or is
not listed when no ticked list holds it; [Add theme words](add-theme-words.md), step 9, lists it with the reason.
A click writes a theme word like any other, without marking it: press `Cmd+L` on it to mark it as a theme word, or
use `Place` in the Theme tool, which writes and marks it at once.

A line that starts `The theme set was left out:` means the set could not be read: the words are ranked as if there
were none, and the rest of the line says what is wrong with it. `Not every theme word was tried in time` means that
some words of the set were not tried, and so are not put first.

While the line reads `Checking which words would block the grid…`, the app tries the words in the grid one by
one. Until that is done they are greyed out and cannot be clicked, about four seconds at most on an open grid. Those
after which the grid could no longer be filled then leave the list, and the line says how many:

`6 words left out: they would block the grid.`

A word that stays is one no dead end was found for. It is not a promise that the grid can be finished with it.

Forty words are shown. `Show more` adds the next ones, greyed out until they are checked in turn.

### 4. Put a word in

Click a word. It is written into the entry from its first square, wherever in the entry your selection is.
`Undo` takes it back.

## Final Result

The entry holds the word, and the line reads `This entry is full. Clear it to see words.`

## Known problems

- `Free 23 Across first.` means the grid, as it stands, can no longer be filled, so there is nothing to rank:
  see [Catch a dead end while you fill by hand](catch-a-dead-end.md). When the stuck entry is the one you
  selected, the line reads `This grid can't be filled as it stands: the words run out at 23 Across.`
- `Every word that fits would block the grid.` means the same for this entry: change a word that crosses it.
- `Not every word below was checked.` appears when the trials took more than about four seconds, or the
  request for them failed. Words of the list fit the entry but were not tried. They can be clicked.
- The first list after ticking a large word list is slower, because the word list is prepared and saved.

## Next Steps

- Search by a pattern of your own: [Find words by pattern](find-words-by-pattern.md).
- What each message means: [Web app reference](../reference/web-app.md#search-tool).
