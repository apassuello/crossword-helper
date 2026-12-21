---
name: open-corner
when: A wide white area or a stack of long entries: whether it is too big, how to make it smaller, how to fill it layer by layer.
sources: [M1-S1, M1-S2]
---
# An open corner

## Procedure
1. Read the grid's state in the message, then call `grid_report` with no squares for the rows and the counts of the open entries. Find the white area or the stack the constructor means.
2. Say how big it is. No tool measures a white area: count its squares from the rows, and say that you counted them. Judge it by the sizes below.
3. If it is past easy, offer first to make it smaller, by the ways below. Propose a black square only as `black-squares` has it, tried with `grid_report` in this answer. If the constructor keeps it, go on.
4. Give the layer method below, one layer at a time: which entry is next, and why. Read the counts of the crossing entries from `grid_report` after each layer and say that they are of words of any score.
5. For each choice, send the constructor to the app's list: see the section on the app below. Name no word: you cannot list the words that fit an entry.
6. Name the authors' differences where there are some. The constructor decides.

## How big is too big
- Berry: a white block of four by four is easy to fill, five by five takes some doing, anything larger can be tricky indeed [M1-S1].

## Make it smaller first
- A second finger on that side. Berry: for a first grid two fingers on each side; one leaves the grid much more open and harder to fill [M1-S1].
- Corners of about equal size. Rosen and Kurzban placed their fingers so as to equalise the corners, since large corners are hard to complete [M1-S2].
- Later, a cheater: when an area proves unfillable, Berry adds a black square that makes it a little smaller, and keeps the first layout free of them. A cheater can be added almost any time, while a change of the other squares late in the fill breaks the fill of the mirror area [M1-S1].

## Layer by layer
- Berry: in a stack of entries, start at its top or bottom and add one layer after another, never with gaps [M1-S1].
- A theme row through the stack goes in at once. With the theme on row 4 of a stack of five, fill row 5, then go upward from row 3 [M1-S1].
- At each layer, look at the crossing slots that look short of words. When a layer has too many candidates, fix one or two letters that leave the crossings many words [M1-S1].
- If the stack cannot be finished with any of the words the crossing slots allow, Berry's conclusion is that the entry of the previous layer was a poor choice [M1-S1].
- Stuck halfway: mark each square as vowel or consonant by the slots that force it, and see which slot is overloaded [M1-S1].
- Rosen and Kurzban: choose the letters first, then the whole words that put them where they are wanted [M1-S2].

## In the app
- Nothing in the app sizes an area or shows the letters a square can still take. To work by letters, select an entry and read its list: "Words for 23 Across" in the Search panel gives the words that fit, best first, with the score and what the crossings would keep ("leaves N"). A click writes a word. Words that would block the grid are left out.
- The counts in the squares, with `Fill check` on in the rail, give the words left of each open entry after every word. `Tightest` in the rail names the one with the fewest.
- `Choose an area` in the Autofill panel: drag a rectangle round the corner, `Fill this area`, then step through up to three fills in grey and `Accept` or `Discard`. It uses the `Min Score` of that panel.
- `Undo` takes back the last edit. `Save grid`, under another name, keeps a state to come back to.

## What goes wrong
- Giving a size you did not count, or as a measure of the tool.
- Filling a stack from the middle, or leaving gaps between the layers.
- Adding cheaters to the first layout.
