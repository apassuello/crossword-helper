# Counts on the grid, filling an area, safer theme placement (plan, approved 2026-12-18 11:36, no code)

**Goal.** Three things picked by Arthur in the coordinator's tab on 2026-12-18 at 11:17, relayed: "let's go with 1 and 2 I guess" (the
area fill, the counts) and "maybe throw 4 in the mix" (placement). The roadmap lines they come from are Claude's proposal, not his ruling
(`docs/roadmap.md`, its status line). The order below is mine. Printing, which his Jan 4 words were about, he set aside at 11:14
("I would like to focus on something other than the printing"): it stays unplanned.

**Order advised:** A counts (small), then B area fill (medium), then C placement (small, if wanted). A is cheapest and makes B easier to
aim. If he places the theme entries before B is done, C goes before B: say so.

## Five questions, answered 2026-12-18 11:36: "go with the defaults" to "Do you accept the page with 1A 2A 3A 4A 5B, or which letters do you change?"

Read as 1A 2A 3A 4A 5B, the advised option of each row, with the defaults below. The partner slot stays left out: he did not say what it should do.

| | What it decides | Options, the advised one first |
|---|---|---|
| 1 | How the counts show on the grid | **1A** a small number in the first cell of each open entry that has fewer than 100 words left; roomier entries show nothing; an entry with one word left is highlighted. On a half-filled 15x15 that was 16 numbers of 47 open entries with `crossword_nexus.dict` (22 with `comprehensive.txt`); on an empty one, none (every entry had 4,354 words or more). The limit of 100 is mine and easy to move. **1B** every open entry, always ("4k" for thousands): complete, and crowded when it matters least. **1C** nothing on the grid, a "Tightest entries" list in the rail: cheapest, but not what the row said. |
| 2 | The September spec's decision 21, lifted twice by name (fill check, ranked list) and for nothing else | **2A** lift it for both: the counts are read off the same check, in the same answer, and the area fill takes its starting words from the ranked list. **2B** keep it: the counts then come from the older pattern-only count (`analyze`), which ignores crossings and overstates, and the area fill starts from words in plain score order, more of which will fail. |
| 3 | How he says which area to fill | **3A** press "Fill an area" in the Autofill panel, drag a rectangle on the grid; the empty cells inside are the area. **3B** no drag: the area is the selected entry with the entries crossing it. Less to build, less control. **3C** the app cuts the grid into sections itself (CrossHatch's way) and he clicks one: no gesture, but its sections may not be his. |
| 4 | How the alternatives show | **4A** in the grid itself, as grey letters in the area, with "1 of 3", previous and next, Accept and Discard. He sees each against its crossings. **4B** small pictures of the area side by side in the panel: all at once, without the surroundings. |
| 5 | Placement, his "maybe" | **5B** the small part: suggested placements the proof shows impossible are left out, with a line saying how many ("3 placements left out: they would block the grid"), as the ranked list does; typing on a locked theme letter says why nothing happened. The suggestions appear once checked, not before: ruling K (2026-12-16) keeps an Apply button out of reach until the app knows, and this follows it. **5A** nothing now: Apply already adds the end blocks with their mirror squares and locks the letters, and a placement that kills the grid already turns amber right after Apply, one Undo away. **5C** the whole row, with the placement code moved into the command line (issue #18): large, and mostly invisible. |

One thing only he can answer, if he takes 5B or 5C: what "the partner slot follows" should do. No document defines it. My guess: after
placing an entry, its mirror slot is shown as reserved and the set's entry of the same length is offered there. Left out unless he says.

## A. Counts on the grid

**What he sees.** Each open entry with few words left carries its count. The rail has "Tightest entry: 23 Across, 3 words"; a click
selects it. The rail's figures read "Words 76 / 78", "Black 36 / 38", "3-letter 18 / 20" for a 15x15, in the warning colour when over.

**Defaults**
- The count is the fill check's: words still possible after every crossing is taken into account, words of any score, lists ticked under
  Autofill. Words already in the grid are left out, as the ranked list leaves them out, so the two figures agree. (Compared on 4 entries,
  equal; none had a used word among its candidates, so that case is for the tests.)
- A full entry shows nothing. While the grid has a dead end, the dead entry is amber and no entry shows a number: the ranked list shows
  nothing then either, and counts in a grid that cannot be filled mean little.
- "Tightest" is the fewest words left, ties in reading order. Decision 6's row gets a dated sentence, as it did for the word list.
- Words are entries of three letters or more, the figure the limit is about. Today the rail counts two-letter runs too and the server
  does not; one count, from the command line, replaces both.
- A size with no limits (not 11, 15 or 21) shows the plain counts.

**Build** (one session, tests first, one review at the end)
1. `check-fill` gains the counts in its answer: one per open entry, from `FillCheck.word_masks`. Adapter and route pass them on.
2. The `validate` command (it has `GridValidator.get_grid_stats` and the limits) gives the three counts and the limits; the route passes
   them on in place of its own count, and the rail reads them.
3. Screen: numbers in `CrosswordGrid`, the rail line and its jump (`setSelectedCell`), with `useFillCheck`'s rules for late answers.
4. Browser check on a 15x15; `CLI_SPEC.md`, `openapi.yaml`, the user guide.

## B. Fill an area with choices

**What he sees.** He drags over a corner and presses Fill. The area shows a first fill in grey, then more, up to three. With his list
each run took 8 s or more as measured, most of it loading the list; loaded once, the wait for the first is the unknown this build measures
first. He steps through them, accepts one (one undo step) or discards all. Nothing outside the area changes. An entry that leaves the
area is filled only inside it: its other cells stay empty, and the ranked list then shows what still fits it.

**Defaults**
- How it works underneath: for each of the best-ranked words of the area's longest entry, today's `fill` runs on the whole grid with
  every letter already there held, and only the area's letters are kept. So each alternative comes with a complete fill that exists.
  No change to the fill algorithms.
- Every letter in the grid is held, including ones an earlier autofill wrote. (Today a later autofill may change those.)
- Three alternatives, each differing in the longest entry. Fewer if fewer are found; "No fill found for this area" if none.
- A time limit per attempt; a starting word that fails is dropped silently and the next is tried.
- Cancel stops the run and keeps the alternatives already shown. Any edit to the grid while alternatives show discards them.
- Accepted letters are autofilled letters, shown as such: a later whole-grid autofill may change them, a later area fill may not.
- Whole-grid autofill stays as it is, below the new button. The minimum score and algorithm set there apply here too.
- If the code under `fill` is retired later (the September spec's word, ADR-0004's open trigger), this command's inside changes, not the screen.

**Build**
1. Command `fill-area` (cells in, alternatives out), in one process so the lists load once; adapter, route.
2. Thin path to the screen with 3B's area (selected entry and its crossings): Fill, grey preview, Accept, Discard.
3. The drag rectangle (3A), then previous and next.
4. Browser check with `crossword_nexus.dict` on a themed 15x15; documents as in A.

**Stop rule.** After step 1, timed with `crossword_nexus.dict` on a themed grid: if the first alternative takes more than 15 s or fewer than
two come within 45 s, stop and report before step 2. The next step is then a search limited to the area's entries, which is solver work.

## C. Placement (only if 5B)

**Widened and next, ruled by the owner 2026-12-19 ("1b 2a").** A dry run of one 15x15 on 2026-12-18 showed that this part, as
approved, does not reach the fault the constructor meets: the proof refuted none of the suggestions saved from the empty grid,
though most of them leave entries under three letters, which the proof does not consider. The cause is the score in
`_score_placement` (`backend/core/theme_placer.py`). So, besides what is written below: positions that leave such short entries
rank last, the penalty for starting at the edge goes, and "Apply All" says what it skipped and what it left. This beat sending
the set's pairs and its centre entry as well (larger), building the part as first approved (the fault stays) and building
nothing (placing by hand works). It comes before a page that prints the clues, which he ranked after it.

**First approved, dropped 2026-12-19 ("1A").** A command that says which suggested placements the proof refutes, and a list
that leaves them out: before the black squares are in, the proof refutes good places too
([why](../../out-of-scope/theme-placements-left-out-by-the-fill-proof.md)).

**As built, 2026-12-19** (his "1A 2A" at 18:46). The suggestion code stays in the backend (issue #18 stays open).

- A place is ranked by what it costs the grid, worst first: a parallel entry on the very next line, entries left under three
  letters, running down, how near the parallel entries are within three lines (`ThemePlacer._try`); then by score. The
  edge penalty is gone.
- "Apply All" takes the words' first suggestions, chosen together: as many words as a bounded search finds room for, then the least cost. "2A": "leave at
  least one row or column between parallel entries when they fit".
- The builder's choices, not ruled: more than one line between when there is room, after the owner's own three entries of 15
  letters went into the three middle rows the same evening; and across before down. With them the dry run's theme comes out
  as two mirrored pairs around the centre entry.
- A word already on the grid keeps its place. Before, it was offered a better one, and "Apply All" would have put it in twice.
- The message starts "Placed 3 of 5 theme words", then what was skipped and what was left, and is green only when neither.
- A key on a locked square says that it is locked and how to unlock it.
- Not carried: the set's pairs and its centre entry. Seven entries on an 11x11 all go in, some of them side by side.

## Measured 2026-12-18, between 11:21 and 11:30, one run each unless said

Scripts in `.handoff/drafts/2026-12-18-trials/`, on `main` @ `67d1713`, `data/grids/example_15x15.json` filled once by `fill` then
blanked in part; another session's app may have been running.

| | `comprehensive.txt` | `crossword_nexus.dict` |
|---|---|---|
| Fill check with a count per entry, in one process (median of 15) | 6 to 20 ms, plus 0.2 to 1.1 ms counting | 11 to 35 ms, plus 0.6 to 4.0 ms counting |
| Counts, empty grid: smallest, median, largest | 1,716 / 4,479 / 8,054 | 4,354 / 22,709 / 60,068 |
| Counts, bottom half blank: open entries, of which under 100; largest | 47, 22; 8,039 | 47, 16; 48,947 |
| One corner blank, rest full: `fill`, three runs | 0.55 to 0.63 s, the same fill each time, 0 cells changed outside | not run |
| Bottom half blank: whole `fill` | 0.8 s | 8.5 s, of which 0.9 s solving |
| Same, corner's 8-letter entry seeded with each of the 5 best-ranked words (ranking: 0.2 s; 3.3 s) | 2 filled (0.7 to 0.8 s), 3 failed after 15.7 s | 5 filled (8.2 to 14.2 s each) |
| Different fills of the corner, the unseeded one included | 4, one of them from a failed run | 5 |

- So running `fill` again gives no alternative; seeding gives them. With the scored list most of each run is loading it.
- A ranked word that the proof did not rule out can still fail to fill (3 of 5 with `comprehensive.txt`): hence the time limit.
- This rests on one grid and one corner, whose surroundings the same solver had filled: the kindest case.
- Not measured: one process loading the list once; a real themed grid; whether these fills are good (EHEH, BTLS appeared); 21x21; the drag.

## Traps
- The app sends as held only the theme letters and the ones he typed (`lockedCellsOf`, `src/hooks/useAutofillMachine.js`): autofilled
  letters are free. The area fill must send every letter as held.
- An alternative can be lost because some other part of the grid would not fill in time, not because the area is hard.
- `fill` with no `-o` writes its input file: the command works on copies.
- A count is not a promise: an entry showing 12 can still have no word that leads to a full grid.
- `POST /api/grid/apply-black-squares` clears the theme lock (`backend/api/grid_routes.py`); one search of `src` found no caller. Not touched here.

**Later:** letters every candidate shares; what a choice forces elsewhere; another word for a full entry; the walkback; the review list;
words rejected or approved for good; the partner slot; moving placement into the command line.

## Found at the build's start, 2026-12-18 (the page above is as approved)

- A, build step 2: `validate` prints text and `GridValidator.get_grid_stats` has neither the limits nor a
  three-letter count. The limits are in `cli/src/core/profile.py` and the three-letter count is inside
  `GridValidator.limit_warnings`. The route `POST /api/grid/validate` already imports both and already
  answers with `word_count` and `limits`; the app reads neither. So step 2 adds no command line call.
- A, what he sees: the rail has no "3-letter" figure today, so that figure is new, and the rail cannot select
  an entry yet.
- A, defaults: during a dead end the ranked list shows a line ("This grid is a dead end."), not nothing.
- 5B: ruling K's own words are "They are hidden, and show again when the list that placement takes is the
  same" (milestone 1 spec); the Apply button sentence is its reason, in
  `docs/out-of-scope/theme-suggestions-greyed-while-checking.md`.
- 1A, "an entry with one word left is highlighted": built as the count itself in the accent colour and
  bold. The entry's squares are not shaded: amber is the dead end's, and late in a fill many entries have one
  word left. The builder's reading, not ruled; the review of the branch pointed out the difference.
- The count's answer also names the tightest entry, so the tie rule is in one place (`tightest_of`,
  `cli/src/core/fill_check.py`).

## B, after step 1: the stop rule's timing and the ruling on it, 2026-12-18

- Measured 2026-12-18 between 14:45 and 14:58 with `crossword fill-area` at `157da84`, `crossword_nexus.dict`, the
  repair engine, on a 15x15 with three long entries placed and the rest empty, other sessions running (load
  average 4 to 6, so upper bounds). Each alternative's `seconds` is when the command found it.
  - South-west corner (rows 10-14, columns 0-5), saved index, three runs: first found after 10.5 to 11.1 s, second
    after 15.7 to 17.0 s, third after 20.4 to 22.4 s. North-east corner, three runs: 7.1 to 7.3 s, 9.2 to 9.4 s,
    10.7 to 10.8 s.
  - No saved index, south-west, one run: first after 20.7 s. The fill check saves that index after an edit, so
    the app should not meet this case; read from `_ask_about_grid`, not tried in the app.
  - `comprehensive.txt`, south-west, one run: found after 9.8 s and 11.5 s, then four starting words failed at
    15 s each and the command answered after 71.8 s. Under repair a starting word with no fill runs out its time.
- The rule holds by when an alternative is found and fails by when the command answers, since step 1's command
  prints one object at the end.
- **Ruled by the owner, 2026-12-18 15:01, "A":** the alternatives are handed to the screen one at a time, the
  first in grey as soon as it is found, and Cancel keeps those shown. It beat one reply at the end, which is
  what step 1 built and which would have sent B to a search limited to the area. So step 2 also makes the
  command print each alternative as it is found and the route pass it on as it comes.
- Step 1's defaults, the builder's, shown to the owner with the question and not overruled: the starting entry
  is the one with the most cells of the area, then the longer, then the first in reading order (the page says
  "the area's longest entry"); two alternatives never show the same letters in that entry inside the area;
  `fill`'s pre-flight is not run for these fills; 15 s a fill (30 s for hybrid), six starting words at most.

## B, as built: steps 2 to 4, 2026-12-18

- On screen: `Choose an area`, drag, `Fill this area`, `Previous` and `Next`, `Accept`, `Discard`, `Cancel`. The area is
  the dragged rectangle only; 3B's selected entry with its crossings was the thin path's and is gone.
- Where it departs from the page: accepted letters look like any others (the page: "shown as such"), since the app
  marks no autofilled letter today. The builder's choice, not ruled.
- Measured in the app with `crossword_nexus.dict`, one run each, load average 2 to 9. Seconds from the click to each
  fill shown.

| Grid, area | Algorithm, minimum score | First | Second | Third | Ended |
|---|---|---|---|---|---|
| Themed and open, south-west (19 cells) | repair, 30 | 10.7 | 14.7 | 22.5 | 22.5 |
| The same | repair, 50 | 14.0 | 37.1 | 44.3 | 44.7 |
| Themed and open, north-east (20 cells) | repair, 30 | 6.5 | 7.9 | 8.9 | 9.3 |
| Hand-filled to 62%, north-west (18 cells) | repair, 30 | 6.1 | 6.5 | 6.7 | 7.1 |
| The same grid, north-east (15 cells) | repair, 30 | 12.7 | none | none | 88.3 |
| The same grid, east (6 cells) | repair, 30 | 87.2 | none | none | 87.6 |
| The same | trie, 30 | 13.5 | 20.2 | 28.0 | 28.4 |

- **So the stop rule's 15 s holds on the themed grid it names and fails on the hand-filled one.** There each starting word
  runs a fill of the whole grid, and repair spends its 15 s on spots outside the area; the trie engine does not.
- After the table, the classic engine was given the lists' matcher instead of building its own for every fill. Run as a
  command on the hand-filled grid with the index saved, two runs each: trie found three fills in the east in 15.6 and
  26.9 s, the first after 7.5 to 8.5 s, and three in the north-east in 15.0 and 41.1 s. The same area gives different
  fills from run to run.
- Neither engine wins everywhere: run as a command on the open themed grid, trie found nothing in three areas where repair
  found three fills in each. The default is therefore unchanged, and the user guide says when to switch.
- Ruled by the owner, 2026-12-19, "3a": left as it is until he has tried it on his own puzzle. It beat trying both engines
  for each starting word, and the search limited to the area's entries that the stop rule names.
