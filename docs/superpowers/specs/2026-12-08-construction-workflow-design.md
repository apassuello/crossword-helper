# Construction Workflow: Design
**Version 0.3.0** · Claude with Arthur Passuello · 2026-12-08 · status: section 1 (scope) is signed by the owner
in chat on 2026-12-08. Everything else is Claude's synthesis of the exploration so far: proposed, not ruled,
except where the owner's words are quoted. This document says what is to be supported and why. Nothing in it
says how anything is built.

---

**What this document answers**

- Where is this work going, what is decided, and what is deliberately left open? (Map)
- What did the owner sign as the scope? (section 1)
- What does the app do today at each stage of constructing a puzzle? (section 2)
- What could the app do at each stage, and which of that would it do itself? (sections 3 and 4)
- Which parts of the app are touched or new, and where is the evidence? (sections 5 and 6)

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for authoritative scope. Read `[NOTE]` only for context. `[?]` blocks are unverified.
Sentences in quotation marks are the owner's words, with their date. A row whose origin is "reading" is Claude's
inference; the owner accepted the in and out lists as a whole ("Agreed on in and out.", 2026-12-08) and did not
state those rows separately. Outside section 1, a statement with no quotation is Claude's proposal.
"September spec" means `docs/superpowers/specs/2026-09-07-domain-capabilities-design.md`. "Novice spec" means
`docs/superpowers/specs/2026-10-23-novice-readiness-design.md`. The evidence behind this work is a research
folder outside version control, under data/research/ (gitignored): it holds the mined craft sources, a workflow
catalogue and the sketches this document's stage list comes from. Section 6 lists it.

---

## Map

**[SPEC]**

**Destination.** A theme idea becomes a puzzle ready to submit without leaving the app, at 15x15 and 21x21,
and at every stage on the way the app either does the work or helps the constructor do it (section 1). The
milestones are the way there, not the goal: "For milestone 1, isn't it more the end goal ? And the milestones
are how we get there ?" (owner, 2026-12-08).

**[NOTE]**

**The package.** This document is the entry. With it:

| File | Holds |
|---|---|
| [docs/roadmap.md](../../roadmap.md) | The goal and the milestones that lead to it |
| [docs/adr/](../../adr/) | One record per design decision, with its reason and what it was chosen over |
| [docs/out-of-scope/](../../out-of-scope/) | A record for each idea the owner set aside or deferred |

**Decisions so far.** A decision lives in its record; this is the index.

