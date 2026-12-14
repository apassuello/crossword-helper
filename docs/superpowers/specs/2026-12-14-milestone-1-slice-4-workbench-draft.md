# Milestone 1, slice 4: the theme workbench on screen (draft section)

**Draft 0.2** · Claude with Arthur Passuello · 2026-12-14 · status: proposed by Claude and not reviewed; the
owner ruled on the two choices of section 6 and on nothing else in it. It becomes the slice-4 section of the
[milestone-1 spec](2026-12-11-milestone-1-theme-set-design.md) when the session that coordinates the
milestone merges it there. Its decisions are lettered W1 to W14 here and get that document's numbers then.

---

**What this document answers**

- What can the constructor do with a theme set in the browser after slice 4?
- What is written to the grid document, and what does the CLI have to learn?
- What of today's Theme panel stays, changes or goes?

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for what the code must do. Read `[NOTE]` only for context. `[?]` blocks are proposals
nobody has ruled on. Sentences in quotation marks are the owner's words, with their date.

---

## 1. What the slice is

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
- A file's lines go to `POST /api/theme/upload`, where `upload_theme_words` upper-cases each line, drops
  repeats without a word, and skips with a warning any line that is not letters only. So `Tina Fey` is
  skipped there, while the theme report makes `TINAFEY` of it.
- `POST /api/theme/report` exists and no function in `src/api/` calls it. Its entry statuses are
  `too_short`, `too_long`, `duplicate`, `centre`, `orphan` and `paired` (milestone-1 spec, Decision 10).
- Placement suggestions come from `POST /api/theme/suggest-placements`, which refuses a list of more than 50
  words and any word that is too long, too short or not letters only.

Three inputs the plan gives this section: the list load cleans theme words under another rule than the
report; a `theme` that holds only a title gets a report from the CLI while the interface takes it as no set;
and the panel takes the set only from `App`, its mode with a list of its own goes, and its guards against
late answers stay.

---

## 2. What the constructor can do

**[SPEC]**

**W1: the Set view is a workbench.** Top to bottom: a title field; a box to add entries; a summary line; the
entries in the set; the entries set aside; the placement block that exists today.

```
 Theme                                                    ×
 Title  [ Late Night Lineup                              ]
 Add    [ one entry per line, typed or pasted           ]  [Add]  [From file]
 4 in the set · 10, 10, 15 · 1 without a partner
 ┌────────────────────────────────────────────────────────┐
 │ Tina Fey         TINAFEY      7   no partner   R C ↓ ✕ │
 │ Amy Poehler      AMYPOEHLER  10   pairs        R C ↓ ✕ │
 │ Conan OBrien     CONANOBRIEN 11   centre, fits R C ↓ ✕ │
 └────────────────────────────────────────────────────────┘
 Set aside (2)
 │ Seth Meyers      SETHMEYERS  10                  ↑ ✕   │
 [Find placements]
```

**W2: adding.** The add box takes text typed or pasted. Each line that is not blank becomes one entry, added
after the last entry of the set, with the line as its `text`: trimmed at both ends and otherwise as typed.
Nothing is upper-cased, cleaned or dropped in the browser or the backend. "From file" reads a text file of at
most 1 MB in the browser and adds its lines the same way.

**W3: what a row shows.** The text as typed, the grid form, the length and the status, all four from the
theme report, and the row's controls. The statuses read: `paired` "pairs", `orphan` "no partner",
`duplicate` "already in the list", `too_short` "shorter than 3", `too_long` "longer than the grid", and
`centre` "centre, fits" or "centre, does not fit" by the report's `centre.fits`. Until a report has
answered, a row shows its text alone.

**W4: set aside.** An entry can be set aside and brought back. A set-aside entry stays in the document, is
listed apart with its grid form and length, is not counted for pairs and is not handed to placement. The
entry holds `"aside": true`; an absent key means it is in the set.

**W5: marks and title.** A row in the set has a revealer mark and a centre mark. Marking an entry as centre
takes the mark off any other entry, since the report refuses two. The title field writes `theme.title`; an
emptied field removes the key.

**W6: removing.** A row's remove control deletes the entry at once, with no question. Undo does not bring it
back (owner, 2026-12-11: "No: undo covers grid and clues only"). Setting aside is the way to keep it.

**W7: the report on screen.** After every change of the entries, their marks or the title, and when the
panel opens on a set, the interface posts the document's size and `theme` to `/api/theme/report` through a
new function in `src/api/`, 400 ms after the last change, as the grid refetch waits. An answer for a set that
has since changed is dropped. A refusal shows the report's message above the list and leaves the rows with
their texts alone. The summary line gives the number of entries in the set, their lengths from the report's
`lengths`, and the number of orphans.

