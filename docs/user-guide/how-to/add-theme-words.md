# Add theme words

## Goal

Collect your theme entries, see which ones pair by length, place the ones you choose in the grid, and lock them
so autofill keeps them. Use this when your puzzle has set entries (a theme, names, a date) that must survive the
fill.

## Prerequisites

- The app is running and an empty grid of the size you want is open ([Set up the grid](set-up-the-grid.md)). The
  panel reads the current grid size, so choose the size first. Place the theme before you add black squares: the
  theme entries decide where many of them go.
- A text file with one entry per line is optional. You can type or paste the entries instead.

## Steps

### 1. Open the Theme tool

Click **Theme** in the left rail. The panel is headed `Theme`, with `×` to close it. From the top it holds:

- `Title`, a field for the puzzle's title.
- `Add`: a box with the hint `one entry per line, typed or pasted`, and the buttons `Add` and `From file`.
- A summary line, once there is an entry.
- The entries, then `Set aside (N)` for the ones you put aside.
- `Find placements`. Once suggestions are found, they take its place, under the heading `Placement Suggestions`.

The title, the entries and their marks are called the set. The set is saved with the grid. It holds more entries
than the grid needs if you like: you choose later which ones to place.

The app also keeps the set's words as a [word list](use-your-own-word-lists.md#6-the-theme-list), which `Verify words`
and `Clean grid` read. It writes the list about a second after a change of the set. The list's name is fixed at the
first write, just after your first entry: from the `Title`, else from the name the grid is saved under, else from the
grid size, date and time. For a readable name, type the `Title`, or `Save grid` under a name of your own, before you add
entries.

### 2. Add entries

Type or paste into the box, one entry per line, and click `Add`. Each line that has something on it becomes one
entry, after the entries already there. The blanks at the ends of the line are dropped and the rest is kept as
you typed it, spaces included: `Tina Fey` stays `Tina Fey`. A repeat is added too; step 3 shows how it reads.
`Add` empties the box, and it is greyed out while the box has no text, or only blanks and empty lines.

`From file` adds entries from a file. A message says `Added 4 entries` (`Added 1 entry` for one). It reads:

- **A text file or a word list**, one entry per line. A line that starts with `#` and a blank is a comment and is left out,
  and so is a score at the end of a line: `COMET;100` and `comet,50` add `COMET` and `comet`. `#1 Dad` is an entry. A file
  with no line to add changes nothing and says `No entries in the file`.
- **A crossword exported by the app** with `JSON (for reimport)`. Its theme entries are added with their marks. The grid you have open, its clues and
  its title stay as they are. If your set has a `Centre` entry already, the file's loses that mark. A crossword with no
  theme entry changes nothing and says `No theme entries in the file`.

Any other JSON file is refused with a line that starts with `Not a crossword file:`. A file of more than 1 MB is refused
with `File too large (max 1MB)`.

### 3. Read the rows

Each entry is a row. It shows the text as you typed it, then the grid form, the length and a status, and the
controls `Must go in`, `Revealer`, `Centre`, `Set aside` and `Remove`.

The grid form is what would go into the grid: capitals and letters only. An accented letter becomes its plain
letter, so `Café Noir` is `CAFENOIR`. A letter that has no plain form, such as `Æ` or `Ø`, stays as it is: `Æon Flux`
is `ÆONFLUX`. Spaces, punctuation and digits are dropped too: `The 39 Steps` is `THESTEPS` and `ROUTE 66` is
`ROUTE`. A number has to be spelled out, as `ROUTESIXTYSIX`. The text of an entry cannot be edited in its row: to
correct one, `Remove` it and add it again. The new entry goes to the end of the list and has no marks, so put
them on again.

The summary line reads, for example, `4 in the set · 2×5, 1×8, 1×9 · 27 theme letters · 2 without a partner`: how many
entries are in the set, how many of each length (`2×5` is two entries of five letters), how many letters the theme
has, and how many entries have no partner. Entries set aside are not counted. The lengths count only entries that
read `pairs` or `no partner`; the theme letters count those and the centre entry. A part with nothing to say is left
out. Until the app has checked the entries, the line reads `Checking…` and the rows show no grid form, length or
status.

