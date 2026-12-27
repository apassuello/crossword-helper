# Troubleshoot common problems

## Goal

Match a message or symptom you see while installing or using the app to its cause and fix. Every message below
is quoted from the app or its setup scripts.

## Installing and starting

### Setup stops with a line starting `Missing:`

A required tool is not installed or is too old. The line names the tool and where to get it, for example
`Missing: node 18 or later — install from https://nodejs.org`. Install it and run `./setup.sh` again. The
script stops before it creates anything when a tool is missing.

### Setup prints `Install python3-venv (for example: sudo apt install python3-venv), then run ./setup.sh again`

Your Python cannot create a virtual environment (this happens on Debian and Ubuntu systems). Install the
package the message names, then run `./setup.sh` again.

### Setup prints `Error: npm ci failed (output above). ...`

The JavaScript packages did not install. Read the npm output printed above that line, check your network
connection, and run `./setup.sh` again.

### `run.py` prints `Port 5000 is in use. Start with PORT=<other> python3 run.py`

Another program is using port 5000. Start the app on a different port and open that address:

```bash
PORT=5001 python3 run.py
```

### The browser shows "Development Mode — The frontend hasn't been built yet"

The web interface was not built. Run `./setup.sh` again (it builds the interface), or run `npm run build` in the
project folder, then restart `python3 run.py`.

### The Assistant says that something is missing

The optional chat needs Python 3.10, a package and a key of its own, and the panel names what it lacks.
[Use the theme assistant](use-the-theme-assistant.md#set-it-up-once) has the steps, and what to do
[when no answer comes](use-the-theme-assistant.md#when-no-answer-comes).

## While using the app

### The top bar says `offline`

The app cannot reach its backend. Look at the terminal where `python3 run.py` is running: if it has stopped or
shows an error, start it again and reload the page. While the status is `offline`, `Verify words` and
`Clean grid` are disabled.

### The top bar says `degraded`

The backend is running but reports that part of itself is unhealthy. Restart `python3 run.py`; if it persists,
check the terminal for errors.

### Autofill finished but the grid did not change

For some endings the grid shows its pre-run state until you click a `Keep` button. See the outcome table in
[Autofill a grid](autofill-a-grid.md). After any result, `Start Autofill` stays hidden until you click `Reset`.
A run that finishes without filling every square says why, and has a `Keep partial fill` button only when it put a
letter in an empty square; see [Why a run left squares empty](autofill-a-grid.md#why-a-run-left-squares-empty).
If the run ended with a message about highlighted letters, the red squares are letters already in the grid that
no word fits; change them and run again.

### Autofill's result has entries that are not words

Autofill is known to be imperfect. Use `Verify words` and `Clean grid`
([Check and clean a grid](check-and-clean-a-grid.md)), or run autofill again; results differ from run to run.
Open issues are listed under "Known Limitations" in the [README](../../../README.md).

### A save fails: `Could not save: browser storage is full. Delete a saved grid or export this one.`

The browser's storage for this site is full. Delete saved grids you no longer need (`Open saved`, then
`Delete`) or export the grid ([Import and export grids](import-and-export-grids.md)).

### A word list upload is refused

The upload preview reports how many lines were skipped and why. If no line is valid the upload is refused. See
[Use your own word lists](use-your-own-word-lists.md) for what a valid line is. The shipped lists cannot be
overwritten or deleted; the app tells you to create a custom list instead.

### An entry in the Theme tool gets no suggestions

`Find placements` takes only the entries whose status reads `pairs`, `no partner`, `centre, fits` or `centre, does
not fit`. An entry that reads `already in the list`, `shorter than 3` or `longer than the grid` stays in the list
and is left out, and so is an entry under `Set aside (N)`. To correct an entry, `Remove` it and add it again: its
text cannot be edited in the row, and the new entry goes to the end of the list. `Bring back` an entry you set
aside. The statuses are explained in [Add theme words](add-theme-words.md).

An entry that is in the suggestions but shows `⚠️ No valid placements found for this word` has no position in the
grid as it is. Clear the squares that are in its way, or choose another entry. An entry whose grid form holds a letter
outside A to Z, such as `Œ` or `Ø`, always shows this line: `Remove` it and add it again spelled with plain letters.

### The grid form of an entry is not what I typed

The grid form keeps capitals and letters only: spaces, punctuation and digits are dropped, an accented letter becomes its plain letter, and a letter with no plain
form, such as `Æ` or `Ø`, stays as it is.
`The 39 Steps` becomes `THESTEPS` and `ROUTE 66` becomes `ROUTE`, which is shorter than you meant and may read
`no partner` or `shorter than 3`. To use the number, `Remove` the entry and add it again with the number spelled out, `ROUTE SIXTY SIX`: its
grid form is `ROUTESIXTYSIX`. The new entry goes to the end of the list and has no marks, so put them on again.

### `Find placements` shows the line `Finding placements timed out`

The search took more than 60 seconds and was stopped. There is no limit on the number of entries, but a longer list and
a larger grid take longer. Set some entries aside, or remove them, then click `Find placements` again. Only entries that
read `pairs`, `no partner`, `centre, fits` or `centre, does not fit` count: the others are not searched for.

### `Find placements` is greyed out, or a line with a message stands above the entries

While the summary line reads `Checking…`, the app is still checking the entries, and `Find placements` waits for
it. It is also greyed out when no entry reads one of the statuses `Find placements` takes. If a line with a
message stands above the list instead, the check failed: the rows show no grid form, length or status, and
`Find placements` stays greyed out. The line gives the reason when there is one, and reads `The theme report
failed` when there is none. If the top bar says `offline`, see [above](#the-top-bar-says-offline). Add or remove
an entry, or use a mark: the next change of the entries checks again.

### A message appears when you choose a file in `From file`

| Message | Cause |
|---|---|
| `File too large (max 1MB)` | The file is more than 1 MB. Split it or cut it down, and choose it again |
| `No entries in the file` | The file has no line that is an entry: it is empty, or holds only comments. Nothing was added |
| `No theme entries in the file` | The file is a crossword, and it has no theme entry. Nothing was added |
| `Not a crossword file: …` | The file is JSON, and not a crossword the app can read. The rest of the line says what is wrong. Nothing was added. Choose a crossword exported as `JSON (for reimport)`, or a text file with one entry per line |
| `Could not read the file: …` | The app could not check the JSON file, for example because it is not running. Choose the file again |
| `Failed to read file` | The browser could not read the file. Choose it again |
| `The theme list was not loaded because the grid changed while it loaded.` | The grid was replaced before the file was read and checked, for example by a new grid, a saved grid you opened or an import. Nothing was added. Choose the file again |

### An import is rejected

The message says which part of the file is wrong, for example `Invalid file type. Please select a .json file.`
or `Grid row 2 must have 15 columns, got 14`. See [Import and export grids](import-and-export-grids.md) for the
format.

## Final Result

The message you saw no longer appears, or you know which step to change.

## Next Steps

- Everything the app offers: [Web app reference](../reference/web-app.md).