**W8: handing the set to placement.** "Find placements" sends the grid forms of the entries whose status is
`paired`, `orphan` or `centre`, in the list's order, to the placement suggestions that exist today. When
that list of grid forms changes, the suggestions on screen are dropped and the button is offered again.
Opening a document that holds a set still fetches its suggestions unasked, and a change of the grid still
refetches them, both as today. Nothing else in the placement block changes.

---

## 3. What is written, and what the CLI learns

**[SPEC]**

**W9: the document.** The interface writes `theme` as `{"title": ..., "entries": [...]}`, each entry holding
`text` and, only when true, `centre`, `revealer` and `aside`. `title` is written only when it is not empty.
With no entry and no title the document has no `theme` key. Keys the interface does not know, in `theme` or
in an entry, are written back as they were read.

**W10: what the interface takes as a set.** This replaces Decision 7 of the milestone-1 spec. A `theme` is a
set when it is an object, its `entries`, when present, is an array of objects that each hold a string `text`
and no `centre`, `revealer` or `aside` other than `true` or `false`, and its `title`, when present, is a
string. A `theme` with a title and no entries is a set. Anything else, in a saved entry or an imported
file, is treated as no theme set, and the grid is opened all the same.

**W11: the report learns `aside`.** `theme report` reads `aside` on an entry as it reads `centre`: `true` or
`false`, anything else refused with `Invalid theme: "aside" must be true or false`, checked after `revealer`
in row 10 of Decision 13. The entry gets a new status, `aside`, which is the first row of the status table
and is not counted for pairs. Its `normalized` and `length` are given as for any entry. An entry is
`duplicate` only against an earlier entry that is not set aside. The report's entry gains the field `aside`.
The adapter and the route pass it through unchanged.

**W12: every change marks the document unsaved**, as Decision 6 says of a change of the theme set, and
closes nothing else: the banner rule and the replacement confirm of section 3 stand.

---

## 4. What changes in today's panel

**[SPEC]**

**W13: the file load adds, and no longer goes through the backend.** A file's lines are added to the list
(W2). This replaces the first rule of Decision 6, "Loading a list in the theme panel replaces the document's
theme set with the loaded words", and the rule that a load answering after the document was replaced is
dropped has nothing left to drop: the file is read in the browser, with no request. The route
`/api/theme/upload`, `upload_theme_words`, its client function and their tests and API description are
removed, and with them the second cleaning rule.

**W14: the panel takes the set from `App` only.** The set and the functions that change it are required
props. The panel's own list, used when no set is passed, goes. The guards that drop a late placement answer
stay as they are.

**Must not change:** Apply This Placement and Apply All; the lock on placed cells; the short-entries
warning; the silent refetch on a grid change; the panel's place under the top bar and its 450px width;
everything Decisions 1 to 5 say of the CLI writers and the backend.

---

## 5. Not in this slice

**[NOTE]**

- The theme's size against the venue profile, candidates by pattern and alternates of a needed length:
  the theme assistant (slice 5).
- The Assistant view, the panel's two view buttons and its resizable width: the theme assistant. Its "Add to
  set" calls the function that W2's Add calls, with one line.
- Reordering entries, editing an entry's text in place, and undo for the theme set.
- A limit on the number of entries. The placement route's own limit of 50 words stays where it is.

**[?]**

Not decided here: an entry whose grid form holds a letter outside A to Z (`Æon Flux`) gets a length and a
status from the report, and the placement route takes it as letters, while `Grid.place_word` refuses it. The
section leaves this as it is today.

Not checked: how long a report takes on a list of some hundred entries. Each report starts one CLI process.

---

## 6. The two choices the owner ruled on

**[SPEC]**

Put to the owner on 2026-12-14 with a sketch of the Set view, each row with its proposed option and the
other one. He answered at 12:42: "A and B approced as proposed."

| | Matter | Ruled, as proposed | What it beat |
|---|---|---|---|
| A | A candidate not wanted for now | It can be set aside: kept in the document, not counted for pairs, not handed to placement (W4, W11) | Remove only, what is in the list being the set (`docs/out-of-scope/theme-workbench-with-remove-only.md`) |
| B | Loading a file when the list has entries | The file's lines are added (W2, W13). This replaces the first rule of Decision 6, ruled on 2026-12-11 | The file replacing the list, as before (`docs/out-of-scope/theme-file-load-replacing-the-list.md`) |

Everything else in sections 2 to 4 is Claude's default, shown to him in the sketch and one paragraph and not
ruled.