Under it, click `What the guides say for 15 wide` to compare your theme's size with what published guides and
newspapers ask for, in entries and in letters or squares. The app does not say whether your theme is big
enough, because the guides differ. Two entries that cross share a square, which the theme letters count twice. For a
grid 21 wide there are other figures; for 11 wide the line reads `No guide gives a theme size for 11 wide.`

The status says what the entry can do in the grid:

| Status | Meaning |
|---|---|
| `pairs` | Another entry has the same length, so the two can sit opposite each other in a symmetric grid |
| `no partner` | No other entry has the same length |
| `already in the list` | Its grid form is the same as that of an earlier entry that is not set aside. `Tina Fey` and `tinafey` give the same form |
| `shorter than 3` | Its grid form has fewer than 3 letters |
| `longer than the grid` | Its grid form is longer than the grid is wide |
| `centre, fits` | Marked `Centre`, and the grid size and the length are both odd, so it can sit in the middle |
| `centre, does not fit` | Marked `Centre`, but the grid size or the length is even |

Three entries of one length all read `pairs`: the status does not promise that each has a partner of its own. An
entry that reads `already in the list`, `shorter than 3`, `longer than the grid`, `centre, fits` or `centre, does
not fit`, and an entry set aside, is not the other entry of a pair. An entry that is marked `Centre` and is also
too short, too long or a repeat shows that status, not a centre one.

A row also reads `on the grid` when a whole entry of the grid, across or down, reads the entry's grid form. The
word need not be marked as a theme word: one you typed by hand counts too. Rows under `Set aside (N)` read it as
well. Letters that are only part of a longer entry do not count, nor does an entry that still has an empty square.
`on the grid` appears or goes about half a second after you change the grid or the entries.

![The Theme panel with four entries added from a file, and the heading Placement Suggestions under them](../images/theme-suggestions.png)

*The Theme panel after adding four entries from a file to an empty 15×15 grid and clicking `Find placements`: the
summary line, each entry with its grid form, length and status, and the heading `Placement Suggestions`.*

### 4. Shape the set

