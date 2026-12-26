---
name: fill-dead-end
when: The pattern is done and an entry has no word left, or the fill only works with words the constructor would not use.
sources: [M1-S1, M1-S2, B-C03, C-2, C-9, C-43, C-45]
---
# A dead end in the fill

## Procedure
1. Read the grid's state in the message, then call `grid_report` with no squares: `refuted` and `dead_entry`. If the pattern is not done, a dead end only says so: see `black-squares`.
2. Say what the check says and no more. `refuted` true: the grid cannot be filled as it stands. `dead_entry` is the first entry the proof left without a word, not always the one at fault. Both count the words that `counted` names. At any score, a fill that works only with words the constructor would not use is not a dead end to the check; with a minimum, words of a lower score may still fit the dead entry.
3. Start with what every source shares: take back the constructor's own latest words first, newest first, around the dead entry, and keep the theme entries for last. In the app that is `Undo`.
4. If that does not free it, or the trouble is weak words and no dead end, offer the ways below. No source gives one order for all of them, so claim none. Say whose each way is and where the authors differ; the constructor chooses.
5. A way that changes black squares: try it with `grid_report` as `black-squares` has it, and quote `refuted` and `dead_entry` from that try. A way that changes theme entries: see `repair` for a length. Two that change places: try the swap with `grid_report`, the two words in `swap`, before you propose it; the section on the app below has the rest.
6. Where a word must be chosen, send the constructor to the app's list: see the section on the app below. While the grid is a dead end the list shows no words, so take words back first. Name no word.

## What the sources share, and where they differ
- Shared. Except for theme entries, do not grow attached to any entry: it may be replaced [M1-S1]. CrossFire's manual: the rest of the puzzle may be reworked several times while the theme entries stay relatively undisturbed [C-43].
- Different. Rosen and Kurzban change long words before the black squares. Berry and Leban reach for a cheater or a few squares first.

## The ways
- Rosen and Kurzban, in their one ordered passage, a nine by nine exercise: discard the last choice made, which was probably but not necessarily the best, for the next one; when every choice there is used up, go one choice further back. Then replace a long word; when those are used up, replace another long word; when no long word is left, change the diagram [M1-S2].
- Rosen and Kurzban, a list of questions with no order: should squares be added, moved or deleted; should a theme answer be reworded; should two theme answers swap; should the diagram be larger [M1-S2].
- Berry, with no order among them: use the weak entry or not; add a cheater and look again; near the start of the fill, rearrange the grid slightly. Squares freely while the fill is young, cheaters at any time [M1-S1].
- Berry, for a slot with nothing: a partial phrase for a short one, two words put together for a long one [M1-S1].
- Berry, in a stack that will not finish: the entry of the previous layer was a poor choice. See `open-corner` [M1-S1].
- Leban: move a few black squares, or swap two theme entries of equal length [C-2].
- Weyer: change earlier choices with Undo or an earlier saved version, or move theme entries and tweak the grid [B-C03].
- Dodge: redo the section before; a new entry is allowed, in no list; in the end, a new grid [C-9].

## Weak words, no dead end
- Berry: do not accept the first fill that uses an obscure word; look for a second. If it is the only one found, consider using it, or not. Other ways: a cheater, or, near the start of the fill, a slight rearrangement [M1-S1]. The more easily an area fills, the more to ask of its fill [M1-S1].
- The score. Only Ingrid's FAQ places it: black squares first, then a lower required score [C-45]. Say whether the counts you were given are at the constructor's minimum: `counted` names it when the box under the grid is ticked.

## In the app
- The line under the grid says "the words run out at 23 Across" and may add finished entries whose taking back would free it. It names the first entry the proof emptied, not necessarily the one at fault, and names no entry to take back when no single one is enough. It may also name squares of that first entry: with one of them black, and its mirror, the check finds no dead end any more, which is no promise of a fill. The constructor adds the square.
- Select the entry and open Search: the list headed "Words for" and the entry's number and direction shows words that fit and did not block the grid when tried, best first, with the score and what the crossings keep ("leaves N"). Click one to write it; `Check more` tries the words not tried yet. While the grid is a dead end it shows no words: it says "Free 23 Across first.", with the dead entry's own number, or that the grid can't be filled as it stands. Take words back with `Undo` until the line under the grid reads "No dead end found.", then use the list. When every word would block the grid, the list says so.
- Two theme words change places in one click, and neither of the two is cleared or typed again: select one of them on the grid, in the direction it runs, open the Grid tool, and under `Repair moves`, on the line `Swap … with:`, click the other. The line is there only when both are marked as theme words, both are complete and they have the same length; the grid's state says where each theme word stands and whether it is marked. Their clues go with them, and one `Undo` takes the swap back. The app refuses, with a message that begins "Not swapped", while a crossing entry whose letter would change holds letters of its own beside those of marked words, or is itself a complete marked word. Nothing changes then, and the message names up to three of those entries and how many more there are: the constructor clears their other letters first, and unmarks a theme word among them. In a grid already filled around the two words, expect that and say so; the message, and `blocked` in a try, are the list to go by, not your own reading of the rows. Two theme words that cross each other swap only when the square they share keeps one letter for both. A swap withdraws an autofill result that is still on offer.
- `grid_report` tries such a swap on a copy of the grid, by the same rules: give it the two words in `swap`. When `done` is true, quote `refuted` and `dead_entry` from that try; no dead end found is no promise of a fill. When `done` is false, the app refuses the swap as well: `why` gives the reason, and `blocked` the entries in the way. Say those. Two words that cross and disagree on the square they share cannot be swapped, whatever is cleared. A swap and black squares cannot be tried together, so say nothing of the two together. The try shows no card: the constructor makes the swap in the Grid tool.
- `Undo` takes back the last edit. `Save grid`, under another name, keeps a state to come back to before a try. The grid on screen is then the new one; the one under the old name stays as it was.

## What goes wrong
- Giving one order as the answer, or Berry's early-or-late rule as a law.
- Taking back theme entries first.
- Naming the entry in the line as the cause.
