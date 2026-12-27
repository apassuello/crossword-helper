# File formats

The files the web app reads or writes. For instructions, see [Import and export grids](../how-to/import-and-export-grids.md),
[Use your own word lists](../how-to/use-your-own-word-lists.md) and [Add theme words](../how-to/add-theme-words.md).

## Grid file (JSON)

Written by `Export` with `JSON (for reimport)` as `crossword.json`; read by the Import tool.

| Key | Type | Meaning |
|---|---|---|
| `size` | number | Rows and columns of the square grid. The importer accepts 3 to 25 |
| `grid` | list of `size` lists of `size` strings | One string per square: `#` black, `.` empty, or a letter A-Z |
| `numbering` | object | Written by `Export`: clue numbers keyed by `"row,col"` (counted from 0). Optional on import |
| `clues` | object | Written by `Export` (`{}` when there are none): the clues you wrote, described below. Optional on import, where the app checks it |
| `theme` | object | The theme set you are developing, described below. Written by `Export` only when the grid has a theme set; optional on import, where it replaces the grid's set |
| `theme_cells` | list of `[row, col]` pairs | The squares with a theme lock that hold a letter, described below. Written by `Export` only when there is one; optional on import, where the app locks those squares |

The importer rejects a missing `size` or `grid`, a size outside the range, a grid that is not `size` rows of
`size` cells, and any cell that is not a string equal to `#`, `.`, an empty string or one letter A-Z. An empty
string is read as an empty square, the same as `.`. The Import tool accepts a `.json` file or pasted text.

```json
{
  "size": 3,
  "grid": [["C", "A", "T"], ["#", ".", "."], [".", ".", "."]],
  "numbering": {},
  "clues": {}
}
```

### The `clues` object

Each key is `"row,col,direction"`: the first square of an entry, counted from 0, and `across` or `down`, for
example `"0,0,across"`. Each value has two strings: `text`, the clue (1 to 200 characters, with no spaces at
either end), and `answer`, the entry's letters when the clue was committed, with `?` for an empty square (for
example `"RO?E"`).

```json
"clues": {"0,0,across": {"text": "Garden bloom", "answer": "ROSE"}}
```

Whether a clue is current is worked out from the grid, never stored: it is stale when its entry's letters
differ from `answer`, and orphaned when no entry of two or more letters starts at the key's square. A clue that
breaks these rules, or whose key lies outside the grid, stops the import. See [Write clues](../how-to/write-clues.md).

### The `theme` object

The theme set for this grid: its entries, as typed, with no positions. An entry is an object with a string `text`,
and `entries` is the list of them.

```json
"theme": {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}
```

Five more keys may be present. The CLI's `theme report` reads them, and the printable pages take their heading from
`title`. On an entry, `centre`, `revealer`,
`aside` and `must` are each `true` or `false`: `centre` marks the entry meant for the centre of the grid, where it needs no
partner (at most one entry may hold `true`), `revealer` marks a revealer (any number may), `must` marks an entry that
has to go in (any number may; `Must go in` in the Theme tool), and `aside` sets the
entry aside: the report gives it the status `aside`, counts it for no pair, and does not take it as the earlier
entry of a `duplicate`. On the `theme` object, `title` is a string,
the puzzle's title; it is not an entry. An absent key means `false`, or no title.

```json
"theme": {"title": "Thirty Rock", "entries": [{"text": "TINAFEY"}, {"text": "Kenneth", "centre": true}]}
```

A sixth key, `list`, a string on the `theme` object, names the grid's [theme list file](#theme-list-file), as
`custom/theme_thirty_rock`. The app adds it and keeps it with the set; the CLI carries it without reading it. It is
`custom/theme_` and 1 to 60 of `a`-`z`, `0`-`9` and `_`. With any other value the Import tool still takes the file, but
no theme list is written, and `Verify words` and `Clean grid` fail with `"theme.list" must name a theme list file`.

A set that the app read from a file or a saved grid is written back as it was read, apart from a `list` the app
adds, until you change it. So a set
read with a title and no `entries` is exported without `entries`, and a mark read as `false` stays, until the first
change. From the first change on, the app writes `entries` always, in the order the entries were added; `title` only
when it is not empty; in an entry, `text` and, only when the mark is on, `centre`, `revealer`, `aside` and `must`. A mark
that is off is not written, and one read as `false` is dropped. Any other key of the `theme` object or of an entry
that the app read stays as it was. With no entry and no title the app writes no `theme` key at all, and any other
key it read in `theme` goes with it.

