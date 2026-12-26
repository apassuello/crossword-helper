# The theme list file: `Verify words` and `Clean grid` know the theme set

2026-12-26. Approved by the owner at 18:56 ("1 M", "2 approved", `worker-session-1`'s tab). The rulings are Decisions 1
to 9 of the [theme list file design](../specs/2026-12-26-theme-list-file-design.md); this page is what the tests are
written from. All data here is invented.

The example throughout: a 15×15 grid whose set is titled `Thirty Rock` and holds, in this order, `Tina Fey`, `Kenneth`
(centre), `Amy Poehler` (set aside), `TV` and `kenneth`.

## What the constructor sees

1. Once the set has an entry, a file `data/wordlists/custom/theme_thirty_rock.txt` exists. The next time the app loads
   its lists, Lists and the Autofill tool show it among the custom lists as `Theme Thirty Rock`.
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
9. A set with no entry that can go on the grid writes nothing, and the two checks run as they do today. Emptying a set
   leaves its file where it is, and the checks no longer read it.
10. Nothing else changes: every other tool reads the file only if it is ticked in Lists.

## The file

    # Theme list of "Thirty Rock". Written by the app from the theme set: change it in the Theme tool, a change made here is lost.
    TINAFEY;100
    KENNETH;100

- The first line. With a title: as above, the title with each run of blanks made one space and its ends trimmed. With
  no title, or a blank one: `# Theme list. Written by the app from the theme set: change it in the Theme tool, a change made here is lost.`
- A file is the app's when its first line contains `Written by the app from the theme set`.
- Then one line per word, `WORD;100`, in the set's order. UTF-8, a newline after every line. No words: the first line alone.
- Written whole: to a temporary file in the same folder, then moved over the old one, so no reader sees half of it.

## The CLI

`crossword theme list-file GRID_FILE [--out FILE] [--json-output]` reads `size` and `theme` only, and prints one JSON object.

    {"success": true, "words": ["TINAFEY", "KENNETH"],
     "left_out": [{"text": "Amy Poehler", "status": "aside"}, {"text": "TV", "status": "too_short"},
                  {"text": "kenneth", "status": "duplicate"}],
     "written": false}

- `words`: the `normalized` of each entry `listed_entries(document, size)` returns, each once, without those the list
  reader refuses. `left_out`: the other entries in the set's order, with the status `theme report` gives them (`aside`,
  `too_short`, `too_long`, `duplicate`), or `not_a_list_word` for a listed entry the list reader refuses.
- With `--out`, the file is written and `written` is `true`. Without it no file is touched.
- A refusal is `{"success": false, "code", "error"}` with exit 1: `INVALID_GRID` and `INVALID_THEME` as `theme placed`
  gives them; `NOT_A_THEME_LIST` when `--out` names a file that exists and is not the app's (it is left as it is);
  `CANNOT_WRITE` when the write fails. A document with no `theme` gives no words and, with `--out`, the first line alone.
- A new module in `cli/src/core/` beside the other theme modules holds two functions: one from a document and a size to
  `words` and `left_out`, one from a title and the words to the file's text. It calls `listed_entries` and changes nothing in `theme_fit.py`.

## The backend

- `CLIAdapter` gains one method: from a document and the path to write, the CLI's parsed JSON, in the way of `theme_placed`.
- `PUT /api/theme/list` with `{"size": 15, "theme": {...}, "save_name": "Thirty Rock v2"}`; `save_name` may be absent
  or `null`. It answers `{"list": "custom/theme_thirty_rock", "words": 2, "left_out": [...]}`.
- The name. `theme.list`, when present, must match `^custom/theme_[a-z0-9_]{1,60}$`, else 400 `INVALID_REQUEST` with
  `"theme.list" must name a theme list file`. When absent the route makes it: `custom/theme_` and the short form of the
  title, else of `save_name`, else `<size>x<size>_<YYYYMMDD>_<HHMM>` in local time (`15x15_20261226_1856`). The short
  form: accents folded, small letters, each run of anything but `a-z0-9` made `_`, no `_` at the ends, at most 40
  characters; an empty one passes to the next source.
- The path comes from `WordListManager.path_for`, never from joining strings.
- On `NOT_A_THEME_LIST` the route tries the name with `_2`, then `_3`, up to `_9`; if all are refused, 409
  `THEME_LIST_NAME_TAKEN`. The `list` it answers is the one written, whether it was given or made.
- A missing `theme`, or one that is not an object: 400 `INVALID_REQUEST`. `INVALID_THEME` from the CLI: 400 with the CLI's message.
- After a write the route empties the list manager's memory of list words (its `_cache`). It never calls `save_metadata`,
  and no test or commit changes `data/wordlists/metadata.json`.
- The route is added to `docs/api/openapi.yaml`.

## The page

- `api.writeThemeList({ size, theme, saveName })` calls the route. `saveName` is the save's name when it has one that is
  not the automatic one, else `null`.
- While the set has at least one entry, the page calls it about a second after the set or the open document changes.
  An answer for another document, or for a set that has changed since, is dropped.
- When the answer's `list` is not the set's, it is stored as `theme.list`. The document is then unsaved once, like any
  change of the set.
- `Verify words` and `Clean grid` first wait for a write of the set as it is, then send the ticked lists (or the default
  one) followed by `list`, once even if it is also ticked. If the write fails the check is not sent, and the existing
  message says why: `Failed to verify words: …`, `Failed to clean grid: …`.
- The key that drops a late answer of the two checks, and the pending confirmation of `Clean grid`, takes in the
  list's name and the set, beside the names of the ticked lists.

## Traps

- Storing `list` changes the set, which asks for another write. That one must not store again or loop.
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
deleting a file.
