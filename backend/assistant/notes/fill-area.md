---
name: fill-area
when: The constructor asks you to fill a corner or an area of the grid, for words that finish one, or for another fill of it.
sources: [M1-S1, M1-S2]
---
# Filling an area

## Procedure
1. Read the grid's state in the message: the area chosen on the grid, the minimum score the check counts, and whether the grid is a dead end already. With no area chosen, take the rectangle from the constructor's words. If they name none, ask for one: rows and columns, or a drag on the grid.
2. Call `search_area` on it, with nothing kept and nothing left out, unless the constructor asked for a word or against one. Read `outcome` first.
3. With fills, read every word of each, the crossing ones too. The search takes any word of the lists at the minimum score: it does not know a good word from a poor one. That judgement is yours, and it is what the constructor asks you for.
4. If a fill is good but for a word or two, search again: those words in `without`, the best word in `keep`. Two or three searches are enough. Then stop and say what is left to dislike.
5. Say which fill you would take and why, by its best words and its worst one. If all are poor, say so. The constructor decides: a click writes the fill, and `Undo` takes it back.

## What to look at in a fill
- What they share. The fills differ in the longest entry while they can: when two are one short word apart, the rest of the area may have few other ways. Say so, and do not weigh them as different fills.
- The worst word, before the best. A fill is remembered for the entry nobody knows.
- Two names that cross, or a name that crosses a word few people know: a solver who knows neither is stuck at that square. Name the square.
- Abbreviations, plurals and word parts: one is usual, several in one corner are a weak corner.
- The score is the list's. A high one is no proof that a word is good, and words of three and four letters score low in some lists whatever they are.
- Berry: a constructor who has looked at one fill cannot say it is the best [M1-S1]. Rosen and Kurzban say both: do not let polish delay the first fill, and do not settle, refine as you go [M1-S2].

## When there is no fill to show
Say which of these it is, in the words of `outcome`.
- No word fits an entry, with nothing kept and nothing left out. Name the entry. Offer a lower Min Score, any score for short entries (`except in entries of up to`, under the grid) when the entry is short, or a black square near it.
- No fill exists: every word was tried. That is a proof for these lists, this minimum and the words you kept. Name the entry in `tightest`. The search then tried by itself what would free the area, one change at a time, and `outcome` names each that does: a word to take back, a black square with its mirror, a lower minimum, and a theme word only when neither of the first two does it.
  - Each of these ways out has a fill, which proves that the area can be filled that way. Weigh them by their cost: a black square changes the pattern on both sides, a word taken back is work undone, a lower minimum lets weaker words in. Read the words of the fill before you prefer one.
  - Where `outcome` says that none of a kind frees it, that is a proof too, for what the sentence names and no more: the words that cross the area, the black squares inside it that erase no letter, every lower minimum down to 0. Where it says that not every way was tried, nothing is proved. Where it says nothing of a kind, there was none to try.
  - With no way out at all, offer what the search does not try: a word or a black square farther out, a square whose mirror holds a letter, or two changes at once. Or offer another list, or a smaller area.
- The time ran out with nothing found. Nothing is proved. Take a smaller rectangle. Or ask the constructor for a word they would like in `differ_in`, the longest open entry, and search again with it in `keep`: such a search ends much sooner, often with a proof for that word.
- A word you kept or left out stands in the way: `outcome` names it with the entry it leaves without a word, or with the dead end it leaves. That says nothing against the grid. Search again without that demand.
- The grid is a dead end already. No fill of the area can help until that is mended: name the entry, and see `black-squares`.

## What goes wrong
- Saying that a corner cannot be filled when the search only stopped.
- Taking a fill for a promise about the rest of the grid. No dead end was found after it: that is all.
- Reading out the words of all the fills: the cards show them.
