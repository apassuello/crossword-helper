# `From file` reads the app's own files, and `Remove all`

2026-12-27 · written before the tests and the code, which come from separate contexts.

**Why.** `From file` took every line of any file as an entry. With a crossword JSON, `"aside": true` became the entry
`ASIDETRUE`. The owner, that day: "the parser seems to be broken. Or something is." He said "yes" to the behaviour below, with
choice A for getting entries back.

**Specification.** Decisions 35 and 36, milestone-1 theme-set spec, section 6.2. No change under `cli/` or `backend/`.

## What must be true

**What kind of file it is.** Judged by its content, not its name: once a byte order mark and blanks are skipped, a file that
starts with `{` or `[` is JSON; any other is text.

**A JSON file**

1. Its text goes to `api.importGrid({ text })`, the check that `Import` uses. From the answer only `theme` is taken: the open
   grid, its clues, its title and its theme marks on squares do not change, and no replacement question shows.
2. Its entries are appended in the file's order, each with its text, its marks (`centre`, `revealer`, `aside`, `must`) and any
   other key it has; a mark that is `false` is not written. The message is `Added N entries` (`Added 1 entry`).
3. `centre` is dropped from the file's entries when the open set has a centre entry already. If the file marks several, only the first keeps it.
4. No theme, a theme with no entry, or a theme `themeSetOf` refuses: `No theme entries in the file`, and nothing changes.
5. The check refuses it (`INVALID_GRID`): an error toast `Not a crossword file: ` followed by the check's own message. Any other failure
   (server down, timeout): `Could not read the file: ` and the message. Nothing changes.
6. If the document was replaced while the file was read or checked, nothing is added and the message of today says so.

**A text file**

7. A line that is `#` alone, or starts with `#` and a blank, is left out. `#1 Dad` is an entry.
8. A score at the end of a line is left out: `;` and a number (`COMET;100`, `Comet ; 50`), or `,` and a whole number with no blank
   between them and no digit before the comma (`comet,50`). `April 1, 2020`, `10,000` and `Rock; Roll` stay whole. A line that is empty without its score is no entry.
9. Otherwise as before: trimmed, kept as written, repeats added. The count is of the entries added. None: `No entries in the file`.
10. The `Add` box does not change: what is typed there is taken as typed, `#` and `;` included.

**`Remove all`**

11. A button `Remove all` shows in the Theme tool while the set has an entry, set-aside ones included. It is greyed out when `Remove` is.
12. It asks in the panel, with `InlineConfirm`: `Remove all 84 entries, 19 of them set aside?`, without the second part when none is,
    `Remove the only entry?` for one. Buttons `Remove all entries` and `Cancel`. A change of the entries or of the document closes the question.
13. It removes every entry and keeps the title. A set without a title is then no set (`null`).
14. Then a line reads `Removed 84 entries` (`Removed 1 entry`) with a button `Put them back`, greyed out when `Remove` is. It brings the entries back
    in their order with their marks and the set's other keys. The title is the one the set has by then.
15. The offer ends when an entry is added, when it is used, and when another document opens. Closing the Theme tool, or changing
    the title, does not end it. The undo history is not touched, and `Undo` does not bring the entries back.

## The pieces

- `src/lib/gridEdits.js`: `themeFileIsJson(text)`; `themeFileLines(text)` gives an array of texts; `addThemeEntries(themeSet, entries)`;
  `removeAllThemeEntries(themeSet)`; `putThemeEntriesBack(themeSet, removed)`, which returns `themeSet` when it has entries.
- `ThemeWordsPanel`: new required props `onAddEntries(entries, docId)`, which answers `false` as `onAddLines` does, `onRemoveAll()`,
  `onPutBack()`, and `removedCount` (a number, or `null` for no offer). Text files still go through `onAddLines`.
- `App.jsx` holds what was removed, so that the offer outlives the panel.

## Steps

1. Failing tests, by a separate agent. 2. `From file`. 3. `Remove all`. 4. The guide (`add-theme-words`, `file-formats`, `troubleshoot`,
`web-app`), the claims ledger. 5. A walk in Firefox on invented files, one review, one full run.
