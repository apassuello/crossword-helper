# Codebase Audit Ledger

**Started 2026-12-08** · flow: slice by slice, one capped review pass per slice

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for the flow and `[BUG]` rows for verified findings.
`[?]` rows are unverified and must not be acted on until they are reproduced.
Every row names the command or file that reproduces it. No count in this file is
written by hand: rerun the named command instead.

---

## 1. Flow

**[SPEC]**
- Step 0, once: mechanical sweep (full-tree pre-commit, `scripts/docs-check.sh`,
  `scripts/check-guards.sh --full-tree`, openapi vs Flask `url_map`, `pip-audit`,
  `npm audit`, coverage).
- Slices, in order: S1 CLI adapter seam + routes · S2 fill engines · S3 domain +
  grid JSON contract · S4 rest of backend · S5 `src/` React · S6 tests and fixtures ·
  S7 docs · S8 CI, hooks, dependencies.
- Per slice: one reviewer pass capped at 10 findings, scoped to the slice's paths,
  with the CLAUDE.md anti-patterns that apply as a checklist → verify each finding
  by a failing test or a command, else reject or mark `[?]` → dedup against this
  ledger and open issues → triage (fix / issue / reject) → one PR for the slice
  through the usual gates → next slice.
- A finding found in one slice but owned by a later slice is parked here with
  that slice's id; it is not fixed out of order.
- Rejected findings stay here with the reason, so a later pass does not raise them
  again.

---

## 2. Findings

Status: `open` (verified, untriaged) · `fix` (fix in this slice's PR) ·
`issue #N` · `rejected` · `done` (commit).

### Step 0: mechanical sweep

**[NOTE]** Clean on 2026-12-08 at `c7c21c0`: `pre-commit run --all-files`
(black, isort, ruff, flake8, guards, user-guide site), `scripts/docs-check.sh`,
and openapi ↔ `url_map` parity (only the SPA routes `/` and `/assets/<path>` are
outside the spec, as intended).

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S0-1 | S8 | med | CI `lint` job does not enforce: `black --check … \|\| true`, `isort … \|\| true`, ruff never runs in CI, mypy installed and never run. Pre-commit is the only lint gate, and it is skippable. | `.github/workflows/test.yml`, job `lint` | open |
| S0-2 | S8 | med | Runtime Python deps carry advisories: `flask-cors 4.0.0`, `requests 2.31.0`. Fix versions must still install on the 3.9 floor. | `pip-audit -r requirements.txt` | open |
| S0-3 | S8 | low | npm advisories are dev-only (`npm audit --omit=dev` is clean), but include `vite`, whose dev server `npm run dev` runs. Fix is a major bump. | `npm audit` | open |
| S0-4 | S5/S8 | low | No frontend linter: no ESLint config or script, nothing in CI. | `ls eslint.config.* .eslintrc*`; `package.json` `scripts` | open |
| S0-5 | S6 | low | `test_cors_headers_present` asserts nothing about CORS; its header read is a bare expression (B018). Vacuous test. | `backend/tests/test_api.py`, `ruff check --select B018 backend/tests/test_api.py` | open |
| S0-6 | S6 | low | `test_temp_file_removed_after_non_json` uses `pytest.raises(Exception)` (B017), so any error passes. | `backend/tests/unit/test_cli_adapter.py`, `ruff check --select B017 backend/tests` | open |
| S0-7 | S2 | low | The crosswordese set literal lists `"ELI"` twice (B033). Harmless, but shows the list is not reviewed as data. | `ruff check --select B033 cli/src/fill/crosswordese.py` | open |
| S0-8 | S2 | low | `IterativeRepair._region_fill_attempt` takes `restart_num` and never reads it; callers pass it as if it varied the attempt. | `vulture cli/src --min-confidence 80` | open |
| S0-9 | S6 | `[?]` | Root `conftest.py` `_disable_subprocess_coverage` says that disabling child coverage loses only "subprocess double-counting of paths those tests already cover". In-process coverage leaves `cli/src/cli.py` command bodies and `cli/src/core/scoring.py` largely unmeasured, which suggests more is lost. Verify by measuring once with child coverage on before acting. | `pytest --cov=cli/src --cov-report=json`, compare against a run with the fixture disabled | open |

**Rejected in Step 0**

| finding | reason |
|---------|--------|
| B023 loop-variable closure in `cli.py` wordlist loading | `loading_progress_callback` is called synchronously inside the same iteration; the late-binding bug cannot occur. |
| B018 in `cli/tests/unit/test_fillability.py` (`{a}`) | Intentional: the expression is what `pytest.raises(TypeError)` tests. |
| vulture: `PauseController.__exit__` unused args | Context-manager protocol signature. |
| ruff `UP`/`SIM`/`PERF` volume (`ruff check --select UP,SIM,PERF --statistics`) | Style, not defects; `UP006`/`UP035` rewrites are a policy choice against the 3.9 floor, not an audit finding. |
