---
name: black-squares
when: The constructor asks what to do next in the grid, where black squares go, whether the pattern is sound, or why nothing fits any more.
sources: [M1-S1, M1-S2, C-2, C-4, C-6, C-9, C-11, B-C03]
---
# Black squares

## Procedure
1. Read the grid's state in the message: which theme words are on the grid, whether it is symmetric and in one piece, the entries under three letters, the counts against their maximums, and what the check found. Then call `grid_report` with no squares for the entries whose `fits` is 0.
2. If the set has entries that are not in the grid yet, say that they go in first, and see `placing-theme`. The black squares come after them in every account here.
3. Say where the grid stands: theme entries just placed, pattern under way, pattern done, or filling under way.
4. Choose the next two to six squares by the order below. Try them in one call. Keep those that leave no entry under three letters and lower the number of entries with `fits` 0. Try others if not.
   To move a square, or to take one out, try it too: `open` has the black squares to open, `squares` those to black, in the same call. Read `removed`, `refused` and the dead end of that try before you propose it.
5. Propose them with the reason for each pair, and say what comes after them. The constructor decides.
6. A finished entry with `in_lists` false and `theme` false may hold a stray or mistyped letter: name it and ask.

## What each square forces
- A square in the second or third row makes the squares above it black too, or they would leave an entry of one or two letters. The same holds at each edge. From the fourth row on, three letters fit above it.
- A theme entry that stops short of the edge takes a black square at its end. A 10-letter entry from the first column of row 3 takes row 3, column 11, and then rows 1 and 2 of that column. The mirror squares are rows 13, 14 and 15, column 5, on a grid 15 wide. Leban calls these the forced squares and places them first [C-2].

## The order: the accounts differ
- Edges first. Berry starts with the fingers, the short straight runs that enter from an edge: for a first grid two on each side, four or five squares apart. One on a side leaves the grid much more open and harder to fill [M1-S1]. The 1995 handbook goes on from the fingers to the rows and columns beside the theme entries, and ends near the middle [M1-S2].
- Middle first. Leban, after the forced squares, goes to the middle, then outwards, and breaks up the long rows at the edges last. He offers it as the easiest way, not as a rule [C-2].
- Name the order you follow and whose it is. With long theme entries already across the grid, start where most entries have `fits` 0.

## Where a square helps
- Letters. Berry, Steinberg and Last: set it so that a crossing entry begins with a hard letter such as J or Q and does not end with one [M1-S1, C-11]. X is good anywhere but first, and few words end in U or I [M1-S1]. Put a square under a letter that many words end with [C-11].
- Crossings of two theme entries. Such an entry has two letters fixed, so its `fits` should be many, not a handful [M1-S1]. Salomon, for 21 wide, avoids long entries that cross three theme squares [C-4].
- White areas. Berry: four by four is easy to fill, five by five takes work, more is risky [M1-S1].
- Shape. Diagonal runs are easier than straight ones [C-2, M1-S2]. Leban: a 15-wide grid mostly falls into nine sections joined by two or three longer words, and no section has only one way in [C-2]. Berry: the grid is weakly joined if one more pair would cut it in two [M1-S1].
- The centre square mostly stays white [C-2].

## Counts
- Use the report's `usual_limits`. Berry tells a beginner to stay close to the maximum number of words: more words are easier to fill than fewer [M1-S1]. Leave room in the counts for the squares still to come.
- A cheater is a square that shortens two entries and adds no word. Berry and Leban leave them out of the first pattern and add one only where the fill fails without it [M1-S1, C-2].

## When nothing fits
`refuted` says so; `dead_entry` is one entry without a word. Early on it only means that the pattern is not finished. Once the pattern is done, or while filling, offer these, the least work first. That order is ours.
1. Take back the last words placed around the dead entry [B-C03].
2. Move a few black squares near it [C-2, C-6]. Try the move with `open` and `squares` in one call before you offer it.
3. Add a cheater there [C-2].
4. Let two equally long theme entries trade places [C-2, C-6].
5. Change the ending of a theme entry, and so its length [C-6]: see `repair`.
6. Begin the pattern again. Dodge dropped a grid after hours of work and began anew without the entry that had no partner [C-9].

## What goes wrong
- Reading `refuted` false as a promise. Salomon: a grid that a program can fill may still not fill well [C-4].
- Breaking up every long row at once and running out of words or squares before the middle is done.
- Taking one author's order as the rule.