| Decision | Status | Record |
|---|---|---|
| One workflow, from a theme idea to a puzzle ready to submit, in ten stages | Accepted (owner) | [ADR-0001](../../adr/0001-one-workflow-from-theme-idea-to-ready-to-submit.md) |
| Automate where the result can be guaranteed, assist otherwise | Accepted (owner) | [ADR-0002](../../adr/0002-automate-where-guaranteed-assist-otherwise.md) |
| Three ways to do the black-squares stage: by hand, from a library, a search of our own | Accepted (owner) | [ADR-0003](../../adr/0003-three-ways-to-do-the-black-squares-stage.md) |
| Autofill is a helper inside stages, in small controlled leaps; a guided walkback is wanted | Accepted (owner) | [ADR-0004](../../adr/0004-autofill-is-a-helper-inside-stages.md) |
| The goal is the end state; milestones follow the workflow | Proposed (the order is Claude's) | [ADR-0005](../../adr/0005-milestones-follow-the-workflow.md) |

**Not yet specified.** These are inside the destination and not figured out. Each has a default so that work
does not stall on it; a default is the option that cannot break an existing ruling, and it is not a decision.
Each row is reviewed when its milestone starts, and all of them on 2027-01-08 at the latest.

| Item | Default until ruled | Needed by |
|---|---|---|
| The order of the milestones | Workflow order (ADR-0005) | Milestone 1 |
| How far theme help goes beyond holding, pairing and pruning entries | The workbench first; helpers after | Milestone 1 |
| Which venues the profile covers and which limits it holds; the craft sources disagree by venue | One default profile per size | Milestone 1 |
| Where the venue profile, the theme set and its unused candidates are kept | In the grid document, carried by every CLI writer (project rule for a new document field) | Milestone 1 |
| The September spec's decision 21: the capability family stays unwired until all six parts land. Milestone 2 wires the fillability proof wider | Decision 21 stands; milestone 2's design starts with this question | Milestone 2 |
| Speed of the proof and of autofill at 21x21 | Unmeasured; measured in the first milestone that uses them | Milestone 2 |
| Whether block suggestions return; their panel was removed on purpose (issue #16) | They stay removed | None |
| Symmetry kinds other than 180-degree rotation | 180-degree only | None |
| How much work on the fill algorithms, and which | None beyond what a milestone-3 item needs | Milestone 3 |
| Solve mode in the app, a file for a test-solver, or both | Open; either one meets the scope | Milestone 4 |
| The submission format; the venue's format sheet is not read yet | Open | Milestone 4 |
| How a clue gets onto the fact-check list | Open | Milestone 4 |
| The source of grid patterns and its licence | Open; milestone 5 does not start without it | Milestone 5 |
| Lookups that need outside data (prior use of a theme, earlier clues, definitions, published-grid statistics) | Links out; the app holds no such data | None |
| Whether clue suggestions are inside the goal | Outside it | None |
| How the owner's partner works today | Design for the owner's path | None |
| How the work is split across sessions | Not part of this document | Before the build starts |

**Out of scope.** Designing the grid and filling it as one activity; themeless puzzles (deferred); sending the
puzzle to an editor; cryptic, diagramless and acrostic puzzles. Origins are in section 1. The first two are
the owner's rulings and each has a record in [docs/out-of-scope/](../../out-of-scope/); the other two are
readings of the scope.

---

## 1. Scope (owner, 2026-12-08)

**[SPEC]**

- **Focus.** The app supports one workflow, from a theme idea to a puzzle ready to submit. At each stage it
  either does the work or helps the constructor do it.
- **Goal.** "I want to learn about the proper 'workflow' or workflows used/implemented/designed by crossword
  builders to actually build the stuff. So not the mapping algorithms or whatever, but actual know how."
  (2026-12-07), then build support for it.
- **Users, in this order.** "it is for me first, then my partner, then the public" (2026-12-08).
- **Done.** A theme idea becomes a puzzle ready to submit, without leaving the app, for 15x15 and 21x21:
  "Agreed on the 'done', let's not stick to 15x15 though, I'd like to support 21x21 too" (2026-12-08).
- **Principle.** "The goal is to offer automation when efficiency/quality can be guaranteed, and only 'assist'
  otherwise. How is ours to figure out. Instead of doing everything by hand" (2026-12-08). The craft sources say
  what a good result is at each stage; how the app gets there is this project's design.
- **The workflow** is the main path the research drew, in this order: target and constraints; theme and theme
  entries; placing theme entries; black squares; testing the grid; filling; review of the full grid; clues;
  checks and test-solving; submission. "The path is not first blocks by hand. You showed in the figures what the
  workflow is or can be." (2026-12-08). No stage has been assigned to "automate" or "assist".

| In scope | Origin |
|---|---|
| Help with developing the theme itself | owner: "A gap I am seeing already in our system is a component assisting when building the theme itself." |
| Three ways of doing the black-squares stage: by hand, from a library pattern, and a pattern search of our own | owner: "Blank grid, blocks by hand (A), Grid pattern from a library (B) and we'll implement our own Software searches patterns for placements (C)" |
| American-style themed puzzles, 15x15 and 21x21 | owner (2026-12-07 for American-style and themed; 2026-12-08 for 21x21) |
| The ideas of the September redesign: placement suggestions for a word, ranked candidates for a slot, the grid model | owner: "yes it was the september redesign" |
| Every stage from target to a checked puzzle, including the two the app has no feature for: theme development, and fact-checking and test-solving | follows from "without leaving the app" |

| Out of scope | Origin |
|---|---|
| Designing the grid and filling it as one activity | owner: every way of building brings value "except number 1" (the first route in the sketch) |
| Sending the puzzle to an editor: the app stops at "ready to submit" | reading |
| Cryptic, diagramless and acrostic puzzles | reading of "American-style" |

| Point | Ruling (owner, 2026-12-08) |
|---|---|
| Autofill | "autofill (or its subcomponents) may be used in different steps, for small, controlled leaps to help the user. We'll need to improve our algorithms/system too" |
| Explaining a dead end | "This would be nice, a guided 'walkback' somehow, identifying the problematic areas" |
| Themeless puzzles | "deferred" |
| 21x21, where the evidence is thin | "it's alright. We'll try to generalize from 15x15" and use the 21x21-specific statements "when/if relevant" |

**[NOTE]**
- The autofill ruling makes autofill a helper inside stages, in steps the user controls. It is not a stage of
  its own. The September spec calls the beam-search autofill "retiring"; the novice spec keeps autofill, makes it
  safe and puts "solver fill quality beyond #40's default" out of scope. This ruling supersedes neither text by
  name.
- "Explaining a dead end" is the feature the September research left undecided. The ruling makes it wanted, not
  scheduled.
- The September research asked whether theme-first is the workflow the owner and the owner's partner use. The
  focus above answers it for the owner; the partner's way of working is in the `[?]` below.

**[?]**
- How the owner's partner works today is not on record.
- Which stages can meet the principle's "guaranteed" has not been examined. That is design work for later
  sections.
- As of 2026-12-08 the statements mined from the two craft books have not been read against the books. No
  later section may rest on one before it is checked.

---

## 2. Context: the app today

**[NOTE]**

**Shape.** A React interface talks to a Flask backend, which runs a Python CLI. All crossword logic belongs in
the CLI; the backend is a thin wrapper around it ([docs/ARCHITECTURE.md](../../ARCHITECTURE.md)). A new
capability goes CLI first, then the adapter (`backend/core/cli_adapter.py`), then a route, then the interface.

**What the app does at each stage.**

| Stage | Today | Where the logic lives |
|---|---|---|
| 1 Target and constraints | A new grid at 11, 15 or 21 | Interface; the CLI's `new` |
| 2 Theme and theme entries | Load a finished list from a file. Normalising an entry (Tina Fey to TINAFEY) exists in the CLI and has a route, but the interface does not use it | `backend/api/theme_routes.py`; `cli/src/core/conventions.py` |
| 3 Placing theme entries | Scored suggestions with a reason; apply one or all; lock a square; placed entries are kept through autofill | `backend/core/theme_placer.py`, `backend/core/placement_validation.py` |
| 4 Black squares | Toggle a block, mirrored by 180-degree symmetry; autofill may add blocks when stuck | Interface; the CLI's fill |
| 5 Testing the grid | Nothing in the interface. The CLI counts the words that fit each slot (`analyze`), behind a route the interface does not use. A proof that no fill exists is in `cli/src/domain/fillability.py`; its one caller is `preflight` in `cli/src/fill/locked_letters.py`, which runs before an autofill | CLI |
| 6 Filling | Whole-grid autofill with progress and cancel; pattern search over the word lists | CLI |
| 7 Review of the full grid | Verify words, Clean grid, a violations panel, grid statistics | Backend and interface |
| 8 Clues | Write a clue per entry, kept matched to the grid; clue status; numbering | Interface; `cli/src/core/clues.py`, `cli/src/core/numbering.py` |
| 9 Checks and test-solving | A standards check in the CLI (`validate`, in `cli/src/core/validator.py`) that the interface does not reach. No test-solving | CLI |
| 10 Submission | Export as JSON, a printable page or text | Interface (`src/components/ExportPanel.jsx`) |

**Two things this table shows.**

- Theme placement lives in the backend. Under the project rule it belongs in the CLI.
- The black-square limit is hard-coded twice, in the CLI's standards check and in the backend's grid check
  (`backend/core/black_square_suggester.py`), and the two values differ. A venue profile would replace both.

**Removed from the interface on purpose.** Block suggestions for a stuck area (issue #16; the test
`src/__tests__/blackSquareSuggestionsDeletion.test.js` guards against their return; the backend part remains);
pause and resume of a fill (backend routes remain); PDF and .puz export options.

**Earlier documents that bind this work.**

- The September spec built a family of capabilities under `cli/src/domain/` (a grid model, letter-set indexes,
  a propagator, the fillability proof). Its decision 21 keeps the family unwired until all six parts land; two
  were not built when that decision was taken. See "Not yet specified" in the Map.
- The novice spec made autofill safe for a first-time user and put fill quality beyond its default out of
  scope.
- The clue-authoring spec (`docs/superpowers/specs/2026-10-31-clue-authoring-design.md`) defines the clue
  feature and the rule that a new field of the grid document must be carried by every CLI command that writes
  a grid.

**[?]**
- The table and the two lists under it come from an inventory an agent made on 2026-12-08 at this branch's head, from the CLI's help
  output, the adapter, the routes, the API description and the interface's components. One of its rows was
  wrong and is corrected here (it said the fillability proof had no caller). The statements about `preflight`,
  the two block limits, the export formats and the grid sizes were re-checked by Claude against the code the
  same day. The rest was not.

---

## 3. The workflow

**[NOTE]**

The ten stages and what each hands to the next. Solid arrows are the main path. Dotted arrows are the ways
back that constructors describe.

```mermaid
flowchart TD
  S1["1 Target and constraints"] -->|"venue limits"| S2["2 Theme and theme entries"]
  S2 -->|"theme set whose lengths pair"| S3["3 Placing theme entries"]
  S3 -->|"grid with theme entries locked"| S4["4 Black squares"]
  S4 -->|"complete pattern"| S5["5 Testing the grid"]
  S5 -->|"pattern that can be filled"| S6["6 Filling"]
  S6 -->|"filled grid"| S7["7 Review of the full grid"]
  S7 -->|"accepted fill"| S8["8 Clues"]
  S8 -->|"clued puzzle"| S9["9 Checks and test-solving"]
  S9 -->|"checked puzzle"| S10["10 Submission"]
  S5 -.->|"cannot be filled: move blocks"| S4
  S5 -.->|"swap or shift theme entries"| S3
  S6 -.->|"dead end: undo, move a block, add a block"| S4
  S6 -.->|"start over with another grid"| S3
  S7 -.->|"weak area: refill it"| S6
  S9 -.->|"bad crossing found by a solver"| S6
  S9 -.->|"rewrite the clues of that corner"| S8
  S3 -.->|"theme does not work: rework it"| S2
```

| Stage | A good result, as the craft sources describe it |
|---|---|
| 1 | The limits are known: they differ by venue and, at 21x21, by editor. The sources differ on when to look them up |
| 2 | Entries that are familiar and share one tight idea, consistently carried out, in lengths that pair; more candidates gathered than used; often a short revealer or a title |
| 3 | Entries of equal length in symmetric slots; hard letters kept away from where theme entries cross. Whether to spread the entries or stack them is disputed |
| 4 | A connected, symmetric pattern inside the venue's limits, with no closed-off section and few very short words |
| 5 | A pattern for which at least one fill exists, with the tight areas known before filling starts |
| 6 | Lively, familiar fill; no two obscure entries crossing; few abbreviations and partial phrases, not clustered |
| 7 | No repeated word or word part; the weakest entries looked at once more |
| 8 | One accurate, fair clue per entry, pitched at the venue's difficulty |
| 9 | Every fact checked; solved by someone who did not build it; their trouble spots fixed |
| 10 | A file in the form the venue asks for |

**[?]**
- The ways back come from the loops section of the research catalogue's second draft, which was not re-checked
  after its last edits. The right-hand column condenses craft statements; several rest on the two books, of
  which only the theme statements have been read against the source.
- The sources disagree on some of this (spread or stack the theme entries; where to start the fill; how much
  to use automatic fill). Where they disagree the app should not impose one answer. That is a reading.

---

## 4. Options per stage

**[NOTE]**

What the app could do at each stage. This is the exploration's answer to "what all the options are"; it is not
a list of what will be built.

- **Call.** "Automate" or "assist" under ADR-0002, or a note where neither applies: the option needs outside
  data, is engine work, or lies outside the scope. Every call here is Claude's proposal; the owner has
  assigned none.
- **Documented in.** Tools whose documentation describes the feature, as the research found them. "(book)"
  means the only evidence is a statement from one of the two books that has not been read against the source.
- **Where.** The milestone in [docs/roadmap.md](../../roadmap.md), "exists", "later" (beyond the goal or
  undecided), or "out" (outside the scope).

The item-by-item evidence, with statement identifiers, is the research menu (section 6). The grouping below is
Claude's. A tool is named wherever the research cites it for the feature, also when the research files that
feature under a neighbouring stage. Practices done by hand are not rows; they feed the right-hand column of
section 3.

### 1 Target and constraints

| Option | Call | Documented in | Where |
|---|---|---|---|
| A venue profile every later check reads: size, word ceiling, block limit, guidance on three-letter words, symmetry | Automate: the limits are numbers | No tool document; the limits are in the craft sources | M1 |
| Compare a grid with published puzzles of the same venue and weekday | Needs outside data | Crosserville | later |
| Goals and notes for this puzzle | Assist | None; one constructor's practice | later |

### 2 Theme and theme entries

No tool document in the research describes finding a theme. The tools help around it.

| Option | Call | Documented in | Where |
|---|---|---|---|
| Theme workbench: hold more candidates than needed, show each one's length, pair by length, flag orphans, prune | Automate: pairing is arithmetic | None | M1 |
| Normalise an entry | Automate: fixed rules | Exists in the CLI | M1 |
| Keep a revealer, a title, or an unpaired centre entry with the set | Automate the bookkeeping | None | M1 |
| Find candidates by pattern in the word lists, for themes with a mechanical rule | Automate the search, assist the choice | XWordInfo Finder, OneLook; Crossword Compiler builds theme-word lists | M1, extent open |
| Alternates of a needed length for an orphan | Automate the search | None | M1, extent open |
| Check that all entries follow the same pattern | Assist: only mechanical patterns can be tested | None | M1, extent open |
| Theme size against the guidelines (how many entries, how many theme squares) | Automate the count, assist the verdict: the guidelines differ | None | M1, extent open |
| Has this theme or entry run before | Needs outside data | cluer, Crosserville, crosswordtracker, Cruciverb, the xd clue database, XWordInfo; a clue database that can plug into CrossFire | later, as links |
| Draft the theme clues at this stage to test the set | Assist | None; described by two craft sources | later |

### 3 Placing theme entries

| Option | Call | Documented in | Where |
|---|---|---|---|
| Ranked placements, each with a reason | Assist: it is a ranking | Exists in the backend | M2 (moved into the CLI) |
| Place one entry and its partner's slot follows | Automate: geometry | Partly exists | M2 |
| Reject placements for which no fill can exist | Automate: a proof | None as a proof; Crossword Compiler fills around the placed theme words and sends the constructor back to another pattern when that fails | M2 |
| Protect theme entries from edits; clear everything but the theme | Automate | CrossFire; locking exists | M2 |
| Repair moves: swap two entries of equal length, shift an entry, flip or transpose the grid | Automate the move, assist the choice | Crosserville (flip), PuzzleMe (transpose); swapping and shifting are practices by hand | M2 |
| Rules of thumb shown as reasons: which row, how far apart, hard letters away from crossings, shapes a long centre entry forces | Assist: the sources disagree | None | M2, extent open |
| Scan patterns for ones a short theme list fits, placing the entries in order, at random or symmetrically, and show the arrangements | Automate the scan, assist the choice | Crossword Compiler | M5 |

### 4 Black squares

| Option | Call | Documented in | Where |
|---|---|---|---|
| By hand, with the symmetric partner following | Automate the mirror | Phil; unnamed software in the two books (book); exists | exists |
| Number the grid | Automate | Unnamed software in the two books (book); exists | exists |
| Forced blocks: the blocks the ends of theme entries force, with partners | Automate: a rule | None; one constructor's first step | M2 |
| Live counts against the profile: words, blocks, three-letter words, connectivity | Automate | Crosserville (connectivity); a tool the catalogue does not name counts words and blocks and flags short words; partly exists | M2 |
| Other symmetry kinds: left-right, mirror | Automate | None | later |
| Block suggestions for a stuck area, extra "cheater" blocks included | Assist | Backend part exists; panel removed (issue #16) | later |
| A starter grid, or blocks added automatically so that every square is checked | Automate the rules, assist the choice | Exet | M5, extent open |
| A pattern library filtered by entry lengths; search over published grids | Automate the match, assist the choice | Crossword Compiler; Crosserville and ugleh.com (grid search); XWordInfo (pattern lists) | M5 |
| A pattern generator of our own under the venue's rules | Automate the rules, assist the ranking | Crossword Compiler | M5 |
| Heatmaps of where published grids put their blocks | Needs outside data | A site for NYT grids | later |
| Barred and lattice grids | Not applicable | Exet | out (another tradition, not American-style) |

### 5 Testing the grid

| Option | Call | Documented in | Where |
|---|---|---|---|
| A live proof on every edit that no fill exists, naming the dead slots | Automate, one way only: finding no proof promises nothing | The tools document a running fillability check or indicator, not a proof: Qxw, Ingrid, and tools the catalogue does not name. The proof exists in the CLI | M2 |
| An honest third state: not proven either way within the time allowed | Automate | Ingrid | M2 |
| Option counts or colours on the grid | Automate the count; a count is not a promise that a candidate is valid, as one tool's own document says | Crosserville, Exet, Qxw; exists in the CLI | M2 |
| Jump to the most constrained slot | Automate | CrossFire, Exet | M2 |
| A quick fill as a test, showing where it fails | Automate the run; success does not promise a good fill | CrossFire; possible by hand today | exists |
| Choose how much live help is shown: none, the current slot, the whole grid | Assist | Qxw | M2, extent open |

### 6 Filling

| Option | Call | Documented in | Where |
|---|---|---|---|
| Candidates for a slot, ranked by quality and by what each leaves the crossing slots | Automate the measure, assist the choice | CrossFire, Crossword Compiler, CrossHatch, Qxw | M3 |
| Remove or push down candidates that cannot lead to a fill; mark the ones proven to | Automate: exact | CrossFire, Crossword Compiler, Exet | M3 |
| Show letters that are forced, and accept them all at once | Automate | Shown: CrossFire, Crossword Compiler. Shown and accepted at once: Exet, Qxw, Crosserville | M3 |
| Show what a candidate would force elsewhere before choosing it | Automate | Crossword Compiler; CrossFire shows a sample fill for the chosen word | M3 |
| Insert a complete fill once a word is proven to allow one | Assist | CrossFire | M3, extent open |
| Letter frequencies per square of a slot | Automate | Crosserville | M3, extent open |
| Autofill one region on request, with alternatives to accept or reject | Assist (ADR-0004) | CrossFire, Crossword Compiler, Crosserville, CrossHatch, Qxw | M3 |
| Extra effort to find the best fill of a small corner | Assist | CrossFire | M3, extent open |
| Whole-grid autofill | Assist: quality is not guaranteed | Six tools; exists | exists |
| Word verdicts that last: reject or ban a word, approve one, change a score, constrain one slot | Assist | Ingrid, Qxw, Exet, Crosserville; older software lets the word stock be edited (book) | M3 |
| Mark the candidates already tried, and mark a tried word good or bad | Automate the bookkeeping | CrossFire | M3, extent open |
| Richer search: regular expressions, any-vowel and any-consonant wildcards, minimum score per length | Automate | CrossFire, Ingrid, Exet, Crosserville; a word browser that ignores the grid (Ingrid); an anagram finder (Crossword Compiler); plain pattern search exists | M3, extent open |
| A guided walkback from a dead end, naming the slots that cause it | Assist (owner: wanted) | None found | M3 |
| Better fill algorithms | Engine work (owner: "We'll need to improve our algorithms/system too") | Ingrid is reported to find candidates much faster than CrossFire; Crossword Compiler describes a deeper analysis of partial grids | M3, extent open |
| Word lists merged and ranked, each word's score visible | Automate | CrossFire; word lists exist | exists, partly |
| Saved sets of fill settings | Automate | Crossword Compiler | later |
| See a slot's crossing entries and their clues while filling | Automate | CrossFire | later |
| Run a fill from a script | Automate | Qxw; the CLI does this | exists |
| Past answers and clues for a letter pattern | Needs outside data | XWordInfo Finder, CrosswordGiant.com | later, as links |
| Sample clues shown during the fill, so that words hard to clue show up early | Needs outside data | Crosserville | later |

### 7 Review of the full grid

| Option | Call | Documented in | Where |
|---|---|---|---|
| Every entry with its length, score and crossing score, the weak ones pointed out; an average score | Automate | CrossFire | M3 |
| Duplicates and shared word parts | Automate the exact part, assist the verdict: a repeat of different roots may be fine | CrossFire; a limit is noted for plurals that change spelling (book) | M3 |
| Highlight entries under a score; obscure entries that cross | Automate from the scores, assist the verdict | Crosserville | M3 |
| Statistics against the venue profile | Automate | Partly exists | M4, in the final report |
| Entries missing from the dictionary | Automate | Exists (Verify words) | exists |
| Flag squares that too few or too many words check | Automate | Qxw | M4, in the final report |
| Click a count to highlight the entries behind it | Automate | CrossFire | later |

### 8 Clues

| Option | Call | Documented in | Where |
|---|---|---|---|
| Write clues, kept matched to the grid | Assist | Exists | exists |
| Every entry clued; no clue contains its answer; clue length | Automate: exact | No tool for the first two; a submission checker counts clue characters; clue status exists | M4 |
| How a word was clued before; definitions | Needs outside data | Crosserville, XWordInfo, Wordnik; older reference sets on disc (book) | later, as links |
| Keep your own clues for reuse | Assist | Older software (book) | later |
| Clue suggestions for entries without a clue | Assist; needs a language model | Crossword Compiler | later |

### 9 Checks and test-solving

| Option | Call | Documented in | Where |
|---|---|---|---|
| One pre-submission report: every automatic check against the profile | Automate | A submission checker (blocks, three-letter words, word count, clue characters, duplicates); an upload service with a longer report; XWordInfo analyses an uploaded puzzle | M4 |
| A fact-check list: clues that hold something to verify | Assist | None; the craft sources ask for the check | M4 |
| Solve mode: play the puzzle blank in the app | Automate the mode | A test-solve app the catalogue does not name | M4, which form is open |
| A file or page for a test-solver | Automate the export | No tool named; constructors use forums and shared links | M4, which form is open |
| Record a solver's trouble spot and go back to that corner's fill and clues | Assist | None; one constructor's practice | later |

### 10 Submission

| Option | Call | Documented in | Where |
|---|---|---|---|
| Export in the format the venue asks for | Automate | No tool document describes the export itself. One checker reads .puz, .jpz and .ipuz files; one source calls the Across Lite text format the most portable; some older programs print in submission form (book) | M4, format open |
| A "ready to submit" state: the report passes | Automate | One constructor's app is said to make this easy | M4 |
| Publishing and distribution; tracking a submission's outcome | Outside the scope (reading) | Publishing: Crosserville, Crosshare, PuzzleMe. Tracking: none | out |

### Across stages

| Option | Call | Documented in | Where |
|---|---|---|---|
| Everything at 21x21 | A condition on every milestone | The extraction found no tool document that speaks about 21x21 | all |
| Named versions of a puzzle to go back to | Automate | Craft sources describe reverting to a saved version; undo and saved grids exist | later |
| A view of where you are in the workflow and what is unmet | Assist | None | later |

---

## 5. Components

**[NOTE]**

The parts of the app this work touches. `[EXISTING]` is used as it is, `[EXTENDED]` exists and changes,
`[NEW]` does not exist. New parts are named by what they do; where they live in the code is not decided,
except that each follows the project rule: logic in the CLI, then the adapter, a route, the interface.

| Part | | What it does for the workflow | Milestone |
|---|---|---|---|
| Venue profile | `[NEW]` | Holds the limits of a venue and size; the checks read it | 1 |
| Theme workbench | `[NEW]` | Holds candidate entries, lengths, pairs, orphans, revealer and title | 1 |
| Entry normalising (`cli/src/core/conventions.py`) | `[EXISTING]` | Turns a phrase into a grid entry; gains an interface | 1 |
| Theme helpers | `[NEW]` | Candidates by pattern, alternates by length, size against guidelines | 1 |
| Grid document | `[EXTENDED]` | Carries the profile and the theme set; every CLI writer must carry a new field | 1 |
| Theme placement (`backend/core/theme_placer.py`, `backend/core/placement_validation.py`) | `[EXTENDED]` | Moves into the CLI; rejects placements proven unfillable | 2 |
| Fillability proof (`cli/src/domain/fillability.py`) | `[EXTENDED]` | Gains callers beyond the autofill pre-flight: a live signal on edits | 2 |
| Option counts (`cli/src/core/constraint_analyzer.py`) | `[EXTENDED]` | Reaches the interface, drawn on the grid | 2 |
| Forced blocks | `[NEW]` | Places the blocks that theme-entry ends force | 2 |
| Standards check (`cli/src/core/validator.py`) and the backend's grid check | `[EXTENDED]` | Read the venue profile; one set of limits | 1 |
| Candidate ranking | `[NEW]` | Ranks the words for a slot, removes dead ones, shows forced letters | 3 |
| Autofill (the CLI's fill) | `[EXTENDED]` | Fills one region on request and offers alternatives | 3 |
| Word verdicts | `[NEW]` | Remembers rejected and approved words and changed scores | 3 |
| Walkback | `[NEW]` | Names the slots that cause a dead end and leads back | 3 |
| Review list | `[NEW]` | Entries by score, duplicates, obscure crossings | 3 |
| Clue checks (`cli/src/core/clues.py`) | `[EXTENDED]` | Adds the checks a submission needs | 4 |
| Fact-check list | `[NEW]` | Lists the clues that hold something to verify | 4 |
| Final report | `[NEW]` | Runs every automatic check against the profile | 4 |
| Test-solving | `[NEW]` | A solve mode, a file for a solver, or both | 4 |
| Export (`src/components/ExportPanel.jsx`, the CLI's export) | `[EXTENDED]` | Writes the venue's format | 4 |
| Pattern library and pattern search | `[NEW]` | Offers grids that fit the theme entries | 5 |

---

## 6. Resources

**[NOTE]**

**In version control.**

- [docs/ARCHITECTURE.md](../../ARCHITECTURE.md) and [docs/api/openapi.yaml](../../api/openapi.yaml): the app's
  shape and its routes. The CLI's own help output is the authority on its commands.
- The September spec, the novice spec and the clue-authoring spec (named above).
- The project's contributor rules, for how a capability is added and tested across the CLI and the backend.

**Outside version control (gitignored; present only in the main checkout of the machine the research ran
on).** Paths are relative to the repository root.

- data/research/workflow-mining-2026-12/ is the research folder. In it:
  - mining/: statements mined from craft sources (constructors' accounts, a course, tool documentation, two
    books), each with an identifier and a short locator into its source;
  - tools/: the scripts that index the statements and check their quotes;
  - CATALOGUE-draft2.md: the workflow catalogue, second draft, with its loops section;
  - options/research-menu.md: per stage, what each named tool is documented to do and what constructors do by
    hand, with statement identifiers. Section 4 groups it;
  - redteam/: reviews, among them one of the catalogue's fidelity to its statements, one of whether the
    research is sufficient, and one of the theme statements against the two books;
  - sketches/: the diagrams shown to the owner. A page built from them was published privately; it still
    shows a framing the owner rejected (section 7).
- data/research/deep-research-2026-09/ is the September research behind the capability family.
- .handoff/ holds the session log and working notes, among them the app inventory section 2 draws on.

A session working in a git worktree sees neither the research folder nor .handoff/: both exist only in the
main checkout. Files that are staged and not committed are not in a new worktree either.

**External tools the research read about.** CrossFire, Crossword Compiler, Crosserville, Ingrid, Exet, Qxw,
CrossHatch, Phil, PuzzleMe, Crosshare, and the XWordInfo site. Their documentation is the source of the
"Documented in" column; none of them was run.

---

## 7. How we got here

**[NOTE]**

A dated record of the exploration. It is not edited after the fact.

- 2026-12-07. The owner set the goal: learn how constructors build a puzzle, then support it. Craft sources
  were mined into quoted statements and a first workflow catalogue was written from them.
- 2026-12-08, night. A claim-by-claim review found the catalogue overstated: it often gave one author's rule
  as general practice. It was corrected. A second review judged the research insufficient for choosing a
  workflow. Two books were then mined.
- 2026-12-08, morning. The owner ruled on the ways of building, on autofill, on the walkback and on themeless
  puzzles, and signed the scope (section 1). The theme statements from the two books were read against the
  books; some were reworded.
- 2026-12-08, midday. Claude proposed a split into six pieces with a build order and a table of decisions,
  read a bare "go" as acceptance of each row, and wrote that into this document as its section 2. The owner
  rejected the framing: "you're asking to commit on small details that would just burden us", and "not
  addressing my actual query to figure out what all the options are, what fulfills our goal, and a first
  attempt at a roadmap getting there". Section 2 was withdrawn.
- 2026-12-08, 13:05. A first answer: options per stage, and a roadmap whose milestone 1 was "end to end in
  the app". The owner: "For milestone 1, isn't it more the end goal ? And the milestones are how we get
  there ?". The roadmap was rebuilt with the goal at the end (ADR-0005).
- 2026-12-08, afternoon. The owner asked for this package: the goals, the design, the context, the resources,
  the components, the decision records and the roadmap, "without the details we still haven't figured out".

**What the exploration taught, for whoever continues it.**

- A synthesis written from a compressed view of the statements overstates. Check it claim by claim before it
  is shown.
- The owner's question is answered whole, in one reply. Small choices are taken on a safe default and
  reported, not asked.
- A bare "go" means carry on. It accepts nothing that was not stated.

---

## 8. Risks and known limits

**[?]**

- **The research was judged insufficient** by its own review, and the gaps it named are not closed. The
  review is in the research folder (section 6).
- **Most book statements are unchecked.** Only the theme statements were read against the two books. Section
  1 says no section may rest on an unchecked one. Sections 3 and 4 mark where they do; nothing the roadmap
  calls part of a milestone rests on a book statement alone.
- **Section 4 was line-checked once.** Claude read the research menu and grouped it; an independent agent then
  checked every row's tools against the menu and looked for documented features with no row, and its findings
  were applied (2026-12-08). The check was not repeated after the corrections, and a handful of minor documented
  features (opening a file, entering letters) have no row on purpose.
- **The research folder has one copy**, outside version control, on one machine.
- **Tool features come from documentation**, never from running the tool.
- **21x21 is thin.** Few sources speak about it, and nothing about the app's speed at that size is measured.
- **The September spec's decision 21** stands against wiring the fillability proof wider. A change to it was
  drafted on 2026-12-08 on the strength of the misread "go" and was withdrawn; the draft is kept in .handoff/.

---

## 9. Changelog

- **0.3.0** (2026-12-08, Claude). Section 2 "Decomposition" removed: it said the owner had accepted it, and he
  had not. Added the Map, the context, the workflow, the options, the components, the resources, the record
  and the limits. Section 1 unchanged.
- **0.2.0** (2026-12-08, Claude). Added section 2 "Decomposition". Withdrawn in 0.3.0.
- **First version** (2026-12-08, Claude with the owner). Section 1 "Scope", signed.
