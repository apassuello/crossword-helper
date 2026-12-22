---
name: full-grid
when: Every square is filled and the constructor asks whether the grid is good or what to look at before the clues.
sources: [M1-S1, M1-S2]
---
# The full grid, before the clues

## Procedure
1. Read the grid's state in the message: the finished entries in no ticked list, and where each theme word stands. Then call `grid_report` with no squares for every entry with its letters, and `in_lists` and `theme` for the finished ones. If entries are still open, the grid is not full: say so, and see `fill-order`.
2. Say that a full grid is not finished. Berry: look once more for mistakes [M1-S1].
3. The theme entries first. Read them again in the grid against the set: a letter may have changed without being noticed [M1-S1].
4. Repeated words. Read the entries of the report and name any word that stands twice, saying that you read them off the report: no tool of yours checks repeats. Berry: repeated words slip in [M1-S1].
5. A finished entry with `in_lists` false and `theme` false is in no ticked list: name it and ask. It may be a stray or mistyped letter, or a word the constructor chose.
6. The three worst entries. Berry: find the three worst entries and see whether a small change removes them [M1-S1]. Your tools give no score for a finished entry, so do not rank them as if they did. Ask the constructor which three entries they like least, or point to entries that look like the faults of a first fill and say that this is your reading: common letters, abbreviations, odd words and partials [M1-S2]. Rosen and Kurzban say to improve the worst corners one by one [M1-S2].
7. For each entry to change, send the constructor to the app's list: see the section on the app below; a full entry must be cleared first. Name no word. Say that one change can ripple through a region [M1-S2].
8. Change nothing. The constructor decides. Berry: keep a passable fill as a backup while looking for a better one [M1-S1].

## In the app
- `Verify words` in the bar above the grid checks every word against the ticked lists and flags those in no list; a word that is in a list passes at any score. It does not rank entries and does not look for repeats. A theme word may be in no list on purpose.
- A replacement: the list in the Search panel shows words only for an entry with an empty square, and says "This entry is full. Clear it to see words." for a full one. Clear the entry, select it, and read the list headed "Words for" and the entry's number and direction: it gives words that fit as the grid stands and did not block it when tried, best first, with the score and what the crossings keep ("leaves N"). A click writes one; `Check more` tries the words not tried yet.
- `Undo` takes back the last edit. `Save grid`, under another name, keeps the fill that passes before a change. The grid on screen is then the new one; the one under the old name stays as it was.

## What goes wrong
- Calling a grid good because no flag shows: `Verify words` is a check against lists, not a judgement of the fill.
- Ranking entries by a score you were not given.
- Changing one entry and not looking at the crossings.
