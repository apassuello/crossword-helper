# Milestone 1, a theme set: specification

**Version 0.2.0** · Claude with Arthur Passuello · 2026-12-12 · status: proposed by Claude, except where the
owner's words are quoted; section 3's three open choices are ruled by him, section 4's are not. Covers slices
1 and 2. Each later slice is added here, and reviewed, before its tasks are written.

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
| 3 Profile | One set of limits per size, read by the CLI's standards check and the backend's grid check | Not yet |
| 4 Workbench, interface | Type, paste or load candidates, prune, mark, hand the set to placement | Not yet |
| 5 Theme helpers | Candidates by pattern, alternates of a needed length, theme size against the profile | Not yet |

Slice 1 is first because every later slice reads or writes the document field it adds. Slice 2 reads that
field and writes nothing.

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

**[?]**

**Three rules Claude chose while building slice 1; the owner has not ruled on them** (2026-12-11). Each is
built; until ruled, the chosen option stands.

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
so no writer has anything new to carry. `theme` is a command group, as `clues` is; later slices add their
commands to it. The output is the same with or without `--json-output`, as for `clues check`.

**Decision 9: three keys join the `theme` object** (Decision 1: "Later slices add keys to the object").

| Key | On | Value | Meaning |
|---|---|---|---|
| `centre` | an entry | `true` or `false` | The entry is meant for the centre of the grid, where it needs no partner. At most one entry holds `true` |
| `revealer` | an entry | `true` or `false` | The entry is a revealer. Any number of entries may hold `true` |
| `title` | the `theme` object | a string | The puzzle's title. It is not an entry: it is not normalised and has no length |

An absent key means `false`, or no title. Only `theme report` reads these keys. `fill` and the pause states
carry the whole object (Decision 2). `import-grid` and `export` still check only that `theme` is an object
(Decision 3). What the interface takes as a set (Decision 7) does not change, and the interface writes none of
the three before slice 4.

**Decision 10: what the report says of each entry.** `entries` holds one object per element of
`theme.entries`, in the file's order.

| Field | Value |
|---|---|
| `index` | The element's position in `theme.entries`, from 0 |
| `text` | As in the file |
| `normalized` | The grid form: what `ConventionHelper.normalize` (`cli/src/core/conventions.py`) returns for `text`, as the `normalize` command prints it |
| `length` | The number of characters of `normalized` |
| `rule` | The `type` of the rule the normalising applied |
| `centre`, `revealer` | The entry's marks; `false` when the key is absent |
| `status` | One value from the table below |

Normalising a grid form returns it unchanged, so a report on entries that already hold grid forms repeats
them. A test pins this over the value classes below.

An entry's `status` is the first row that applies.

| `status` | When | Counted for pairs |
|---|---|---|
| `no_letters` | `normalized` is empty | No |
| `duplicate` | An earlier entry has the same `normalized` | No |
| `too_long` | `length` is greater than `size` | No |
| `centre` | The entry is marked `centre` | No |
| `orphan` | No other counted entry has its `length` | Yes |
| `paired` | At least one other counted entry has its `length` | Yes |

**Decision 11: pairs are by length.** The design's default is half-turn symmetry only (its table "Not yet
specified": "180-degree only"). Under it an entry's partner sits in the slot opposite, which has the same
length, so two entries can be partners exactly when their lengths are equal. `lengths` holds one object per
length found among the counted entries, shortest first: `length`, `indexes`, and a count of the entries left
over, which is 1 when the number of entries of that length is odd and 0 when it is even.
The count's key is `left_over`. <!-- docs-check: allow (a field this slice adds; not in the code yet) -->
With three entries of one length all three are `paired` and one is left over: one of them will end without a
partner, and which one is the constructor's choice. `orphans` holds the indexes whose status is `orphan`.

**Decision 12: the centre entry.** `centre` is `null` when no entry is marked, and otherwise
`{"index": i, "fits": true or false}`. `fits` is `true` when the entry's status is `centre` and `size` and
`length` are both odd. A slot is its own opposite only when it is centred in the middle row or column, and a
grid of even size has neither.

**Decision 13: what is refused.** A report is `{"success": true, "size", "entries", "lengths", "orphans",
"centre"}`. A refusal is `{"success": false, "code": "INVALID_THEME", "error": message}` with exit 1, the form
`clues check` uses.

