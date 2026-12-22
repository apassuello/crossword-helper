# Crossword Construction Helper

[![Tests & Coverage](https://github.com/apassuello/crossword-helper/actions/workflows/test.yml/badge.svg)](https://github.com/apassuello/crossword-helper/actions/workflows/test.yml)
[![codecov](https://codecov.io/gh/apassuello/crossword-helper/graph/badge.svg)](https://codecov.io/gh/apassuello/crossword-helper)
[![Python](https://img.shields.io/badge/python-3.9%20%7C%203.10%20%7C%203.11%20%7C%203.12-blue)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://opensource.org/licenses/MIT)

A toolkit for building crossword puzzles. It has a web UI for interactive grid
editing and autofill, plus a CLI for scripting and batch operations. All puzzle
logic lives in the CLI; the web app is a thin wrapper around it.

| Grid Editor | Autofill with Theme Words | 21x21 Complete Fill |
|:-:|:-:|:-:|
| ![Grid editor](docs/screenshots/grid_editor_15x15.png) | ![Autofill](docs/screenshots/autofill_15x15_birthday.png) | ![Complete](docs/screenshots/autofill_21x21_complete.png) |

## Before you start

You need two tools installed first. Windows is not supported yet (macOS and Linux only).

- **Python 3.10 or later.** On macOS, install it from [python.org](https://www.python.org/downloads/).
  The `python3` that ships with macOS is a stub that opens an Xcode command-line-tools install dialog
  the first time you use it. Those tools bring Python 3.9, which runs everything but the optional theme
  assistant. On Linux, install your distribution's `python3` and
  `python3-venv` packages (for example `sudo apt install python3 python3-venv`).
- **Node.js 18 or later (LTS).** Install it from [nodejs.org](https://nodejs.org/), or use your
  distribution's package if it is version 18 or later.
- **The code.** Either use "Download ZIP" on the GitHub page and extract it, or run
  `git clone https://github.com/apassuello/crossword-helper.git`. The
  `chmod +x setup.sh` line in Quick Start below is needed only if `./setup.sh` answers `permission denied`.

## Quick Start

```bash
# One-time setup (creates venv, installs deps, builds frontend)
chmod +x setup.sh
./setup.sh

# Run the app
source venv/bin/activate
python3 run.py
# Open http://localhost:5000
```

`run.py` serves the frontend as last built into `frontend/dist`. After a `git pull`, run `npm run build`
before restarting, or the browser shows the old UI. `npm run dev` (http://localhost:3000) builds from source
instead.

### The theme assistant (optional)

A chat with Claude about your theme, your grid and its fill, under `Assistant` in the tool rail. The line at the top of
that panel names the next step of the construction; it needs no key and sends nothing to Anthropic. The chat sends
your messages, your theme set, what its searches find and your grid, with every message, to Anthropic, and Anthropic
bills each answer to your API key. [Use the theme assistant](docs/user-guide/how-to/use-the-theme-assistant.md) explains how to get a key, what
an answer costs and what each button does. It needs Python 3.10 or later and a package of its own. With `venv` active:

```bash
pip install -r requirements-assistant.txt

# Asks for the key without showing it, then starts the app with it
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY && python3 run.py
```

Without them the rest of the app works as before. To look at the chat without a key or a bill, start the app with
`python3 scripts/assistant_stand_in.py` in place of `run.py`: canned sentences answer in place of Claude. Ask it for
"entries" or for a "note" to see a search, a check or a note, or to "move" a square to see a black square of your
grid opened and another put in, in a try.

## Using the app

New to the app? Start with the [user guide](docs/user-guide/README.md): an install walkthrough, a first-crossword
tutorial, how-to guides and a reference.

Open http://localhost:5000. The tool rail on the left switches between tools:

- **Grid** -- click a square and type to enter letters; `Black square` (or Space or `.`) turns the
  selected square black, and the `Symmetry` toggle under VIEW mirrors black squares across the grid.
  Under New grid, `11×11`, `15×15` or `21×21` starts an empty grid; `Open saved` lists your saved
  grids, each with `Open` and `Delete`.
- **Lists** -- the word lists the app searches and fills from; upload your own with `Upload`.
- **Search** -- type a pattern such as `C?T` (`?` is an unknown letter), tick the word lists to
  search in, and press `Search`.
- **Theme** -- type, paste or load (`From file`) your theme entries, see which ones pair by length, then
  `Find placements` and `Apply All Best Placements` to put them in the grid.
- **Assistant** -- the next step of the construction, and under it the [optional chat](#the-theme-assistant-optional).
- **Autofill** -- choose an `Algorithm` and the word lists, then press `Start Autofill`.
- **Clues** -- one row for each word in the grid; write a clue in its field, and `Keep` or `Delete` a clue
  whose word has changed or gone.
- **Import** and **Export** -- `Import Grid` reads a saved grid from `Upload File` or `Paste JSON`;
  `Export` saves the grid as JSON, as a page to print (the puzzle or its solution) or as text.

The top bar has `Undo`, `Redo`, `Verify words`, `Clean grid` and `Save grid`. `Save grid` asks
"Name this grid" (it suggests a name), then `Save`; the grid also saves itself as you work. `Undo` steps back one
edit at a time: a letter, a black square, a placed word, a whole `Apply All Best Placements`, a Clean or
a finished autofill. The keys are Cmd+Z (Ctrl+Z on Windows and Linux) to undo and Cmd+Shift+Z to redo.
Undo stops at a new grid, an import or an opened save.

## Features

- **Grid editor** -- interactive editing with keyboard shortcuts, symmetry
  enforcement, and auto-numbering
- **Pattern matching** -- find words matching a pattern like `C?T` (gives CAT,
  COT, CUT, etc.) using regex or trie-based search
- **Autofill** -- fill grids using CSP with backtracking, beam search, or
  iterative repair; supports theme word locking
- **Wordlists** -- ships with a curated list, `data/wordlists/comprehensive.txt`; upload your own
  or combine multiple lists
- **Export** -- JSON (re-importable), a printable puzzle page with its clues, a printable solution, or plain text

## Development Mode

For hot-reloading during frontend development, run two terminals:

```bash
# Terminal 1: Flask backend on :5000
source venv/bin/activate
python3 run.py

# Terminal 2: Vite dev server on :3000 (proxies API to Flask)
npm run dev
```

Open http://localhost:3000 -- frontend changes reload automatically.

Debug mode is off by default. To turn it on, start the backend with `FLASK_DEBUG=1`:

```bash
FLASK_DEBUG=1 python3 run.py
```

To use a port other than 5000, set the same `PORT` for both terminals. The Vite server stays on
:3000 and proxies `/api` to that `PORT`:

```bash
PORT=5001 python3 run.py   # Terminal 1
PORT=5001 npm run dev      # Terminal 2
```

## CLI Usage

The CLI is the source of truth for all puzzle logic. Activate the venv first.

```bash
# Pattern search
python -m cli.src.cli pattern "C?T" -w data/wordlists/comprehensive.txt --json-output

# Fill an example grid. Not every file in data/grids/ passes `validate`;
# check one with `python -m cli.src.cli validate <file>` before relying on it.
python -m cli.src.cli fill data/grids/example_15x15.json \
  -w data/wordlists/comprehensive.txt \
  -t 180 --min-score 30 -o filled.json

# Validate a grid
python -m cli.src.cli validate puzzle.json

# Create a new empty grid
python -m cli.src.cli new --size 15 -o puzzle.json

# Export a page to print: the puzzle with its clues, then its solution
python -m cli.src.cli export filled.json --format html -o puzzle.html
python -m cli.src.cli export filled.json --format html --solution -o solution.html
```

## Running Tests

```bash
# Backend + CLI tests
source venv/bin/activate
pytest

# Frontend tests
npm test

# With coverage
pytest --cov=backend --cov=cli
npm run test:coverage
```

## Project Layout

```
backend/           Flask API (routes, CLIAdapter, wordlist management)
cli/src/           CLI tool and all core algorithms (fill, pattern, grid)
src/               React frontend (components, styles)
data/wordlists/    Word lists (comprehensive.txt + specialty lists)
```

## Resources

- [The Art of Crossword Construction](docs/resources/art-of-construction.pdf) -- reference guide for puzzle construction techniques

## Known Limitations

- No multi-user or authentication support. Runs locally only.
- **Clean grid:** the toast after Clean can report more cells cleared than it actually emptied, because
  it counts locked letters that Clean keeps; the confirm's count is the right one
  ([#78](https://github.com/apassuello/crossword-helper/issues/78)). Red marks stay on words that crossed
  a removed word; run `Verify words` again to refresh them
  ([#79](https://github.com/apassuello/crossword-helper/issues/79)).
- **Autofill:** use `Repair (Recommended)`. `Beam Search` and `Classic CSP` keep every letter already in
  the grid, so a fill can stop with the grid unchanged. When the letters already in an unfinished entry
  match no word, those letters are shown red
  ([#75](https://github.com/apassuello/crossword-helper/issues/75)); when they match a word but no
  complete fill keeps them, nothing is red. Repair reworks letters you did not type instead.
- **Theme:** a JSON export keeps the letters and black squares but not which words are theme-locked, so
  after importing it the theme words can be overwritten; `Save grid` keeps the locks.
- **Saves with the app open in two tabs:** if the other tab changes the same save while `Verify words`,
  `Clean grid` or a theme apply is running, the result is dropped without a message; run it again
  ([#81](https://github.com/apassuello/crossword-helper/issues/81)).
- **Deleting the open grid's save, then closing the tab:** with unsaved edits the save comes back; without
  them the grid is gone after a reload. Export or save under a new name before closing
  ([#82](https://github.com/apassuello/crossword-helper/issues/82)).
- **Save toasts:** `Couldn’t save — will retry.` can appear for a grid you have already left; nothing
  retries it ([#83](https://github.com/apassuello/crossword-helper/issues/83)).

## Tech Stack

- **Backend:** Python 3.9+, Flask, Click, NumPy, pytest
- **Frontend:** React 18, Vite 5, SCSS, native `fetch`, vitest

## License

MIT — see [LICENSE](LICENSE).
