# The theme list file: design

2026-12-26. Approved by the owner at 18:56 in `worker-session-1`'s tab: "1 M" and "2 approved", to the two choices of the
design page put to him at 18:45. The seven defaults of that page were not overridden and stand as Decisions 3 to 9.
What the tests are written from is the [plan](../plans/2026-12-26-theme-list-file.md); this page holds the rulings.

## What he asked (2026-12-26, 18:17)

> about the personal wordlist, I assumed the theme list would be there for sure. It should also be a separate file from the
> crossword file, imported as a custom list and, if edited in the theme/assistant tab, refreshed on the filesystem and in the
> app. This will also fix the bug of the "verify words" not including it in the lists and flagging theme words as incorrect.

At 18:23 he chose one file per puzzle over one file for all puzzles ("1a").

## What was there

`Verify words` and `Clean grid` judge the grid's entries against the ticked lists alone, by membership, in
`verify_words` and `clean_grid`. A theme word in no ticked list turns red, and `Clean grid` offers to blank it unless its
squares are locked. The theme set lives in the grid document as `theme`: in every save, every export, and every document
the CLI is handed. A word list file cannot hold the set as typed: the list reader skips `Tina Fey`, `30 Rock` and
`AMY-POEHLER` as `not letters only`.

## Decisions

**Decision 1: the set stays in the grid, and the file follows it.** `theme` in the grid document remains the set. The
file is its list form, written by the app. Each saved version of a puzzle keeps its own set, as before. It beat the file as
the home of the set ([note](../../out-of-scope/theme-file-as-the-home-of-the-set.md)).

**Decision 2: the app always wins.** The file is written whole from the open grid's set. A change made in the file by
hand is lost at the next write, and the file's first line says so. Nothing reads the file back into the set; `From file`
in the Theme tool still adds lines, as ruled on 2026-12-14.

**Decision 3: what the file holds.** The grid forms of the entries that can go on the grid, in the set's order, each
once: the rule of `listed_entries`. An entry set aside, repeated, under three letters or longer than the grid is left out,
and so is a grid form the list reader refuses (over 21 letters, or a letter outside A to Z). A set-aside word still on
the grid is therefore marked by `Verify words`, like any word in no list.

**Decision 4: marks, title and typed spelling stay with the grid.** The file is a plain word list file.

A mark added later follows the same rule. The coordinator relayed at 19:07 that the owner, in another session's tab at
19:00, wants a few theme entries marked as having to go in; this session did not read those words. Under Decision 4
such a mark is a key of the entry in `theme`, beside `centre`, `revealer` and `aside`: it is saved, exported and carried
with the grid, and differs from one saved version to the next. It is not in the file, and by Decision 3 it does not
change which words are: an entry that must go in and one that may are both written, unless set aside. Its name, its
meaning and what reads it belong to the design of the procedure, not to this piece.

**Decision 5: each word is written with the score 100.** The constructor chose it, so no `Min Score` leaves it out. By
the existing rule it decides only for a word that no list ticked earlier gives a score. Nothing reads the score while
Decision 7 stands.

**Decision 6: the file's name is made once and kept in the set.** It is `custom/theme_` and a short form of the set's
title, else of the save's name, else the size and the date. It is kept as the key `list` of the `theme` object, which
every writer of the grid document already carries whole, so `CARRIED_KEYS`, `read_grid_document` and
`write_grid_document` do not change. A save under a new name and an export carry it; two saves with the same title get
the same file. That is how the versions of one puzzle share one file.

**Decision 7: after this piece, `Verify words` and `Clean grid` read the open grid's theme list, ticked or not.** Every
other reader of the ticked lists is unchanged and reads the file only when the constructor ticks it in Lists, where it
shows as a custom list. Giving it to the fills and the other checks always was offered as the wide option and is the next
piece to put to him; it is not ruled out.

**Decision 8: his own files are never written over, and nothing is deleted.** A file of the wanted name that the app did
not write is left as it is and the name gets `_2`. A set with no word to write has a file holding its first line
alone (owner, 2026-12-26 21:07, in `worker-session-1`'s tab: "sure"). When the whole set is removed, its name goes with it: the file keeps its last words, and nothing reads it for
that grid.

**Decision 9: the register of lists is never written.** A file in `data/wordlists/custom/` is listed without an entry
in `data/wordlists/metadata.json`, so this piece writes none and its commits do not change that file. An update of an
installed app leaves an uncommitted entry there as it is.

**Decision 10: storing the list's name never makes a saved grid unsaved.** The app adds the name by itself, so whether
there are unsaved changes is decided on the set without its `list`, and the name goes into the next save made for another
reason. Before this, an older save opened only to look was written again by autosave and became the one the next start
restored (owner, 2026-12-27: "agreed.", to the option recommended to him).

## Who reads the file after this piece

| Reader | Reads the open grid's theme list |
|---|---|
| `Verify words`, `Clean grid` | Always (Decision 7) |
| The line under the grid and its counts, `Words for`, the ranked words, `Review`, the places of a word, the area fill, Autofill, the Assistant | Only when it is ticked in Lists, as for any custom list |
| The Lists tool | Shows it among the custom lists |
| `fill`, `theme report` and the other CLI commands handed the document | No: they read `theme`, and carry its `list` key unread |

## Rulings this leaves standing

- A theme file load adds and never replaces ([note](../../out-of-scope/theme-file-load-replacing-the-list.md)): the file
  is never loaded.
- The fill check does not read the theme set ([note](../../out-of-scope/fill-check-reading-the-theme-set.md)) and the
  area fill does not try the set's words first ([note](../../out-of-scope/area-fill-trying-the-theme-set-first.md)):
  both would be reopened by the wide option, with the file as what changed.
- No second validator of theme entries ([note](../../out-of-scope/theme-upload-route-kept.md)): the CLI alone decides
  which entries go in the file.

## Sentences of the guide this makes false

Corrected in the same branch, by whoever writes its documents: in `docs/user-guide/reference/file-formats.md`, the keys
of the `theme` object (it gains `list`) and a section for the theme list file; in
`docs/user-guide/how-to/use-your-own-word-lists.md` and `docs/user-guide/how-to/check-and-clean-a-grid.md`, that
`Verify words` and `Clean grid` follow the ticks (and the open grid's theme list); `docs/user-guide/how-to/add-theme-words.md`;
`docs/api/openapi.yaml` for the new route.