| The file | Result |
|---|---|
| Cannot be read, is not JSON, or is not a JSON object | Refused; the message says which |
| `size` is absent | Refused: `Invalid grid data: missing "size"` |
| `size` is not a whole number from 3 to 25 | Refused with `import-grid`'s message for a bad size |
| `theme` is absent, or is an object with no `entries`, or `entries` is `[]` | A report on an empty set: `entries`, `lengths` and `orphans` are `[]`, `centre` is `null` |
| `theme` is `null` or not an object | Refused with Decision 3's message |
| `entries` is not an array, or an element is not an object that holds a string `text` | Refused: `Invalid theme: "entries" must be a list of objects that each hold a string "text"` |
| A `centre` or `revealer` that is neither `true` nor `false` | Refused: `Invalid theme: "centre" must be true or false`, or the same for `revealer` |
| A `title` that is not a string | Refused: `Invalid theme: "title" must be a string` |
| More than one entry holds `"centre": true` | Refused: `Invalid theme: more than one entry is marked "centre"` |
| Any other key, in the file, in `theme` or in an entry | Ignored |

**Decision 14: the backend passes it through.** The adapter gains one method that runs `theme report`. The
route `POST /api/theme/report` takes a JSON object, hands its `size` and `theme` to the CLI through that
method untouched, and returns the CLI's object. A refusal is answered 400 with code `INVALID_THEME` and the
CLI's message. A timeout and unreadable output are answered as `/clues/check` answers them. The backend
inspects neither value. One test runs the real CLI process through the adapter, and one checks that the real
CLI accepts the arguments the adapter builds.

**Value classes.** Test rows are built from these. The `normalized` values are what the code returns today
(`python -m cli.src.cli normalize "<text>" --json-output`); a test takes them from a run, not from this table.

| Class of `text` | Example | `normalized` | `length` | Status when nothing else applies, at size 15 |
|---|---|---|---|---|
| Already a grid form | `TINAFEY` | `TINAFEY` | 7 | `orphan` or `paired` |
| A phrase a named rule matches | `Tina Fey` | `TINAFEY` | 7 | `orphan` or `paired` |
| Accents and spaces | `café au lait` | `CAFEAULAIT` | 10 | `orphan` or `paired` |
| Digits, which normalising drops | `30 Rock` | `ROCK` | 4 | `orphan` or `paired` |
| No letter | `!!!`, and the empty string | the empty string | 0 | `no_letters` |
| The grid form of an earlier entry | `Tina Fey` after `TINAFEY` | `TINAFEY` | 7 | `duplicate` |
| Longer than the grid | `It's a Wonderful Life` | `ITSAWONDERFULLIFE` | 17 | `too_long` |

Each of these has a row of its own:

- one, two and three counted entries of one length: `orphan` with one left over; `paired` with none left
  over; `paired` with one left over;
- a `duplicate` whose first copy has no other partner: the first copy is an `orphan`;
- two `too_long` entries of one length: neither is `paired`;
- a `centre` entry that shares its length with exactly one other entry: the other is an `orphan`;
- `centre` with an odd length at an odd size (`fits` is `true`), an even length at an odd size, and an odd
  length at an even size (`false` both times);
- an entry marked `centre` whose status is `no_letters`, `duplicate` or `too_long`: it keeps that status and
  `fits` is `false`;
- `revealer` on a `paired` entry, on the `centre` entry, and on two entries at once: no status changes;
- every row of Decision 13's table.

**Not in this slice.** The interface (slice 4): typing, pasting, pruning and marking; whether the document
keeps what was typed beside its grid form; whether the interface keeps keys of `theme` it does not know when
it saves; which rule a loaded list goes through (see the note below). Any change to the normalising rules or
to the list load. The venue profile (slice 3): `too_long` reads the file's `size` and nothing else. Theme
helpers (slice 5).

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

**[?]**

**Four choices Claude made while writing this section; the owner has not ruled on them** (2026-12-12). Until
ruled, the chosen option stands.

- **The command reads a grid file.** Chosen: a file with `size` and `theme`, so `theme report puzzle.json`
  works on any saved or exported puzzle and the marks travel with it. Set aside: a list of entries given on
  the command line, which holds neither the marks nor the grid's size.
- **What is left out of the pairing.** Chosen: an entry with no letters, a repeat of an earlier entry, an
  entry longer than the grid and the centre entry are not counted. Set aside: count every entry, as the
  roadmap's line "see which pair by length and which are orphans" reads on its own; two copies of one entry
  would then show as a pair, and so would two entries that fit no slot of the grid.
- **A length with an odd number of entries.** Chosen: all of them show as `paired` and the length reports one
  left over. Set aside: name the one left over, which the tool cannot know.
- **How many marks.** Chosen: one centre entry at most, and a file with two is refused; any number of
  revealers; the title is a plain string. Set aside: one revealer at most, and refusing a second.

---

## 5. Changelog

- **0.2.0** (2026-12-12, Claude). Section 4: slice 2, the theme report in the CLI. Section 1: how the work is
  run from slice 2. Section 2: slice 2 reads the field slice 1 added.
- **0.1.1** (2026-12-11, Claude). Section 3: three unruled rules chosen while building slice 1.
- **0.1.0** (2026-12-11, Claude). First version: what is settled, the slices, slice 1.
