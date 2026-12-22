---
name: open-corner
when: A wide white area or a stack of long entries: whether it is too big, how to make it smaller, how to fill it layer by layer.
sources: [M1-S1, M1-S2]
---
# An open corner

## Procedure
1. Read the grid's state in the message, then call `grid_report` with no squares for the rows and the counts of the open entries. Find the white area or the stack the constructor means.
2. Say how big it is. No tool returns the size of a white area: name the entries of the report that make it up, with their starts and lengths as the report gives them, and judge it from them by the sizes below. Give no size as a measurement.
3. If it is past easy, offer first to make it smaller, by the ways below. Propose a black square only as `black-squares` has it, tried with `grid_report` in this answer. If the constructor keeps it, go on.
4. Give the layer method below, one layer at a time: which entry is next, and why. Read the counts of the crossing entries from `grid_report` after each layer and say which words they count, as `counted` names them.
5. For each choice, send the constructor to the app's list: see the section on the app below. You cannot list the words that fit one entry, so name none of your own. When the constructor asks you to fill the corner rather than how, see `fill-area`.
6. Name the authors' differences where there are some. The constructor decides.

## How big is too big
- Berry: a white block of four by four is easy to fill, five by five takes some doing, anything larger can be tricky indeed [M1-S1].

## Make it smaller first
- A second finger on that side. Berry: for a first grid two fingers on each side; one leaves the grid much more open and harder to fill [M1-S1].
- Corners of about equal size [M1-S2].
- Later, a cheater [M1-S1]. Berry: cheaters can be added almost any time, but not in the first layout. A change of the other squares late in the fill breaks the finished fill of the mirror area [M1-S1].

## Layer by layer
- Berry: in a stack of entries, start at its top or bottom and add one layer after another, never with gaps [M1-S1].
- A theme row through the stack goes in at once. With the theme on row 4 of a stack of five, fill row 5, then go upward from row 3 [M1-S1].
- At each layer, look at the crossing slots that look short of words. When a layer has too many candidates, fix one or two letters that leave the crossings many words [M1-S1].
- If the stack cannot be finished with any of the words the crossing slots allow, Berry's conclusion is that the entry of the previous layer was a poor choice [M1-S1].
- Stuck halfway: mark each square as vowel or consonant by the slots that force it, and see which slot is overloaded [M1-S1].
- Rosen and Kurzban: choose the letters first, then the whole words [M1-S2].

## In the app
- Nothing in the app sizes an area.
- With `Fill check` on in the rail and no dead end, a line under the grid gives the letters the selected empty square can hold: "This square can hold: A E I O". A letter left out would block the grid or, at an entry's last empty square, finish no word of the lists. "No letter fits here." is a dead end that the line above it did not find. With "can hold at least" the time ran out, and letters may be missing.
- To work by words, select an entry and read its list: the list headed "Words for" and the entry's number and direction in the Search panel gives words that fit, best first, with the score and what the crossings would keep ("leaves N"). A click writes a word. The list holds only words that were tried in the grid and did not block it; a word in it is one for which no dead end was found, not a promise. While it says "Trying the words…", the trials are running; the line above the list then says how many were tried, kept and would block, and how many are not tried yet. `Check more` tries the next ones and adds those kept to the list.
- The counts in the squares, with `Fill check` on in the rail, give the words left of each open entry after every word. The `TIGHTEST` line in the rail names the one with the fewest.
- `Undo` takes back the last edit. `Save grid`, under another name, keeps a state to come back to. The grid on screen is then the new one; the one under the old name stays as it was.

## What goes wrong
- Giving a size as a measurement: no tool returns one.
- Filling a stack from the middle, or leaving gaps between the layers.
- Adding cheaters to the first layout.
