# Milestone 1, a theme set: specification

**Version 0.5.2** · Claude with Arthur Passuello · 2026-12-27 · status: proposed by Claude, except where the
owner's words are quoted; the choices of sections 3 and 4, the numbers of section 5 with its two
warning-only rules, and the choices A to M of section 6, are ruled by him.
Covers slices 1 to 4. Each later slice is added here, and reviewed, before its tasks are written.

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
| 4 Workbench, interface | Type, paste or load candidates, prune, mark, hand the set to placement | Section 6 |
| 5 Theme helpers | Candidates by pattern, alternates of a needed length, theme size beside the guides' figures | The [theme-assistant spec](2026-12-13-theme-assistant-design.md); the size in Decision 34, section 4 |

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
- The JSON export holds `theme` when the document has a set. The text export does not change. The printable pages take
  their heading from its `title` since 2026-12-19 (until then: "The printable and text exports do not change").
- Importing a grid file replaces the theme set with the file's, or with none when the file has none.

Its first rule is replaced by Decision 31 (section 6, the owner's ruling B, 2026-12-14): the file's lines are
added to the set, and the rule on a late load stays for the read.

**Decision 7: a malformed `theme` never hides a saved grid.** The interface takes a `theme` as a set only
when it is an object whose `entries` is a non-empty array of objects that each hold a string `text`. Anything else, in
a saved entry or in an imported file's object, is treated as no theme set, and the grid is opened all the
same.

Replaced by Decision 28 (section 6, Claude's default, not ruled): a title alone also makes a set, and a mark that is
not `true` or `false` makes the `theme` no set.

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

An absent key means `false`, or no title. Only `theme report` reads these keys, and, since
2026-12-19, the printable pages read `title`. `fill` and the pause states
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
| `theme_size` | Decision 34 |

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

Decision 29 (section 6; the owner's ruling A for the set-aside status, the rest Claude's default) adds a status,
`aside`, as the first row of this table; adds the field `aside` to an entry; and limits the `duplicate` row to an
earlier entry that is not set aside, where it now says "whatever its status".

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

Decision 29 (section 6) adds a fourth check to row 10, after `revealer`: `aside`, true or false, refused with
`Invalid theme: "aside" must be true or false`.

**Decision 34: the theme's size beside the guides' figures.** `theme_size` is
`{"entries": n, "letters": m, "guides": [...]}`. `entries` and `letters` count the entries whose status is `orphan`,
`paired` or `centre`, and their letters. The report reads no positions (Decision 8), so a square that two entries
share counts twice. `guides` has one `{"source", "says"}` per guide that gives a figure for a grid of that `size`,
in a fixed order, and is `[]` for a width none names: no figure is scaled from another width. `says` is text,
because nothing is computed from it. The report gives no verdict, for the guides differ; that is the design's
"Automate the count, assist the verdict". The figures live in `_GUIDES` (`cli/src/core/theme_report.py`), with
their sources, and nowhere else: the panel shows them and the assistant's `size` note sends the model to them.

On screen the summary line of Decision 25 gains `N theme letters` after the lengths, left out when it is 0. Under
it a fold, closed at first, reads `What the guides say for 15 wide` and lists each guide (the owner's choice,
2026-12-22, over a list that is always open). For a width without guides it is one line, `No guide gives a theme
size for 11 wide.` The figures hang on the size alone, so they stay while a changed set is checked.
The fold, or the line, stands between the summary line and the entries. Neither shows when the set has no entry at
all, nor while the last report has failed, when the summary line is gone too (Decision 25).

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
to the list load. The venue profile (slice 3). Theme helpers (slice 5). Section 6 decides the three questions
of the interface: what the document keeps beside the grid form (Decision 20), the keys of `theme` the
interface does not know (Decision 27) and the list load (Decision 31).

**[NOTE]**

Three things the report does not hide and does not fix.

- Normalising keeps letters only, so `30 Rock` becomes `ROCK`. The report shows `text` beside `normalized` and
  adds no warning of its own.
- A grid form can hold a letter outside A to Z: `Æon Flux` becomes `ÆONFLUX`, and `Grid.place_word`
  (`cli/src/core/grid.py`) refuses such a word. The report gives it a length and a status like any other.
- Theme words are cleaned in a second place, under another rule. The list load (`upload_theme_words` in <!-- docs-check: allow (historical record) -->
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

## 6. Slice 4: the theme workbench on screen

**[NOTE]**

From draft 0.6 (`be49ae7`) of the slice-4 section, reviewed once by a cold reader. The owner ruled the six
choices of 6.6 (A to F) and nothing else. Decisions 19 to 33 carry numbers here, and are Claude's defaults and
not ruled, except in the parts 6.6 names: A (Decisions 22 and 29), B (Decisions 20 and 31), C (Decision 31),
D and E (Decision 26) and F (Decision 22).

### 6.1 What the slice is

**[NOTE]**

The roadmap's lines for it: "Theme workbench: hold more candidates than needed, see each one's normalised
form and length, see which pair by length and which are orphans, prune, and hand the set to placement" and
"Revealer, title and an optional unpaired centre entry, kept with the set". The construction-workflow design
keeps "the theme set and its unused candidates" in the grid document.

Read on 2026-12-14 on `main`, after slices 1 and 2 were merged:

- The Theme panel (`ThemeWordsPanel`) loads a list from a file and nothing else. It has no control to type,
  remove, reorder or mark an entry, and no title field. It shows each word with its length, then placement
  suggestions with "Apply This Placement" and "Apply All Best Placements".
- `App.jsx` holds the set as `{ entries: [{ text }] }` or nothing. `themeSetOf` (`src/lib/gridEdits.js`)
  takes a `theme` as a set only when `entries` is a non-empty array of objects with a string `text`, and
  returns it as it is, so keys it does not know stay in the object.
- A file's lines go to `POST /api/theme/upload`, where `upload_theme_words` upper-cases each line, drops <!-- docs-check: allow (historical record) -->
  repeats without a word, and skips with a warning any line that is not letters only. So `Tina Fey` is
  skipped there, while the theme report makes `TINAFEY` of it.
- `POST /api/theme/report` exists and no function in `src/api/` calls it. Its entry statuses are
  `too_short`, `too_long`, `duplicate`, `centre`, `orphan` and `paired` (Decision 10).
- Placement suggestions come from `POST /api/theme/suggest-placements`, which refuses a list of more than 50
  words and any word that is too long, too short or not letters only.

Three inputs the plan gives this section: the list load cleans theme words under another rule than the
report; a `theme` that holds only a title gets a report from the CLI while the interface takes it as no set;
and the panel takes the set only from `App`, its mode with a list of its own goes, and its guards against
late answers stay.

### 6.2 What the constructor can do

**[SPEC]**

**Decision 19: the Set view is a workbench.** Top to bottom: a title field; a box to add entries; a summary line; the
entries in the set; the entries set aside; the placement block that exists today.

```
 Theme                                                          ×
 Title  [ Late Night Lineup                                    ]
 Add    [ one entry per line, typed or pasted        ]  [Add]  [From file]
 3 in the set · 1×7, 1×10 · 2 without a partner
 Tina Fey         TINAFEY       7   no partner     [Revealer] [Centre] [Set aside] [Remove]
 Amy Poehler      AMYPOEHLER   10   no partner     [Revealer] [Centre] [Set aside] [Remove]
 Conan OBrien     CONANOBRIEN  11   centre, fits   [Revealer] [Centre] [Set aside] [Remove]
 Set aside (1)
 Seth Meyers      SETHMEYERS   10                  [Bring back] [Remove]
 [Find placements]
```

**Decision 20: adding.** The add box takes text typed or pasted. Each line that is not empty once the blanks at its
ends are removed becomes one entry, appended to `entries`, with that trimmed line as its `text` and otherwise
as typed. Nothing is upper-cased, cleaned, dropped or compared in the browser or the backend: a repeat is
added, and the report calls it `duplicate`. Add empties the box, and is disabled while the box holds no such
line. "From file" reads a text file in the browser and adds its lines the same way, then says
`Added N entries`. A file of more than 1,048,576 bytes is refused with today's message, `File too large (max
1MB)`. The same file can be chosen twice in a row.

**Decision 21: what a row shows.** The text as typed, the grid form, the length and the status, and the row's
controls. Grid form, length and status come from the theme report and are shown only from a report made for
the entries and the size on screen (Decision 25). The statuses read: `paired` "pairs", `orphan` "no partner",
`duplicate` "already in the list", `too_short` "shorter than 3", `too_long` "longer than the grid", and
`centre` "centre, fits" or "centre, does not fit" by the report's `centre.fits`.

**Decision 22: set aside.** An entry can be set aside and brought back. A set-aside entry stays in the document, is
listed apart with its grid form and length, is not counted for pairs and is not handed to placement. The
entry holds `"aside": true`; an absent key means it is in the set. Setting an entry aside takes its centre
and revealer marks off, and a set-aside row has two controls, Bring back and Remove. An entry brought back
keeps its place in `entries` and has no mark.

**Decision 23: marks and title.** A row in the set has a Revealer control and a Centre control; each puts its mark on
and, pressed again, takes it off. Marking an entry as centre takes that mark off every other entry, a
set-aside one read from a file included, since the report refuses two. The title field writes `theme.title`
as typed; a title that is empty once trimmed removes the key. A change of the title asks for no report.

**Decision 24: removing.** Remove deletes the entry at once, with no question. Undo does not bring it back (owner,
2026-12-11: "No: undo covers grid and clues only"). Setting aside is the way to keep it.

**Decision 25: the report on screen.** The interface posts the document's size and `theme` to `/api/theme/report`
through a new function in `src/api/`. It asks when the panel opens on a document that has entries, when the
document is replaced, and after every change of the entries (a text added or removed, a mark, set aside or
brought back) or of the size; each time 400 ms after the last such change, as the grid refetch waits. An
answer is used only when the entries and the size it was asked for are still the ones on screen. With no
entry, nothing is asked and no report shows. While no report for what is on screen has answered, the rows
show their texts alone and the summary line reads `Checking…`. When the request fails in any way, a refusal,
a timeout, a server error or no connection, one line above the list gives the message, the rows keep their
texts alone, and "Find placements" is disabled; the next change asks again. The summary line gives the
number of entries not set aside, then the report's `lengths`, shortest first, as `1×7, 2×10`, then the number of orphans as
`K without a partner`. Decision 34 (section 4) puts the theme letters between the two, and the guides' figures below.

**Decision 26: handing the set to placement.** The placeable list is the grid forms of the entries whose status is
`paired`, `orphan` or `centre`, in the order of `entries`; a centre entry that does not fit is in it. "Find
placements" sends that list to the placement suggestions that exist today. The button is disabled while the
list is empty and while no report for what is on screen has answered. Suggestions on screen belong to the
placeable list they were asked for: when the list changes they are dropped and the button is offered again.
Suggestions are fetched unasked, without messages, once each time the panel opens on a document or the
document is replaced while it is open (New grid, Open saved, an import; not a save that gives the document a
new id), as soon as the first report for it has answered with a list that is not empty. A document opened or
replaced with no entry gets no unasked fetch: entries added to it get their suggestions from "Find
placements" (ruling D). A change of the grid still refetches them, as today. When the placement route
refuses a list, for more than 50 words for instance, or the request fails, its message is shown as a line in
the placement block, for an asked and an unasked fetch alike, and no toast shows (ruling E). Nothing else in
the placement block changes.

**Decision 33: while a fill runs.** The add box, From file, the title, the marks, Set aside, Bring back and Remove
are disabled while editing is paused, as "Apply This Placement" is today.

**Decision 35: what "From file" reads** (owner, 2026-12-27, "yes"; it extends Decision 20's sentence on files). The content
decides, not the name. A JSON file goes through the check that Import uses (`/api/grid/import`), and only its theme entries are
taken, appended with their marks; the file's `centre` goes when the set has one. A JSON file that check refuses, or one with no
theme entry, adds nothing and a message says why. In any other file a line that is `#` alone or starts with `#` and a blank is
left out, and so is a score at a line's end (`COMET;100`, `comet,50`). `#1 Dad` stays an entry: a word list of ours has such
ones. The add box is unchanged. It beats a new CLI command that reads the file: the CLI already checks a grid file, and what
remains is which lines of a text are entries, which Decision 20 leaves to the interface.

**Decision 36: "Remove all"** (owner, 2026-12-27, "yes" to choice A). It asks once, with the number of entries, removes them
all, set-aside ones included, and keeps the title. A line in the panel then offers "Put them back", until an entry is added or
another document opens. The undo history is not touched, so Decision 24 stands: "No: undo covers grid and clues only". It beats
an undo of the theme set, which would have to cover every other change of the set as well.

**[?]**

Claude's defaults, added in draft 0.4 where Decisions 19 to 26 leave something a user sees open. Built as
written unless the owner says otherwise.

- The summary line joins its parts with ` · `: `N in the set`, the lengths, `K without a partner`. A part
  with nothing to give is left out (no lengths; `K` = 0), and `0 in the set` shows when every entry is set
  aside.
- From file says `Added 1 entry` for one line. A file with no line to add changes nothing and says `No
  entries in the file`.
- A failed report or placement request whose message is empty shows `The theme report failed` or `Placement
  suggestions failed`.
- Added in 0.4.1, from Task 10's worker report (2026-12-14). The owner ruled all four as written (section 6.6, rows
  K, G, I and J):
  - Between a change of the entries and the answer of the report asked for it, the placeable list is not
    known: suggestions on screen are hidden and "Find placements" is disabled. When that report answers, the
    suggestions show again if the placeable list equals the one they were asked for; otherwise they are
    dropped and the button is offered. It beats keeping the last known list, under which the Apply buttons
    of an entry just removed or set aside stay live until the answer, against "the old set's suggestions
    never show under new entries".
  - The unasked fetch of Decision 26 is decided by the first report for the document alone. When that report
    answers with an empty placeable list, fails, or is dropped because the entries changed while it was out,
    the document gets no unasked fetch; "Find placements" asks. It beats waiting for the first report with a
    non-empty list, which would fetch unasked for entries added after opening, against ruling D.
  - While the report has failed, no summary line shows: the line with the message stands alone above the
    list. It beats `Checking…` beside the message, which would claim a request that is not running.
  - Ruling E covers every failed placement request, the refetch on a grid change included: its failure is a
    line in the placement block, and the toast it gives today goes.
- Added in 0.4.3, from Task 10's report (2026-12-16), built so and not ruled: a placement answer that arrives while a
  report is awaited is dropped, even when the report then gives the same placeable list, and "Find placements" asks
  again. It beats holding the answer until the report, which would spare that press and needs its own test.
- Added in 0.4.4, from the branch review (2026-12-16). The owner ruled both as written (section 6.6, rows L and M):
  - While Apply All runs, the controls Decision 33 names are disabled, as while a fill runs, and they come back when the
    run ends. The run places the list it started with, so an entry removed or set aside during it would be placed and
    locked all the same. It beats checking each word against the set just before it is placed, under which the list, the
    suggestions and the run's summary change while the run writes the grid.
  - When the placement route refuses a list, its message ends with the first reason it found: `Invalid theme words: Too
    many theme words: 51 (maximum 50)`. The line under "Find placements" (ruling E) shows that message as it is. It beats
    `Invalid theme words` alone, which gives the constructor nothing to act on; the upload gave the reason.

### 6.3 What is written, and what the CLI learns

**[SPEC]**

**Decision 27: the document.** The interface writes `theme` as `{"title": ..., "entries": [...]}`: `entries` always,
`title` only when it is not empty, and in an entry `text` and, only when true, `centre`, `revealer` and
`aside`. Keys the interface does not know, in `theme` or in an entry, are written back as they were read. A
`centre`, `revealer` or `aside` read as `false` is dropped the first time the interface changes the set. With
no entry and no title the document has no `theme` key, and any key the interface did not know goes with it.

**Decision 28: what the interface takes as a set.** This replaces Decision 7. A `theme` is
well formed when it is an object, its `entries`, when present, is an array of objects that each hold a string
`text` and no `centre`, `revealer` or `aside` other than `true` or `false`, and its `title`, when present, is
a string. A well-formed `theme` holds a set when it has at least one entry or a title that is not empty once
trimmed: the panel shows it, and it counts as content for the replacement confirm. A well-formed `theme` with
neither is treated as none. Anything else, in a saved entry or an imported file, is treated as no theme set,
the grid is opened all the same, and the next save writes no `theme`, as Decision 7 has it today.

**Decision 29: the report learns `aside`.** `theme report` reads `aside` on an entry as it reads `centre`: `true` or
`false`, anything else refused with `Invalid theme: "aside" must be true or false`, checked after `revealer`
in row 10 of Decision 13. The entry gets a new status, `aside`, which is the first row of the status table
and is not counted for pairs. Its `normalized` and `length` are given as for any entry. An entry is
`duplicate` only against an earlier entry that is not set aside. The report's entry gains the field `aside`,
`false` when the key is absent. Row 11 of Decision 13 and Decision 12 do not change: a file that marks a
set-aside entry as centre counts it for row 11, and the report's `centre` names it with `fits` false, since
its status is not `centre`. The interface writes no such entry (Decision 22). The adapter and the route pass all of
it through unchanged; in `docs/api/openapi.yaml` the request's entry gains `aside`, and the response's entry
gains `aside` and the status value.

**Decision 30: a set that differs from the saved one marks the document unsaved**, by value, as Decision 6 says of a
change of the theme set: adding an entry and removing it again leaves the document as saved. The banner rule
and the replacement confirm of section 3 stand.

**[?]**

Claude's defaults, added in draft 0.4 where Decisions 27, 28 and 30 meet.

- A set read with a title and no `entries` is kept as read; the first change writes `entries` (Decision 27). Every
  function that lists a set's entries reads a missing `entries` as none.
- Decision 27 wins over Decision 30 in two cases, each once: a saved set holding a `false` mark, whose first change drops the
  mark, and a saved set with a title and no `entries` key, whose first change writes `entries`; each is unsaved
  after that change, even one undone by hand. Any other saved set gives back its saved value exactly, compared
  as `JSON.stringify` compares it, after an entry is added and removed again: a change keeps every entry it
  does not touch, and the order of keys, as read.

### 6.4 What changes in today's panel

**[SPEC]**

**Decision 31: the file load adds, and no longer goes through the backend.** A file's lines are added to the list
(Decision 20). This replaces the first rule of Decision 6, "Loading a list in the theme panel replaces the document's
theme set with the loaded words". The ruled rule on a late load stays, for the read: when the document open
at the end of the read is not the one that was open when the file was chosen, by its id, the lines are not
added and today's message says so. A read that ends after the panel was closed, on the same document, adds
its lines, as a load does today.

The route `/api/theme/upload` goes, and with it everything that exists only for it: `upload_theme_words` and <!-- docs-check: allow (historical record) -->
`_skipped_line_warning`, the client function, the mock, the tests of the route and of its warnings, the <!-- docs-check: allow (historical record) -->
upload step of the placement workflow test, the route's path and response schema in the API description, the
example that calls it in the API reference, and the file choice in the script that takes the user guide's
screenshots. The user guide's pages on adding theme words, on the Theme tool, on the theme word file and on
troubleshooting, the README's line and the claims register are rewritten for the workbench. What the upload
did and nothing does afterwards, on purpose: refusing a whole list for one entry that is too short or too
long (the entry now has a status); the warning for an entry longer than four fifths of the grid; the warning
for a skipped line (no line is skipped); the limit of 50 words at load (it stays at placement).
`validate_theme_words` and `MAX_THEME_WORDS` stay: the placement routes use them. <!-- docs-check: allow (dated design record: placement moved to cli/src/core on 2026-12-22) -->

**Decision 32: the panel takes the set from `App` only.** The set and the functions that change it are required
props. The panel's own list, used when no set is passed, goes, and the tests that render the panel without a
set pass one. The guards that drop a late placement answer stay, and what they compare is the placeable
list of Decision 26 where it is the list of words today.

**Must not change:** Apply This Placement and Apply All; the lock on placed cells; the short-entries
warning; the silent refetch on a grid change; that the old set's suggestions never show under new entries; the panel's place under the top bar and its 450px width;
everything Decisions 1 to 5 say of the CLI writers and the backend.

### 6.5 Not in this slice

**[NOTE]**

- Candidates by pattern and alternates of a needed length: the theme assistant (slice 5). The theme's size came
  later, beside the guides' figures and not against the venue profile (Decision 34, section 4).
- The Assistant view, the panel's two view buttons and its resizable width: the theme assistant. Its "Add to
  set" calls the function that Decision 20's Add calls, with one line.
- Reordering entries, editing an entry's text in place, and undo for the theme set.
- A limit on the number of entries. The placement route's own limit of 50 words stayed where it was, and went on
  2026-12-27 (changelog 0.5.1).

**[?]**

Not decided here: an entry whose grid form holds a letter outside A to Z (`Æon Flux`) gets a length and a
status from the report, and the placement route takes it as letters, while `Grid.place_word` refuses it. The
section leaves this as it is today.

Not checked: how long a report takes on a list of some hundred entries. Each report starts one CLI process.

Not decided here: a file that is not UTF-8 is read as the browser reads it, so a damaged character becomes
part of an entry's text and the normaliser drops it.

### 6.6 The choices the owner ruled on

**[SPEC]**

Put to the owner on 2026-12-14 with a sketch of the Set view, each row with its proposed option and the
other one. He answered at 12:42: "A and B approced as proposed."

| | Matter | Ruled, as proposed | What it beat |
|---|---|---|---|
| A | A candidate not wanted for now | It can be set aside: kept in the document, not counted for pairs, not handed to placement (Decisions 22 and 29) | Remove only, what is in the list being the set (`docs/out-of-scope/theme-workbench-with-remove-only.md`) |
| B | Loading a file when the list has entries | The file's lines are added (Decisions 20 and 31). This replaces the first rule of Decision 6, ruled on 2026-12-11 | The file replacing the list, as before (`docs/out-of-scope/theme-file-load-replacing-the-list.md`) |

Put to the owner on 2026-12-14 at 14:57, each with what the app does today, what the plan said, the options
and their cost. He answered at 16:31: "1. remove it I guess.", "2. b)", "3. a)".

| | Matter | Ruled | What it beat |
|---|---|---|---|
| C | The backend route a theme file went through | The browser reads the file and the route `/api/theme/upload` goes, with all that exists only for it (Decision 31) | Keeping the route, unused (`docs/out-of-scope/theme-upload-route-kept.md`) |
| D | Suggestions on a document opened with no entry | No unasked fetch; "Find placements" asks (Decision 26) | A fetch after the first report; a refetch after every change (`docs/out-of-scope/theme-suggestions-fetched-while-typing.md`) |
| E | Where a failed placement request shows | A line in the placement block, and no toast (Decision 26) | The line and today's toast together |

Put to the owner as card 4 of the project page, with what he would see, the options and their cost. He
answered on 2026-12-14 at 17:03: "4. A".

| | Matter | Ruled | What it beat |
|---|---|---|---|
| F | The centre and revealer marks of an entry that is set aside | Setting an entry aside takes its marks off, and it comes back unmarked (Decision 22) | The marks kept while it is aside (`docs/out-of-scope/theme-marks-kept-on-a-set-aside-entry.md`) |

Put to the owner on 2026-12-14, and again on 2026-12-16 with a drawing of the panel, each with what shows on screen.
The owner answered on 2026-12-16 at 08:20: "2. approved", "3. approved", "4. approved", "5. approved". There was no answer to
number 1, what the suggestions on screen do while a report is awaited; it is row K below.

| | Matter | Ruled, as proposed | What it beat |
|---|---|---|---|
| G | The unasked fetch when a document's first report gives nothing placeable | None for that document; "Find placements" asks (6.2's `[?]` block) | A fetch at the first later report that gives a list |
| H | "Find placements" while a fill runs | It stays usable: Decision 33's list is the whole list | Disabling it with the other controls |
| I | What shows above the list when the report has failed | The line with the message alone, no summary line | `Checking…` beside the message |
| J | A failed refetch of the placements after a grid change | A line in the placement block and no toast, as ruling E says of the others | Today's toast, for this one case |