The command `python -m cli.src.cli theme report GRID_FILE` reads the `size` and `theme` of a grid file and prints,
as JSON, each entry's text beside its grid form, its length and a status, the lengths found, the entries with no
partner of their length, whether the `centre` entry fits, and the theme's size beside what published guides say for
that width; it changes no file. It refuses a file whose `title`
is not a string, whose `entries` is not a list, or whose marks are not `true` or `false`, or with more than one
`centre` entry.

Nothing reads `theme` while the CLI fills a grid: `fill` writes it back unchanged to every file it saves,
including a pause state, and a resume keeps the pause state's value. The CLI's `import-grid` and
`export --format json` accept a `theme` that is an object and stop on anything else (`null`, a list, a string
or a number) with `Invalid grid data: "theme" must be an object`; a file with no `theme` gives a document with
none. The app's Import tool runs `import-grid`, so it refuses such a file too.

The app keeps the set with the grid. `Export` writes `theme` after `clues`, only when the grid has a set,
in the shape above. Importing a file replaces the grid's set with the file's, or with none when the file has no
`theme`. The app takes a `theme` as a set when all of this holds: it is an object; its `entries`, if present, is a
list of objects that each hold a string `text` and have no `centre`, `revealer`, `aside` or `must` other than `true` or
`false`; its `title`, if present, is a string; and it has at least one entry or a title that is not empty once
the blanks are removed. Any other `theme` (`{}`, `{"entries": []}`, an entry without a `text`, a mark that is
neither `true` nor `false`) is read as no set, and the grid is opened all the same. Saved grids (`Save grid`) keep
the set in the same shape. Rules: milestone-1 spec, sections 3 and 6.

### The `theme_cells` list

The squares with a theme lock (the theme mark), each as `[row, col]`, counted from 0. Only a square that holds a
letter goes into the file, so a lock on an empty square is not in it; `Save grid` keeps that lock. `theme_cells` is
not `theme`: `theme` lists the entries of your set, with no positions, and `theme_cells` lists squares, with no words.

```json
{"size": 3, "grid": [["C", "A", "T"], ["#", ".", "."], [".", ".", "."]], "theme_cells": [[0, 0], [0, 1], [0, 2]]}
```

`Export` writes `theme_cells` last. Importing the file locks those squares; a file without the key is imported with no
locks. The CLI's `import-grid` and `export --format json` return the list sorted by row, then column, each square once.
`import-grid` and both `export` formats stop on these, with `row` and `col` as in the file:

| The value | The message |
|---|---|
| is not a list, or an item is not a list of two integers (`true` and `1.0` are not integers) | `Invalid grid data: "theme_cells" must be a list of [row, col] pairs` |
| names a square outside the grid | `Invalid theme mark at (row, col): the square is outside the grid` |
| names a black square | `Invalid theme mark at (row, col): the square is black` |
| names an empty square | `Invalid theme mark at (row, col): the square is empty` |

The app's Import tool runs `import-grid`, so it refuses such a file with the same message and imports nothing.

`fill` writes `theme_cells` back unchanged and unchecked to every file it saves, a pause state included. The key locks
nothing in a fill: by default `fill` keeps every letter of an exported file, marked or not, and with `--no-lock-filled`
it may change any of them.

## Printable pages

Written by `Export` as two separate web pages, each a single file that needs nothing else:

- `Puzzle (printable)`, as `crossword-puzzle.html`: the numbered grid without its letters, then the clue of every entry
  under Across and Down. An entry with no clue keeps its number.
- `Solution (printable)`, as `crossword-solution.html`: the numbered grid with its letters, and no clues.

Both are headed with the `title` of the grid's `theme`, or `Crossword Puzzle` when it has none; the solution page adds
`: solution` after it. The Import tool does not read them back.

![The exported puzzle page opened in Chrome](../images/export-html-page.png)

## Text export

Written by `Export` with `Text (simple)` as `crossword.txt`: a plain-text grid with `■` for black squares.

## Theme word file

