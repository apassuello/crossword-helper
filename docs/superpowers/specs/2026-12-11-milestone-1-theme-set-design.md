# Milestone 1, a theme set: specification

**Version 0.3.3** · Claude with Arthur Passuello · 2026-12-14 · status: proposed by Claude, except where the
owner's words are quoted; the choices of sections 3 and 4, and the numbers of section 5 with its two
warning-only rules, are ruled by him.
Covers slices 1 to 3. Each later slice is added here, and reviewed, before its tasks are written.

---

**What this document answers**

- What is settled for milestone 1, and by whom?
- In which slices is it built?
- What exactly must each specified slice do?

The scope, the workflow and the reasons are in the
[construction-workflow design](2026-12-08-construction-workflow-design.md); the milestone is in the
[roadmap](../../roadmap.md). The tasks are in the
[plan](../plans/2026-12-11-milestone-1-theme-set.md).

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for what the code must do. Read `[NOTE]` only for context. `[?]` blocks are proposals
nobody has ruled on. Sentences in quotation marks are the owner's words, with their date. Decisions are
numbered once across the document. Code that implements one cites it with its section, as
"Decision N (milestone-1 spec, section 3)".

---

## 1. What is settled

**[SPEC]**

| Matter | Status | Record |
|---|---|---|
| The venue profile is one set of limits per size, looked up, not saved and not chosen | Accepted (owner, 2026-12-11) | [ADR-0006](../../adr/0006-the-venue-profile-is-one-set-of-limits-per-size.md) |
| How the work is run. Slice 1: agents dispatched from one coordinating session. From slice 2: a coordinating session per slice and a worker session per task | Accepted (owner, "accept both", 2026-12-11, for slice 1; "accept all", 2026-12-12, from slice 2) | The plan's header and its "Execution protocol, from slice 2" |
| The theme set is kept in the grid document | The design's default; shown to the owner, not ruled | The design's Map, "Not yet specified" |
| Theme helpers are specified after the workbench is in use | The design's default; shown to the owner, not ruled | The design's Map, "Not yet specified" |

---

## 2. Slices

**[NOTE]**

Proposed by Claude and revised once after a simplicity review; the owner approved the revision ("yes",
2026-12-11).

| Slice | What the constructor gets | Specified in |
|---|---|---|
| 1 Document | The theme list loaded in the theme panel is saved with the grid and comes back | Section 3 |
| 2 Workbench, CLI | Normalised form, length, pairs by length, orphans, centre entry, revealer and title | Section 4 |
| 3 Profile | One set of limits per size, read by the CLI's standards check and the backend's grid check | Section 5 |
| 4 Workbench, interface | Type, paste or load candidates, prune, mark, hand the set to placement | Not yet |
| 5 Theme helpers | Candidates by pattern, alternates of a needed length, theme size against the profile | Not yet |

Slice 1 is first because every later slice reads or writes the document field it adds. Slice 2 reads that
field and writes nothing; this sentence changed on 2026-12-12 with the first choice of section 4, which the
owner ruled the same day.

---

## 3. Slice 1: the theme set is a field of the grid document

**[SPEC]**

**Decision 1: the field.** The grid document gains one optional top-level field, `theme`, whose value is a
JSON object. It holds the theme set the constructor is developing: texts, with no positions. It is not the
placed theme entries that `fill` takes with `--theme-entries` and that a pause state keeps: those are keyed by
position, and nothing reads `theme` during a fill. In this slice the interface writes one shape:
`{"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}`, one object per loaded word, in the order the
list was loaded. Later slices add keys to the object.

**Decision 2: `fill` carries it and never inspects it.** Every file `fill` writes, and every pause state,
holds the input's `theme` exactly as it came. On a resume the pause state's value is the one written, as for
`clues`.

**Decision 3: `import-grid` and `export` accept an object or refuse.** The refusal's message is
`Invalid grid data: "theme" must be an object`. `export` writes `theme` only when its input has it, after
`clues`.

**Decision 4: commands that write a fresh grid write no `theme`.** `new` and `import-nyt`.

