# Repair moves: swap two theme words, flip the grid

2026-12-22 · closes "Repair moves" of milestone 2 in the [roadmap](../../roadmap.md). Written before the tests and the
code, which come from separate contexts. The defaults at the end are Claude's; the order to build is the owner's.

## What must be true

An entry is a run of two squares or more, across or down. A **marked** word is one whose squares are all locked as theme
squares (`themeWordAt` answers `marked`); it is **finished** when every square also holds a letter.
An entry of two squares is never marked, locked or not (`themeWordAt` answers `short`).

**Swap**

1. The words offered for a swap with the selected entry are the other marked, finished entries with as many letters, across
   or down, in reading order (row, column, across before down). None are offered when the selected entry is not itself
   marked and finished.
2. A swap writes each word into the other's squares, first letter to first square. Both stay marked. No black square and no
   other letter changes. A square whose letter changes loses its autofill mark and its red, as when you type in it.
3. A letter that changes also changes the entry that crosses it there. The swap is refused, and nothing changes, when such
   a crossing entry holds a letter on a square that is not locked, or is itself a marked, finished word other than the two.
   The refusal names every such entry once, in reading order. A crossing that holds only letters of other locked squares
   does not stop it, nor does one where the new letter is the old one.
4. Two words that cross each other can be swapped only when the shared square would get the same letter from both; if not,
   the refusal names the two, in reading order, and no other entry.
5. The clue of each word goes with it to the other place, text and `answer` unchanged. With a clue on one only, it moves and
   leaves none behind. Every other clue stays as it is.

**Flip**

6. **Top to bottom**: row 1 becomes the last row. Every across entry keeps its reading. **Left to right**: column 1
   becomes the last column. Every down entry keeps its reading. A square moves whole: its letter, black, lock and autofill mark.
   The number belongs to the place and does not move. The error marks of Verify and of Autofill (`isError`, `isBlocked`)
   are off afterwards.
7. A flip turns the entries of the other direction round. It is refused, and nothing changes, when one of them has three
   squares or more, is full of letters, and would read differently backwards. The refusal names every such entry once, in
   reading order.
8. The clue of an entry goes with its entry to its new first square, text and `answer` unchanged. A clue without an entry
   moves with its square; should an entry's clue land on the same key, the entry's clue is the one kept. Two things follow and
   are meant: a clue on an unfinished entry that is turned round shows as stale, since its letters now read the other way; and
   a clue without an entry can land on the first square of an entry that has none, and is that entry's clue from then on.
9. The same flip twice gives back the squares and the clues of point 8's entries, error marks apart.

**Both**

10. Each is one step of Undo, grid and clues together. Neither does anything while an autofill runs or Apply All places words.
11. A move that was done withdraws the `Keep fill` or `Keep partial fill` offer of an autofill that ended or is paused: its
    letters were found for the grid as it was, and `Keep` writes them by place. Undo brings the grid back, not the offer. A
    refused move leaves the offer. A paused run stays saved: `Resume` and `Discard` do what they do after any other edit.
12. The selected square and the area chosen for a fill stay at their place on the page; what stands there may be another word.

## Examples (5×5; `#` black, `.` empty; START and COMET marked)

```
start            after the swap     flipped top to bottom
S T A R T        C O M E T          C O M E T
. # . . .        . # . . .          . . . # .
. . . . .        . . . . .          . . . . .
. . . # .        . . . # .          . # . . .
C O M E T        S T A R T          S T A R T
```

- Selected 1 Across (START): COMET is offered. Selected an entry that is not marked: nothing is.
- With an unlocked `A` at row 2, column 1, the swap is refused and names 1 Down: its first letter would go from S to C. With the
  `A` at row 2, column 5 instead it goes through: both words end in T, so 4 Down does not change.
- START's clue has the key `0,0,across`. After the swap and after the top-to-bottom flip its key is `4,0,across`.
- The down entry that starts at row 3, column 2 has three squares. After the top-to-bottom flip it starts at row 1, column 2:
  its clue goes from `2,1,down` to `0,1,down`.
- Left to right is refused and names START and COMET: they would read TRATS and TEMOC.

## Names

`src/lib/gridMoves.js`, pure functions; `grid` is the app's grid of cell objects, `clues` its clue map. An entry is
`{ row, col, direction, word }`: its first square, counted from 0, `'across'` or `'down'`, and its letters.

- `swapChoices(grid, row, col, direction)`: the entries of point 1; `[]` when there are none.
- `swapThemeWords(grid, clues, first, second)`: `first` and `second` name an entry by any of its squares,
  `{ row, col, direction }`. Answers `{ grid, clues, blocked }`. `blocked` is `[]` when it was done, else the entries of
  points 3 and 4 with the grid and the clues passed in, the same objects. A letter not yet written shows as `?` in `word`.
- `flipGrid(grid, clues, axis)`: `axis` is `'top-bottom'` or `'left-right'`. Answers the same way, with point 7's entries.

No function changes what it is given.

On screen, in the Grid tool (`src/components/bench/GridPanel.jsx`), under a heading `Repair moves`:

- Buttons `Flip top to bottom` and `Flip left to right`. Then the toast `Flipped top to bottom.` or
  `Flipped left to right.`
- One line about the swap: `To swap two theme words, select a marked one on the grid.` when nothing is selected or the
  selected entry is not marked and finished; `No other marked theme word has 5 letters.` when nothing is offered; else
  `Swap START (1 Across) with:` and one button for each word offered, `COMET (9 Across)`. Then the toast
  `Swapped START and COMET.`, the selected word first.
- A refused swap:
  `Not swapped: it would change a letter in 1 Down. Clear that word's other letters first (unmark it if it is a theme word).`
  With more than one: `… in 1 Down and 3 Down. Clear those words' other letters first (unmark them if they are theme words).`
  Three read `… in 1 Down, 2 Down and 3 Down.` At most three are named, then `and 2 more`:
  `… in 1 Down, 2 Down, 3 Down and 2 more.` The second sentence follows in every case. Following it works: a typed word stops
  the swap no longer once its letters outside the two theme words are cleared; a marked one has to be unmarked before its
  letters can be cleared, and unmarking alone does not help, since the letters are still there.
- A swap refused by point 4 (the two words cross and disagree) has a text of its own, since clearing either word would leave
  nothing to swap:
  `Not swapped: START (1 Across) and TRUST (4 Down) cross, and the square they share would need two different letters.`
- A refused flip: `Not flipped: START (1 Across) and COMET (9 Across) would read backwards. Left to right keeps Down words only.`
  or `Top to bottom keeps Across words only.` Named as above, three at most.
- All these buttons are disabled while an autofill runs or Apply All places words.

## Why here and not in the CLI

A swap and a flip move squares that are already on the page; they read no word list and judge no word. The other undoable edits
(black squares, marks, writing a word) live in `src/lib/gridEdits.js` for the same reason.

## Defaults, approved by the owner on 2026-12-22

- A swap that would change a word you typed is refused; it does not clear that word.
- A flip that would leave a full entry reading backwards, marked or not, is refused (point 7), so neither works on a full grid.
- Both moves sit in the Grid tool, which the Theme panel covers while it is open; `Mark as theme word` stands under the grid
  for that reason ([record](../../out-of-scope/theme-word-button-in-the-grid-tool.md)). A flip acts on the whole grid.
- No check of the words' quality or of dead ends beforehand: the live fill check answers half a second later, as after any edit.
- Shifting an entry and turning the grid along its diagonal (across becomes down) are not in the roadmap line, so not here. The
  diagonal turn is the one flip that would work on a full grid.
