# The theme list file: `Verify words` and `Clean grid` know the theme set

2026-12-26. Approved by the owner at 18:56 ("1 M", "2 approved", `worker-session-1`'s tab). The rulings are Decisions 1
to 10 of the [theme list file design](../specs/2026-12-26-theme-list-file-design.md); this page is what the tests are
written from. All data here is invented.

Revised the same day at 20:20, after a review for parts nobody needs: the CLI no longer reports the entries left out,
`--out` is required, the route answers the name alone, the save's name is sent as it is, and the name kept in the set no
longer asks for a write.

The example throughout: a 15×15 grid whose set is titled `Thirty Rock` and holds, in this order, `Tina Fey`, `Kenneth`
(centre), `Amy Poehler` (set aside), `TV` and `kenneth`.

## What the constructor sees

1. Once the set has an entry, a file `data/wordlists/custom/theme_thirty_rock.txt` exists. Lists and the Autofill tool
   load the lists each time they are opened, so the next time either is opened it shows the file among the custom lists
   as `Theme Thirty Rock`.
2. About a second after any change of the set (Theme tool, Assistant, `Mark as theme word`, an import, opening a save)
   the file holds that set.
3. With TINAFEY typed by hand, unlocked, and only `Comprehensive Dictionary` ticked, `Verify words` does not mark it and
   does not name it in its message. `Clean grid` does not offer to blank it; with nothing else wrong it answers
   `Grid is clean — all words are valid!`. A partly written entry that only a theme word can complete is not `unfillable`.
4. AMYPOEHLER, set aside, is not in the file: written on the grid and in no ticked list, it is marked as before.
5. A save under a new name uses the same file. Opening an older version of the puzzle puts that version's set in the file.
6. An exported grid file carries the file's name inside `theme`; importing it uses that name.
7. A change made in the file by hand is gone after the next write.
8. A file of that name that the app did not write is never changed: the app writes `theme_thirty_rock_2.txt`.
9. A set with no word to write (every entry set aside, or only `TV`) has a file holding the first line alone. When the
   whole set is removed, its name goes with it: the file keeps its last words and the two checks no longer read it.
10. Nothing else changes: every other tool reads the file only if it is ticked in Lists.

## The file

    # Theme list of "Thirty Rock". Written by the app from the theme set: change it in the Theme tool, a change made here is lost.
    TINAFEY;100
    KENNETH;100

- The first line. With a title: as above, the title with each run of blanks made one space and its ends trimmed. With
  no title, or a blank one: `# Theme list. Written by the app from the theme set: change it in the Theme tool, a change made here is lost.`
- A file is the app's when its first line contains `Written by the app from the theme set`.
- Then one line per word, `WORD;100`, in the set's order. UTF-8, a newline after every line. No words: the first line alone.
- No reader ever sees half of it: it is written to a temporary file in the same folder, then moved over the old one.
  `StateManager._atomic_write` does this for pause states and may be reused.

## The CLI

`crossword theme list-file GRID_FILE --out FILE [--json-output]` reads `size` and `theme` only, writes FILE, and prints
one JSON object.

    {"success": true, "words": ["TINAFEY", "KENNETH"]}

- `words`: the `normalized` of each entry `listed_entries(document, size)` returns, each once, without those the list
  reader refuses (over 21 letters, or a letter outside A to Z). They are the lines written.
- A refusal is `{"success": false, "code", "error"}` with exit 1: `INVALID_GRID` when the document cannot be read, is not
  a JSON object, or its `size` is missing, no whole number or out of range (`grid` is never read, so it never refuses);
  `INVALID_THEME` for a set `theme report` refuses; `NOT_A_THEME_LIST` when FILE exists and is not the app's (it is left
  as it is); `CANNOT_WRITE` when the write fails. A document with no `theme` writes the first line alone.
- A new module in `cli/src/core/` beside the other theme modules holds two functions: one from a document and a size to
  the words, one from a title and the words to the file's text. It calls `listed_entries` and changes nothing in `theme_fit.py`.

## The backend

- `CLIAdapter` gains one method: from a document and the path to write, the CLI's parsed JSON, in the way of `theme_placed`.
- `PUT /api/theme/list` with `{"size": 15, "theme": {...}, "save_name": "Thirty Rock v2"}`; `save_name` may be absent
  or `null`. It answers `{"list": "custom/theme_thirty_rock"}`.
- The name. `theme.list`, when present, must match `^custom/theme_[a-z0-9_]{1,60}$`, else 400 `INVALID_REQUEST` with
  `"theme.list" must name a theme list file`. When absent the route makes it: `custom/theme_` and the short form of the
  title, else of `save_name`, else `<size>x<size>_<YYYYMMDD>_<HHMM>` in local time (`15x15_20261226_1856`). The short
  form: accents folded, small letters, each run of anything but `a-z0-9` made `_`, no `_` at the ends, at most 40
  characters; an empty one passes to the next source. So a save still under its automatic name,
  `15×15 2026-12-26 18:56`, gives `custom/theme_15_15_2026_12_26_18_56`.