What each CLI writer does, by the value of the input's `theme`:

| Writer | Key absent | `null` | Not an object (`[]`, `"x"`, `3`) | An object |
|---|---|---|---|---|
| `fill`: the result file, in place or with `-o`; the nothing-to-fill save; the paused save | No key | `null` | Unchanged | Unchanged |
| A pause state, and the files a resume writes | No key | `null` | Unchanged | Unchanged |
| `export --format json` | No key | Refused | Refused | Written last, unchanged |
| `import-grid` | No key in its output | Refused | Refused | In its output, unchanged |
| `new`, `import-nyt` | No key | n/a | n/a | n/a |

**Decision 5: the backend passes it through.** The import route's response holds `theme` when the CLI's
result does. The export route sends `theme` to the CLI when its request has the key. A refusal is answered as
any other refused grid file is.

**Decision 6: the interface saves it with the grid.**

- Loading a list in the theme panel replaces the document's theme set with the loaded words. A load that
  fails its check leaves the set as it was.
- A change of the theme set marks the document unsaved. Saving clears that, and the saved entry holds `theme`.
- Opening a saved entry that holds a theme set shows its words in the theme panel, with their placement
  suggestions, without a file being chosen.
- The JSON export holds `theme` when the document has a set. The printable and text exports do not change.
- Importing a grid file replaces the theme set with the file's, or with none when the file has none.

**Decision 7: a malformed `theme` never hides a saved grid.** The interface takes a `theme` as a set only
when it is an object whose `entries` is a non-empty array of objects that each hold a string `text`. Anything else, in
a saved entry or in an imported file's object, is treated as no theme set, and the grid is opened all the
same.

**Not in this slice.** Typing or editing entries; normalising; lengths, pairs and orphans; revealer, title and
centre entry; unused candidates. The loaded list is the set.

**[SPEC]**

