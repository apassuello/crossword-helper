# Milestone 1, slice 4: the theme workbench on screen (draft section)

**Draft 0.6** · Claude with Arthur Passuello · 2026-12-14 · status: proposed by Claude and reviewed once, by a
cold reader whose ten findings are answered since draft 0.3; draft 0.4 added the two `[?]` blocks of sections 2
and 3, which answer the cold review of the task sections; draft 0.5 writes in the owner's rulings C to E, and
draft 0.6 his ruling F. The owner ruled on the six choices of section 6 and on nothing else in it. It becomes the slice-4 section of the
[milestone-1 spec](2026-12-11-milestone-1-theme-set-design.md) when the session that coordinates the
milestone merges it there. Its decisions are lettered W1 to W15 here and get that document's numbers then.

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

**W2: adding.** The add box takes text typed or pasted. Each line that is not empty once the blanks at its
ends are removed becomes one entry, appended to `entries`, with that trimmed line as its `text` and otherwise
as typed. Nothing is upper-cased, cleaned, dropped or compared in the browser or the backend: a repeat is
added, and the report calls it `duplicate`. Add empties the box, and is disabled while the box holds no such
line. "From file" reads a text file in the browser and adds its lines the same way, then says
`Added N entries`. A file of more than 1,048,576 bytes is refused with today's message, `File too large (max
1MB)`. The same file can be chosen twice in a row.

**W3: what a row shows.** The text as typed, the grid form, the length and the status, and the row's
controls. Grid form, length and status come from the theme report and are shown only from a report made for
the entries and the size on screen (W7). The statuses read: `paired` "pairs", `orphan` "no partner",
`duplicate` "already in the list", `too_short` "shorter than 3", `too_long` "longer than the grid", and
`centre` "centre, fits" or "centre, does not fit" by the report's `centre.fits`.

**W4: set aside.** An entry can be set aside and brought back. A set-aside entry stays in the document, is
listed apart with its grid form and length, is not counted for pairs and is not handed to placement. The
entry holds `"aside": true`; an absent key means it is in the set. Setting an entry aside takes its centre
and revealer marks off, and a set-aside row has two controls, Bring back and Remove. An entry brought back
keeps its place in `entries` and has no mark.

**W5: marks and title.** A row in the set has a Revealer control and a Centre control; each puts its mark on
and, pressed again, takes it off. Marking an entry as centre takes that mark off every other entry, a
set-aside one read from a file included, since the report refuses two. The title field writes `theme.title`
as typed; a title that is empty once trimmed removes the key. A change of the title asks for no report.

**W6: removing.** Remove deletes the entry at once, with no question. Undo does not bring it back (owner,
2026-12-11: "No: undo covers grid and clues only"). Setting aside is the way to keep it.

**W7: the report on screen.** The interface posts the document's size and `theme` to `/api/theme/report`
through a new function in `src/api/`. It asks when the panel opens on a document that has entries, when the
document is replaced, and after every change of the entries (a text added or removed, a mark, set aside or
brought back) or of the size; each time 400 ms after the last such change, as the grid refetch waits. An
answer is used only when the entries and the size it was asked for are still the ones on screen. With no
entry, nothing is asked and no report shows. While no report for what is on screen has answered, the rows
show their texts alone and the summary line reads `Checking…`. When the request fails in any way, a refusal,
a timeout, a server error or no connection, one line above the list gives the message, the rows keep their
texts alone, and "Find placements" is disabled; the next change asks again. The summary line gives the
number of entries not set aside, then the report's `lengths`, shortest first, as `1×7, 2×10`, then the number of orphans as
`K without a partner`.

**W8: handing the set to placement.** The placeable list is the grid forms of the entries whose status is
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

**W15: while a fill runs.** The add box, From file, the title, the marks, Set aside, Bring back and Remove
are disabled while editing is paused, as "Apply This Placement" is today.

**[?]**

Claude's defaults, added in draft 0.4 where sections W1 to W8 leave something a user sees open. Built as
written unless the owner says otherwise.

- The summary line joins its parts with ` · `: `N in the set`, the lengths, `K without a partner`. A part
  with nothing to give is left out (no lengths; `K` = 0), and `0 in the set` shows when every entry is set
  aside.
- From file says `Added 1 entry` for one line. A file with no line to add changes nothing and says `No
  entries in the file`.
- A failed report or placement request whose message is empty shows `The theme report failed` or `Placement
  suggestions failed`.

---

## 3. What is written, and what the CLI learns

**[SPEC]**

**W9: the document.** The interface writes `theme` as `{"title": ..., "entries": [...]}`: `entries` always,
`title` only when it is not empty, and in an entry `text` and, only when true, `centre`, `revealer` and
`aside`. Keys the interface does not know, in `theme` or in an entry, are written back as they were read. A
`centre`, `revealer` or `aside` read as `false` is dropped the first time the interface changes the set. With
no entry and no title the document has no `theme` key, and any key the interface did not know goes with it.

**W10: what the interface takes as a set.** This replaces Decision 7 of the milestone-1 spec. A `theme` is
well formed when it is an object, its `entries`, when present, is an array of objects that each hold a string
`text` and no `centre`, `revealer` or `aside` other than `true` or `false`, and its `title`, when present, is
a string. A well-formed `theme` holds a set when it has at least one entry or a title that is not empty once
trimmed: the panel shows it, and it counts as content for the replacement confirm. A well-formed `theme` with
neither is treated as none. Anything else, in a saved entry or an imported file, is treated as no theme set,
the grid is opened all the same, and the next save writes no `theme`, as Decision 7 has it today.

**W11: the report learns `aside`.** `theme report` reads `aside` on an entry as it reads `centre`: `true` or
`false`, anything else refused with `Invalid theme: "aside" must be true or false`, checked after `revealer`
in row 10 of Decision 13. The entry gets a new status, `aside`, which is the first row of the status table
and is not counted for pairs. Its `normalized` and `length` are given as for any entry. An entry is
`duplicate` only against an earlier entry that is not set aside. The report's entry gains the field `aside`,
`false` when the key is absent. Row 11 of Decision 13 and Decision 12 do not change: a file that marks a
set-aside entry as centre counts it for row 11, and the report's `centre` names it with `fits` false, since
its status is not `centre`. The interface writes no such entry (W4). The adapter and the route pass all of
it through unchanged; in `docs/api/openapi.yaml` the request's entry gains `aside`, and the response's entry
gains `aside` and the status value.

**W12: a set that differs from the saved one marks the document unsaved**, by value, as Decision 6 says of a
change of the theme set: adding an entry and removing it again leaves the document as saved. The banner rule
and the replacement confirm of section 3 stand.

**[?]**

Claude's defaults, added in draft 0.4 where W9, W10 and W12 meet.

- A set read with a title and no `entries` is kept as read; the first change writes `entries` (W9). Every
  function that lists a set's entries reads a missing `entries` as none.
- W9 wins over W12 in two cases, each once: a saved set holding a `false` mark, whose first change drops the
  mark, and a saved set with a title and no `entries` key, whose first change writes `entries`; each is unsaved
  after that change, even one undone by hand. Any other saved set gives back its saved value exactly, compared
  as `JSON.stringify` compares it, after an entry is added and removed again: a change keeps every entry it
  does not touch, and the order of keys, as read.

---

## 4. What changes in today's panel

**[SPEC]**

**W13: the file load adds, and no longer goes through the backend.** A file's lines are added to the list
(W2). This replaces the first rule of Decision 6, "Loading a list in the theme panel replaces the document's
theme set with the loaded words". The ruled rule on a late load stays, for the read: when the document open
at the end of the read is not the one that was open when the file was chosen, by its id, the lines are not
added and today's message says so. A read that ends after the panel was closed, on the same document, adds
its lines, as a load does today.

The route `/api/theme/upload` goes, and with it everything that exists only for it: `upload_theme_words` and
`_skipped_line_warning`, the client function, the mock, the tests of the route and of its warnings, the
upload step of the placement workflow test, the route's path and response schema in the API description, the
example that calls it in the API reference, and the file choice in the script that takes the user guide's
screenshots. The user guide's pages on adding theme words, on the Theme tool, on the theme word file and on
troubleshooting, the README's line and the claims register are rewritten for the workbench. What the upload
did and nothing does afterwards, on purpose: refusing a whole list for one entry that is too short or too
long (the entry now has a status); the warning for an entry longer than four fifths of the grid; the warning
for a skipped line (no line is skipped); the limit of 50 words at load (it stays at placement).
`validate_theme_words` and `MAX_THEME_WORDS` stay: the placement routes use them.

**W14: the panel takes the set from `App` only.** The set and the functions that change it are required
props. The panel's own list, used when no set is passed, goes, and the tests that render the panel without a
set pass one. The guards that drop a late placement answer stay, and what they compare is the placeable
list of W8 where it is the list of words today.

**Must not change:** Apply This Placement and Apply All; the lock on placed cells; the short-entries
warning; the silent refetch on a grid change; that the old set's suggestions never show under new entries; the panel's place under the top bar and its 450px width;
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

Not decided here: a file that is not UTF-8 is read as the browser reads it, so a damaged character becomes
part of an entry's text and the normaliser drops it.

---

## 6. The choices the owner ruled on

**[SPEC]**

Put to the owner on 2026-12-14 with a sketch of the Set view, each row with its proposed option and the
other one. He answered at 12:42: "A and B approced as proposed."

| | Matter | Ruled, as proposed | What it beat |
|---|---|---|---|
| A | A candidate not wanted for now | It can be set aside: kept in the document, not counted for pairs, not handed to placement (W4, W11) | Remove only, what is in the list being the set (`docs/out-of-scope/theme-workbench-with-remove-only.md`) |
| B | Loading a file when the list has entries | The file's lines are added (W2, W13). This replaces the first rule of Decision 6, ruled on 2026-12-11 | The file replacing the list, as before (`docs/out-of-scope/theme-file-load-replacing-the-list.md`) |

Put to the owner on 2026-12-14 at 14:57, each with what the app does today, what the plan said, the options
and their cost. He answered at 16:31: "1. remove it I guess.", "2. b)", "3. a)".

| | Matter | Ruled | What it beat |
|---|---|---|---|
| C | The backend route a theme file went through | The browser reads the file and the route `/api/theme/upload` goes, with all that exists only for it (W13) | Keeping the route, unused (`docs/out-of-scope/theme-upload-route-kept.md`) |
| D | Suggestions on a document opened with no entry | No unasked fetch; "Find placements" asks (W8) | A fetch after the first report; a refetch after every change (`docs/out-of-scope/theme-suggestions-fetched-while-typing.md`) |
| E | Where a failed placement request shows | A line in the placement block, and no toast (W8) | The line and today's toast together |

Put to the owner as card 4 of the project page, with what he would see, the options and their cost. He
answered on 2026-12-14 at 17:03: "4. A".

| | Matter | Ruled | What it beat |
|---|---|---|---|
| F | The centre and revealer marks of an entry that is set aside | Setting an entry aside takes its marks off, and it comes back unmarked (W4) | The marks kept while it is aside (`docs/out-of-scope/theme-marks-kept-on-a-set-aside-entry.md`) |

Everything else in sections 2 to 4 is Claude's default and not ruled. He saw the first sketch and one
paragraph. The rules added in draft 0.3 to answer the review (the marks of a set-aside entry, what shows
while a report is awaited or has failed, when placements are fetched unasked, the empty set, W15) were not
shown to him, nor were the defaults draft 0.4 adds in the `[?]` blocks of sections 2 and 3, apart from C to F.
