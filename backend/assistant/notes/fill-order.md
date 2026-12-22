---
name: fill-order
when: The pattern is done and the constructor asks where to start the fill, which area or entry comes first, or how to go on.
sources: [M1-S1, M1-S2, C-7]
---
# Where to start the fill, and what comes next

## Procedure
1. Read the grid's state in the message: the open entries with the fewest words left, what the check found, the selected entry. If the pattern is not done, a dead end is usual and means little: say so and see `black-squares`; the order of the fill waits for the pattern. If it is done and the state reports a dead end, see `fill-dead-end` first.
2. Call `grid_report` with no squares for `left` and `fits` of every open entry. Both count the words that `counted` names: say which when you rely on one.
3. Name the entry to fill first by the rules below, by its number and direction, and say which rule chose it. If the constructor asks about an area, apply the rules to the entries inside it.
4. Name the entry that comes next by the same rules: they apply again after every word, so read the counts again.
5. Send the constructor to the app's list for each choice: see the section on the app below. You cannot list the words that fit one entry, so name none of your own. When the constructor asks you to fill a whole corner or area, see `fill-area`.
6. Offer no order as the only one. Say that the sources differ where they do, and that the constructor decides.

## Hardest first
- Berry: the hardest slots first [M1-S1]. His three rules: the slot with the fewest possible words; slots that already hold letters before empty ones; longer slots before shorter ones. They are applied again after every word [M1-S1].
- Berry: only the slots that look unpromising need counting [M1-S1].
- Rosen and Kurzban: attack first the corner that looks hardest, to learn early whether the fill is going down a blind alley. They take the corners in turn, the largest and most troublesome first [M1-S2]. The trouble tends to come in this order: the longest entries that are not theme, then the bridges between corners, then the largest corners [M1-S2].
- Gaffney starts in the centre, where his theme entries meet [C-7]. That is another way, not the rule: say whose it is.

## Not corner after corner
- Berry: do not go from one corner to the next round the grid. Fill the hardest areas first, even when they do not touch [M1-S1].
- Berry: the edges of the small areas that the black squares make are the places to stop. When a long entry joins two areas, fill the first so that the entry keeps several words [M1-S1].

## A first fill that works is not the best
- Berry: a constructor who has looked at one fill cannot say it is the best [M1-S1]. Rosen and Kurzban say both: do not let polish delay the first fill, and do not settle, refine as you go [M1-S2].

## In the app
- The `TIGHTEST` line in the rail names the open entry with the fewest words left; a click selects it. The counts in the squares give the words left of each open entry, in its first square, while `Fill check` is on in the rail; an entry with many words left shows none.
- With the Search tool open, select an entry: the list headed "Words for" and the entry's number and direction shows words that fit it, best first, each with its score and what its crossings would keep ("leaves N"). A click writes the word into the grid. The list holds only words that were tried in the grid and did not block it: a word in it is one for which no dead end was found, which is not a promise. While it says "Trying the words…", the trials are running. The line above the list then counts them, as in "81 tried: 1 kept, 80 would block. 3,098 not tried yet."; while words are not tried yet, `Check more` tries the next ones and adds those kept to the list. If it says "The words could not be checked.", `Check more` asks again.
- `Undo` takes back the last edit. `Save grid`, under another name, keeps a state to come back to. The grid on screen is then the new one; the one under the old name stays as it was.

## What goes wrong
- Starting from the `TIGHTEST` line as if it were the whole answer: it is one entry of the grid, counted with the words the box under the grid sets.
- Naming a word that no search of yours returned. For one entry, the list in the app is the place for words.
- Giving Berry's rules as the order of every constructor.
