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

The theme words for this grid: their texts, with no positions. Its shape is `entries`, a list with one
`{"text": ...}` object per word.

```json
"theme": {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}
```

Nothing reads `theme` while the CLI fills a grid: `fill` writes it back unchanged to every file it saves,
including a pause state, and a resume keeps the pause state's value. The CLI's `import-grid` and
`export --format json` accept a `theme` that is an object and stop on anything else (`null`, a list, a string
or a number) with `Invalid grid data: "theme" must be an object`; a file with no `theme` gives a document with
none. The app's Import tool runs `import-grid`, so it refuses such a file too.

The app keeps the set with the grid. `Export` writes `theme` last, after `clues`, only when a list of theme words
has been loaded for the grid, one `{"text": ...}` object per word in the order the list was loaded; a grid with no
set exports no `theme` key. Importing a file replaces the grid's set with the file's, or with none when the file
has no `theme`. The app takes a `theme` as a set only when `entries` is a list of at least one object that each
hold a string `text`; any other object (`{}`, `{"entries": []}`, an entry without a `text`) is read as no set, and
the grid is opened all the same. Saved grids (`Save grid`) keep the set in the same shape. Rules: milestone-1 spec,
section 3.

## HTML export

Written by `Export` with `HTML (printable)` as `crossword.html`: a single web page headed `Crossword Puzzle`
holding one table. Each white square is a cell showing its clue number (small, top left) and its letter;
each black square is a dark cell. It contains the grid only, with no clues. The page title is fixed.

![An exported crossword.html opened in Chrome](../images/export-html-page.png)

## Text export

Written by `Export` with `Text (simple)` as `crossword.txt`: a plain-text grid with `■` for black squares.

## Theme word file

A plain text file read by the Theme tool.

| Rule | Detail |
|---|---|
| Entries | One word per line |
| Case | Converted to capitals |
| Duplicates | Dropped, keeping the first |
| Lines with a space, hyphen or digit | Skipped, with a warning naming the line |
| Length | At least 3 letters and no more than the grid size, else reported as an error |
| List size | More than 50 words (`MAX_THEME_WORDS`) is refused. Any one error rejects the whole list |
| File size | Under 1 MB |

## Word list file

A plain text file read by the Lists tool. One entry per line, in any of these forms:

| Form | Example | Meaning |
|---|---|---|
| Bare word | `CAFÉ` | The app calculates a score |
| Semicolon score | `ZEBRA;80` | The word with the score you give |
| Comma score | `quiz,60` | The word with the score you give |

| Rule | Detail |
|---|---|
| Blank lines, lines starting with `#` | Ignored |
| Letters | Only A-Z are kept. Accented letters are folded to plain letters (`CAFÉ` is stored as `CAFE`); a line with a space, hyphen or digit is skipped as `not letters only` |
| Length | A word must be 3 to 21 letters, else it is skipped as `length outside 3-21` |
| Case | Words are stored in capitals |
| Scores | Must be numbers; a line whose score is not a number (such as a `word,score` header) is skipped as `malformed score` |
| Duplicates | The first occurrence is kept |

Uploaded lists are stored as text files under `data/wordlists/custom/` in the project folder. The shipped
lists are read-only.

## Saved grids

`Save grid` does not create a file: saved grids are stored in the browser's local storage for this site (see
[Save, reopen and recover your work](../how-to/save-open-and-recover.md)). To get a file, use `Export`.
