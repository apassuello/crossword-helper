# Fill an area, with a choice of fills

## Goal

Have the app fill one part of the grid up to three different ways, look at each in place, and keep the one you
like. Use this for a corner you are stuck on or tired of, while the rest of the grid stays as it is.

## Prerequisites

- A grid with its black squares in place ([Set up the grid](set-up-the-grid.md)). Letters and theme words may
  already be in it: every letter in the grid is kept.
- The app is online (the top-bar status reads `online`).
- The line under the grid starts with `No dead end found`. From a dead end nothing can be filled
  ([Catch a dead end while you fill by hand](catch-a-dead-end.md)).

## Steps

### 1. Choose the area

Click **Autofill** in the left rail, then `Choose an area`. Drag a rectangle on the grid. The empty squares inside
it are the area; black squares and letters inside it stay as they are. `Choose another` lets you draw it again.
It is the same rectangle as the Search tool's: there it can also show
[which words of one entry have a fill of the area](pick-a-word-for-an-entry.md#in-a-corner-mark-the-area).

#### Empty the area first

`Fill this area` keeps every letter inside the rectangle. To fill a corner anew, click `Empty the area`. The app asks,
for example, `Empty 12 squares? 2 theme words stay.`; click `Empty`. It removes the letters inside the rectangle that are
not part of a theme word. The black squares stay, the area stays marked, and one `Undo` brings the letters back.
[What counts as a theme word](set-up-the-grid.md#start-a-second-fill-from-your-theme-words) is the same as for the
whole grid.

The Search tool has `Empty the area` too, next to `Clear the area`. The two are not alike: `Clear the area` only removes
the rectangle and leaves every letter; `Empty the area` removes letters and leaves the rectangle.

### 2. Check the options

`Algorithm`, `Min Score` and the Word Lists of the Autofill tool apply here too. The other options do not.

### 3. Fill it

Click `Fill this area`. The first fill shows in grey in the grid as soon as it is found, and the app goes on looking
for others. `Cancel` stops the search and keeps the fills already found.

![A corner filled in grey inside its dashed outline, with Previous, Next, Accept and Discard in the panel](../images/area-fill.png)

Grey letters are not in the grid yet: they are not saved, and the counts and the fill check do not see them.
Changing the grid, or starting a whole autofill, drops them.

### 4. Compare, then accept or discard

Step through the fills with `Previous` and `Next`. You can do this while the search goes on.

- `Accept` writes the fill you are looking at, as one step: one `Undo` takes it out again.
- `Discard` drops them all and leaves the grid as it was. The area stays chosen, so you can change an option and
  fill it again.

Accepted letters look like any others. A later whole-grid autofill may change them; another area fill does not.

## Final Result

The area holds the fill you chose, and nothing outside it has changed.

## Good to know

- Each fill comes from a fill of the whole grid that was found, so the rest of the grid could be completed around it
  at that moment. An entry that leaves the area is filled only inside it; for the rest of it, see
  [Pick a word for an entry](pick-a-word-for-an-entry.md).
- The fills are as good as the scores in your word list. If they read badly, raise `Min Score` and fill again: 50
  instead of 30 gave plainer words in the corner shown above, and took twice as long.

## Known problems

- **It can take long, or find fewer than three fills.** Each try has to fill the whole grid, so a hard spot
  elsewhere slows this area down too. With a list of half a million words the first fill took about ten seconds on an
  open grid with three theme words, and over a minute in one corner of a grid more than half filled by hand.
- **When the grid is mostly filled, try `Classic CSP` under `Algorithm`.** In that same corner it found three fills
  in half a minute where `Repair (Recommended)` found one. On the open grid it found none: there, keep `Repair`.
- `No fill found for this area.` means that none of the words tried led to a full grid in the time allowed, not that
  none exists. Try a lower `Min Score`, the other algorithm or a smaller part of the grid.

## Next Steps

- Let the app fill everything that is left: [Autofill a grid](autofill-a-grid.md).
- Every control of this block: [Web app reference](../reference/web-app.md#fill-an-area).