A plain text file read by `From file` in the Theme tool. Its lines are added to the set. A [word list file](#word-list-file)
can be chosen too, and is read by the rules below, which are not those of the Lists tool. `From file` also takes the theme entries of a crossword exported as `JSON (for reimport)`.

| Rule | Detail |
|---|---|
| Entries | One per line. A line with nothing on it is ignored. The blanks at the ends of a line are dropped |
| Comments | A line that is `#` alone, or starts with `#` and a blank, is left out. `#1 Dad` is an entry |
| Scores | Left out at the end of a line: `;` and a number in digits (`COMET;100`, `COMET;87.5`), or `,` and a whole number with no blank between them and no digit before the comma (`comet,50`). `April 1, 2020` and `10,000` stay whole |
| Case and spelling | Kept as written. The Theme tool shows the grid form beside it: capitals and letters only, with spaces, punctuation and digits dropped, an accented letter made plain, and a letter with no plain form (`Æ`, `Ø`) kept |
| Repeats | Added. The later one reads `already in the list`, unless the earlier one is set aside |
| Length | Not checked when the file is read. An entry shorter than 3 letters or longer than the grid reads `shorter than 3` or `longer than the grid`, and is left out of placement |
| List size | No limit on the number of entries. `Find placements` takes longer for a longer list, and is stopped after 60 seconds with the line `Finding placements timed out` |
| File size | At most 1 MB. A larger file is refused with `File too large (max 1MB)` |

## Word list file

A plain text file read by the Lists tool. One entry per line, in any of these forms:

| Form | Example | Meaning |
|---|---|---|
| Bare word | `CAFÉ` | No score of its own: the word takes the score your verdict or another ticked list gives it, else one the app calculates from its letters |
| Semicolon score | `ZEBRA;80` | The word with the score you give |
| Comma score | `quiz,60` | The word with the score you give |

| Rule | Detail |
|---|---|
| Blank lines, lines starting with `#` | Ignored |
| Letters | Only A-Z are kept. Accented letters are folded to plain letters (`CAFÉ` is stored as `CAFE`); a line with a space, hyphen or digit is skipped as `not letters only` |
| Length | A word must be 3 to 21 letters, else it is skipped as `length outside 3-21` |
| Case | Words are stored in capitals |
| Scores | Must be numbers; a line whose score is not a number (such as a `word,score` header) is skipped as `malformed score` |
| Duplicates | The first occurrence is kept, with its score or without one |
| Never | A word whose score is 0 or less is never offered. [Reject a word for good](../how-to/reject-a-word.md) says which list's score counts |

Which score a word gets when several ticked lists hold it:
[Use your own word lists](../how-to/use-your-own-word-lists.md#4-which-lists-score-a-word-gets).

Uploaded lists are stored as text files under `data/wordlists/custom/` in the project folder. The shipped
lists are read-only.

## Theme list file

A [word list file](#word-list-file) the app writes from the open grid's theme set, in `data/wordlists/custom/`, under
the name in the set's `list`. For the title `Thirty Rock` and the entries `Tina Fey`, `Kenneth`, `Amy Poehler` (set
aside), `TV` and `kenneth`:

```text
# Theme list of "Thirty Rock". Written by the app from the theme set: change it in the Theme tool, a change made here is lost.
TINAFEY;100
KENNETH;100
```

| Rule | Detail |
|---|---|
| First line | Names the title; with no title it starts `# Theme list. Written by the app`. A file counts as the app's while its first line holds `Written by the app from the theme set` |
| Words | The grid form of each entry, in the set's order, once, with the score 100. Left out: an entry set aside, under 3 letters, longer than the grid or than 21 letters, or with a letter outside A-Z (`Æ`, `Ø`). With no word left, the first line alone |
| Written | Whole, about a second after you open a grid with theme entries or change its set, and before `Verify words` and `Clean grid` |
| Name | Made once: `theme_` and the title, else the save's name, else the size, date and time, in small letters, digits and `_`, accents folded, cut at 40 characters |
| A file of that name that the app did not write | Left as it is. The name gets `_2`, up to `_9`; with all of them taken, the list is not written |
| Deleting | The app deletes none |

## Saved grids

`Save grid` does not create a file: saved grids are stored in the browser's local storage for this site (see
[Save, reopen and recover your work](../how-to/save-open-and-recover.md)). To get a file, use `Export`.