- **Title.** Type the puzzle's title in `Title`. It is saved as you typed it. Empty it and the title is gone.
- **Must go in.** Press it on the entries your puzzle cannot do without. Any number of entries can have it. Then only
  those have to be placed, and the others are a pool that never holds you up. The mark counts only on an entry that can
  go on the grid: on one that reads `already in the list`, `shorter than 3` or `longer than the grid` it does not, and
  that status says why. While no entry that can go on the grid has it, every one of them has to be placed. Under the
  grid, `Current step`, `Now` and `Next step` say what to do next, with the pool as `Pool: 0 of 5 on the grid.`
  ([Where you are](../reference/web-app.md#where-you-are)). Click it again to take the mark off.
- **Revealer.** Marks the entry as a revealer. Any number of entries can be revealers. Click it again to take the
  mark off.
- **Centre.** Marks the entry meant for the middle of the grid, where it needs no partner. One entry can be the
  centre: marking another moves the mark. Click it again to take the mark off.
- **Set aside.** Keeps the entry with the grid but takes it out of the set: it is listed apart under
  `Set aside (N)` with its grid form and length, loses its marks, counts for no pair, and is not placed. `Bring
  back` returns it to its place in the list, without marks.
- **Remove.** Deletes the entry at once, with no question. `Undo` and `Redo` do not change the set, so a removed
  entry stays removed. Use `Set aside` for an entry you may want again.
- **Remove all.** Above the entries. It asks first, with the number of entries, and removes them all, those under `Set
  aside (N)` too. The title stays. `Removed 84 entries` then shows with the button `Put them back`, which brings them back
  with their marks. It is offered until you add an entry or open another grid. `Undo` does not bring them back.

The marks are kept with the set. `Centre` changes where `Find placements` suggests an entry to go (step 6);
`Must go in` and `Revealer` do not. While autofill runs, the title, the box, the buttons of the set and the apply
buttons are greyed out; `Find placements` is not.

The set is saved with the grid. A change to it marks the grid as having unsaved changes, and the next save keeps
it, title and marks included. When you open the saved grid, the Theme tool shows the set again. A new grid starts
with none. ([Save, reopen and recover your work](save-open-and-recover.md).)

The word list's name is saved with the set. A saved grid that has entries but no list name gets one when you open it.
That alone does not mark the grid as having unsaved changes: the name is stored the next time the grid is saved.

### 5. Find placements

`Find placements` asks for suggestions for the entries that read `pairs`, `no partner`, `centre, fits` or `centre,
does not fit`. The others stay in the list and are left out. The button is greyed out when there are none, and
until the app has checked the entries. Any number of entries can go at once. The longer the list and the larger the
grid, the longer the search takes; one that takes more than 60 seconds is stopped, and the line `Finding placements timed
out` shows under the button. Set some entries aside or remove them, and click it again.

When you open the Theme tool on a grid that has entries, the suggestions are found without a click, once each time
you open it, provided at least one entry is one that `Find placements` takes. If every entry is set aside, too
short, too long or a repeat, nothing is found, and `Find placements` is needed later. Entries you add to a grid
that had none need `Find placements`.

After a change to the entries, the suggestions are hidden for a moment while the app checks them again. They come
back if the entries that placement takes, and the centre mark among them, are the same as before. If you added,
removed, set aside or brought back one that placement takes, or changed which of them is marked `Centre`, they are
dropped and `Find placements` shows again. A `Must go in` or `Revealer` mark does not drop them. A change to the
title alone leaves them as they are.

### 6. Place the words

The `Placement Suggestions` section lists each word with its candidate positions. Each suggestion shows
`Row r, Col c (direction)` (counted from 1, like the labels on the grid), a score out of 100 and a short reason.
The best places leave room between parallel entries, run across, and leave no empty entry of 1 or 2 squares beside
the black squares they add; a place that does leave some comes after the others like it and says so (`Leaves 2 entries shorter than 3
letters`). The middle place of the `Centre` entry is the exception, below.

**The centre entry.** The entry marked `Centre` is offered the middle first: centred in the middle row, or in the
middle column. The reason of such a place starts with `Centre entry`. This holds also when the place leaves one or two
empty squares at each edge, which the reason then says. When the entry cannot go in the middle, for example because a square there is
black, or its length or the grid size is even, the entry is ranked like any other. Getting every entry in comes
first, so on a crowded grid the first suggestion can be another place.

**Pairs.** Two entries of one length are suggested facing each other: a half turn of the grid puts one's place on the
other's. The first suggestion of each then has the reason `Mirrors` and the other entry, as `Mirrors SECONDWIND`. An
entry that is already on the grid counts, so its partner is offered the place that faces it. The app gives the pair up
where keeping it would leave an entry out, put parallel entries on neighbouring rows or columns, or leave more entries
of 1 or 2 squares.
The entry marked `Centre` is never one of a pair, and of three entries of one length two face each other.

To put an entry somewhere else, type it there with a black square at each open end, click `Find
placements`, and apply the first suggestion: a word that is already on the grid keeps its place. Or type it there and
mark it (step 8): marking adds the black squares at its open ends. To exchange two placed words of one length, see
step 10.
Point at a suggestion to see it on the grid before you place it: the word's squares are coloured, its letters are grey,
and the black squares it would add are dark grey. Nothing is written until you click, and moving off the suggestion
clears it. Reaching `✓ Apply This Placement` with the Tab key shows the same. Click `✓ Apply This Placement` to place
and lock that word.

![Diagram: placing COMET writes and locks its letters and adds a black square at its open end](../images/diagram-theme-placement.svg)

**The place that faces it.** After one theme word goes in, by `✓ Apply This Placement`, by `Place` in the list of
step 9, by `Place` for a word of the set under `Where does a word fit?` in the Search tool, or by marking a word you
typed (step 8), the app looks at the place that faces it: where a half turn of the grid
puts it. When entries of your set fit there, that place is lit on the grid, and a line under the grid reads, for
example, `Faces STARLIGHT:`, followed by one button for each of those entries.

- Point at a button to see the word on the grid, with the black squares it would add. Moving to the button with the
  keyboard shows the same, but not from the grid: there the Tab key goes to the next word.
- Click it to place and lock the word. One `Undo` takes it back. The message is `Applied "MOONBEAMS" to grid!`, with
  `(added N black squares)` when there are some. It does not name the entries shorter than 3 letters that those black
  squares can leave; `VIOLATIONS`, on the left, lists them.
- A click on a lit square only moves the cursor there, so you can still type in it.
- `×` at the end of the line puts the light out. So does any change of the grid's letters, black squares or locks, or
  of the set's entries and their marks, another grid, and the start of autofill or of `Apply All Best Placements`. An
  `Undo` does not bring the line back.

Nothing is shown when no entry of the set fits the place, when the word faces itself (a word in the middle of the
grid), or after `Apply All Best Placements`.

To place everything at once, click `Apply All Best Placements`. The first suggestions are chosen to go together: as
many words as the app finds room for, with a row or column between parallel entries where the grid allows it. The message starts with
how many went in, as `Placed 3 of 5 theme words`. It is green only when every word went in and no entry shorter
than 3 letters was left. Otherwise it lists the words it skipped, each with the reason (no valid placement, or a
conflict with something already in the grid), or says that short entries were not checked, and stays longer. Words already locked in place are listed apart, as
`Already on the grid`, and not counted. While it runs, the title, the box and the buttons of the set are greyed out.

Placing a word can add black squares to the grid, so the `Black` count may rise; the message after a placement
says how many it added. Those black squares can leave an empty entry of 1 or 2 squares, which a finished grid may
not have. When they do, the message says `Left N entries shorter than 3 letters at (row, column), …: black them
out before filling.` A 2-square entry is named by its first and last square, as `(1, 14)-(1, 15)`. Black out
every square of each named entry: click it and press Space. With symmetry on, that also blacks the square's
mirror, which is often another named square, so skip any square that has already turned black (pressing Space
on it again turns both back to white). Otherwise the grid fails the 3-letter minimum every entry must meet.
`Undo` reverses a placement.

![The grid after Apply All Best Placements, with the result messages](../images/theme-applied.png)

*After Apply All Best Placements: all four words placed across and locked (red corners), with eight black squares added. ORBIT and COMET, the two entries of five letters, face each other: turn the grid upside down and each stands where the other was.*

### 7. Know what a lock does

A placed theme word is theme-locked: its squares show a small coloured corner, you cannot overwrite them by
typing or clear them with `Backspace`, you cannot make one of them black, `Clean grid` leaves them alone, and
autofill treats them as fixed. A key that would change a locked square shows a message that says it is locked.
The black square at either end of a marked word stays black, since opening it would make the word longer: `Space`
there shows a message that says so. To open it, unmark the word first.

To lock a single square, right-click it. The same action unlocks it.

If you change the grid so a suggestion no longer fits, the suggestions are refreshed for the changed grid.

### 8. Mark a word you typed yourself

Type the word in the grid, then press `Cmd+L` (`Ctrl+L` on Linux), or click `Mark as theme word` under the grid; press
it again to unmark. You need not click back onto the word, also when it ends at a black square: the square directly
after a letter, empty or black, counts as that letter's square, and marking does not move the cursor. For a word already
in the grid, select one of its letters, in the direction it runs. Every square of the word is locked, and the word joins
the set if it is not there. `Tina Fey` in the set is the same word as `TINAFEY` in the grid, so it is not added twice;
an entry you had set aside comes back.

**A word that stops short of its entry.** When the row or column goes on past your letters with an empty square, your
run of letters is taken as the word. The app adds a black square at each open end, with its mirror square, whether
`Symmetry` is on or off, and says how many: `Marked BRAINSTORM as a theme word (added 2 black squares).` For example,
type `BRAINSTORM` from column 1 of row 3 on an empty 15×15 grid: the black squares go to row 3, column 11 and row 13,
column 5. One `Undo` takes back the locks and the black squares together, and your letters stay. When a black square
cannot go there, nothing changes and the message gives the reason, as after `✓ Apply This Placement`.

**A word that already fills its entry**, from a black square or the edge to the next, is marked as it is. With
`Symmetry` on, when a black square at one of its ends has no black square opposite, the app adds that mirror square too:
`Marked HOUSE as a theme word (added 1 black square).` When it cannot, for example because the mirror square holds a
letter, the word is marked all the same, and the message says why:
`Marked HOUSE as a theme word. No black square added: Boundary black square at (1, 6) requires a symmetric black square
at (15, 10), but that cell contains 'A'`. With `Symmetry` off, no black square is added.

The black squares that marking adds can leave an empty entry of 1 or 2 squares. Marking does not name them:
`VIOLATIONS`, on the left, lists them. Black them out as in step 6.

A run of one or two letters is not marked: `A theme word needs three letters or more.` On any other empty square of an
unfinished entry, the message is `Finish the word first, then mark it as a theme word.`

On a marked word the button reads `Unmark theme word`, and it or `Cmd+L` unlocks the word. The letters and the black
squares stay, and so do the locks of a marked word that crosses it. The word also stays in the set: `Remove` takes it
off.

`Undo` reverses the locks, and the black squares that came with them, not the change to the set. Marking is off while
autofill or `Apply All Best Placements` runs. If you change the grid before the app has answered, nothing is marked.

### 9. Place the short words once the black squares are in

`Find placements` places the theme before the black squares, and can add some. For the short words of the set, wait
until the black squares are in, then click `List where they fit` at the foot of the Theme tool. For each entry of the
set that no whole entry of the grid reads yet, the list shows every open entry of its length whose letters already in
the grid agree with it, named as on the grid (`47 Down`). Nothing is cleared and no black square is added. The line at
the top says how many of the set are on the grid, as `On the grid: 3 of 9 · 35 squares`.

Each place gives the words each crossing entry would still have with the word written in, as
`46 Across 283 · 53 Across 162`, and the fewest of them: `No dead end found. Tightest crossing: 162 words.` The places
with the most room come first, five of them; `Show all 12` shows the rest. A place where the app finds that the grid
could no longer be filled says `Dead end: the grid can't be filled with the word here.` and comes last. A place where
the word would complete a crossing entry as letters that no ticked list holds says so: `Would finish 31 Down as
letters that are in none of the lists.` Such places stay in the list and can be placed. `No dead end found` is not a
promise that the grid fills.

The list counts the words the line under the grid counts. With the box beside that line ticked, it judges and counts
at that minimum and says so above the places, as `Counted with words of 50 or more.`; a figure at any score that
differs is given beside its count, as `46 Across 12 (283 at any score)`. A place where the word would complete a crossing
entry as a word of your lists that scores under the minimum says `Would finish 31 Down as a word under the minimum
score.`

Point at a place, or reach its `Place` with the Tab key, to see the word on the grid. `Place` writes it and marks it as a theme word, and one `Undo` takes it
back. Any change of the grid, of the set's entries, of the ticked word lists or of the minimum score clears the list, placing a word among them: click
`List where they fit` again for the next word. While the app works, the line reads `Looking for places…`.

The same words come first in the Search tool: see [Pick a word for an entry](pick-a-word-for-an-entry.md).

`List where they fit` does not search the corners of the grid: a place can read `No dead end found.` and still leave
a corner that has no fill. For one word at a time, `Where does a word fit?` in the Search tool searches the corners
too: see [Find the places for a word](pick-a-word-for-an-entry.md#find-the-places-for-a-word).

### 10. Swap two theme words

When a theme word sits in the wrong place, and another of the same length would suit that place, make the two
change places. Both must be marked and complete.

1. Keep an autofill result you want first: a swap withdraws the offer ([Grid tool](../reference/web-app.md#grid-tool)).
2. Select one of the two words on the grid, in the direction it runs.
3. Open the **Grid** tool. Under `Repair moves`, `Swap START (1 Across) with:` lists the words it can change places
   with. Click one.

Both words stay marked, their clues go with them, and one `Undo` takes the swap back.

A swap also changes the letters of the entries that cross the two words. It is refused, and nothing changes, when
that would alter a letter in an entry that holds letters you have not locked, or in another marked word. The message
names those entries and says what to clear; the letters of the two theme words stay. In a stack of theme words, where
a crossing entry lies wholly inside the stack, such a swap cannot be made. Two words that cross each other can be
swapped only when their shared square keeps one letter for both. All the messages are in the
[Web app reference](../reference/web-app.md#grid-tool).

## Final Result

The theme entries you chose are in the grid, marked as locked, and they are still there after an autofill.

## Known problems

- A theme lock on an empty square is not written to the JSON export; `Save grid` keeps it. Locks on letters are in the
  file and come back on import.
- A JSON file exported by an earlier version of the app has no locks: lock its words again, as in step 8 or by
  right-click.

## Next Steps

- Fill around the theme: [Autofill a grid](autofill-a-grid.md).
- The theme file and the `theme` object: [File formats](../reference/file-formats.md).