**Three rules above were choices between defensible answers. The owner ruled on each** (2026-12-11: "accept
all three", to the options quoted here, each the recommended one):

- **A new grid starts with no theme set.** Chosen: "Starts with none, as it does for clues." Set aside: "Keeps
  the set, so you can start over at another size without reloading".
- **Undo and redo leave the theme set alone.** Chosen: "No: undo covers grid and clues only, so the undo
  history stays untouched." Set aside: "Yes: loading becomes one undoable step, which means changing the undo
  history's snapshots". So undoing every grid edit after loading a list leaves the document unsaved.
- **`import-grid` refuses a `theme` that is not an object.** Chosen: "The import is refused with a message."
  Set aside: "The bad value is dropped and the grid is imported".

**[SPEC]**

**Three rules Claude chose while building slice 1** (2026-12-11). **The owner ruled on them on 2026-12-12**,
after seeing the slice in the browser: "go with defaults", to a table whose row for them read "Section 3's
three rules: kept as built". Each chosen option stands.

- **A theme set counts as content for the replacement confirm.** Chosen: New grid, Open and Import ask
  before replacing a document whose only content is a theme set, as they do for clues. Set aside: replace it
  unasked, which loses the set, although Decision 6 makes it unsaved work.
- **A theme-only change leaves the restored-save banner open.** Chosen: the banner closes on a grid or clue
  change only, as before. Set aside: any change of the document, the theme set included, closes it.
- **A list load that answers after the document was replaced is dropped.** Chosen: the document id at the
  start of the load must still be the open one; if not, the list is not loaded and one message says the grid
  changed. This also drops a load during a save that forks (a new id, the same grid on screen), and accepts
  one across an Open of the entry already open (the same id). A count of document replacements would decide
  both cases exactly. Set aside: put the late list into whatever document is open.

---

## 4. Slice 2: the theme report in the CLI

**[SPEC]**

**Decision 8: one command reports on a theme set and writes nothing.** `theme report FILE` reads a JSON file
and prints one JSON object. From the file it reads the keys `size` and `theme` and no other, so a saved or
exported grid document is a valid input, and so is a file that holds only those two keys. No file is changed,
so no writer has anything new to carry. `theme` is a command group, as `clues` is. The output is the same
with or without `--json-output`, as for `clues check`.

**Decision 9: three keys join the `theme` object.** Decision 1 lets later slices add keys to it.

| Key | On | Value | Meaning |
|---|---|---|---|
| `centre` | an entry | `true` or `false` | The entry is meant for the centre of the grid, where it needs no partner. At most one entry holds `true` |
| `revealer` | an entry | `true` or `false` | The entry is a revealer. Any number of entries may hold `true` |
| `title` | the `theme` object | a string | The puzzle's title. It is not an entry: it is not normalised and has no length |

An absent key means `false`, or no title. Only `theme report` reads these keys. `fill` and the pause states
carry the whole object (Decision 2). `import-grid` and `export` still check only that `theme` is an object
(Decision 3). What the interface takes as a set (Decision 7) does not change, and the interface writes none of
the three before slice 4.

**Decision 10: what the report says.** A report is one object with these keys:

| Key | Value |
|---|---|
| `success` | `true` |
| `size` | The file's `size` |
| `title` | The file's `theme.title`, or `null` when there is none |
| `entries` | One object per element of `theme.entries`, in the file's order; its fields are below |
| `lengths` | Decision 11 |
| `orphans` | Decision 11 |
| `centre` | Decision 12 |

The fields of an entry:

| Field | Value |
|---|---|
| `index` | The element's position in `theme.entries`, from 0 |
| `text` | As in the file |
| `normalized` | The grid form: what `ConventionHelper.normalize` (`cli/src/core/conventions.py`) returns for `text`, as the `normalize` command prints it |
| `length` | The number of characters of `normalized` |
| `centre`, `revealer` | The entry's marks; `false` when the key is absent |
| `status` | One value from the table below |

Normalising a grid form returns it unchanged, so an entry whose `text` is already a grid form has that same
value as its `normalized`. A test pins this over the value classes below.

An entry's `status` is the first row that applies, from the top.

| `status` | When | Counted for pairs |
|---|---|---|
| `too_short` | `length` is less than 3; an entry with no letter has length 0 | No |
| `too_long` | `length` is greater than `size` | No |
| `duplicate` | An earlier entry, whatever its status, has the same `normalized` | No |
| `centre` | The entry is marked `centre` | No |
| `orphan` | No other counted entry has its `length` | Yes |
| `paired` | At least one other counted entry has its `length` | Yes |

The 3 is the length below which the grid has no slot: `Grid.get_word_slots` (`cli/src/core/grid.py`) leaves
shorter runs out, and the standards check reports them as errors. If the venue profile (slice 3) comes to
hold this limit, the report reads it from there.

**Decision 11: pairs are by length.** The report assumes half-turn symmetry, whatever the document's own
symmetry setting says: it is the only kind the design covers (the row on symmetry kinds in its table of items
not yet specified). Under it an entry's partner sits in the slot opposite, which has the same length and the
same direction, so two entries can be partners exactly when their lengths are equal. `lengths` holds one
object per length found among the counted entries, shortest first, each with `length` and `indexes`, the
counted entries of that length in rising order. With three entries of one length all three are `paired`: one
of them will end without a partner, and which one is the constructor's choice. `orphans` holds the indexes
whose status is `orphan`, in rising order.

**Decision 12: the centre entry.** `centre` is `null` when no entry is marked, and otherwise
`{"index": i, "fits": true or false}`. `fits` is `true` when the entry's status is `centre` and `size` and
`length` are both odd. A slot is its own opposite only when it is an across slot centred in the middle row or
a down slot centred in the middle column, and a grid of even size has neither.

**Decision 13: what is refused.** The rows are tried from the top and the first that applies decides.

| | The file | Result |
|---|---|---|
| 1 | The path does not exist | The argument check refuses it, with exit 2 and no JSON, as for `clues check` |
| 2 | It cannot be read: a folder, or bytes that are not UTF-8 | Refused: `Cannot read <file>: <reason>` |
| 3 | It is not JSON | Refused: `Invalid JSON: <reason>` |
| 4 | It is not a JSON object | Refused: `A grid file must hold a JSON object, got <type>` |
| 5 | `size` is absent | Refused: `Invalid grid data: missing "size"` |
| 6 | `size` is not a JSON integer from 3 to 25; `15.0`, `"15"` and `true` are not | Refused: `Invalid grid size: <value>. Must be between 3 and 25.` |
| 7 | `theme` is present and is not an object; `null` is not | Refused with Decision 3's message |
| 8 | `title` is present and is not a string; `null` is not a string | Refused: `Invalid theme: "title" must be a string` |
| 9 | `entries` is present and is not an array; `null` is not | Refused: `Invalid theme: "entries" must be a list of objects that each hold a string "text"` |
| 10 | An element of `entries` has a fault. The elements are taken in order and the first one with a fault decides. Within an element, three checks in this order: it is an object holding a string `text`; its `centre`, when present, is `true` or `false`; its `revealer` likewise. `1`, `0`, `null` and `"true"` are not `true` or `false` | Refused: row 9's message for the first check; `Invalid theme: "centre" must be true or false` for the second; the same with `revealer` for the third |
| 11 | More than one entry holds `"centre": true`, whatever their statuses would be | Refused: `Invalid theme: more than one entry is marked "centre"` |
| 12 | Anything else | A report |

Any key not named in this section is ignored, in the file, in `theme` and in an entry. When `theme` is absent, has no `entries`, or has `"entries": []`, the report is on an
empty set: `entries`, `lengths` and `orphans` are `[]` and `centre` is `null`.

Rows 2 to 6 print `{"success": false, "error": message}`; rows 7 to 11 print
`{"success": false, "code": "INVALID_THEME", "error": message}`. Both exit 1. The messages of rows 2, 3, 4 and
6 are the ones `import-grid` prints.

**Decision 14: the backend passes it through.** The adapter gains one method that runs `theme report` on a
temporary file. The route `POST /api/theme/report` checks its body as `_json_body`
(`backend/api/grid_file_routes.py`) does and nothing more, writes the body's `size` and `theme` into that
file, each only when the body holds the key, and returns the CLI's report with 200. A refusal is answered 400
with the CLI's message: code `INVALID_THEME` when the CLI's object carries it, and `INVALID_GRID` otherwise,
as `/clues/check` does with `INVALID_CLUES`. A timeout is answered 504, code `TIMEOUT`, message
`Theme report timed out`. CLI output that is not one JSON object is answered 500, code `INTERNAL_ERROR`,
message `Theme report returned unreadable output`; any other failure is 500 with `Theme report failed`. The
backend inspects neither value. The route is documented in `docs/api/openapi.yaml`, where
`test_openapi_documents_every_live_route` requires it. One test runs the real CLI process through the adapter,
and one checks that the real CLI accepts the arguments the adapter builds.

**Value classes.** Test rows are built from these. The `normalized` values are what the code returns today
(`python -m cli.src.cli normalize "<text>" --json-output`); a test takes them from a run, not from this table.

| Class of `text` | Example | `normalized` | `length` | Status when no other row applies, at size 15 |
|---|---|---|---|---|
| Already a grid form | `TINAFEY` | `TINAFEY` | 7 | `orphan` or `paired` |
| A phrase a named rule matches | `Tina Fey` | `TINAFEY` | 7 | `orphan` or `paired` |
| Accents and spaces | `café au lait` | `CAFEAULAIT` | 10 | `orphan` or `paired` |
| Digits, which normalising drops | `30 Rock` | `ROCK` | 4 | `orphan` or `paired` |
| A letter outside A to Z | `Æon Flux` | `ÆONFLUX` | 7 | `orphan` or `paired` |
| No letter | `!!!`, spaces only, and the empty string | the empty string | 0 | `too_short` |
| One or two letters | `Hi` | `HI` | 2 | `too_short` |
| The grid form of an earlier entry | `Tina Fey` after `TINAFEY` | `TINAFEY` | 7 | `duplicate` |
| Longer than the grid | `It's a Wonderful Life` | `ITSAWONDERFULLIFE` | 17 | `too_long` |

Each of these has a row of its own:

- one, two and three counted entries of one length: an `orphan`; two `paired`; three `paired`;
- a length of exactly 3 and a length equal to `size`: both counted;
- a repeat whose first copy has no other partner: the first copy is an `orphan`; three copies of one entry:
  one counted and two `duplicate`;
- an entry that is longer than the grid and a repeat of an earlier one: `too_long`; two `too_long` entries of
  one length: neither is `paired`;
- a `centre` entry that shares its length with exactly one other entry: the other is an `orphan`;
- a first copy marked `centre` and a later copy without the mark: `centre` and `duplicate`;
- `centre` with an odd length at an odd size, one of them of length equal to `size` (`fits` is `true`); an
  even length at an odd size, and an odd length at an even size (`false` both times);
- an entry marked `centre` whose status is `too_short`, `too_long` or `duplicate`: it keeps that status and
  `fits` is `false`;
- `revealer` on a `paired` entry, on the `centre` entry, and on two entries at once: no status changes;
- a `title`, no `title`, and a `theme` that holds a `title` and no entries: the string, `null`, and an
  empty-set report that carries the title;
- a whole grid document as `export` writes it, and a file that holds only `size` and `theme`, with one theme
  set: the same report;
- every row of Decision 13; for the marks of row 10 the values `1`, `0`, `null`, `"true"` and `[]`; for row
  11 two marked entries of which one would be `duplicate` or `too_short`;
- two faults in one file: no `size` with `"theme": null` (row 5 decides); a faulty `centre` on the first
  element with a second element that has no `text` (the `centre` message); two marked entries with a `title`
  that is not a string (row 8 decides).

**Not in this slice.** The interface (slice 4): typing, pasting, pruning and marking; whether the document
keeps what was typed beside its grid form; whether the interface keeps keys of `theme` it does not know when
it saves; which rule a loaded list goes through (see the note below). Any change to the normalising rules or
to the list load. The venue profile (slice 3). Theme helpers (slice 5).

**[NOTE]**

Three things the report does not hide and does not fix.

- Normalising keeps letters only, so `30 Rock` becomes `ROCK`. The report shows `text` beside `normalized` and
  adds no warning of its own.
- A grid form can hold a letter outside A to Z: `Æon Flux` becomes `ÆONFLUX`, and `Grid.place_word`
  (`cli/src/core/grid.py`) refuses such a word. The report gives it a length and a status like any other.
- Theme words are cleaned in a second place, under another rule. The list load (`upload_theme_words` in
  `backend/api/theme_routes.py`) trims and upper-cases each line in the backend and takes it only when it is
  all letters; any other line is skipped with a warning. So `Tina Fey` in a list file is skipped today, and
  the report makes `TINAFEY` of it. This slice leaves the list load as it is. The project rule puts such
  logic in the CLI; slice 4 decides whether a loaded list goes through the normaliser.

A `theme` that holds a title or marks and no entries gets a report, while the interface takes it as no theme
set (Decision 7).

**[SPEC]**

**Choices Claude made while writing this section. The owner ruled on them on 2026-12-12:** "go with
defaults". The first three were put to him in a table, each with its chosen option as what accepting takes;
the others had been listed to him as defaults taken unless he overrode them. Each chosen option stands.

- **What the command reads.** Chosen: a grid file, from which it takes `size` and `theme`, so
  `theme report puzzle.json` works on any saved or exported puzzle and the marks travel with it. Set aside: a
  file that holds a theme set alone, with the size as an option of the command; and a list of entries on the
  command line, which holds neither the marks nor the size. This choice changed a sentence of section 2 that
  sat under a note the owner approved; until 2026-12-12 it read: Slice 2 reads nothing slice 1 adds and can be
  built beside it once it is specified here.
- **What is left out of the pairing.** Chosen: a repeat of an earlier entry, an entry shorter than 3 letters
  and an entry longer than the grid are not counted. Set aside, for each of the three on its own: count it, as
  the roadmap's line on pairs and orphans reads when taken alone. Two copies of one entry would then show as a
  pair, and so would two entries that fit no slot.
- **Marks are strict.** Chosen: one centre entry at most, and a file with two is refused, although a grid of
  odd size has two slots that are their own opposite, one across and one down; a mark that is not `true` or
  `false`, or a title that is not a string, refuses the whole file. Set aside: read a faulty mark as absent;
  allow a second centre entry.
- **Any number of revealers.** Set aside: one at most.
- **A length with an odd number of entries.** Chosen: all of them show as `paired`. Set aside: name the one
  left over, which the tool cannot know.
- **Which status wins when two apply.** Chosen: the table's order, so a repeat that is also too long shows as
  `too_long`, and a marked centre entry that is a repeat shows as `duplicate`.
- **A file with no theme set gets an empty report.** Set aside: refuse it.
- **The report assumes half-turn symmetry** even when the document has symmetry switched off. Set aside: read
  the setting and report no orphans when it is off.
- **`fits` is reported for the centre entry.** Set aside: report the mark alone.
- **`theme` is a command group** with one command for now, so that slice 5's helpers have a place. Set aside:
  a single command.

---

## 5. Slice 3: one set of limits per size

**[NOTE]**

The owner saw the numbers and where each comes from on 2026-12-14, as ADR-0006 asks, and answered "sure". He
added: "Let's not go overboard with such strict rules for now", "Just don't overdo it", and, to the proposal
to leave out the three-letter guidance and symmetry, "No 3 letters is ok to keep, symmetry you can drop." The
numbers of Decision 15 are ruled by that "sure". Decisions 16 to 18 are Claude's, kept small on those words,
and had no separate review, except for two parts the owner ruled. Decision 17's clause on a size with no set
(0.3.2). And, on 2026-12-14 ("7. A", to the question "Should limits only warn, and should the backend's own
black-square advice go?"), Decision 16's rule that going over is a warning and never an error, and Decision
18's removal of the backend's warning above 16% and its three suggestions (0.3.3). That answer beat making the
word and black-square limits errors, and keeping the backend's warning and suggestions beside the profile's
lines.

**[SPEC]**

**Decision 15: the sets.** They are in `cli/src/core/profile.py` and nowhere else.

| Size | Word ceiling | Black-square limit | Three-letter words |
|---|---|---|---|
| 11 | none | 20 | none |
| 15 | 78 | 38 | 20 |
| 21 | 140 | 74 | none |

Any other size has no set.

**Decision 16: going over is a warning, never an error.** One function builds the lines, so the CLI and the
backend say the same words:

- `{n} words: the usual maximum for {size}x{size} is {max}.`
- `{n} black squares: the usual maximum for {size}x{size} is {max}.`
- `{n} three-letter words: more than {max} is a lot for {size}x{size}.`

A line appears when the count is above the number, and not at the number. A size with no set gives no line,
and neither does a limit that is "none". Words are the slots of `Grid.get_word_slots()`, three-letter words
are those of length 3, and black squares are `Grid.get_black_squares()`.

**Decision 17: the CLI's standards check.** `GridValidator.validate_all` loses its error above 17% black
squares and keeps its signature; symmetry, connectivity and the minimum length of 3 stay errors.
`GridValidator.limit_warnings(grid)` returns the lines of Decision 16. The `validate` command prints them
under `Warnings:`, and its return code depends on the errors alone. `meets_nyt_standards` in
`GridValidator.get_grid_stats` is true when the size has a set, there is no error and there is no line.
For a size with no set, `validate` does not print "Meets NYT standards". The owner ruled the flag and that
line on 2026-12-14 ("About the decision : A"), over keeping them for such sizes and over a black-square
limit for every size. Claude's default, in the same spirit: such a grid with no error gets the banner
`VALID - no errors`, as a grid with a line does, not "Grid meets all standards!". Only
`--allow-nonstandard` reaches such a size, since the CLI's standard sizes are the three with a set; the
backend passes that flag itself for any other size, so `/api/number`'s `meets_nyt_standards` is false for
such a grid from the web app, which does not read it.

**Decision 18: the backend's grid check.** In the answer of `POST /api/grid/validate`:

- `warnings` gains the lines of `GridValidator.limit_warnings`, from the same `Grid` the structural check
  builds. A grid that check cannot read gets no line, as it gets no structural check.
- `validate_grid_for_black_squares` loses its warning above 16%.
- The three suggestions go (low word count, high word count, above 20% black). `suggestions` stays in the
  answer, as an empty list.
- `limits` replaces `word_count_range`: `{"word_ceiling": 78, "black_limit": 38, "three_letter_words": 20}`
  at 15x15, with `null` for "none", and `"limits": null` for a size with no set. `docs/api/openapi.yaml`
  changes in the same task.

**[NOTE]**

Where the numbers come from. The sources are listed in [SOURCES.md](../../resources/SOURCES.md), the two
books as M1-S1 (Berry, 2004) and M1-S2 (Rosen and Kurzban, 1995); the books are held in the project's
untracked research files.

- **Word ceilings.** The New York Times' submissions page, the one venue text read first-hand: "78 words for
  a 15x15 (72 for a themeless); 140 for a 21x21. Maximums may be exceeded slightly at the editor's
  discretion, if the theme warrants." Other venues allow more at 21x21, up to 150. The themeless 72 is not
  held: the app does not know whether a grid is themed.
- **Black squares.** No venue text held gives a number today; the same page says "Black squares should be
  used in moderation." 38 and 74 are the construction books' numbers (Berry, 2004: "For a 15x15 crossword, a
  maximum of 38 black squares is the industry standard"; Rosen and Kurzban's 1995 handbook gives 74 at
  21x21), and they are what the 17% rule allowed.
- **11x11.** No source held states a limit for this size. 20 is what the 17% rule allowed there, and what
  the books' "about a sixth" gives.
- **Three-letter words.** Berry's own guideline: "(For a 15x15 grid, I'd try not to exceed 20.)"

