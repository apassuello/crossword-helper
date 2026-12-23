# Crossword Helper user guide

For people who want to build crosswords with the Crossword Helper web app. It covers installing the app on a
Mac or on Linux, building a puzzle, and looking up what each control does. It does not cover changing the software; for
that, see the [contributor documentation](../README.md).

## Where to start

| You want to | Go to |
|---|---|
| **Install and set up** | [Install Crossword Helper](how-to/install-on-macos.md): from the GitHub repository to the app open in your browser. Optional, and billed by Anthropic: [set up the theme assistant](how-to/use-the-theme-assistant.md#set-it-up-once) |
| **Get started** | [Your first crossword](tutorials/first-crossword.md): a small puzzle, to see what each part of the app does |
| **Build a crossword from start to finish** | [Build a themed crossword](tutorials/themed-crossword.md): a 15×15 with a theme, from the first idea to the printed puzzle and its solution |
| **User manual** | [The list below](#user-manual): one page per task, then every control, option and key |

## Good to know

Autofill is known to be imperfect: it can return entries that are not valid words, and some settings can stop
without changing the grid. The guide says so where it matters, and the open issues are listed under
"Known Limitations" in the [project README](../../README.md#known-limitations).

Once the project is on your computer, this guide also opens as a web page with a page list and the same
pictures: open `docs/user-guide/site/index.html` in your browser.

![The Crossword Helper web app with its five areas numbered](images/app-overview.png)

*The app at a glance: (1) the top bar, with the status, Undo, Redo, Verify words, Clean grid and Save grid; (2) the tool rail; (3) the Symmetry switch, the grid's statistics and its violations; (4) the grid; (5) the panel of the tool you picked.*

## User manual

In the order of the work. Each page stands on its own.

| Step | I want to | Page |
|---|---|---|
| Prepare | Add words of my own to the word lists | [Use your own word lists](how-to/use-your-own-word-lists.md) |
| | Keep my work, get it back, undo a mistake | [Save, reopen and recover your work](how-to/save-open-and-recover.md) |
| Theme | Collect, place and lock theme entries | [Add theme words](how-to/add-theme-words.md) |
| | Ask Claude for theme entries, and for advice on placing them | [Use the theme assistant](how-to/use-the-theme-assistant.md) |
| Grid | Start a grid and shape the black squares | [Set up the grid](how-to/set-up-the-grid.md) |
| Fill | See a few ways to fill the grid or one corner, and pick one | [Fill an area, with a choice of fills](how-to/fill-an-area.md) |
| | Fill an entry from the words that fit it, best first | [Pick a word for an entry](how-to/pick-a-word-for-an-entry.md) |
| | Keep a word from being offered again, or approve one of my own | [Reject a word for good](how-to/reject-a-word.md) |
| | See, while I type, that the grid can no longer be finished | [Catch a dead end while you fill by hand](how-to/catch-a-dead-end.md) |
| | List the words that fit a pattern like `C?T` | [Find words by pattern](how-to/find-words-by-pattern.md) |
| | Fill the empty squares automatically | [Autofill a grid](how-to/autofill-a-grid.md) |
| | Read the finished entries worst first, and remove those that are not words | [Check and clean a grid](how-to/check-and-clean-a-grid.md) |
| Clues | Write clues and keep them matching the grid | [Write clues](how-to/write-clues.md) |
| Finish | Print the puzzle and its solution, or load a grid from a file | [Import and export grids](how-to/import-and-export-grids.md) |
| Any time | Fix an error message | [Troubleshoot common problems](how-to/troubleshoot.md) |
| | Look up a control, an option or a key | [Web app reference](reference/web-app.md) |
| | Look up a file's layout | [File formats](reference/file-formats.md) |

## Elsewhere in the project

- The command-line tool and the HTTP API are documented for developers in
  [`docs/specs/CLI_SPEC.md`](../specs/CLI_SPEC.md) and
  [`docs/api/API_REFERENCE.md`](../api/API_REFERENCE.md); this guide does not use them.
- [The Art of Crossword Construction](../resources/art-of-construction.pdf): a general reference on
  construction technique.
