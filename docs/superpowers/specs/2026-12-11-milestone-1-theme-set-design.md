# Milestone 1, a theme set: specification

**Version 0.1.1** · Claude with Arthur Passuello · 2026-12-11 · status: proposed by Claude, except where the
owner's words are quoted; section 3's three open choices are ruled by him. Covers the first slice only. Each
later slice is added here, and reviewed, before its tasks are written.

---

**What this document answers**

- What is settled for milestone 1, and by whom?
- In which slices is it built?
- What exactly must the first slice do?

The scope, the workflow and the reasons are in the
[construction-workflow design](2026-12-08-construction-workflow-design.md); the milestone is in the
[roadmap](../../roadmap.md). The tasks are in the
[plan](../plans/2026-12-11-milestone-1-theme-set.md).

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for what the code must do. Read `[NOTE]` only for context. `[?]` blocks are proposals
nobody has ruled on. Sentences in quotation marks are the owner's words, with their date. Code that
implements a numbered decision of section 3 cites it as "Decision N (milestone-1 spec, section 3)".

---

## 1. What is settled

**[SPEC]**

| Matter | Status | Record |
|---|---|---|
| The venue profile is one set of limits per size, looked up, not saved and not chosen | Accepted (owner, 2026-12-11) | [ADR-0006](../../adr/0006-the-venue-profile-is-one-set-of-limits-per-size.md) |
| The work is run by agents dispatched from one coordinating session | Accepted (owner, "accept both", 2026-12-11) | The plan's header |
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
| 2 Workbench, CLI | Normalised form, length, pairs by length, orphans, centre entry, revealer and title | Not yet |
| 3 Profile | One set of limits per size, read by the CLI's standards check and the backend's grid check | Not yet |
| 4 Workbench, interface | Type, paste or load candidates, prune, mark, hand the set to placement | Not yet |
| 5 Theme helpers | Candidates by pattern, alternates of a needed length, theme size against the profile | Not yet |

Slice 1 is first because every later slice writes into the document field it adds. Slice 2 reads nothing
slice 1 adds and can be built beside it once it is specified here.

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

## 4. Changelog

- **0.1.1** (2026-12-11, Claude). Section 3: three unruled rules chosen while building slice 1.
- **0.1.0** (2026-12-11, Claude). First version: what is settled, the slices, slice 1.
