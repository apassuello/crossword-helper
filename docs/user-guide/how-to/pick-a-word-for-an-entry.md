# Pick a word for an entry

## Goal

Fill one entry by hand from a list of the words that fit it, best first, without the words that would make the
grid impossible to finish. In a corner of the grid, you can also
[mark the area](#in-a-corner-mark-the-area) to see which words have a fill of the whole corner. When you start
from a word and want to know where it can go, see [Find the places for a word](#find-the-places-for-a-word).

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
down. The panel's first heading names the entry, for example `Words for 23 Across`. The app then tries the words
that fit its letters and the entries crossing it, and lists under the heading those it keeps. No word shows
before it has been tried.

### 3. Read the list

Each row shows the word, its score, and a figure such as `leaves 12`: of all the entries crossing
this one, the one left with the fewest words would still have 12. The order is by score in steps of ten (the
90s, then the 80s), and inside a step the words that leave the most room come first. A word that is already in
the grid is not listed.

Beside each word, `never` keeps it out for good: the list starts again from the first word, without it
([Reject a word for good](reject-a-word.md)). A word marked `THEME` has no such button.

With `Count only words of 50 or more` ticked under the grid ([Catch a dead end](catch-a-dead-end.md), step 2), the
list holds only the words of that score or more, `leaves N` counts only those, and a last line says
`Words under 50 are not shown.` An entry no longer than the cut-off chosen beside the box lists every word, and has no
such line.

The words of the theme set that fit the entry come first, marked `THEME`, when the app finds no dead end with the
word written in and every crossing entry keeps a word. Their figure is counted with the word written in, and a word
that neither a ticked list nor `My verdicts` holds shows no score. They come first whatever their own score, even under
the minimum or [rejected](reject-a-word.md), and
the line under the list then adds `Theme words are shown whatever their score.` A word of the set that fails that test keeps its place by score, or is
not listed when no ticked list holds it; [Add theme words](add-theme-words.md), step 9, lists it with the reason.
A click writes a theme word like any other, without marking it: press `Cmd+L` on it to mark it as a theme word, or
use `Place` in the Theme tool, which writes and marks it at once.

A line that starts `The theme set was left out:` means the set could not be read: the words are ranked as if there
were none, and the rest of the line says what is wrong with it. `Not every theme word was tried in time` means that
some words of the set were not tried, and so are not put first.

While the line reads `Trying the words…`, the app tries the words in the grid one by one, in the order above,
and drops those after which the grid could no longer be filled. It stops when it has kept forty, when it has
tried them all, or after about four seconds. The line above the list then says how far it got:

| The line reads, for example | What it means |
|---|---|
| `81 tried: 1 kept, 80 would block. 3,098 not tried yet.` | One word is listed and 80 were dropped. The others have not been tried |
| `74 tried, all would block. 2,139 not tried yet.` | No word is listed. One of those not tried may still do |
| `3 words left out: they would block the grid.` | Every word that fits has been tried. For a single one: `1 word left out: it would block the grid.` |
| Nothing | Every word that fits has been tried, and all are listed |
| `Every word that fits would block the grid.` | Every word has been tried and none is left |
| `No word fits this entry.` | There is no word to try |

A word that stays is one no dead end was found for. It is not a promise that the grid can be finished with it.

While words are not tried yet, a `Check more` button shows under the list. It goes on from where the app stopped:
the words it keeps are added under those already listed, and the line adds up the words tried, kept and dropped.
`not tried yet` is what is left. While it works, the line reads `Trying the words…` again, the words listed stay
and the button is hidden.

What is listed stays while you move inside the entry. The list starts again from the first word when you select
another entry or change the grid, the ticked word lists, the `Count only words of 50 or more` box or its figure,
the cut-off beside it, or the theme set. A change of the set's title alone does not count. It also starts again after
you click `never`.

### 4. Put a word in

Click a word. It is written into the entry from its first square, wherever in the entry your selection is.
`Undo` takes it back.

## Final Result

The entry holds the word, and the line reads `This entry is full. Clear it to see words.`

## In a corner: mark the area

A word can stay in the list although the entries around it can never all be filled with it. In an area you mark on
the grid, the app can look further: it looks for fills of the whole area, and puts the words that have one at the top
of the list. You need no key and no assistant for this.

### 1. Mark the area

At the top of the Search panel click `Choose an area`, then drag a rectangle on the grid. The panel reads, for
example, `Area: rows 1 to 5, columns 1 to 5.` `Choose another` lets you draw it again and `Clear the area` removes it.
`Clear the area` only removes the rectangle: your letters stay. The button beside it, `Empty the area`, does remove
letters: every one inside the rectangle that is not part of a theme word
([Empty the area](fill-an-area.md#empty-the-area-first)).

Mark a corner, not a third of the grid. On a large area the search can run out of its ten seconds before it finds a
word.

It is one rectangle for the whole app: the Autofill tool's `Choose an area` and the theme assistant's use the same one.

### 2. Select an entry in it

Click a square of an entry that has an empty square inside the rectangle. The list now opens with
`With a fill of the marked area behind them`. While the app looks, it reads `Searching the area…`.

For each word shown there, the app found words for every entry that runs through the rectangle, with this word in
yours. Those entries are filled to their end, so letters can fall outside the rectangle. The app found no dead end
after them. That is not a promise that the whole grid can be finished.

| Under the words, or instead of them | What it means |
|---|---|
| `These are all of them.` | The app tried every word the entry can take. No other word has a fill of the area, with the ticked lists and the minimum score in force |
| `There may be others.` | The app stopped before it tried every word: after ten seconds, or at forty fills. The words shown do have a fill. There may be others, or there may be none |
| `No word of this entry has a fill of the marked area behind it.` | The app tried every word and none has a fill. Change a word that crosses the area, or mark another area |
| `No word found in ten seconds. There may be some.` | Nothing is proved. Mark a smaller area |
| `The area could not be searched.` | The request failed. Select another entry, then this one again |

The block counts the ticked word lists, the `Count only words of 50 or more` box and the cut-off beside it, as the
list does. It does not know the theme set. A theme word that no ticked list holds, or that scores under the minimum, is
not in the block, although the list under it may show it. So with a theme set the two sentences that speak of every word
read `These are all of them, theme words aside.` and
`No word of this entry, theme words aside, has a fill of the marked area behind it.` The grey letters below do not count
such a theme word either.

Beside each word of the block, `never` keeps it out for good, as in the list. The area is then searched again. A word of your
theme set has no such button.

The list under the block leaves out the words the block shows. A word in the block has no `THEME` mark and no
`leaves` figure. The line above the list and `Check more` are about the list only, so the line can count more words
kept than the list shows: the block has taken some of them.

### 3. See a fill before you choose

Point at a word of the block, or reach it with `Tab`, and the grid shows in grey one fill that the word allows.
Under the words the panel reads `One fill this word allows.` Nothing is written.

With `These are all of them.`, some empty squares of the entry can show a grey letter before you point at anything:
every word of the block has that letter there. The letter is not in the grid. While another preview is drawn, such as
the fill of a word you point at, the shared letters are not drawn.

Click a word to write it into the entry, and only that word. `Undo` takes it back. The entry is then full, so the
block and its grey letters go.

There is no block without a rectangle, or when the selected entry has no empty square inside it. There is none either
when the app cannot start a search, because the grid is a dead end already: the line above the list then says which
entry to free first.

## Find the places for a word

When you have a word and want to know where it can go, use `Where does a word fit?` in the Search tool, below the
words for the selected entry and above `Pattern Search`. The word can be one of your theme set, a word of your lists,
or neither. No entry needs to be selected.

### 1. Type the word

Click **Search** in the left rail, type the word in the box `A word to place`, and click `Find places` or press
`Enter`. The button is greyed out while the box is empty. The app reads the word as it reads a theme entry
([the grid form](add-theme-words.md#3-read-the-rows)): capitals and letters only, so `Tina Fey` is `TINAFEY`. It
counts the words the line under the grid counts: those of your ticked lists and `My verdicts`, of any score, or of your
minimum while the box under the grid is ticked.

The app tries the word in each entry that can take it. Once the black squares are in, it also searches the corners of
the grid with the word written in each place that has no dead end. While it works, the line reads
`Looking for places…`, and one answer comes when all is done. The corner searches can take some seconds: the app
starts no new place after ten seconds of them, and finishes the one it has started.

A word the app cannot use gets one of these lines instead:

| The line | What it means |
|---|---|
| `The word needs three letters or more` | Its grid form is too short. Digits are dropped, so `7 Up` is `UP` |
| `The word is longer than the grid is wide` | No entry of this grid can hold it |
| `The word can only have the letters A to Z` | It has a letter with no plain form, such as `Æ` or `Ø` |

### 2. Read the places

The answer is headed by the word, its length and the number of places, as `SUNRISE (7 letters) · 6 places`. A place
is a whole entry of the grid as it stands, of the word's length, whose letters already there agree with the word. No
black square is added or moved and nothing is cleared. Places are named as on the grid (`23 Across`). Five are shown;
`Show all 12` shows the rest.

Each place says one of these. When more than one is true, you see the one higher in the table:

| The place reads, for example | What it means |
|---|---|
| `Not checked.` | The app ran out of time before it tried the place |
| `Dead end: the grid can't be filled with the word here.` | The check proves that no fill is left with the word there. With the box under the grid ticked, `It holds with words of any score.` can follow: then only your minimum rules the place out |
| `The bottom right corner can't be filled with the word here.` | Every word was tried, and with the word there that corner has no fill. So the grid cannot be filled. Several corners are named together: `The top left and bottom right corners can't be filled with the word here.` |
| `Would finish 31 Down as letters that are in none of the lists.` | The word would complete a crossing entry as letters that are not a word of your lists |
| `Would finish 31 Down as a word under the minimum score.` | With the box ticked: the word would complete a crossing entry as a word of your lists that scores under the minimum |
| `No dead end found. Each corner has a fill of its own. Tightest crossing: 41 words.` | No dead end, and words were found for every corner that still has empty squares |
| `No dead end found. The top left corner was not settled. Tightest crossing: 12 words.` | No dead end, but the app gave that corner two seconds and had no answer. It may have a fill or none |
| `No dead end found. Corners not searched. Tightest crossing: 12 words.` | No dead end, but the ten seconds had passed before this place's turn: nothing is known of its corners |
| `No dead end found. Tightest crossing: 12 words.` | No dead end. Nothing is said of the corners: the black squares are not in, or every corner is full |

The two `Would finish` lines say nothing of the corners. When a corner can't be filled, you see that line instead. The
tightest crossing is the fewest words any crossing entry would still have. Under the line, each crossing entry has its
own figure, as `46 Across 283 · 53 Across 162`.

The places come in four groups:

1. No dead end and no corner that can't be filled, the highest tightest crossing first. The `Would finish` places are
   in this group, low in it.
2. `Not checked.`
3. A corner that can't be filled.
4. Dead ends.

When the word has a place, lines above the places can tell you about the whole answer:

| Above the places | What it means |
|---|---|
| `Counted with words of 50 or more.` | The box under the grid is ticked: the places and their corners are judged with the words of that score or more |
| `The grid can't be filled as it stands: the words run out at 23 Across. Nearly every place below is a dead end for that reason.` | The grid is stuck before your word goes in. Free that entry first ([Catch a dead end](catch-a-dead-end.md)) |
| `Not every place was checked.` | The app ran out of time trying the places. Those it did not try read `Not checked.` |
| `The bottom right corner can't be filled as the grid stands. Nearly every place below is ruled out for that reason.` | The corner has no fill before your word goes in. With the box ticked, `with words of 50 or more` stands in place of `as the grid stands`. Free that corner first |
| `The corners are searched once the black squares are in.` | No corner was searched. When the black squares count as in: [Catch a dead end](catch-a-dead-end.md#4-read-what-it-says-of-the-corners) |

With no place, or with the word on the grid already, none of the lines above the places shows. You see only one of
these:

| The line | What it means |
|---|---|
| `SUNRISE is on the grid, at 23 Across.` | An entry reads the word already |
| `No open entry of the grid takes it as the grid stands.` | No entry has the word's length and agrees with its letters |
| `The grid is full. Empty the fill to open places for it.` | Shown instead when the grid has no empty square. See [Start a second fill](set-up-the-grid.md#start-a-second-fill-from-your-theme-words) |

### 3. Put it in

Point at a place, or reach its `Place` with the `Tab` key, to see the word on the grid. Click `Place` to write it.
The message `Placed SUNRISE at 23 Across` says where it went. What `Place` does depends on your theme set, and the line
above the places says which:

| The line says | The word | What `Place` does |
|---|---|---|
| `Place writes it and marks it as a theme word; one Undo takes it back.` | An entry of the set that is not set aside has its grid form | Writes it, marks it as a theme word and locks its squares, as `Place` in the Theme tool does |
| `Place writes it; one Undo takes it back.` | Any other word | Writes it as a click on a listed word does: not marked, not locked. Press `Cmd+L` on it to mark it as a theme word |

For a word of the set you also see `Applied "SUNRISE" to grid!`, and the app then looks at
[the place that faces it](add-theme-words.md#6-place-the-words).

### 4. Know what is not promised

`No dead end found` is not a promise that the grid fills. `Each corner has a fill of its own.` tries each corner
alone: its fill can clash with the rest of the grid or with another corner's, and the middle and the sides are not
searched. To see the corners of a place that reads `Corners not searched.`, put the word in and read the line under
the grid, which searches them while VIEW > `Fill check` is on. `Undo` takes the word back.

### 5. Know what ends the list

The list goes when you change the grid (placing a word is a change), the word in the box, the ticked word lists, the
`Count only words of 50 or more` box or its figure, or the cut-off beside it. The word stays in the box: click
`Find places` to ask again. If you set all of these back as they were before you ask for another list, with `Undo` or
by typing the same word again, the earlier list shows again by itself.

A change of `My verdicts`, such as `never` beside a word listed for an entry, drops the list for good: nothing brings
it back. Click `Find places` to ask again.

A change of the theme set keeps the list, and changes only what `Place` does. The Theme and Assistant panels open over
the Search tool and keep the box and the list. Another tool, such as `Grid` or `Autofill`, empties both.

## Known problems

- `Free 23 Across first.` means the grid, as it stands, can no longer be filled, so there is nothing to rank:
  see [Catch a dead end while you fill by hand](catch-a-dead-end.md). When the stuck entry is the one you
  selected, the line reads `This grid can't be filled as it stands: the words run out at 23 Across.`
- `Every word that fits would block the grid.` means the same for this entry: change a word that crosses it.
- On some entries one go keeps only a few words, or none: click `Check more`.
- `The words could not be checked.` means the request failed. Click `Check more` to try again. If it was the
  first try, no word is listed; after a later one, the words already listed stay.
- The first list after ticking a large word list is slower, because the word list is prepared and saved.

## Next Steps

- Search by a pattern of your own: [Find words by pattern](find-words-by-pattern.md).
- What each message means: [Web app reference](../reference/web-app.md#search-tool).