- The path comes from `WordListManager.path_for`, never from joining strings.
- On `NOT_A_THEME_LIST` the route tries the name with `_2`, then `_3`, up to `_9`; if all are refused, 409
  `THEME_LIST_NAME_TAKEN`. The `list` it answers is the one written, whether it was given or made. A name too long to
  take the number is cut, so that the pattern still takes it.
- `CANNOT_WRITE` from the CLI: 500 with that code and the CLI's message, the list's name in place of the file's path.
- A missing `theme`, or one that is not an object: 400 `INVALID_REQUEST`. `INVALID_THEME` from the CLI: 400 with the CLI's message.
- After a write the route empties the list manager's memory of list words (its `_cache`). It never calls `save_metadata`,
  and no test or commit changes `data/wordlists/metadata.json`.
- The route is added to `docs/api/openapi.yaml`.

## The page

- `api.writeThemeList({ size, theme, saveName })` calls the route. `saveName` is the name of the stored save of the open
  document, whatever it is, found as `openSavePrompt` finds it; `null` when the document was never saved.
- While the set has an entry or a `list`, the page calls it about a second after the set or the open document changes.
  A change of `list` alone is not a change of the set here and asks for no write. An answer for another document, or for
  a set that has changed since, is dropped.
- When the answer's `list` is not the set's, whether the set had none or another, it is stored as `theme.list`. That
  alone never makes the document unsaved (owner, 2026-12-27): whether there are unsaved changes is decided on the set
  without its `list`. So an older save opened only to look still reads as saved, no autosave or leaving of the page
  writes it, and the next start restores the save it would have restored before. The name goes into the next save made
  for another reason: a change of the grid, a clue or the set, or the Save button. A document that was already unsaved
  stays unsaved, and its save carries the name.
- `Verify words` and `Clean grid` first wait for a write of the set as it is, then send the ticked lists (or the default
  one) followed by `list`, once even if it is also ticked. If the write fails the check is not sent, and the existing
  message says why: `Failed to verify words: …`, `Failed to clean grid: …`. A grid with no set sends what it sends today.
- The key that drops a late answer of the two checks, and the pending confirmation of `Clean grid`, takes in the set
  beside the names of the ticked lists. The list's name is not in it: a name that changes alone stands for the same words.
- While an autofill run holds the editing no write starts; the one a change asked for is made about a second after the run.
- The writes of one document go one after the other, so an older set never lands over a newer one. Another document's
  do not wait for them. A write with no answer after 65 seconds is given up, so that it holds back neither the next
  write nor a check, which then says so.
- Two documents can share a file: one save opened again, or two saves of one title. So when a write asked for by a
  document that has since been replaced is answered with the `list` of the open grid's set, the open grid's set is
  written again about a second later, or after the run that holds the editing: the file ends at the open grid's set.
  This holds for a write that was on its way when the other was opened, and for one that was still waiting its turn.

## Traps

- When another grid is opened, one render has the new document with the old set: a write then would put one puzzle's
  words in another's file.
- The list manager keeps a list's words in memory and does not see the file change behind it: after a rewrite it still
  answers the old words until its memory is emptied (seen on a scratch folder, 2026-12-26).
- The backend and CLI boundary needs a test of the arguments and one test through a real subprocess.
- `theme.list` is a caller's path: the pattern and `path_for` are both required before anything is written.
- No test writes under the real `data/wordlists/`: every one uses its own folder.

## Order, and who does what

1. The CLI: the module and the command. 2. The adapter and the route. 3. The page. 4. The guide's pages named in the
design, the docstrings citing the design's Decisions by number, and a walk in the browser on an invented grid: steps 1 to 5 and 8 above.
Tests are written first, from this page alone, by an agent that does not write the code. One review of the branch at the end.

## Neighbours

- This piece changes `handleVerifyWords` and `handleCleanGrid` in `src/App.jsx` and adds a call to `src/api/client.js`.
  #253 (open) changes one line of `src/App.jsx` and `src/api/client.js`: it merges first and this branch is rebased on it.
- It adds a method to `backend/core/cli_adapter.py`, where the swap try of another lane also works.
- `cli/src/core/theme_fit.py` is read, not changed.

## Not in this piece

The fills and the other checks reading the file without a tick (the wide option, to be put to the owner next); a mark
in Lists saying which list is the open puzzle's; putting two existing saves on one file by hand; reading the file back;
deleting a file; a report of the entries left out of the file (`theme report` gives each entry's status).
