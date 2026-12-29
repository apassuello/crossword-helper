# Web app reference

What each control in the web app is called, what it does, and its default. For instructions, see the
[user manual](../README.md#user-manual). Labels are written as they appear on screen.

![The web app with its five areas numbered](../images/app-overview.png)

*(1) Top bar, (2) and (3) Left rail: the tools, then VIEW, GRID and VIOLATIONS, (4) the grid (Keyboard and mouse), (5) the panel of each tool, described in the sections below.*

## Top bar

| Control | What it does |
|---|---|
| Status label | `online` when the backend is healthy, `degraded` when the backend reports itself unhealthy, `offline` when it cannot be reached |
| `Undo`, `Redo` | Step back and forward through your edits. Disabled when there is nothing to undo or redo, while autofill runs, or while `Apply All Best Placements` runs |
| `Verify words` | Checks every slot against the ticked word lists (the shipped `Comprehensive Dictionary` when none is ticked) and the open grid's [theme list](../how-to/use-your-own-word-lists.md#6-the-theme-list), ticked or not, and flags entries that are in none of them. It does not read [`My verdicts`](#my-verdicts), and neither does `Clean grid`. Disabled when `offline` or while autofill runs |
| `Clean grid` | Clears the squares `Verify words` marks red, except theme-locked ones, after asking `Clean will remove N letters`. Disabled when `offline` or while autofill runs |
| `Save grid` | Opens the `Name this grid` prompt (`Save`, `Cancel`) and saves the grid in the browser. Neither this button nor autosave saves a grid with an empty square over a full saved grid: the changes go to a new saved grid, and `"<old name>" stays full. Your changes are now saved as "<new name>".` says so ([when](../how-to/save-open-and-recover.md#a-full-saved-grid-stays-full)) |
| Saved label | `unsaved changes`, `saving…`, then `saved locally · just now` and later `saved locally · Nm ago`; `offline — will retry` if a save fails. A grid you imported, or whose save you deleted, reads `unsaved changes` until it is saved. Autosave runs about 30 seconds after you start editing; a grid that is not saved yet is also saved [when you leave the page](../how-to/save-open-and-recover.md#what-is-saved-when-you-leave-the-page) |
| Theme button (`◐` / `◑`) | Switches between light and dark appearance; the choice is remembered |

## Left rail

| Control | What it does |
|---|---|
| Tools: `Grid`, `Search`, `Autofill`, `Clues`, `Theme`, `Assistant`, `Review`, `Lists`, `Import`, `Export` | Switch the right-hand panel. `Assistant` lays [its own panel](#assistant) over it |
| VIEW > `Symmetry` | On by default. While on, turning a square black also turns black its 180° opposite |
| VIEW > `Fill check` | On by default; the choice is remembered. While on, the app checks after each edit whether the grid can still be filled: see [Fill check](#fill-check) |
| GRID block | `Total` squares, `Black`, `Filled` (percentage), `Words` and `3-letter`. On 11×11, 15×15 and 21×21 a count that has a usual maximum for that size is shown beside it, as in `76/78`, and turns amber when it is above; a count with no maximum is shown alone, and on other sizes `Black` shows its percentage. A word is an entry of three letters or more. `Words` shows `–` until the count is in. After a change of black squares `Words` and `3-letter` are greyed until their recount arrives; they stay greyed if it fails |
| TIGHTEST | The open entry with the fewest words left, as in `23 Across` and `3 words`: see [Fill check](#fill-check). Clicking it selects the entry, ready for typing. Shown only while the fill check finds no dead end |
| VIOLATIONS | Messages about the pattern: limit lines (only on 11×11, 15×15 and 21×21: a count of black squares, words or three-letter words above the usual maximum for that size) and warnings about the grid itself (isolated white regions, and a line for each entry under three squares). Such a line names the entry, the row and column of its first square, counted from 1, its letters when it has any (`?` for an empty square) and what removes it, as in `36 Across (row 6, column 11) has 2 squares (A?) and needs 3. Turn row 6, column 13 white, and its mirror (. key).` A change is named only when the app has tried it: it makes no new short entry and no new separate region, lengthens no finished entry, and turns no letter black. With VIEW > `Symmetry` on it is tried with its mirror squares, as `.` would turn them, and the line follows the switch. When neither an end square turned white nor the entry's own squares turned black will do, the line says `No single change here removes it: move the black squares around it.` An entry of one square has no number in its direction: `The Across entry at row 2, column 5 has 1 square`. The letters follow what you type. Shown only when there are any; tagged `(unverified)` while a check is pending. Never blocks anything |

## Pane widths

The left rail and the right-hand panel can each be made wider or narrower: drag the line on its inner edge. A small grip
in the middle of that edge marks it, and the whole line shows when the pointer is on it or the `Tab` key has reached it.
Rest the pointer on it to read `Drag to change the width; double-click for the standard width`.

| Control | What it does |
|---|---|
| The line between the left rail and the grid | Drag it right for a wider rail, left for a narrower one. The rail can be 92 to 240 pixels wide |
| The line between the grid and the right-hand panel | Drag it left for a wider panel, right for a narrower one. The panel can be 320 pixels wide or more, up to the width that leaves the grid 320 pixels. In a window too narrow for both, the panel stays at 320 |
| Double-click on a line | Gives that side its standard width back |
| Left and right arrow keys on a line | Moves the line a small step that way |
| `Home`, `End`, `Enter` on a line | The narrowest width, the widest, the standard one |

`Tab` reaches the left line after the buttons of the left rail, and the right line just before the right-hand panel.
While a square is selected and the grid has the keyboard, `Tab` goes to the next word instead. Dragging or
double-clicking a line leaves the keyboard where it was, so you can go on typing in the grid.

The app remembers both widths in the browser, for every grid, and they are still there after a reload. A side you never
changed, or gave back its standard width, takes the standard width for your window, which is a little smaller in a
narrow window. When the window is too narrow for the panel width you chose, the panel is shown narrower; your width
comes back when the window is wide again.

`Theme` and `Assistant` are as wide as the right-hand panel, and its line works while either is open. In a window 768
pixels wide or less they cover the page, and there are no lines to drag.

A grid too wide for the space between the two sides, as a `21×21` can be, scrolls sideways, and every column of it can
be reached.

## Grid tool

| Control | What it does |
|---|---|
| `Black square` | Toggles the selected square between black and white. Turning a square black erases its letter, and with Symmetry on the mirror square's letter too (`Undo` restores them). Disabled with no selection or when the square cannot be changed (theme-locked, or the black square at either end of a marked theme word, or with Symmetry on that square's black mirror square) |
| `Repair moves` > `Flip top to bottom`, `Flip left to right` | Turns the whole grid over: top to bottom, or mirrored from left to right. Letters, black squares and theme marks move, and clues go with their entries. Says `Flipped top to bottom.` or `Flipped left to right.` Refused when a full entry of three letters or more would read differently backwards: `Not flipped: START (1 Across) and COMET (9 Across) would read backwards. Left to right keeps Down words only.` (or `Top to bottom keeps Across words only.`); at most three entries are named, then `and N more` |
| `Repair moves` > the line about the swap | `To swap two theme words, select a marked one on the grid.` until the selected word, in the selected direction, is marked and complete. Then `Swap START (1 Across) with:` and a button for each other marked, complete word with as many letters, across or down, or `No other marked theme word has 5 letters.` A click makes the two change places, both still marked, with their clues, and says `Swapped START and COMET.` |
| A refused swap | `Not swapped: it would change a letter in 1 Down. Clear that word's other letters first (unmark it if it is a theme word).` More than one: `Not swapped: it would change a letter in 1 Down and 3 Down. Clear those words' other letters first (unmark them if they are theme words).` At most three are named, then `and N more`. For two words that cross each other: `Not swapped: START (1 Across) and TRUST (4 Down) cross, and the square they share would need two different letters.` |
| `Empty` > `Empty the fill` | Asks above the grid, then removes every letter that is not part of a theme word. See [Emptying](#emptying) |
| `Empty` > `Empty the fill and black squares` | The same, and turns white the black squares the theme words can do without |
| `New grid`: `11×11`, `15×15`, `21×21` | Starts an empty grid of that size. Asks `Replace the current grid? Unsaved changes are lost.` (`Replace`) if the grid has letters, black squares, clues or a theme set (entries, or a title) |
| `Saved grids` > `Open saved` | Lists your saved grids, each with size, save time, `Open` and `Delete` (`Delete "<name>"?` asks first) |

The app opens with an empty 15×15 grid.

A flip or a swap is one `Undo` step, grid and clues together, and its buttons are disabled while autofill or
`Apply All Best Placements` runs. A move that was done withdraws the `Keep fill` or `Keep partial fill` offer of an
autofill that ended or is paused, and `Undo` does not bring the offer back, so keep the fill first.

### Emptying

`Empty the fill`, `Empty the fill and black squares` and `Empty the area` (in the [Search](#marked-area) and
[Autofill](#fill-an-area) tools). How to use them:
[Start a second fill](../how-to/set-up-the-grid.md#start-a-second-fill-from-your-theme-words).

| What stays | |
|---|---|
| Letters | Every theme-locked square's, and every word of the theme set that reads as a whole entry of the grid, marked or not, unless set aside. An unmarked one stays unmarked; if it stands twice unmarked, one is kept, an across one before a down one |
| Black squares | All stay with `Empty the fill` and `Empty the area`. With `Empty the fill and black squares`, those at the ends of the theme words and those without which an entry of one or two squares would be left, with their mirror squares when `Symmetry` is on |
| Clues | All. A clue whose entry is gone is listed under `Orphaned` |

The question stands above the grid, with `Empty` and `Cancel`. Each part shows only when it has something to say:

| Part | Example |
|---|---|
| What goes | `Empty 150 squares?`, `Open 24 black squares?`, `Empty 150 squares and open 24 black squares?` |
| Theme words that stay (in the rectangle, for an area) | `4 theme words stay.`, or `4 theme words stay, and 10 black squares.` |
| Words of the set kept unmarked | `Kept though not marked: HAIL.` |

The question goes away, and nothing is emptied, after a change of the letters, black squares, theme locks, theme set or
`Symmetry`, of the marked area (for `Empty the area`), when autofill or `Apply All Best Placements` starts, or when the
grid is replaced. One question shows at a time, that of `Clean grid` included.

| Message | Meaning |
|---|---|
| `Emptied 150 squares.`, `Opened 24 black squares.`, `Emptied 150 squares and opened 24 black squares.` | Done, as one `Undo` step |
| `Nothing to empty: every letter is part of a theme word.` | Nothing would change |
| `Nothing was emptied: could not find the theme words on the grid.` | The request failed |

The buttons are greyed out when the grid has nothing they could take, and while autofill or
`Apply All Best Placements` runs. Emptying withdraws the `Keep fill` or `Keep partial fill` offer of an autofill, and
clears the red marks of `Verify words` in every entry that holds an emptied or opened square.

## Theme word button

The button under the grid acts on the selected word, in the selected direction.

| Control | What it does |
|---|---|
| `Mark as theme word` | Locks every square of the word and adds the word to the theme set, unless an entry with the same grid form is there; one set aside comes back. The word is a whole entry, or a run of three or more letters with an empty square beside it in the entry, which gets a black square at each open end, with its mirror square |
| `Unmark theme word` | Shown when every square of a word or run of three or more letters is locked. Unlocks them, except those of a marked word that crosses. The letters and the black squares stay, and the word stays in the theme set |

The square directly after a letter, in the selected direction, empty or black, counts as that letter's square: the
button's text, what it does and its messages are those of the letter. So after typing a word, `Cmd+L` marks it and,
pressed again, unmarks it. Marking does not move the cursor. The button is greyed out with no selection, on a black
square that does not follow a letter, and while autofill or `Apply All Best Placements` runs.

| Message | Meaning |
|---|---|
| `Marked BRAINSTORM as a theme word (added 2 black squares).` | The word is locked and black squares came with it: at the open ends of a run, or, with `Symmetry` on, the mirror squares that the black squares at a whole word's ends lacked. One `Undo` takes back locks and black squares |
| `Marked HOUSE as a theme word. No black square added: …` | A whole word: its mirror squares could not be added, for the reason given. The word is marked all the same |
| A reason on its own, as after `✓ Apply This Placement` | A run whose black squares cannot go there. Nothing changes |
| `A theme word needs three letters or more.` | The run or entry has one or two letters |
| `Finish the word first, then mark it as a theme word.` | The selected square is empty, in an unfinished entry, and does not follow a letter directly |

## Partner slot

After one theme word goes in (`✓ Apply This Placement`, `Place` in `List where they fit`, `Place` for a word of the set
under [`Where does a word fit?`](#where-a-word-fits), or `Mark as theme word`, not
`Apply All Best Placements`), the app shows the entries of the set that fit the place that faces it, where a half turn
of the grid puts the word. When none fits, or the word faces itself, nothing is shown.

| On screen | What it does |
|---|---|
| Lit squares on the grid | The facing place. Clicking one moves the cursor as anywhere else |
| `Faces STARLIGHT:` and a button per entry, under the grid | The entries of the set that fit, in the set's order. Pointing at a button, or moving to it with the keyboard, draws the word and the black squares it would add. In the grid, Tab goes to the next word, not to these buttons. A click places and locks it, one `Undo` step |
| `×` (`Hide the partner slot`) | Puts the line and the light out |

Any change of the grid's letters, black squares or locks, of the set's entries or their marks, or another grid puts them
out too, as does the start of autofill or of `Apply All Best Placements`. `Undo` does not bring them back.

## Where you are

A block of three rows under the grid says where you are in building the puzzle. It is there whichever tool is open,
above the line of the [Fill check](#fill-check), and it stays when VIEW > `Fill check` is off. The app works it out on
your computer: it needs no key and sends nothing to Anthropic.

| Row | What it shows |
|---|---|
| `Current step` | The step you are at, how far it is, and the pool when there is one |
| `Now` | The [next-step line](#the-next-step-line) without its `Next:`, as in `Fill. The tightest entry is 35 Down, 44 words left.` |
| `Next step` | The step after the current one. The row is left out at `Review the full grid.` |

| `Current step` | How far it is, by example |
|---|---|
| `Enter the theme.` | Nothing is added |
| `Place the theme entries that must go in.`, or `Place the theme.` while no theme word has `Must go in` pressed | `2 of 3 on the grid.` |
| `Place the black squares.` | `12 in, 38 is the usual maximum.` A size with no usual maximum reads `12 in.` |
| `Fill the grid.` | `17 squares left.` (`1 square left.` for the last) |
| `Review the full grid.` | Nothing is added |

The rows of the table are in the order of the steps, with one exception. When theme words are still to be placed and the
black squares are already in, the step is placing the theme and `Next step` is `Fill the grid`, or `Review the full grid`
when no square is empty. A dead end belongs to `Fill the grid` once a finished entry that is no theme entry is on the
grid, and to `Place the black squares` before that.

`Pool: 0 of 5 on the grid.` says how many of the theme words you have not marked are on the grid. It is there while some
theme word has `Must go in` pressed and some theme word has not. Until the black squares are in, the figure of the step
of placing the theme counts the long words that have to go in; after that it counts all of them.

The block is asked for again half a second after the last change of the letters, the black squares, the set, the ticked
lists, the minimum score, the short entries or [`My verdicts`](#my-verdicts). It is dimmed until the new answer is in.
After `New grid`, `Open` or an import there is no block until the answer on the new grid is in. While autofill runs it
is not asked for: a block already there stays, dimmed. When the grid cannot be read there is no block. It never says
that the grid can be filled.

## Fill check

About half a second after you stop editing (a letter or a black square), the app checks whether the grid, as it
stands, can still be filled from the word lists ticked in Autofill's Word Lists (the shipped
`Comprehensive Dictionary` when none is ticked) and from [`My verdicts`](#my-verdicts). Words of any score count until the
box below the line is ticked, except rejected ones, which never count.
Once the black squares are in (no unfinished entry runs from edge to edge, or their number has reached the usual maximum
for the size), an answer with no dead end is followed by a search of each corner for a fill of its own, two seconds a
corner at most. A corner is seven rows by seven columns (five by five in an 11×11), and its entries are filled to their
ends.
The check is off while autofill runs and while VIEW > `Fill check` is off. The box below the line stays then: the
Search tool, its `Where does a word fit?`, the Theme panel's `List where they fit`, the theme assistant and the block
[Where you are](#where-you-are) go by it all the same.

| On screen | Meaning |
|---|---|
| An entry shaded amber | The lists cannot complete the grid as it stands, and this is the first entry the check ran out of words for. Words can still match its own letters; none of them can be part of a finished grid. One entry is shown at a time; freeing it can reveal another |
| `This grid can't be filled as it stands: the words run out at 23 Across.` | The line under the grid names the amber entry |
| One square in red | Added a moment after the amber, when letters you wrote made the dead end: the letter after which the grid could no longer be filled. In a word typed fast or written with one click, it is one letter of the word. It stays while the next letters are checked, and then moves or goes. No square is red when the dead end was there before the letters, after an undo, a redo, a change of black squares, an import, an autofill or an area fill, or when the search stopped after about two seconds. It is not kept across a reload |
| `… Taking back 14 Down or 20 Across would free it.` | Added a moment later: up to three finished entries, the nearest first, each of which is enough on its own. Taking one back means clearing its letters, except those a crossing finished entry also uses. No entry is named when no single one is enough (for instance when the amber entry's own letters fit no word), or when the search stopped after about two seconds or failed |
| `… A black square at row 15, column 9, 10 or 11, with its mirror, would free it.` | Added at the same moment, after the words to take back when there are some (`So would a black square at …`): up to three squares of the amber entry, each of which is enough on its own once black with its mirror square. Rows and columns are counted from 1. A square is not named when it or its mirror holds a letter, or when it would leave an entry of one or two squares or cut the grid in two. None is named when no single one in that entry is enough, or when the search stopped after about two seconds |
| `No dead end found.` | The check found nothing. This does not mean the grid can be filled. It stands alone while the black squares are not in, until the corners are answered, when every corner is full, and when their search failed |
| `No dead end found. Each corner has a fill of its own.` | Words were found for every corner that has empty squares. Not a promise: each corner is tried alone, and its fill is not checked against the rest of the grid |
| `No dead end found. The top left corner was not settled.` | The corner got no answer in two seconds, which proves nothing. Several are named together: `The top left and top right corners were not settled.` |
| `The bottom right corner can't be filled with words of 30 or more.`, in place of the lines above | Every word was tried, and none of the corner's fills leaves a word for each entry that crosses it, so the grid cannot be filled. With the box unticked the line ends `as the grid stands`. Several are named together: `The top left and bottom right corners can't be filled …`. The corner's empty squares are amber, and the line looks as at a dead end. No word or black square is named and no square turns red. The numbers on the grid and the letters of a square stay, and take no account of the corners |
| `This square can hold: A E I O`, a second line | For the selected square, when it is empty and no dead end was found: the letters that make no dead end there. Each was tried. At the last empty square of an entry, only letters that finish a word of the lists are given. `This square can hold at least: …` when the search stopped after about four seconds |
| `No letter fits here.` | Each letter that the words of the lists allow in the selected square makes a dead end: the grid cannot be filled from the lists, though the check did not find it |
| `Letters are not shown while a dead end stands.` | The selected square is empty and an entry is amber |
| `Count only words of 30 or more`, below the line | Off at first. Ticked, the check, the search of the corners, the numbers on the grid, the Search tool's list, its `Where does a word fit?`, the Theme panel's `List where they fit`, the block [Where you are](#where-you-are) and the theme assistant (what is sent with each message, and its looks at the grid) count only the words of the Autofill tool's `Min Score` or more, and the line names it: `No dead end found, with words of 50 or more.`, `This grid can't be filled with words of 50 or more: …`. What is said of the corners follows as above. A word already in the grid counts whatever its score. The box and the figure are kept across a reload |
| `except in entries of up to` `—`, `3 letters`, `4 letters` | Beside the box, used while it is ticked: the entries of that length or shorter count every word, whatever the minimum. The line then adds `(any score in entries of up to 4 letters)`. Kept across a reload |
| A small number in the first square of an entry, as in `12▸` (Across, bottom right) or `▾7` (Down, bottom left) | The words still possible for that entry, once the letters around it and every crossing entry are taken into account. Only entries with an empty square and fewer than 100 words left show one; `1` is in the accent colour. A word already in the grid is not counted. The number is not a promise: an entry with words left can still have none that leads to a full grid, and the Search tool's list for that entry then says so |
| `Not checked.` | The check failed or took more than five seconds. The first check with a large list is slower, because the list is prepared and saved for the next ones |
| An empty line | A check is on its way |

An edit removes the amber, the lines and the numbers at once; they come back with the next answer. An edit that is not a
letter removes the red square at once too. While an
entry is amber no number is shown. A finished entry is never
shaded amber, even when it is not in the lists (a name, a word of your own); a half-typed one can be. `Verify words` and
an autofill result have reds of their own, which can share a square with the amber: they are what that check or that run
found, and the amber is the grid as it is now.

## Search tool

The panel has four parts, from the top: the marked area, the words for the selected entry,
[`Where does a word fit?`](#where-a-word-fits), and `Pattern Search`.
The words and the pattern search use the same ticked word lists, read [`My verdicts`](#my-verdicts) too, and offer no
rejected word. The list holds the words that fit the selected entry, words of any score, or of the minimum while the box
below the line under the grid is ticked. How to use it:
[Pick a word for an entry](../how-to/pick-a-word-for-an-entry.md).

### Marked area

A rectangle on the grid. With one, the words for an entry in it open with a block of the words that have a fill of the
area. It needs no key and no assistant. The rectangle is the same one the [Autofill tool](#fill-an-area) and the
[assistant](#assistant) use.

| Control or line | What it does |
|---|---|
| `Choose an area` | Lets you drag a rectangle on the grid. Meanwhile the panel reads `Drag a rectangle on the grid.` and `Cancel` gives that up |
| `Area: rows 1 to 5, columns 1 to 5.` | The rectangle in force, counted from 1, its edges included |
| `Choose another`, `Clear the area` | Draw another rectangle; remove this one. `Clear the area` changes no letter |
| `Empty the area` | [Empties](#emptying) the rectangle of every letter that is not part of a theme word; the rectangle stays. Shown while there is a rectangle and none is being drawn |

The rectangle stays when you write a word, and when you leave the tool and come back. It is removed by
`Clear the area`, by a new or an opened grid, by `Accept` of an area fill and by the assistant's `Apply` of a fill.

The block opens `Words for the selected entry` when the selected entry has an empty square inside the rectangle. It is
headed `With a fill of the marked area behind them`.

| What the block shows | When |
|---|---|
| `Searching the area…` | The app is looking. It asks again after a change of the entry, the grid, the empty squares of the rectangle, the ticked lists, the box below the line under the grid or its figure, the cut-off beside it, or [`My verdicts`](#my-verdicts) |
| Words, each with its score | Each has a fill of every entry through the area, with no dead end found after it. Forty at most, best score first, then by the alphabet. A click writes the word, and nothing else, as one `Undo` step. Pointing at it, or reaching it with `Tab`, shows that fill in grey, and the line `One fill this word allows.` |
| `never` beside a word | [Rejects the word for good](../how-to/reject-a-word.md); the area is searched again, and the list under the block starts again. Not on a word of the theme set |
| `These are all of them.` | Every word the entry can take was tried. With a theme set: `These are all of them, theme words aside.` |
| `There may be others.` | The search stopped first: after ten seconds, or at forty fills. It does not say that there are more |
| `No word of this entry has a fill of the marked area behind it.` | Every word was tried and none has a fill. With a theme set: `No word of this entry, theme words aside, has a fill of the marked area behind it.` |
| `No word found in ten seconds. There may be some.` | The time ran out before a word was found |
| `The area could not be searched.` | The request failed |
| No block | No rectangle, no empty square of the entry inside it, or nothing to search because the grid is a dead end already |
| Grey letters in the entry | With `These are all of them.`: the empty squares where all these words have the same letter. A preview, such as the fill of a word you point at or an area fill not yet accepted, is drawn instead |

The block counts the ticked lists, the minimum score and the cut-off as the list does, but does not add the theme set's
words. The list under the block leaves out the block's words. Its line, its counts and `Check more` do not change, so
the line can count more words kept than the list shows.
While autofill runs there is no block; it is back when the run ends.

### Words and patterns

| What it shows | When |
|---|---|
| `Words for 23 Across` and the words kept, each with its score and `leaves N` (the fewest words any crossing entry would still have; nothing when every crossing entry is finished) | An entry with an empty square is selected. Only words that were tried and kept are listed, each go adding at most 40. Clicking a word writes it into the entry |
| `THEME` beside a word, first in the list | A word of the theme set that fits the entry, when the app finds no dead end with it written in and every crossing entry keeps a word. `leaves N` is counted with the word written in; no score when neither a ticked list nor `My verdicts` holds the word. A click writes it without marking it |
| `never` beside a word | [Rejects the word for good](../how-to/reject-a-word.md), and the list starts again from the first word. Not on a word marked `THEME`. Does nothing while autofill runs. `ARONI was not rejected: …` when it could not be saved; `No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.` when no answer came |
| `The theme set was left out: …` | The theme set could not be read, for the reason given; the words are ranked as with no set |
| `Not every theme word was tried in time: those not tried are not put first.` | The trials of the set's words ran out of time |
| `Trying the words…` | The words are being tried one by one. Before the first answer none is shown; after `Check more`, those already listed stay |
| `81 tried: 1 kept, 80 would block. 3,098 not tried yet.`, or `74 tried, all would block. 2,139 not tried yet.` when none is kept (the figures are examples) | The app stopped before trying every word: after about four seconds, or with 40 words kept |
| `3 words left out: they would block the grid.`, or `1 word left out: it would block the grid.` | Every word that fits was tried, and those after which no fill could follow are left out. No line when none is |
| `Every word that fits would block the grid.` | Every word was tried and none is left |
| `No word fits this entry.` | There is no word to try |
| `Check more` | Words are not tried yet: it tries the next ones and adds those kept. After a failed request, it asks again |
| `Words under 50 are not shown.` | The box below the line under the grid is ticked at 50, and the entry is longer than the cut-off beside it. `Theme words are shown whatever their score.` is added when a theme word under 50 is listed |
| `Free 23 Across first.`, or `This grid can't be filled as it stands: the words run out at 23 Across.` when that is the selected entry | The grid can no longer be filled as it stands; with the box ticked the sentence names the score, as the line under the grid does |
| `This entry is full. Clear it to see words.` | Every square of the entry has a letter |
| `The lists hold no words this short.` | The selected entry has fewer than three squares |
| `The words could not be checked.` | The request failed. After the first one no word is shown; after a later one, those listed stay |

The list starts again from the first word when you select another entry or change the grid, the ticked word lists,
the box below the line under the grid or its figure, the cut-off beside it, or the theme set (a change of the set's title alone does not count).

While autofill runs, the list stays as it was, its words cannot be clicked and `Check more` is not shown.

The last part, `Pattern Search`, searches by a pattern you type:

| Control | Default | Notes |
|---|---|---|
| Pattern field | empty | Placeholder `Enter pattern (e.g., ?I?A)`; at least 3 characters; `?` is an unknown letter; lowercase is accepted |
| `Search in wordlists (the same ticks as in Autofill):` | `Comprehensive Dictionary` ticked | One set of ticks for the whole app, remembered across a reload. At least one must be ticked or `Search` is disabled |
| `Algorithm` | `Regex (Classic)` | Or `Trie (Fast)` |
| `Sort by` | `Score` | Or `Alphabetical`, `Length`; applied when you click `Search` |
| `Min Score` | 0 | Filters the results; applied when you click `Search` |
| Results | | `Results (N)`; each shows word, score, source (the file name of the first ticked list that holds the word; the score can come [from another](../how-to/use-your-own-word-lists.md#4-which-lists-score-a-word-gets); `my_verdicts` for a word that has a line in `My verdicts`) and length. A search returns at most 50 words. Clicking a result writes it into the grid from the selected square in the selected direction |

### Where a word fits

The part headed `Where does a word fit?` takes one word of your choice, in the theme set or not, and lists the places
of the grid where it could go. It counts the words of the ticked lists and [`My verdicts`](#my-verdicts), of any score,
or of the minimum, with its cut-off, while the box below the line under the grid is ticked, also while VIEW >
`Fill check` is off. How to use it:
[Find the places for a word](../how-to/pick-a-word-for-an-entry.md#find-the-places-for-a-word).

| Control or line | What it does, or when it shows |
|---|---|
| `A word to place` | The box for the word. The word is read as a theme entry is: capitals and letters only |
| `Find places` | Lists the places; `Enter` in the box does the same. Greyed out while the box is empty and while the app looks |
| `Looking for places…` | The app is looking. One answer comes when all is done |
| `SUNRISE (7 letters) · 6 places` | The word in its grid form, its length and the number of places; `no place` when there is none |
| A place | An entry of the grid as it stands that can take the word. It reads `Not checked.`, the `Dead end: …` sentence, `The bottom right corner can't be filled with the word here.`, one of the two `Would finish …` sentences, or `No dead end found.`; after the last can stand `Each corner has a fill of its own.`, `The top left corner was not settled.` or `Corners not searched.`, then `Tightest crossing: N words.` The words left for each crossing entry are below it. Five places, then `Show all N` |
| `Place` | Writes the word, one `Undo` step, and says `Placed SUNRISE at 23 Across`. A word whose grid form an entry of the theme set has, not set aside, is marked and locked too, says `Applied "SUNRISE" to grid!` as well, and can light the [partner slot](#partner-slot); any other word is neither marked nor locked. Greyed out while autofill runs |
| The line above the places | Says which of the two `Place` does: `Place writes it and marks it as a theme word; one Undo takes it back.` or `Place writes it; one Undo takes it back.` |
| `Counted with words of 50 or more.` | The box below the line under the grid is ticked |
| `The grid can't be filled as it stands: …` | The grid is a dead end before the word goes in |
| `Not every place was checked.` | The trials of the places ran out of time |
| `The bottom right corner can't be filled as the grid stands. Nearly every place below is ruled out for that reason.` | A corner has no fill before the word goes in; with the box ticked the sentence names the score |
| `The corners are searched once the black squares are in.` | No corner was searched |
| `SUNRISE is on the grid, at 23 Across.` | An entry reads the word already |
| `No open entry of the grid takes it as the grid stands.` | No entry of the word's length agrees with it |
| `The grid is full. Empty the fill to open places for it.` | In place of the line above when the grid has no empty square |
| `The word needs three letters or more`, `The word is longer than the grid is wide`, `The word can only have the letters A to Z` | The app cannot use the word |
| `A newer search for a word replaced this one` | Another search for a word, from another window, ended this one |

Places with no dead end and no corner that can't be filled come first, the highest tightest crossing first; then those
not checked; then those with such a corner; dead ends last.

The line about `Place`, and the lines from `Counted with words of 50 or more.` to
`The corners are searched once the black squares are in.`, stand above the places only when the word has a place. With
no place, or with the word on the grid already, only the sentence for that case shows.

A change of the grid, the word, the ticked lists, the box below the line under the grid or its figure, or the cut-off
beside it drops the list. When all of these are back as they were, after `Undo` or with the same word typed again, the
last list asked for shows again without asking. A change of [`My verdicts`](#my-verdicts) drops it for good. A change
of the theme set keeps it, and so does opening the Theme or the Assistant panel. Another tool empties the box and drops
the list.

## Autofill tool

| Option | Default | Choices |
|---|---|---|
| `Algorithm` | `Repair (Recommended)` | `Repair (Recommended)`, `Hybrid (Beam + Repair)`, `Beam Search`, `Classic CSP` |
| `Timeout` | 5 min | 1 min, 2 min, 5 min, 10 min, 30 min |
| `Min Score` | 30 | Slider from 0 to 100 in steps of 10; kept across a reload, and the figure of the box below the line under the grid |
| `Adaptive mode` | off | Adds a `Max adaptations` slider (1 to 5, default 3) |
| `Partial fill` | off | |
| `Cleanup invalid words` | off | |
| Word Lists | `Comprehensive Dictionary` ticked on a first visit; after that the ticks are remembered across a reload. The same ticks as in Search and Lists | **Built-in** lists, and **Custom** lists, each of which can be made the `Priority theme list` when ticked |

Buttons: `Start Autofill` (disabled with no list ticked or nothing to fill; shown only while no result is open, so
click `Reset` after a result), `Pause` (during a run; greyed out for an adaptive-mode run and while a cancel is
pending; reads `Pausing…` until the run pauses), `Cancel` (during a run; greyed out while a pause is pending),
`Resume` and `Discard` (while paused; `Resume` is greyed out with no list ticked or once the grid was changed since the pause),
`Keep fill`, `Keep partial fill (N/M slots)` (only when the run put a letter in an empty square), `Reset` (after a run). The heading shows the number of empty slots (slots with some letters but not all still count as
empty) and of theme words. The outcome messages, and the reasons a run gives for leaving squares empty, are tabulated in [Autofill a grid](../how-to/autofill-a-grid.md#3-read-the-result).

### Fill an area

At the top of the Autofill tool (the assistant has [an area and a button of its own](#assistant)); hidden from the start of a whole-grid autofill until its result is closed. It uses the
tool's `Algorithm`, `Min Score` and Word Lists. How to use it: [Fill an area](../how-to/fill-an-area.md).

| Control | What it does |
|---|---|
| `Choose an area`, `Choose another` | Lets you drag a rectangle on the grid; `Cancel` gives that up. It is the same rectangle as the [Search tool's](#marked-area). It is outlined while this block, the Search tool or the assistant shows, until a fill is accepted, it is cleared or the grid is replaced |
| `Fill this area` | Looks for up to three fills of the empty squares inside the rectangle. Disabled when there is none, or with no list ticked |
| `Empty the area` | [Empties](#emptying) the rectangle of every letter that is not part of a theme word; the rectangle stays. Shown while there is a rectangle and none is being drawn |
| `Previous`, `Next` | Step through the fills found so far; the one you are on shows in grey in the grid |
| `Accept` | Writes that fill into the grid, as one `Undo` step, and ends the search |
| `Discard` | Drops every fill and ends the search |
| `Cancel` (while it looks) | Ends the search and keeps the fills found |

| Message | Meaning |
|---|---|
| `Fill 1 of 2, shown in grey. Still looking for more.` | Two fills are in, and the search goes on |
| `No fill found for this area.` | No word tried led to a full grid in the time allowed |
| `The grid is a dead end as it stands, so there is nothing to start a fill from.` | The fill check would shade an entry amber: free it first |
| `Lost contact with the fill.` | The app lost its connection; the fills already found stay |

## Clues tool

How to use it: [Write clues](../how-to/write-clues.md).

| Control | What it does |
|---|---|
| Heading line | `Clues`, then `N across · N down` (the number of entries), with ` · N stale` and ` · N orphaned` added when those counts are not zero |
| Check line | Under the heading line, what is still to do, joined by `·`: `N entries have no clue` and `N clues contain their answer`, each a button that selects the next such entry after the selected one, in the panel's order and round to the top, and `N clues wait for letters` (entries with an empty square). A part that counts nothing is left out; with none left it reads `Every entry has a clue, and none contains its answer.`, and after a check that failed `Clues not checked.` The heading and this line stay in view while the rows scroll. No line while autofill runs, before the first answer, or with no entry in the grid |
| `Contains its answer: …` | Under a clue that contains its answer, another form of it or a part of it: the words of the clue that do ([what counts](../how-to/write-clues.md#check-what-is-still-missing)). The clue is kept as typed, and nothing is refused |
| `Across · N`, `Down · N` | One row per entry of two or more squares, in reading order of its first square. An empty group says `No across words yet.` or `No down words yet.` |
| Number button | Selects the entry in the grid and focuses the row's field. Still works while autofill runs |
| Field (`Write a clue…`) | Commits on leaving the field, on `Enter` (which moves to the next row), when you switch tool and when you reload or leave the page; `Escape` restores the committed text. Empty removes the clue; over 200 characters shows `At most 200 characters.` and commits nothing |
| `Written for …` and `Keep` | Shown on a stale clue: the letters it was written for (`·` is an empty square) and a button that records the entry's current letters |
| `Orphaned · N`, `Delete` | Clues whose entry no longer exists, with the line `These entries no longer exist. Copy a clue into an entry, or delete it.`; `Delete` removes one |

The fields, `Keep` and `Delete` are disabled while autofill runs.

## Theme tool

How to use it: [Add theme words](../how-to/add-theme-words.md). The statuses an entry can read are tabulated there.

| Control | What it does |
|---|---|
| `Title` | A field for the puzzle's title. Written as typed; emptied, it is removed |
| `Add` box and `Add` | The box takes entries, one per line, typed or pasted (hint `one entry per line, typed or pasted`). `Add` appends each line that has something on it as an entry, as typed, and empties the box. Disabled while the box has no text, or only blanks and empty lines |
| `From file` | Adds the entries of a text file or word list, one per line without its comments and scores ([Theme word file](file-formats.md#theme-word-file)), or the theme entries of a crossword exported as `JSON (for reimport)`, with their marks. Says `Added N entries`, `No entries in the file`, `No theme entries in the file`, or why the file was refused |
| Summary line | `N in the set · 2×5, 1×8 · M theme letters · K without a partner`: the entries in the set, how many of each length, the letters of the entries that can go on the grid, how many have no partner. `Checking…` until the entries have been checked |
| `What the guides say for 15 wide` | Opens the figures published guides give for a theme's size in a grid of this width. No verdict. `No guide gives a theme size for 11 wide.` when there are none |
| An entry's row | The text as typed, the grid form, the length and the status, then `Must go in`, `Revealer`, `Centre`, `Set aside` and `Remove`. It also reads `on the grid` when a whole entry of the grid, across or down, reads the grid form, marked as a theme word or not; rows under `Set aside (N)` read it too. It follows a change after about half a second |
| `Must go in` | Puts a mark on the entry and, pressed again, takes it off. Any number of entries can have it. While a theme word has it, only the marked ones have to be placed, and the others are a pool that never holds you up. With no theme word marked, every entry that can go on the grid has to. The mark counts only on a theme word: on an entry that is repeated, too short or too long for the grid it does not, and the row's status says why the entry cannot go in. The [next-step line](#the-next-step-line) and [Where you are](#where-you-are) go by it. The statuses, the summary line, `Find placements` and `List where they fit` take no notice of it |
| `Revealer`, `Centre` | Put a mark on the entry and, pressed again, take it off. Any number of revealers, at most one centre: marking another moves it. `Find placements` offers the `Centre` entry the middle first; a change of the centre mark drops the suggestions shown |
| `Set aside`, `Bring back` | `Set aside` lists the entry under `Set aside (N)`, off the set and without its marks. `Bring back` returns it to its place, without marks |
| `Remove` | Deletes the entry at once, with no question. `Undo` does not bring it back |
| `Remove all` | Asks `Remove all N entries, M of them set aside?`, then deletes them all and keeps the title. Shown while the set has an entry |
| `Put them back` | Beside `Removed N entries`, after `Remove all`: brings the entries back with their marks. Offered until an entry is added or another grid opens |
| `Find placements` | Asks for suggestions for the entries that read `pairs`, `no partner`, `centre, fits` or `centre, does not fit`. Disabled when there are none and until the entries have been checked. The suggestions are also found when the panel opens on a grid that has entries, if at least one of them is one that `Find placements` takes |
| `Placement Suggestions` > `✓ Apply This Placement` | Places and locks one suggestion. Each suggestion shows `Row r, Col c (direction)` (from 1), a score out of 100 and a reason. A reason that starts with `Centre entry` is a centre place for the entry marked `Centre`; `Mirrors WORD`, on the first suggestion of an entry, says that it faces the first suggestion of `WORD`, an entry of the same length. Pointing at it, or reaching its button with the Tab key, shows the word and the black squares it would add on the grid, without writing them. Nothing is shown while autofill runs, nor for a moment after a change to the grid, until the suggestions have been found again |
| `Apply All Best Placements` | Places every word's best non-conflicting suggestion and lists the words it skipped. Placing can add black squares |
| `Theme words not on the grid` > `List where they fit` | Lists each entry of the set that no whole entry of the grid reads, except those set aside, with every open entry of its length whose letters agree with it (`47 Down`), no black square added. `Looking for places…` while it works. Disabled while the set is empty. Any change of the grid, of the set's entries, of the ticked word lists or of the minimum score the checks count with clears the list (a change of the title does not) |
| `On the grid: N of M · S squares` | How many entries of the set a whole entry of the grid reads, out of those that can go on it, and the squares they cover |
| `Counted with words of 50 or more.` | Shown while the box beside the line under the grid is ticked: the places were judged and counted at that minimum, and with the cut-off `(any score in entries of up to 3 letters)` |
| A place | `No dead end found. Tightest crossing: N words.`, `Would finish 31 Down as letters that are in none of the lists.`, `Would finish 31 Down as a word under the minimum score.` (with the box beside the line under the grid ticked) or `Dead end: the grid can't be filled with the word here.` (listed last), and below it the words each crossing entry would still have (`46 Across 283 · 53 Across 162`), with the words the line under the grid counts: at any score, or with the box beside it ticked at the minimum, the figure at any score beside it where it differs (`46 Across 12 (283 at any score)`). Pointing at it, or reaching its `Place` with the Tab key, shows the word on the grid; `Place` writes it and marks it as a theme word, one `Undo` step. Five places a word, then `Show all N`. The corners are not searched here: [`Where does a word fit?`](#where-a-word-fits) does that for one word |
| `No open entry of the grid takes it as the grid stands.` | No place for that entry |
| `The grid is full. Empty the fill to open places for it.` | In place of the line above when the grid has no empty square |
| `The grid can't be filled as it stands: the words run out at 23 Across. …` | The grid is a dead end before any word is written: nearly every place is flagged for that reason |
| `Not every place was checked.` | The trials ran out of time; a place not tried reads `Not checked.` and has no figures |
| `Every theme word is on the grid.`, `The set has no word that can go on the grid.` | Nothing to list |
| `×` | Closes the panel |

The title, the entries and their marks are saved with the grid. While autofill runs, every control above is disabled
except `Find placements` and `×`. While `Apply All Best Placements` runs, it is disabled itself, and so are the title, the
`Add` box and button, `From file`, `Remove all` and the buttons of every row.

## Assistant

`Assistant` in the left rail opens a panel headed `Assistant` over the tool on the right: a line that names the next step
of the construction, and an optional chat. The chat needs a key and a package of its own; without them the panel says what
is missing, under the line.
[Use the theme assistant](../how-to/use-the-theme-assistant.md) has the steps, what is sent and what it costs. Each message
sends the grid's state in words, the squares you have marked as theme words, the entry you have selected and the area you
have chosen.

Any other tool in the rail closes the panel, and `×` shows what was there before. The conversation, the typed message and
an answer being written are kept. Opened while the Theme panel is shown, it covers that panel without closing it: text
typed there stays and a running `Apply All Best Placements` goes on.

Each grid has its own conversation, kept in the browser for this tab until the tab is closed. It is back after a reload
that reopens the grid, and when the grid is opened again in the tab. A grid saved under a new name, as a `(copy)`, or
as a new grid so that [a full one stays full](../how-to/save-open-and-recover.md#a-full-saved-grid-stays-full), takes
it along. An answer being written when a grid is opened is lost with its message, and its cost is not added; at a
reload Firefox keeps it as cut off, and Chrome loses it. The typed message is not kept over a reload.
[Keep a conversation](../how-to/use-the-theme-assistant.md#keep-a-conversation) has the rest.

### The next-step line

The line at the top of the panel. It is worked out on your computer: it needs no key and sends nothing to Anthropic. It
shows the first of these that applies.

| Line, by example | When |
|---|---|
| `Next: a theme. Add its entries under Theme, or start on the black squares.` | The set has no theme word, and the grid holds no letter and no black square |
| `Next: a partner for SECONDWIND, 10 letters.` | The pattern is not in, and a long theme word reads `no partner` and is not the middle one |
| `Next: place the theme. 1 of 3 on the grid.` | The pattern is not in, and a long theme word is off the grid. Only the long ones are counted |
| `Next: black squares. 12 in, 38 is the usual maximum.` | The pattern is not in. A size with no usual maximum reads `Next: black squares. 12 in.` |
| `Next: mend the pattern. 2 entries under three letters.` or `Next: mend the pattern. The grid is not in one piece.` | The pattern has entries of one or two letters, or else is cut in pieces |
| `Next: a way out of the dead end at 17 Across.` | The fill check finds a dead end |
| `Next: 2 theme words still to place: HAIL, FOG.` | A theme word is off the grid. Three are named at most, then `and 2 more` |
| `Next: fill. The tightest entry is 35 Down, 44 words left.` | An entry is open |
| `Next: review the full grid.` | None of the above. ` 1 word is in none of your lists.` follows when there is one; theme words are not counted |

A theme word is an entry of the set that is not set aside, repeated, shorter than 3 or longer than the grid. When a theme
word has `Must go in` pressed, the lines about a partner, placing the theme and words still to place count the marked
theme words only; with none marked they count every theme word. Of the words counted, a long one has 8 letters or more;
when there is none, every one counted is long. The middle one needs no partner: it is the only long word counted of odd
length that reads `no partner`, on a grid of odd width, when there is another long word counted and no theme word is marked
`Centre`. A theme word is on the grid when a whole entry reads it, marked
or not. The pattern is in when no open entry runs from edge to edge, or when the black squares are at the usual maximum of
the size or above it. The words are those of the ticked lists. The dead end and the figure of words left go by the box
below the line under the grid, its minimum score and its short entries.

The line is read when the panel opens, and again half a second after the last change of the letters, the black squares,
the set, the ticked lists, the minimum score or the short entries. Until the new line is in, the old one stays and `Ask`
is off. While autofill runs the line is not read. When the state cannot be read there is no line. The block under the
grid, [Where you are](#where-you-are), asks for itself, whether this panel is open or not.

### The chat

| Control | What it does |
|---|---|
| `×` | Closes the panel |
| `Ask` | Beside the next-step line: sends a ready-made question holding the line, with the assistant's note for that step unless the conversation holds it, and with what is typed in the box. In the conversation the line stands where a button's name does. Off while an answer is being written, while autofill runs and while the line is being read again. Not shown when the assistant cannot run, nor on the line about a theme |
| `Model` | Above the message box: which Claude answers. `Opus 5.5` (the default), `Opus 5.6`, `Sonnet 5.6` or `Fable 5.2`. Counts from the next message, for all grids, and is kept across a reload |
| `Effort` | Beside it: how hard Claude thinks, `low`, `medium` or `high` (the default). Counts and is kept in the same way |
| `Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost about $… on top of its answer, once.` | Under the two lists, when either differs from what the last remembered answer ran on: an estimate of what reading the conversation anew costs. Not shown while an answer is being written |
| Message box, `Send` | Sends what you typed. `Enter` sends, `Shift+Enter` starts a new line |
| `Expand` | Proposes entries that belong with the word or category you typed |
| `Repair`, `Check`, `Prune` | Ask about the set: entries with no partner, entries that break the rule, which to keep |
| `Place theme` | Asks where the entries of your set go in the grid, and why. The places the assistant tries show as cards under the answer |
| `Black squares` | Has the assistant read the state of the grid and propose the next few black squares, or say what to change when nothing fits. Needs a letter or a black square in the grid |
| `Choose an area`, `Choose another`, `Clear` | Above the buttons: lets you drag a rectangle on the grid (`Cancel` gives that up); forgets it. It is the same area as the Search tool's and the Autofill tool's |
| `Fill this area` | Has the assistant search your ticked lists for whole fills of the chosen area and say which it would take, or what stands in the way and, when no fill exists, what would free the area. Not the button of the same name in the Autofill tool, which runs a fill and gives no advice |
| `Fill 1`, `Fill 2`, `Fill 3`, `Apply` | Under an answer that searched an area: a card for each fill of the last search that found any, with every word it finishes and its score. Pointing at a card shows its letters in grey on the grid; `Apply` writes them in one step that one `Undo` takes back. Off once the grid, the ticked lists or the minimum score have changed; a line says so |
| `never` beside a word of a card | [Rejects the word for good](../how-to/reject-a-word.md) and asks Claude nothing. The word reads `rejected` on every card, `Apply` is off on each card that holds it, and a line reads `ARONI is rejected. Ask again for fills without it.` The marks follow [`My verdicts`](#my-verdicts), read when the panel opens and after each change: a word rejected in another tool is marked too, and one removed there or scored above 0 loses its mark. Does nothing while autofill runs. With no answer in 10 seconds a line reads `No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.`, and the word is marked only if `My verdicts` turns out to hold it |
| Cards of the ways out, such as `Take back STORAGE` or `It fills at 45`, with `Take back` or `Add` | Under an answer whose search proved that the area has no fill: a card for each change that frees it, from the last search that found any. Pointing at a card, or reaching it with `Tab`, shows in grey a fill found with that change, and the squares it would empty or black. `Take back` empties the word's squares, `Add` blacks the square and its mirror square; each is one step that one `Undo` takes back, and writes no letter. A lower minimum and a theme word, marked `theme word`, have no button. Off once the grid, the ticked lists, `My verdicts` or the minimum score have changed, a line saying so, and while autofill or `Apply All Best Placements` runs; `Take back` and `Add` also when one of the squares they change has a theme lock, the mirror square of `Add` included |
| `Thinking, not checked:`, `What it considered` | Claude's own summary of its thinking, which nothing has checked. While an answer is being written it shows in grey as it arrives, and folds away when a small line of a look-up or the answer's text follows it. Once the answer has ended, `Stop` and a failure included, `What it considered` above the answer's small lines opens to all of it. An answer without thinking has no such line. Scrolled up to an earlier answer, you are not pulled down by the thinking alone, nor by `Stop` or a failure |
| `Add to set` | Beside an entry the assistant checked: adds it to your set. In a conversation that came back, shown only while the set still has every entry it had when that message was sent |
| `fits 4 places in the grid`, `fits no place in the grid` | Beside a proposed entry, after its status: the places the grid had for it when you sent the message, those with a dead end left out. Said only when the black squares were in (no open entry from edge to edge, or the usual maximum of black squares reached), the grid had no dead end and every one of its places could be judged; not for an entry already in the grid, repeated, too short or too long. Gone once the grid, the ticked lists, `My verdicts`, the minimum score or the short-entry cut-off change |
| Cards of the places tried, such as `HAIL · 23 Down` | Under an answer that has ended and that tried places for theme words, from its last try that was not refused: the word, the entry and its number with the words in; the black squares it adds (`Adds 2 black squares: …`); the words left for each crossing entry, at your minimum and at any score; `Would finish …` for an entry the word completes with no word counted; or `Not judged yet: …` while a word tried crosses an entry that is still open and runs from edge to edge. Above the cards, unless one is not judged: `No dead end found. …`, `Dead end: …` or `The grid is a dead end with or without this: …`. Pointing at a card, or reaching it with `Tab`, draws its word and black squares in grey |
| `Place`, `Place all` | Under those cards: writes every word tried with its black squares and their mirror squares, locks the letters, adds the words to your set, in one step that one `Undo` takes back (the words stay in the set). Pointing at it draws all the cards. Off while autofill or `Apply All Best Placements` runs, and when a square to black has a theme lock. Not shown once the grid, the ticked lists, `My verdicts`, the minimum score or the short-entry cut-off have changed: cards that are in the grid then read `in your grid`, and otherwise a line says to ask again |
| `Looked for places: …`, `Tried HAIL at 23 Down` | Small lines above an answer. The first opens to each theme word with its number of places, dead ends and places not judged, the second to each place tried; both end with the words that were counted |
| `Tried a swap of START and COMET` | A small line above an answer that tried two theme words in each other's place, on a copy of your grid. It ends `: the app refuses it` when the swap cannot be made, and reads `Tried a swap: the app refuses it` when one of the two places holds no entry of three letters or more. It opens to the rows of the grid with the two words exchanged (as the grid stands, when refused) and its counts of words, black squares and three-letter words. There is no card and no button: the swap is made in the [Grid tool](#grid-tool), under `Repair moves` |
| `Add these squares` | Under an answer that tried black squares: adds them with their mirror squares, whatever the `Symmetry` switch says. One `Undo` removes them all. A pair with a letter or a theme lock in the way is left out, and a message says so. Pointing at the squares or the button, or reaching the button with `Tab`, draws them on the grid; nothing is written until you press it |
| `Make these changes` | Under an answer that tried opening black squares, with or without new ones: the squares `To open` become empty and those `To black` are added, mirror squares included, in one step that one `Undo` takes back. Beside it: how many squares it opens and blacks. All of it goes in or none: with a letter or a theme lock on a square to black, or on its mirror square, or a marked theme word ending at a square to open, a line says so in place of the button. Pointing at the squares or the button, or reaching the button with `Tab`, draws the move: the squares to black in grey, those to open as empty squares |
| `With these changes:` | The line beside either button: what the fill check found in the grid the assistant tried. `No dead end found.`, or `a dead end` and the entry for which no word of your lists is left once every crossing is counted, the entry the line under the grid names after the click; with the box below the line under the grid ticked, `no word of 50 or more`. Under it, only when true: how many entries are under three letters (`2 entries under three letters.`) and `the grid is not in one piece.`, for the whole of the tried grid. Shown only while the click would give that very grid with the word lists, the box, the figure and the cut-off of when the assistant looked; otherwise a line says that what the check found is not shown |
| `Sent with it:` | The line under each of your messages: in short, the state of the grid that went with it (theme words on the grid, black squares and words against the usual maximums, whether a dead end was found and, with the box below the line under the grid ticked, the minimum score it was looked for at, the entry selected), or the sentence saying why it could not be read |
| `This conversation so far: about $…` | Above the conversation, from the first answer: what the answers have cost, as the app adds them up (`under $0.01` for less than half a cent). Each grid's conversation has its own sum. `New conversation` clears it |
| `Opus 5.5 · high · about $0.21` | Under each answer that has ended: the model and the effort it ran on, and its own cost. Not under an answer that failed before Anthropic had finished any step of it |
| `Stop`, `New conversation` | End the answer being written; clear the chat and start again, forgetting the conversation kept for this grid |
| `Save as text` | Beside `New conversation`, once the conversation has a message; off while an answer is being written. Alone under the reason when the chat cannot be shown because the backend cannot be reached or something is missing. Downloads `assistant-conversation.txt`: the cost, the messages (a command's name in brackets), the answers, one line for each look-up, and why an answer was not finished. What the panel shows in bold stands between asterisks (`**Answer:**`). The thinking, the `Sent with it:` lines and the cards are not in it. It cannot be loaded back |
| `This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.` | The conversation did not fit in the tab's storage even with those of other grids dropped, or the browser refuses storage. It goes on on screen; a reload or opening a grid loses it |
| Cards of a conversation that came back | After a reload, or once its grid is opened again. Fills and ways out cannot be applied and draw nothing; places tried have no verdict, no `Place` and no drawing. Their line reads `From before the page was reloaded or another grid was opened. Ask again to use one.`, except that a line on a rejected word or on a fill already in the grid comes first. `Add these squares` and `Make these changes` stay, without what the check found. `fits … places in the grid` is not shown |
| `Retry` | Shows in place of the chat when the app's backend cannot be reached: looks for it again |

While autofill or `Apply All Best Placements` runs, the buttons of an answer that write are off: `Add to set`,
`Add these squares`, `Make these changes`, `Apply`, `Take back`, `Add`, `Place` and `Place all`.

A button above the message box that is off for want of something says why when the pointer rests on it. An answer that hears nothing from Anthropic for two minutes ends
with a message, and what you typed comes back to the box. If Anthropic has not taken the request yet, the app first sends it
twice more, so the message can take about six minutes.

## Review tool

The finished entries of the grid, worst first, the words it uses more than once and the squares where two obscure
entries cross. The words are scored by [`My verdicts`](#my-verdicts) and the lists ticked in the Autofill tool's Word
Lists (`Verify words` also reads the theme list, and not `My verdicts`), and words of any score are listed
([which list's score a word gets](../how-to/use-your-own-word-lists.md#4-which-lists-score-a-word-gets)). See
[Check and clean a grid](../how-to/check-and-clean-a-grid.md#4-review-the-finished-entries).

| Control | What it does |
|---|---|
| The first line | How many entries are still open, or `Every entry is finished.`. After an edit, or a change of the ticked lists or the theme set: `The grid has changed since this review.`, and the lists below are greyed |
| A line that counts the obscure words | Under the first line, such as `15 obscure words, 9 squares where two cross.`: how many entries are obscure, then on how many squares two of them cross. With no such square it ends after the words, as in `15 obscure words.` With no obscure entry there is no such line. It is greyed when the lists are |
| `Review again` | Asks for the review of the grid as it is now. The panel also asks by itself when it opens and after a `never`; an edit never does |
| `Repeated` | Each word that is in more than one entry, with a button for each of its entries. Shown only when there is one |
| A line for each obscure crossing | Under `Repeated` and above `Worst first`, one for each square where two obscure entries cross, such as `ESNE (12 Across) and ANOA (5 Down) cross at row 3, column 5. A solver who knows neither cannot get that square.` Rows and columns count from 1. A click selects that square on the grid, in the Across direction, ready for typing. With no such square there is no line |
| `Worst first` | Each finished entry of three letters or more: its place, the word, and its score, or `in no list`. Those in no list come first, then by score, lowest first; an entry of your theme set comes last and is marked `theme`. An obscure entry is marked `obscure` after its score; on hover: `In none of your lists, or under 40 in a list's own scores` |
| An entry or a place | Selects that entry on the grid, ready for typing |
| `never` beside an entry | [Rejects its word for good](../how-to/reject-a-word.md) and asks for the review again. Not on a theme entry. Does nothing while autofill runs. `ARONI was not rejected: …` when it could not be saved; `No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.` when no answer came |
| `rejected` beside an entry | The word's score is 0 or less, so it is never offered. It stays in the grid, listed where its score puts it |

A finished entry is obscure when neither a ticked list nor `My verdicts` holds its word, or when the score it shows
comes from one of them and is under 40. An entry of your theme set is never obscure, and neither is a word that is scored only by its
letters. The 40 cannot be changed on the screen.

## Lists tool

| Control | What it does |
|---|---|
| `Upload Wordlist` (`Cancel Upload`) | Opens the upload form: `Wordlist Name:`, `Select File:`, `Upload` (shows a `Preview`), then `Confirm` or `Cancel`. A confirmed list is ticked, and a line says so |
| `Categories`, list names | Browse the shipped and custom lists |
| `Theme …` among the custom lists | A grid's [theme list](../how-to/use-your-own-word-lists.md#6-the-theme-list), written by the app from its theme set |
| Tick beside a list name | One set of ticks for the whole app, the same as in Search and Autofill. Ticking a list does not open it. The order of ticking decides [which list's score a word gets](../how-to/use-your-own-word-lists.md#4-which-lists-score-a-word-gets) |
| `scores of its own`, `scored by its letters` | On the line under a list's name, after its difficulty badge when it has one: at least one of its words has a score in the file (`scores of its own`), or none has (`scored by its letters`). Neither when the app could not count the list |
| `Show Stats`, `Add Words`, delete | For a custom list: statistics; `Add Words` opens a box (`Enter words (one per line)`) that you submit with `Add Words to List`; delete asks with a browser dialog (`Delete wordlist "custom/<name>"? This cannot be undone.`). Shipped lists are read-only |

### My verdicts

Your own decisions on single words, at the top of the Lists tool. They are not a list to tick: the app reads them before
every ticked list, so their scores win, and a score of 0 means never. How to use them:
[Reject a word for good](../how-to/reject-a-word.md).

| Control | What it does |
|---|---|
| A line, such as `ARONI;0`, with `remove` | A word and your score for it. `remove` deletes the line. `No verdicts yet.` when there is none. A `never` on an Assistant card adds its line too while the Lists tool is open under that panel |
| `Word and score` field (hint `WORD;N`), `Add verdict` | `PRETTY;95` adds that line, or replaces the word's line; `Enter` does the same. The field empties once it is saved. Anything but a word, `;` and a whole number from 0 to 100 shows `Write a line as WORD;N, with N from 0 to 100.` |
| A message under the field | What went wrong when the lines could not be read or changed, for example a word of fewer than 3 or more than 21 letters. When a change got no answer within 10 seconds: `No answer after 10 seconds. The change may still have been saved; the list is read again.` |

## Import tool

| Control | What it does |
|---|---|
| `Upload File` | Choose a `.json` file |
| `Paste JSON` | `Paste JSON Data` field and `Validate JSON` |
| `Preview` | Statistics for the grid about to be imported |
| `Import Grid`, `Clear` | Import it, or discard the preview. The replace confirm comes first if the grid has letters, black squares, clues or a theme set (entries, or a title). A file with a `clues` entry has its clues checked first; a clue that breaks the rules stops the import with a message |

## Export tool

| Control | What it does |
|---|---|
| `Export Format` | `JSON (for reimport)` (carries your clues, your theme words and the theme locks on squares with a letter), `Puzzle (printable)` (empty grid and clues), `Solution (printable)` (letters, no clues), `Text (simple)` (no clues) |
| `Preview` | Shows the text or JSON in the panel (not available for HTML) |
| `Export` | Downloads `crossword.json`, `crossword-puzzle.html`, `crossword-solution.html` or `crossword.txt`. After a puzzle page, a yellow box names the entries with no clue, a clue written for other letters or a clue that contains its answer, and the clues whose entry is gone |

## Keyboard and mouse

| Input | Action |
|---|---|
| Click a square | Select it |
| Letter keys | Write the letter and move on in the selected direction (not on black squares; on a theme-locked one a message says it is locked) |
| Arrow keys | Move; up and down select the down direction, left and right the across direction |
| `Space` or `.` | Toggle black (on a theme-locked square a message says it is locked; on the black square at either end of a marked theme word, or with Symmetry on at that square's black mirror square, a message says the word would grow) |
| `Enter` | Switch between across and down |
| `Tab`, `Shift+Tab` | Next, previous word start |
| `Backspace`, `Delete` | Clear the letter; `Backspace` on an empty square steps back (on a theme-locked square a message says it is locked) |
| Right-click a square | Toggle its theme lock |
| `Cmd+L` / `Ctrl+L` | Mark or unmark the selected word as a theme word, as the button under the grid does |
| `Shift`-click or `Alt`-click a square | Toggle black without selecting it |
| Click the already-selected square | Switch between across and down |
| `Cmd+Z` / `Ctrl+Z` | Undo |
| `Cmd+Shift+Z` / `Ctrl+Shift+Z`, `Ctrl+Y` | Redo |

## Not in the app

These are not shown in the interface, so you will not find them: a Heatmap view toggle, a
`Suggest Black Square` button, PDF and `.puz` export, and an `Include clues` option.
