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
([Use your own word lists](use-your-own-word-lists.md)). Words of any score count.

### 2. Type, and watch the line under the grid

About half a second after you stop, the line under the grid reads `No dead end found.` or names an entry:

`This grid can't be filled as it stands: the words run out at 23 Across.`

That entry turns amber on the grid. The check has proved that your lists cannot complete the grid as it stands,
and this is the first entry it ran out of words for. Words can still match the entry's own letters, and Pattern
Search shows them: none of them can be part of a finished grid.

`No dead end found.` is not a promise. The check proves that a grid cannot be filled; it never proves that one
can.

### 3. Take a word back

A moment after the amber, the line can add up to three finished entries:

`This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down or 20 Across would free it.`

Each of them is enough on its own. Pick one and clear its letters, leaving those that a crossing finished
entry also uses. The amber goes at once, and the next check tells you whether another entry is stuck: one
entry is shown at a time.

If no entry is named, no single finished entry is enough on its own, or the search for one stopped before it
found any. Often the amber entry is the cause itself: letters typed in it that no word has in those places.
Change the letters you typed last, or use `Undo`.

### 4. Go on

Change a black square the same way: the check runs after that edit too. While autofill runs, the check is off.

## Final Result

The line under the grid reads `No dead end found.`, and no entry is amber.

## Known problems

- `Not checked.` appears when the check fails or takes more than five seconds. The first check with a large
  list is slower, because the list is prepared and saved; type another letter and it is checked again.
- A finished entry is never amber, even when it is not a word. Use
  [Check and clean a grid](check-and-clean-a-grid.md) to find those.

## Next Steps

- Choose words that do not block the grid: [Pick a word for an entry](pick-a-word-for-an-entry.md).
- See a few ways to fill one corner: [Fill an area](fill-an-area.md).
- Let the app fill the rest: [Autofill a grid](autofill-a-grid.md).
- What each message means: [Web app reference](../reference/web-app.md#fill-check).
