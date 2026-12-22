# Crossword CLI

**Version 2.0.0** · 2026-08-16

---

## AI READING INSTRUCTION

Read `[SPEC]` and `[BUG]` blocks for authoritative facts.
Read `[NOTE]` only if additional context is needed.
`[?]` blocks are unverified.

---

## 1. What this is

**[SPEC]**
- The crossword construction engine. All puzzle logic lives here.
- The Flask backend is a thin wrapper that invokes these commands via subprocess,
  so this CLI is the single source of truth for behaviour.
- Full command reference: `docs/specs/CLI_SPEC.md`. Per-command truth: `--help`.

---

## 2. Invocation

**[SPEC]**
There is no installed `crossword` entrypoint and no `setup.py`. Run as a module <!-- docs-check: allow (negative assertion: the point is that this file is absent) -->
from the repository root:

```bash
python -m cli.src.cli --help          # list all commands
python -m cli.src.cli <command> --help # authoritative options for one command
```

Dependencies come from the repo-root `requirements.txt`; it is the only requirements file.

---

## 3. Layout

**[SPEC]**

| Package | Contents |
|---|---|
| `src/core/` | grid structure (NumPy), numbering, validation, scoring, entry conventions |
| `src/fill/` | autofill algorithms, pattern matchers, wordlist handling, pause/resume state |
| `src/export/` | export (HTML) |
| `src/domain/` | the capability family — letter bitsets, slot model, propagator, fillability |

`src/cli.py` is a flat module, not a package.

---

## 4. Capabilities

**[SPEC]**
- Autofill: CSP with backtracking + AC-3 (`fill/autofill.py`), beam search
  (`fill/beam_search/`), iterative repair (the `--algorithm` default), and a beam+repair hybrid.
- Pattern matching: regex (`fill/pattern_matcher.py`) and trie
  (`fill/trie_pattern_matcher.py`).
- Pause/resume: solver state serialises to gzipped JSON; resume applies user edits
  as locked cells and continues from the saved position.
- Export: **HTML only.** PDF, `.puz` and JSON export do not exist.
- Clues: a grid file may carry a `clues` map, which `fill` and `resume` keep and the pause state carries.
  `python -m cli.src.cli clues check GRID_FILE` validates it and prints, as JSON, each clue's status (`ok`, `stale`
  or `orphaned`), the entries with no clue, the clues that contain their answer and the clues whose entry has an
  empty square (`core/clues.py`; rules in `docs/specs/CLI_SPEC.md` and
  `docs/superpowers/specs/2026-10-31-clue-authoring-design.md`).
- Theme: a grid file may carry a `theme` set. `python -m cli.src.cli theme report GRID_FILE` reports each entry's
  grid form, length and status, the lengths and the entries without a partner, as JSON, and writes nothing
  (`core/theme_report.py`; rules in `docs/superpowers/specs/2026-12-11-milestone-1-theme-set-design.md`).
  `python -m cli.src.cli theme find WORD -w LIST ...` searches word lists for entries that hold a word, labelled
  `exact`, `word` or `letters`, as JSON, and writes nothing (`core/theme_find.py`; rules in
  `docs/superpowers/specs/2026-12-13-theme-assistant-design.md`).

**[NOTE]**
An earlier version of this file described a Clue Manager (`src/clues/`), a `src/cli/`
package, PDF/`.puz`/JSON export, and an `interactive` command. None were ever built. The clue
support above is a separate, later addition: a clue map and its check, not a Clue Manager.
The file was written at project scaffold time and never revised. See
`docs/dev/FABRICATION-LOG.md` for the wider pattern.

---

## 5. Development

**[SPEC]**
```bash
pytest cli/tests/ -q      # CLI suite
pre-commit run --all-files   # formatting and lint, at the hook's pinned versions
```

Benchmarks are manual scripts, not pytest tests — see `cli/tests/performance/README.md`.
That directory is the only place timing figures belong; do not quote them elsewhere.

---

## 6. Changelog

- 2.0.0 (2026-08-16) — rewritten against the actual codebase. The previous version
  described a scaffold that had been superseded in every particular.
