# Milestone 3, core: click an entry, get ranked words (plan, approved 2026-12-17 20:58, no code)

**Goal** (Arthur's order, "accept all" 2026-12-17 11:02, relayed): usable on a 15x15 English grid for the birthday puzzle, whose fill he plans
for about 25 to 30 December. Build starts when milestone 2's core is on `main`: it needs `check_fill` from there.

**What he sees.** He clicks an entry. The Search panel lists words that fit it, best first. Each row shows the word, its score, and how
much room it leaves: the fewest words any crossing entry would still have. About two seconds later, words that would make the grid
impossible to fill leave the list, and a line says how many: "6 words left out: they would block the grid." A click puts the word in.

**Two questions, answered 2026-12-17 20:58:** "Yes." to "Do you accept the page with 1A and 2A?"

| | What it decides | Options, the advised one first |
|---|---|---|
| 1 | Where the list lives | **1A** at the top of the Search panel, following the selected entry and using the lists ticked under Autofill. Today's search by typed pattern stays below it, with its own list ticks, minimum score and sort, which act on that search only. **1B** a panel of its own: less crowded, but one more place that lists words. |
| 2 | The September spec's decision 21, which keeps the new fill code out of the app until all its parts exist | **2A** lift it for this list too, as for milestone 2's check. **2B** keep it: milestone 3 then waits for two parts (C1b, C6) this list does not use. |

**Changed 2026-12-19, after a dry run of one puzzle.** Pattern Search no longer has list ticks of its own: the app has one set, shown
in Search and in Autofill, and an uploaded list is ticked. His words, to one set against two sets with the upload ticked in both: "Ok
then yes, go with A for both questions". And a word cannot be clicked until its check is done, has failed or has run out of time.

**Defaults, taken unless he says otherwise**
- *Best first:* by score in steps of ten (100, then the 90s, then the 80s), and within a step the words that leave the most room first. The figure
  shown is the figure sorted by. One number mixing score and room gave the same top twelve in 5 of 6 entries tried, and is harder to read.
- *Word lists:* the ones ticked in the Autofill panel, as the fill check uses, words of any score. For his puzzle: upload
  `crossword_nexus.dict` and tick only that. `comprehensive.txt` has no scores of its own; the app guesses them from common letters, so
  its best five-letter words for one open entry were TEARS, NEATS, AREST, ATORS. `crossword_nexus` gave ATLAS, CLASS, SCATS, STATS there, but also rates
  oddities at 100: CLASSPET, BIGSPOON, VASELIFE, DOGDROOL led an open 8-letter entry.
- *Words he already used* in the grid are not offered.
- *An entry that is full:* "This entry is full. Clear it to see words."
- *A grid with a dead end:* no list, and "Free 23 Across first." The proof leaves nothing to rank there.
- *When it cannot tell:* a word that stays is one no dead end was found for, never one that is sure to work.
- *How many:* 40 rows, then "Show more".
- *While an autofill runs:* the list is there, clicking is off, as in Search today.

**Build, in this order** (one session, tests first, one independent review at the end)
1. `cli/src/domain/`: the words `check_fill` leaves for one entry, each with its room, in the order above. Room is counted once per crossing and
   letter, then read off for every word (see Traps). Then the
   second step: try each of the top words with the proof, drop the ones it refutes, stop at 40 kept or on a time limit.
2. Command `rank-words`, adapter, route `POST /api/grid/rank-words`, with the saved index of `check-fill`. A flag asks for the second step.
3. The thin path to the screen: click an entry, see the ranked list, click a word. Then the second request that removes the blocked words,
   with `useFillCheck`'s rules for late answers.
4. Browser check on a real 15x15 with `crossword_nexus.dict`; `CLI_SPEC.md`, `openapi.yaml`, the user guide.

**Measured** 2026-12-17, about 20:50 to 21:00, scripts in `.handoff/drafts/m3-trials/`, on a copy of `feat/m2-fill-check` @ `9c3a43e`, the empty example 15x15 filled word by word at random (8 runs per list, 24 and 38
entries sampled, the most filled one each time), inside one process, other sessions running

| | `comprehensive.txt` | `crossword_nexus.dict` |
|---|---|---|
| One fill check | 21 to 38 ms | 24 to 44 ms |
| Ranking every word of an open entry, room counted per letter | not run | 14 to 74 ms (4,354 to 60,068 words) |
| Proof on one word, median | 28.5 ms | 33 ms |
| Top words by score that the proof refutes | 109 of 577 | 46 of 1,079 |

- So the list can come at once, and the proof on 40 words takes 0.9 to 1.5 s more: two steps, not one.
- Room alone is a bad order: it puts SSSSS and AMASS near the top. It only breaks ties between words of like score.
- Not measured: the route and the browser; a real themed grid; 21x21; whether fills made this way come out better.

**Where the order comes from.** Ginsberg's 1990 grid builder multiplies the counts of all crossings; this takes the smallest one, which can be shown as "leaves 12". The research
found no crossword source that uses the smallest. Crosshatch and Ingrid also weigh quality with room. Both the steps of ten and the smallest count are my choices
(`RUN_B_REPORT.md`, B2). The September spec's decision 6 gives the counts and ships no ranking rule; this page supplies one.

**Traps**
- `crossing_counts` called once per word is too slow on an open entry: 3 s for 22,709 five-letter words, 29 s for 60,068 eight-letter ones (extrapolated from 500
  words each). `open.py` in the trials does it per letter and matched `crossing_counts` on those 500 words for each length.
- `writePatternWord` (`src/lib/gridEdits.js`) writes from the selected cell, not from the entry's start. A click in the middle of an entry
  would put the word in the wrong place: write from the row and column the answer names.
- `crossing_counts` leaves out crossings into finished entries. An entry whose crossings are all finished has no room figure: show none, not 0.
- An answer belongs to one entry, one grid and one set of ticked lists: drop it when any of the three changes.

**Later in milestone 3:** letters every candidate shares; what a choice forces elsewhere; another word for a full entry; autofill by region; rejecting or
approving a word for good; the walkback; the review list; a mark for lists whose scores are guessed; any work on the fill algorithms.
