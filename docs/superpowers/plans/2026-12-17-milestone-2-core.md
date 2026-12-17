# Milestone 2, core: impossible areas light up as you edit (plan, approved 2026-12-17 11:22 "accept all", no code)

**Goal** (Arthur, "accept all" 2026-12-17 11:02, relayed): usable on a 15x15 English grid before about 25 December.

**What he sees.** He types or changes a black square. About a second after he stops, if the grid can no longer be filled, the
entry that became impossible turns amber, and a line under the grid says: "No word can fit 23 Across any more. Taking
back 14 Down or 20 Across would free it."

**Decisions, one line each**
- *Which cells:* the cells of the first entry the proof empties, not all of them. Today `FillabilityReport.wiped_slots` is every
  open entry of the grid in every case tried, so wiring it as it is would light the whole grid.
- *Against red:* amber is "impossible as the grid stands now" and follows each edit. Red fill stays the last autofill run's
  verdict, red letters stay Verify Words'.
- *When:* half a second after the last edit, letters and black squares alike; off while an autofill runs; an answer that arrives
  after a newer edit is dropped (the request token `useNumbering` already uses).
- *Word lists:* the ones ticked in the Autofill panel, as Verify Words uses; words of any score. A minimum means something else in
  each list: 30 drops HAPPY (10) and BELL (3) from `comprehensive.txt`, whose scores are guessed, and nothing from `broda.owl`.
- *Big lists:* the prepared index is saved to disk the first time a list is used, and rebuilt when the list changes. Otherwise a
  check with `broda.owl` (391,905 words) takes 3.8 s; from the saved index, 0.55 s. First use of a list: 2 to 4 s.
- *Words to take back:* up to three, shown after the amber. Each placed word costs one more check (about 50 ms with `broda.owl`),
  so with 40 words placed the line can come up to 2 s later; after 2 s it names only those found.
- *Words not in the lists:* a finished entry he typed is accepted as it is (a name, a private joke). Half typed, it can turn
  amber until it is finished.
- *When it cannot tell:* "No dead end found." Never "fillable": the check proves that no fill exists, never that one does. On an
  error or after 5 seconds: "Not checked."
- *One area at a time:* freeing one entry can reveal another.

**Build, in this order** (one session, tests first, one independent review at the end)
1. `cli/src/domain/fillability.py`: report the first emptied entry, and the placed words whose removal alone lifts the proof.
2. The saved index, keyed by the list's path, size and date. Then the CLI command `check-fill`, then the adapter, then the route `POST /api/grid/check-fill` (the repo's order).
3. `useFillCheck` hook, amber cells in `CrosswordGrid.jsx`, the line under the grid, a switch beside Symmetry (on by default).
4. Browser check on a real 15x15; CLI_SPEC.md, openapi.yaml, the user guide.

**Measured on main `f5ae49a`, example 15x15, `comprehensive.txt` unless named**
- 24 random partly filled grids per list, each played until the proof fired. Cells lit: 3 to 16, with `broda.owl` 4 to 21. Words
  that free it: one to three, with `broda.owl` one to five. With `comprehensive.txt`, 10 of 24 had no entry whose own pattern was
  dead: only the proof saw it.
- One whole check as a fresh process from a saved index: 0.25 to 0.3 s, `broda.owl` 0.55 s, `crossword_nexus.dict` (557,610 words)
  0.55 s. With the half second of waiting: about a second.
- Not measured: the route and the browser; real hand-made fills; several lists ticked at once; 21x21 in one process.

**Earlier ruling to lift:** the September spec's decision 21 keeps `cli/src/domain/` unwired until all six parts exist. Lift it for this
check only; the two missing parts (C1b, C6) are not used by it.

**For milestone 3:** step 1 keeps the words still possible for each entry (`word_masks` at the end of the proof) in one function that
returns them, so "click an entry, get ranked words that block nothing" asks the same function. It ranks by the
list's own scores; `_score_word` is only the fallback for a list without any.

**Later in milestone 2:** forced blocks, option counts on the grid, live counts, swaps and flips, placements in the CLI.