Left as they are: symmetry; the minimum length of 3, which the profile does not hold, so the theme report of
section 4 keeps its own; and `word_count_ranges` in `backend/core/black_square_suggester.py`, which ranks
black-square suggestions and is not the grid check. Its numbers have no source.

---

## 6. Changelog

- **0.3.3** (2026-12-14, Claude). Section 5's note: the owner's "7. A" rules Decision 16's warning-only rule
  and Decision 18's removal of the backend's 16% warning and three suggestions, as built. No decision changes.
- **0.3.2** (2026-12-14, Claude). Decision 17: a size with no set never meets the standards and `validate`
  prints no "Meets NYT standards" line for it (the owner's "A"); such a grid with no error gets the banner
  `VALID - no errors` (Claude's default).
- **0.3.1** (2026-12-14, Claude). Section 5: the source note cites the two books by their `SOURCES.md` rows,
  M1-S1 and M1-S2, which that file did not have. No decision changes.
- **0.3.0** (2026-12-14, Claude). Section 5: slice 3, one set of limits per size. The owner's "sure" on the
  numbers and their sources.
- **0.2.2** (2026-12-12, Claude). Decision 13, row 8: `"title": null` is refused. This is what the row and the
  ruled choice "a title that is not a string refuses the whole file" already said; rows 7 and 9 spell out
  `null` and row 8 did not, so Task 4's worker asked. Nothing in the app or the CLI writes `theme.title`.
- **0.2.1** (2026-12-12, Claude). The owner's ruling ("go with defaults") on section 4's choices and on the
  three rules of section 3 that were open.
- **0.2.0** (2026-12-12, Claude). Section 4: slice 2, the theme report in the CLI, revised once after its
  review. Section 1: how the work is run from slice 2. Section 2: slice 2 reads the field slice 1 added.
- **0.1.1** (2026-12-11, Claude). Section 3: three unruled rules chosen while building slice 1.
- **0.1.0** (2026-12-11, Claude). First version: what is settled, the slices, slice 1.
