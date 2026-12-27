# Algorithm Deep Dive: Crossword Construction Science & Tech Stack

Technical review of the crossword-specific concepts and algorithms used in this codebase.

**[NOTE] Locating the code**
This document cites code by **symbol**, not by line number. It previously carried line
ranges throughout; every one of them had drifted — by tens to roughly 150 lines — so
following a citation landed on unrelated code while looking authoritative. To find any
routine described here:

```bash
grep -rn "def <function_name>" cli/src/fill/
```

---

## Table of Contents

1. [Grid Representation & Data Model](#1-grid-representation--data-model)
2. [Crossword Construction Rules](#2-crossword-construction-rules)
3. [Auto-Numbering](#3-auto-numbering)
4. [Word Quality Scoring](#4-word-quality-scoring)
5. [Pattern Matching (2 Implementations)](#5-pattern-matching-2-implementations)
6. [Autofill Algorithms](#6-autofill-algorithms)
7. [Pause/Resume System](#7-pauseresume-system)
8. [Theme Word Support](#8-theme-word-support)
9. [Entry Conventions](#9-entry-conventions)
10. [Export](#10-export)
11. [CSP Backtracking — Implementation Details](#11-csp-backtracking--implementation-details)
12. [Beam Search — Implementation Details](#12-beam-search--implementation-details)
13. [Hybrid & Iterative Repair — Details](#13-hybrid--iterative-repair--details)
14. [Technology Stack Summary](#14-technology-stack-summary)

---

## 1. Grid Representation & Data Model

**File:** `cli/src/core/grid.py`

- **NumPy int8 array** — Grid is `np.zeros((size, size), dtype=np.int8)`
- **Cell encoding:** BLACK_SQUARE = -1, EMPTY = 0, A-Z = 1–26
- **Standard sizes:** 11×11, 15×15, 21×21 — and only these. `Grid.__init__` and
  `Grid.from_dict` both reject any other size (`size not in [11, 15, 21]`) unless told not to
  (`validate_size=False`, `strict_size=False`). On the CLI, other sizes such as 9×9 or 13×13
  require `--allow-nonstandard`, whose own help text calls them nonstandard. The backend does
  not reject them: `validate_grid_request` and `validate_fill_request` accept any size from 3 to
  50, and the web routes pass `--allow-nonstandard` themselves for a size outside 11/15/21
  (`number_grid`, `check_clues`, `export_grid`, and `CLIAdapter.fill` when
  `allow_nonstandard` is unset).
- **180° rotational symmetry** enforced automatically: setting `(r,c)` black also sets `(size-1-r, size-1-c)`
- **Locked cells** track theme words that survive autofill clearing
- **Word slot extraction** scans L→R, T→B to find all across/down entries ≥3 letters, returning `{direction, row, col, length, pattern}`

---

## 2. Crossword Construction Rules

**File:** `cli/src/core/validator.py`

Enforces NYT-style construction standards:

| Rule | Method | Standard |
|------|--------|----------|
| **180° rotational symmetry** | `check_symmetry()` | Every black square has a symmetric partner |
| **Full connectivity** | `_check_connectivity()` | Flood-fill DFS from first white cell; all whites reachable |
| **Minimum word length** | `_check_minimum_word_length()` | All entries must be ≥3 letters |
| **Black square count** | `limit_warnings()` | Not an error: a warning above the limit of the grid size (`cli/src/core/profile.py`) |

---

## 3. Auto-Numbering

**File:** `cli/src/core/numbering.py`

Standard crossword numbering convention:
- Scan left→right, top→bottom
- A cell gets a number if it **starts an Across word** (left is edge/black AND right is white) OR **starts a Down word** (above is edge/black AND below is white)
- Numbers are sequential (1, 2, 3...)
- Returns mapping: `clue_number → {position, has_across, has_down, across_length, down_length}`

---

## 4. Word Quality Scoring

**Files:** `cli/src/core/scoring.py`, `cli/src/fill/word_list.py`

### Letter Categories (crossword fill quality)
| Category | Letters | Points |
|----------|---------|--------|
| **Common** (high-frequency, easy crossings) | E, A, R, I, O, T, N, S | +10 each |
| **Regular** | D, H, C, L, U, M, P, F, G, Y, B, W, K, V | +5 each |
| **Uncommon** (constrain crossings) | J, Q, X, Z | −15 each |

### Scoring Formula
```
base = (common × 10) + (regular × 5) − (uncommon × 15)
length_bonus = word_length × 2
repetition_penalty = repeated_letters × 10
adjacent_repeat_penalty = adjacent_doubled_letters × 20
score = clamp(base + length_bonus − penalties, 1, 150)
```

**Rationale:** Words with common letters (ETAOINSR) create more crossing options. Words like QUIZ (−30 from Q,Z) score low because they're hard to cross. Adjacent doubles (TT, SS) are penalized heavily because they constrain both the across and down slots at those positions.

---

## 5. Pattern Matching (2 Implementations)

Crossword patterns use `?` as wildcard: `"C?T"` matches CAT, COT, CUT, etc.

### A. Regex (`cli/src/fill/pattern_matcher.py`)
- Converts `"C?T"` → regex `^C.T$`
- Filters by length first, then regex match
- Scans the whole list per query: cost grows linearly with list size
- Pattern cache for repeated lookups — a plain `dict`, **unbounded, with no eviction
  policy**. It is not an LRU: `pattern_matcher.py` contains no `lru_cache`, `maxsize`
  or `OrderedDict`. Treat it as a memory-growth surface on long runs.

### B. Trie (`cli/src/fill/trie_pattern_matcher.py` + `word_trie.py`)
- **Length-indexed tries** — separate trie per word length (3–21)
- Each node stores min/max score bounds → **early subtree pruning** when min_score threshold eliminates branch
- Wildcard `?` branches to all children simultaneously
- Lookup does not scan the word list, unlike the regex matcher
- Build cost is paid once per process and grows with list size
- Default for autofill algorithms

---

## 6. Autofill Algorithms

### A. CSP with Backtracking + MAC (`cli/src/fill/autofill.py`)

**Constraint Satisfaction Problem** formulation:
- **Variables:** Each word slot in the grid
- **Domains:** Valid words matching slot's current pattern + min_score
- **Constraints:** At every crossing, both words must share the same letter

**Key techniques:**

| Technique | Purpose |
|-----------|---------|
| **AC-3 (Arc Consistency 3)** | Pre-prunes domains: removes words that have no compatible partner at any crossing. Queue-based propagation until stable. |
| **MAC (Maintaining Arc Consistency)** | After each word placement, runs incremental AC-3 from that slot outward. Restores domains on backtrack. |
| **MCV (Most Constrained Variable)** | Pick next slot with smallest domain first — fail early on hardest slots. Tie-break: more filled letters > longer length. |
| **LCV (Least Constraining Value)** | Try words that leave the most options for crossing slots. Fast mode uses pre-computed letter frequency table; accurate mode counts exact remaining options. |
| **Forward Checking** | After placement, verify no crossing slot has 0 remaining candidates. |
| **Letter Frequency Table** | Pre-computed `{length → {position → {letter → count}}}` for O(1) LCV estimates |

**Performance:** no completeness guarantee: `_backtrack_with_mac` tries only the best candidates of
each entry, so a search that comes back empty does not prove that no fill exists. The cost is a
function of grid size and word list, not a fixed figure.

### B. Beam Search (`cli/src/fill/beam_search/`)

**Orchestrator pattern** with specialized components:

| Component | File | Role |
|-----------|------|------|
| `BeamSearchOrchestrator` | `orchestrator.py` | Main coordinator |
| `MRVSlotSelector` | `selection/slot_selector.py` | Minimum Remaining Values slot selection |
| `CompositeValueOrdering` | `selection/value_ordering.py` | Chained value ordering strategies |
| `DiversityManager` | `beam/diversity.py` | Prevents beam collapse |
| `BeamManager` | `beam/manager.py` | Beam expansion and pruning |
| `StateEvaluator` | `evaluation/state_evaluator.py` | Viability + risk scoring |

**Value ordering pipeline:**
1. **ThemeWordPriority** — Theme words placed first
2. **LCV** — Least constraining value (counts remaining crossing options)
3. **ThresholdDiverse** — Quality threshold + temperature-based randomization (T=0.8)
4. **Stratified** — Groups into quality tiers, shuffles within tiers to avoid alphabetical bias

**Predictive risk assessment:** Penalizes states where crossing slots have few candidates:
- 0 candidates → dead end
- 1–2 → 0.70× score multiplier
- 3–4 → 0.85×
- 5–9 → 0.95×
- 10+ → no penalty

**Diverse Beam Search** (Vijayakumar et al. 2016): Partitions beam into diversity groups, selects top-K from each group to prevent all beams converging on similar solutions.

**Performance:** better word quality than CSP; like CSP, no completeness guarantee.

### C. Hybrid (`cli/src/fill/hybrid_autofill.py`)

Two-phase strategy:
1. **Phase 1 — Beam Search** (20% of the budget, floored at 10s and capped by grid size): Global exploration for high-quality partial fill
2. **Phase 2 — Iterative Repair** (80% of remaining): Fixes crossing mismatches via targeted word swaps

**Iterative Repair** (`cli/src/fill/iterative_repair.py`):
- Detects crossing conflicts (letter mismatches at intersections)
- Finds slot with most conflicts
- Tries alternative words that reduce conflict count
- Repeats until converged or timeout

**Performance:** best all-around. Bounded by the `--timeout` budget you give it rather than by a
characteristic runtime.

---

## 7. Pause/Resume System

### File-Based IPC (`cli/src/fill/pause_controller.py`)
- Backend writes a `crossword_pause_{task_id}.flag` file (note the `crossword_` prefix —
  `PauseController.__init__` sets `self.pause_file`)
- CLI checks for the flag at solver checkpoints; the file stat itself is rate-limited inside
  `PauseController.should_pause()`. Latency is bounded per engine, not by a fixed time; beam
  checks inside an iteration as well (#26, closed). See `ARCHITECTURE.md` §6.2
- On detection: serialize state → exit gracefully

### State Serialization (`cli/src/fill/state_manager.py`)
- **Gzipped JSON**, one `CSPState` envelope per paused task
- A `trie` or `regex` pause captures the search (`capture_csp_state`): grid, domains, constraints,
  used words, slot order and `current_slot_index`, locked slots, letter frequency table
- A `repair`, `beam` or `hybrid` pause captures no position: `_save_degenerate_pause_state` in
  `cli.py` writes the grid and used words with empty domains and no slot order, and resume
  re-seeds a fresh fill from that grid (#36, #124)
- `BeamSearchState` (the full beam) can still be read — `load_state_by_task_id` dispatches on
  it — but `StateManager.save_beam_search_state` has no caller outside tests, so no fill writes one

### Edit Merging (`backend/core/edit_merger.py`)
- Detects changes between saved and user-edited grids
- Locks newly-filled slots, updates domains for modifications
- Runs AC-3 constraint propagation on merged state
- Validates no domains became empty (unsolvable)

---

## 8. Theme Word Support

### Theme Placement (`cli/src/core/theme_suggest.py`, `cli/src/core/theme_place.py`)
The commands are `theme suggest`, `theme place`, `theme partner` and `theme short-entries`; the web routes under `/theme` call them.
- **The one rule for writing a word** is `check_placement` in `theme_place.py`: it refuses cell and crossing conflicts, a letter against either end, a black square whose 180° twin falls on a letter, and a black square that would cut a letter down to an entry of one or two squares. `apply_checked_placement` writes the letters and the black squares. The suggester tries every candidate with it, so it offers no place that `theme place` refuses on the same grid. With `mirror_ends` (`--mirror-ends`) it asks for the twin of a black square that stands at an end of the word already too
- **The partner place** (`partner` in `cli/src/core/theme_partner.py`): `facing_place` gives where a half turn puts a word, and each entry of its length that is not on the grid and is not the centre entry is tried there with `place`
- **Entries**: those `listed_entries` gives (not set aside, repeated, under three letters or longer than the grid), with no limit on their number: the joint choice below takes them in a loop, so its time grows with the list
- **One word's places** (`ThemePlacer.suggest_placements`): every across and down place on the grid as it is. For the entry marked `centre`, a place that a half turn of the grid puts on itself ranks first. Then by what a place costs the grid, worst first: a parallel entry on the next line, entries left under three letters, running down, and how near the parallel entries are within three lines (`ThemePlacer._try`); then by score
- **Score**: a centred position (+20), intersections (+10 each, at most +20), position preference (center bias), a bonus for a long word that is centred, and a small bonus that spreads words over the grid, chosen by each word's rank by length; the reported score is capped at 100
- **The first suggestions are chosen together** (`_plan_placements`). Words are taken in this order: those already on the grid, then the centre entry, then the longest first. Each brings its best `PLAN_CANDIDATES_PER_WORD` places, plus the places that face an entry it can pair with, and after each word only a bounded number of partial plans is kept, so a better plan can be missed. A plan is worth, compared in this order:
  1. the most words placed
  2. the centre entry in a centre place
  3. the fewest parallel entries on the next line
  4. the fewest entries under three letters
  5. the most pairs: two entries of one length, the centre entry excepted, whose places a half turn puts on each other
  6. the fewest words running down
  7. parallel entries furthest apart
  8. the highest total score
- **A word already on the grid keeps its place**, unless that place no longer passes the check
- **Result**: the plan's words first, in that order, then the rest; up to `--max-suggestions` places each (default 3). A first suggestion that faces another one has the reason `Mirrors WORD`
- Locked theme words survive autofill clearing

### Black Square Suggestion ("Cheater Squares") (`backend/core/black_square_suggester.py`)
- Suggests strategic black square additions for stuck autofills
- Only for slots ≥6 letters
- Scoring factors: length balance, ideal range (3–7 sweet spot), symmetry preservation (+200), word count targets, constraint reduction
- Returns top 3 suggestions maintaining 180° symmetry

---

## 9. Entry Conventions

**File:** `cli/src/core/conventions.py`

Standard crossword entry normalization:

| Convention | Example | Result |
|------------|---------|--------|
| Multi-word names | "Tina Fey" | TINAFEY |
| Articles | "The Office" | THEOFFICE |
| Hyphenated | "self-aware" | SELFAWARE |
| Apostrophes | "can't" | CANT |

---

## 10. Export

**File:** `cli/src/export/html_exporter.py`

- Two pages: the puzzle (empty numbered grid, then the clues under Across and Down) and, with `--solution`, the
  grid with its letters
- Sized in millimetres for A4 and Letter; only the black squares need a background to print, and
  `print-color-adjust` keeps it
- `clue_warnings` names the entries with no clue, those whose clue is outdated or contains its answer, and the
  clues whose entry is gone
- HTML here; `crossword export --format json` writes the grid JSON file instead (`grid_file.py`)

---

## 11. CSP Backtracking — Implementation Details

**File:** `cli/src/fill/autofill.py`

### Recursion Structure (`_backtrack_with_mac()`)
1. **Base case**: All slots filled → return True
2. **Skip filled**: If slot already has a word, recurse to next
3. **Two-tier LCV scoring**:
   - If >100 candidates: fast heuristic LCV first (letter frequency table), then accurate LCV on top 100
   - If ≤100: direct accurate LCV (temporarily places each word, counts remaining crossing options)
4. **Backtracking loop**:
   - Place candidate word
   - **Snapshot all domains**: `saved_domains = {k: v.copy() for k, v in self.domains.items()}`
   - Run `_ac3_incremental()` from assigned slot
   - Recurse; on failure, **restore all domains**

### Domain Snapshot/Restore
- Full copy of ALL domain dictionaries on each placement — O(n × m) memory
- No incremental restore (restores everything, even unaffected domains)
- **Weakness:** Memory-intensive for large grids with 10k+ words per domain <!-- docs-check: allow -->

### AC-3 Arc Consistency
- Queue-based: maintains arcs `(slot_i, slot_j)` to check
- `_revise()` removes words from domain_i that have no compatible partner in domain_j at their crossing position
- **Wipeout:** If any domain becomes empty → return False → triggers backtrack
- **No conflict learning:** Doesn't record WHY a domain emptied (no nogood recording)

**[BUG] `_ac3()` returning `True` does not mean "no empty domain".** It reports whether a domain
*became* empty **during revision**. A domain that was **already empty at initialization** leaves
nothing to revise, so the queue drains without a wipeout and `_ac3()` reports consistent. Measured
on a 22-slot position with every domain empty: `_ac3()` → `True`.

Any recovery path that gates on that return will therefore do nothing at exactly the position where
the grid is most dead. `_unwind_dead_ends` (`cli/src/fill/autofill.py`) is written against this:
it runs `_ac3()` purely for its pruning side effect and then inspects the domains directly, with the
reasoning recorded in the code. An earlier form gated on `if self._ac3(): break` before looking;
that form no longer ships anywhere. Both `HEAD` and `origin/main` carry the corrected version, and
the comment above `dead_slots` states the reason in place:
`git grep -n 'if self._ac3()' -- cli/src` returns nothing on either ref. Scope it to
`cli/src`: over all of `cli/` it returns one hit, a docstring in
`test_pause_resume_regressions.py` that quotes the old line to describe the bug.

**When testing arc consistency for *satisfiability* rather than for *propagation*, check the
domains directly and treat the return value as a propagation signal only.**

### Letter Frequency Table
- Structure: `{word_length: {position: {letter: frequency_count}}}`
- Built once from entire word list at initialization
- Used by `_lcv_score_fast()` to estimate constraining impact in O(1)
- **Gap:** Only individual letter frequencies — ignores bigrams (QU, TH, CH always co-occur)

### Stratified Sampling
- Triggered when domain >10,000 words
- Divides into 10 score deciles, samples proportionally
- Ensures letter diversity at each position (all 26 letters represented)

---

## 12. Beam Search — Implementation Details

**File:** `cli/src/fill/beam_search/orchestrator.py`

### Main Loop
```
while filled_slots < total_slots:
  1. Check pause/timeout
  2. Select next slot via MRV (smallest domain)
  3. Expand beam: try top-K candidates per state
  4. If expansion fails → backtracking (4 strategies)
  5. Apply diversity pruning
  6. Check for complete solution
```

### Stratified Candidate Selection
- Each beam gets overlapping slice of shuffled candidates
- Offset per beam = 2 (hardcoded)
- Beam 0: candidates[0:10], Beam 1: candidates[2:12], etc.

### Dead End Recovery
**Seven** escalating strategies, in this order — backjumping is tried **first**, not last
(`BeamSearchOrchestrator._try_backtracking` in `beam_search/orchestrator.py`):
1. Conflict-directed backjumping (the intelligent path, tried first)
2. More candidates (2× normal)
3. Even more candidates (5× normal)
4. No score filter (accept any quality words)
5. Chronological backtracking — undo the last assignment
6. Deeper chronological backtracking
7. Very deep backtracking (last resort)

A previous revision of this section listed four steps and placed backjumping last,
inverting the order the code actually uses.

**Partial fill fallback:**
- ≥80% filled → accept as success
- 50–80% → gentle backtrack (depth=1)
- <50% → aggressive backtrack (undo recent assignments)

### Stale Beam Detection
- Hashes first beam state's slot assignments as signature
- Tracks `(signature, slot_id) → attempt_count`, max 3 attempts
- **Bug:** Only uses first state — different 2nd–5th states treated as duplicate

### Diversity Management (`beam_search/beam/diversity.py`)
- Partitions expanded beam into groups (default 4)
- Each group selects top states using diversity-augmented scores
- Diversity metric: `state_diversity_score` — the fraction of slots whose assigned word differs,
  normalised over the union of both states' assigned slots. Whole-word comparison; there is no
  crossing-level or letter-level distance in this path
- Based on Vijayakumar et al. 2016 (Diverse Beam Search)

### State Evaluation (`beam_search/evaluation/state_evaluator.py`)
- Risk penalties based on crossing slot candidate counts (0.70×–1.0×)
- Word quality heuristics: vowel ratio (20–65%), max repeated letters ≤3, consonant clusters ≤5, Q-without-U detection, impossible bigrams
- **Limitation:** Only 1–2 level lookahead; doesn't detect cascading failures deeper in the tree

---

## 13. Hybrid & Iterative Repair — Details

### Hybrid (`cli/src/fill/hybrid_autofill.py`)
- Phase 1: Beam Search — `min(beam_cap, max(10, 20% of timeout))`, where `beam_cap` is
  size-scaled: 30s at 11×11, +9s per size step, 120s maximum (`_compute_beam_cap`)
- Phase 2: Iterative Repair — remaining time
- Handoff: passes beam's grid to repair (no algorithm state preserved)
- Returns better of beam vs. repair result

### Iterative Repair (`cli/src/fill/iterative_repair.py`)
- **Region-based fill**: Finds dead-end slots → identifies blocking words → strips region → CSP backtrack fills the conflict zone → greedy fills remainder
- **Multi-pass greedy**: Pass 0 strict gibberish check, passes 1–2 relaxed, randomized for restart diversity
- **Tabu search**: Tracks recent swaps, tenure = √(num_slots), swaps words to reduce conflicts, restores best-seen solution
- **No repeats** (#146): a greedy placement is skipped when a crossing it completes repeats a word on the grid, and `_find_conflicts` counts each copy of a repeated word that the solver may change as a conflict, so the tabu loop swaps it out and a result that keeps one is not a success

---

## 14. Technology Stack Summary

| Layer | Technology | Why |
|-------|-----------|-----|
| Grid storage | NumPy int8 arrays | Fast bulk operations, memory-efficient cell encoding |
| Pattern matching | Trie (default) / Regex | Trie lookup is O(pattern), regex is O(list size) |
| Autofill core | CSP + AC-3 + MAC | Proven constraint satisfaction with arc consistency pruning |
| Autofill quality | Beam Search + Diverse Beam | Global optimization, prevents local optima, better word quality |
| Heuristics | MCV/MRV + LCV + Forward Checking | Standard AI search heuristics adapted for crossword domain |
| Value ordering | Letter frequency tables | O(1) LCV estimation without pattern matching |
| Risk assessment | Predictive state evaluation | Steers search away from high-risk partial fills |
| Pause/resume | Gzipped JSON state + file-based IPC | Complete algorithm state preservation across sessions |
| Web integration | Subprocess (CLI-as-truth) | Single implementation, no logic duplication |
