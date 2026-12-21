---
name: placing-theme
when: The set is chosen and the constructor asks where its entries go in the grid, in which rows, at which edge, or in which order.
sources: [M1-S1, M1-S5, C-4, C-5, C-6, C-9, C-11]
---
# Placing the theme entries

## Procedure
1. Call `theme_report` with no candidates for the lengths and pairs. If an entry that is not to go in the centre has no partner, see `repair` first: the pattern is symmetric, so each entry needs one of its length in the mirrored place.
2. Read the grid's state in the message to see what is in the grid already: the theme words on the grid, and whether each is marked. Work around what is there, and say if it stands in the way. Call `grid_report` only for what the state does not give.
3. Propose one arrangement, entry by entry: the row, the edge it touches, and why. Offer a second only if the first has a real drawback.
4. Say what black squares it forces, so that the constructor can weigh it. Then give the steps in the app.

## Where they usually go
- The first entry. Berry: in published grids almost always row 3, else row 4, hardly ever row 1 or 2 [M1-S1]. Steinberg and Last, and Weyer, also give row 3 [C-11, C-6]. Its partner then goes in the third row from the bottom.
- Entries of 12 to 14 letters, on a grid 15 wide. Berry and Weyer: row 4 [M1-S1, C-6]. Berry counts what row 3 would cost in black squares, both ends of the grid taken together: 6 for 14 letters, 12 for 13, 18 for 12 [M1-S1]. An entry of 15 letters costs none and may go in row 3.
- The edge. Berry and Weyer: against the left or the right edge, and the partner against the other [M1-S1, C-6]. In mid-row an entry forces black squares on the border [M1-S1].
- The entry with no partner. It goes in the middle row, centred, with as many black squares at one end as at the other. Its length must be odd on a grid of odd width [M1-S1, C-6]. Salomon also puts an extra theme entry of 5 or 7 letters there [C-5].
- Apart. Berry, and Steinberg and Last: as far from each other as they can be, since a cluster is harder to fill [M1-S1, C-11]. Dodge once did the reverse, to avoid long entries that are not theme [C-9].
- Across or Down. Berry: Across reads more naturally, and three entries that run the same way go Across. Four entries of at most 11 letters can go two Across and two Down, in a pinwheel round the centre [M1-S1]. Salomon, for 21 wide: a few Down often helps [C-4].
- Crossing. Salomon and Weyer: theme entries that cross make the fill harder [C-4, C-6].

## Which entry in which place
- Of the entries that could go first, take one of a convenient length [M1-S1]. If it would cut row 3 into many three-letter entries, put it elsewhere [C-11].
- Keep J, Q, X and Z away from the middle, where theme entries sit close together [C-11].
- Entries of one length can trade places freely. Choose by the letters that line up above each other: a column through two theme entries has both letters fixed [M1-S1].
- If the entries have an order of their own, editors may expect it from top to bottom [M1-S5]. For a revealer, see `size`.
- 11 wide: no source here gives a row. Say so. 21 wide: Salomon works from rows 3 and 19 [C-4].

## In the app
- In the Theme panel, under Set: Find placements, then Apply This Placement on the row wanted. That writes the entry and locks its letters.
- If the row wanted is not offered, type the entry in that row on the grid, then press Mark as theme word under the grid. That locks its letters.
- Keep Symmetry on. Black squares come next: see `black-squares`.

## What goes wrong
- Calling an arrangement sure. Berry: his rules are advice, many good grids break them, and nearly every well-chosen arrangement can be filled [M1-S1]. The proof is the fill.
- Judging by the fill check at this stage: with no black squares yet, long entries make a dead end almost every time.