Put to the owner on 2026-12-16 at 12:36 with three screenshots of the running panel, each as built, with what it
would cost to change K. He answered at 12:43: "it's all good."

| | Matter | Ruled, as built | What it beat |
|---|---|---|---|
| K | The suggestions on screen while a report is awaited | They are hidden, and show again when the list that placement takes is the same (6.2's `[?]` block) | The suggestions kept on screen, greyed out (`docs/out-of-scope/theme-suggestions-greyed-while-checking.md`) |
| L | The set while Apply All runs | Its controls are disabled until the run ends (6.2's `[?]` block) | A set that can be changed during the run (`docs/out-of-scope/theme-set-edited-during-apply-all.md`) |
| M | What a refused placement list says | The route's message with its first reason (6.2's `[?]` block) | `Invalid theme words` alone |

In the same answer he accepted two changes of style: the panel's heading is white on its coloured bar, and the
disabled "Find placements" is dark grey on light grey.

Everything else in sections 6.2 to 6.4 is Claude's default and not ruled. He saw the first sketch and one
paragraph. The rules added in draft 0.3 to answer the review (the marks of a set-aside entry, what shows
while a report is awaited or has failed, when placements are fetched unasked, the empty set, Decision 33) were not
shown to him, nor were the defaults draft 0.4 adds in the `[?]` blocks of sections 6.2 and 6.3, apart from C to F.

---

## 7. Changelog

- **0.5.2** (2026-12-27, Claude). Decisions 35 and 36, section 6.2: what "From file" reads, and "Remove all" with "Put them
  back". The owner's "yes"; tasks in the [plan](../plans/2026-12-27-theme-from-file.md).
- **0.5.1** (2026-12-27, Claude). The limit of 50 words at placement is gone, on the owner's word: "Remove the 50 words
  ceiling I saw somewhere" (2026-12-26), and on 2026-12-27, of removing it with nothing in its place, "yes that's the
  whole point". Section 6 still names it and its message `Too many theme words` as they were when written. It was there
  because the search of that time recursed once per word; the search is a loop since `ea6907a5`. A search over 60
  seconds shows `Finding placements timed out` in the line of ruling E.
- **0.5.0** (2026-12-22, Claude). Decision 34, section 4: the theme's size beside the guides' figures, in the report
  and in the Set view; pointers in Decisions 10 and 25. The owner's "yes" to the plan, with the figures folded.
- **0.4.5** (2026-12-16, Claude). Section 6.6: the owner's rulings K, L and M on defaults of 0.4.1 and 0.4.4, and two
  changes of style. No other behaviour changes.
- **0.4.4** (2026-12-16, Claude). Section 6.2's `[?]` block, from the branch review: the set's controls are disabled
  while Apply All runs, and the placement route's refusal gives its first reason.
- **0.4.3** (2026-12-16, Claude). Section 6.2's `[?]` block: a placement answer that arrives while a report is awaited
  is dropped, as Task 10 built it.
- **0.4.2** (2026-12-16, Claude). Section 6.6: the owner's rulings G to J, on three of the 0.4.1 defaults and on
  "Find placements" during a fill. What the suggestions do while a report is awaited stays a default. No behaviour
  changes.
- **0.4.1** (2026-12-14, Claude). Section 6.2's `[?]` block: four defaults that Task 10's worker found open (the
  placeable list while a report is awaited, the unasked fetch when the first report gives no list, no summary
  line while the report has failed, ruling E's reach to the grid refetch). Section 6.6's closing paragraph
  follows.
- **0.4.0** (2026-12-14, Claude). Section 6: slice 4, the theme workbench on screen, from draft 0.6
  (`be49ae7`). The draft's W1 to W15 are Decisions 19 to 33; the owner's rulings A to F are in 6.6 and the rest
  is Claude's default. Pointers forward added to Decisions 6, 7, 10 and 13, whose text Decisions 28, 29 and 31
  replace or extend; the older text is unchanged. The changelog moves from section 6 to section 7. Header and
  section 2's row for slice 4 follow.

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
