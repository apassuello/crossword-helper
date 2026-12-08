# Novice-readiness acceptance run — 2026-10-26

Spec: `docs/superpowers/specs/2026-10-23-novice-readiness-design.md` §6 (0.2.20). Plan: Phase 8 of
`docs/superpowers/plans/2026-10-23-novice-readiness.md`. Case-block format and method from
`docs/dev/qa/2026-10-22-fresh-install-run.md`.

## Header

- Sha under test: `494ddb8` (origin/main after PR #92) for F-TOUR's re-run and every row after it; the 8.3 install rows and F-TOUR's first run ran on `e4e881e` (origin/main after PR #90). Each clone checks out exactly its sha; see "Sha moved" below.
- Sha moved (2026-10-26): F-TOUR failed at `e4e881e` (#91); the fix merged as `494ddb8` (PR #92), which also
  carries this branch's Task 8.1 README, so README and code under test are one sha from here. The 8.3 rows
  above ran on `e4e881e`; F-TOUR's re-run and every row after it run on a fresh clone of `494ddb8`
  (`clone2-494ddb8.txt`, `setup.sh` rc 0 in `SETUP-494ddb8.log`).
- F-WORKFLOW theme list (owner 2026-10-26): a list whose Apply All placements do not abut each other, so the
  workflow past autofill is exercised; the first list (PUZZLE/CROSSWORD/ANAGRAM) hits #19 defect 3, shown in
  F-TOUR's re-run. The list was chosen by an API dry run of suggest + apply against the black pattern, not by
  a browser run, so the 127.0.0.1:5000 storage was untouched.
- Export downloads (owner 2026-10-26): allowed for F-WORKFLOW and F-EXPORT; each file is copied into the
  evidence dir and compared with the grid.
- Platform: macOS only, on this Mac, sandboxed (owner 2026-10-25; spec 0.2.20). E1 = Homebrew `python3` and
  `node`/`npm`/`npx`, reached through `$SB/bin` (symlinks to those four binaries only) under `env -i` by
  `$SB/e1.sh`. Under E1, `pip3` resolves to `/usr/bin/pip3`, since `$SB/bin` links no `pip3`; ENV-1 probe in
  the evidence dir (`env1-probe.txt`).
- README under test: for F-TOUR's first run, this branch's `README.md` (Task 8.1, docs-only on top of
  `e4e881e`) over code at `e4e881e`; for F-TOUR's re-run, F-WORKFLOW and every row after, README and code
  are both `494ddb8` (`README.md` is identical between `494ddb8` and this branch; see "Sha moved").
- Viewport method (ENV-3): functional cases run top-level on `http://127.0.0.1:5000`; layout cases are measured
  inside a same-origin iframe sized exactly 1440×900 and 1024×768, reading the iframe's own
  `innerWidth`/`innerHeight`, as L3 and L4 of the 2026-10-22 run did.
- Evidence: `.handoff/artifacts/2026-10-26-novice-readiness/` in the main checkout (gitignored).
- 5xx oracle (owner 2026-10-26, over the plan's "read with the browser tool's ... network logs"): the E1 server's
  request log is the source for 5xx counts; the browser tool's count is pasted beside it. Reason: on F-TOUR the
  browser tool logged a 503 for an SSE request the server log records as 200 (1 of 2 searches); see F-TOUR.
- Before the run (Task 8.2 Step 2b): the browser storage of `http://127.0.0.1:5000` and `http://localhost:3000`
  was backed up to the evidence dir and cleared; `4678406` was cloned, set up under E1, served, and one grid
  saved; its folder was then deleted and the browser storage kept (`old-setup.log`, `clean-prev-old-storage.json`,
  `clean-slate.txt`). Fixture F7 rebuilt (`FIX-F7.txt`).

```
$ git rev-parse --short origin/main
e4e881e
$ git ls-remote --heads origin main
e4e881e57e273bbcfaaf7193dfedc7c6fc550af8	refs/heads/main
$ git -C <clone> rev-parse --short HEAD
e4e881e
$ sw_vers -productVersion
26.5.2
$ /bin/bash --version | head -1
GNU bash, version 3.2.57(1)-release (arm64-apple-darwin25)
$ e1.sh "python3 --version; node --version; npm --version"
Python 3.14.3
v26.7.0
11.19.0
$ readlink $SB/bin/python3 $SB/bin/node
/opt/homebrew/bin/python3
/opt/homebrew/bin/node
```

## Coverage

One row per §6 Area, copied from the spec by command; Verdict filled by Tasks 8.3–8.7.

| Area | Verdict | Cases run |
|---|---|---|
| Install | PASS | SETUP-1, SETUP-2, SETUP-3, SERVE-1 |
| New: ZIP | PASS (README `analyze` example: UNSPECIFIED) | ZIP, ZIP-analyze |
| Grid | PASS on `494ddb8` | G1, G3, G8, G9 |
| New: SAVE-NAMED | PASS on `494ddb8` | SAVE-NAMED |
| Grid guards | PASS on `494ddb8` | SR-PLACE, CL-CLEAR |
| New: CL-CLEAN-GUARD | PASS on `494ddb8` | CL-CLEAN-GUARD |
| New: PORT | PASS | PORT |
| New: SETUP-MISSING | PASS | SETUP-MISSING |
| New: CLEAN-PREV | PASS | CLEAN-PREV |
| New: MACOS | PASS | MACOS |
| New: F-WORKFLOW | PASS on `494ddb8` | F-WORKFLOW |
| New: F-TOUR | PASS on `494ddb8` (FAIL on `e4e881e`, #91) | F-TOUR, F-TOUR re-run |
| New: F-IMPORT | PASS on `494ddb8` | I1, I2, I3, I4, I5, I6 |
| New: F-EDIT | PASS on `494ddb8` | E1, E2, E3, E4, E5, E6, E7, E8, E9, E10, E11 |
| New: F-THEME-LOAD | PASS on `494ddb8` | T1, T2, T3 |
| New: F-LISTS | PASS on `494ddb8` (default-selection wording: ruling asked, not given; the PASS reading stands by default) | L1, L2, L3, L4, L5, L6, L7 |
| New: F-SEARCH | PASS on `494ddb8` | S1, S2, S3, S4 |
| New: F-EXPORT | PASS on `494ddb8` (HTML and Text on manual export; automated clicks saved no file, instrument fault) | X1, X2, X3, X4, X5, X6, X7 |
| New: F-RESTORE | PASS on `494ddb8` | R1, R2 |
| New: F-FEEDBACK | FAIL (nit) on `494ddb8` (a Save that forks `<name> (copy)` shows no feedback; error wording plain, with rough edges; see Close) | every browser row's `F-FEEDBACK notes:` line |
| Hidden | PASS on `494ddb8` (#53 and #54 closed 2026-10-26 with this evidence) | CL1, A-SBS, EXPORT-HIDE |
| New: TH2b | PASS on `494ddb8` | TH2b |
| New: TH3 | FAIL (nit) on `494ddb8` (Known #80: the summary count includes the earlier single apply; accepted by default, owner did not rule) | TH3 |
| New: TH4 | PASS on `494ddb8` (each word lists 3 suggestions; 2 placed, OBSERVATION skipped with the server reason) | TH4 |
| New: TH5 | PASS on `494ddb8` (Observation: the Save name prompt lies under the Theme panel; filed as #93, serious) | TH5 |
| New: UNDO | PASS on `494ddb8` | U1, U2, U3, U4, U5, U6, U7, U7b, U8, U9, U10 |
| Autofill | PASS on `494ddb8` (A2 and A4: 11x11 filled 44/44 in about 1 s at panel defaults, typed letters unchanged; A3: Cancel on the 15x15 ends in `Cancelled by user` with `Keep partial fill` / `Reset`, Start back after `Reset`) | A2, A3, A4 |
| Lists, CLI | PASS on `494ddb8` (L11 folds and skips as ruled; SR4 hint and disabled button; SR2 first result inside the inspector at both sizes; `normalize` gives `HELLOWORLD`, needs the venv under E1) | L11, SR4, SR2, CLI-normalize |
| New: AF-LOCK | PASS on `494ddb8` (cancel exercised under Beam: a Repair run ends in under 1 s) | AF-LOCK |
| New: AF-BLOCK | PASS on `494ddb8` (`QX` blocked in pre-flight on the 11x11 example, the request itself accepted 202) | AF-BLOCK |
| New: AF-BLOCK-LEN | PASS on `494ddb8` (Classic Crosswordese: `no words of length 6, 7, 11.`, no red cell, typed-word and empty grid) | AF-BLOCK-LEN |
| New: AF-DEFAULTS | PASS on `494ddb8` (11x11 and 15x15 at panel defaults: both `Successfully filled`, 44/44 and 78/78 in 18.6 s, typed letters unchanged) | AF-DEFAULTS |
| New: AF-SUB2 | PASS on `494ddb8` (second stream via curl for 15 s on a 30.7 s Repair run on a blank 15×15) | AF-SUB2 |
| New: AF-REFILL | PASS on `494ddb8` (partial fill via a cancelled Beam run; Start returns after Reset) | AF-REFILL |
| New: AF-LOCKED-CROSS | PASS on `494ddb8` (`SEE` score 6 < floor 30 and off-list `TTE` typed; all six crossing slots filled, `stuck_cells` empty) | AF-LOCKED-CROSS |
| New: AF-GATE | PASS on `494ddb8` (Beam run 238.7 s on a blank 15×15; every writer disabled or inert, banner shown throughout) | AF-GATE |
| New: AF-OFFLIST | PASS on `494ddb8` (`TTE` off-list: run filled 44/44, three cells red, toast named `TTE`) | AF-OFFLIST |
| New: AF-NOLISTS | PASS on `494ddb8` (all lists unticked: Start disabled, hint `Select at least one word list`) | AF-NOLISTS |
| New: AF-VERIFY-STALE | PASS on `494ddb8` (Verify and Clean responses held back by a page-side delay, an instrument) | AF-VERIFY-STALE |
| New: AF-SAVE-RUN | PASS on `494ddb8` (reload at 36.9 s of a Beam run; saved and restored grid equal the Start grid) | AF-SAVE-RUN |
| New: SAVE-SIZE | PASS on `494ddb8` | SAVE-SIZE (Open saved and reload) |
| New: SAVE-TABS | PASS on `494ddb8` | SAVE-TABS |
| New: PROV-SAME | PASS on `494ddb8` | PROV-SAME |
| New: FULL-GRID | PASS on `494ddb8` (imported filled 15×15: `0 empty slots`, Start disabled, hint `Clear some cells to run autofill again`) | FULL-GRID |

## Cases
### MACOS — setup.sh under macOS bash 3.2, wheels on Python 3.14, :5000 before any server
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: 1. `lsof` of :5000. 2. `head -1 setup.sh`, `/bin/bash --version`, `bash` as E1 resolves it. 3. SETUP-1 with its output kept, `grep -c 'Building wheel'` on it. 4. Because `setup.sh:83` runs `pip install ... --quiet`, which hides pip's build lines, the grep is vacuous: also `pip install --dry-run --ignore-installed --only-binary=:all: -r requirements.txt`, with the control `--only-binary=:all: pyyaml==5.3.1` (no 3.14 wheel), and a verbose reinstall's build-line count.
- Expected: `head -1 setup.sh` and `/bin/bash --version` pasted and setup completes under that bash; `grep -c 'Building wheel'` reads 0 (wheels only); `lsof` of :5000 pasted, and where :5000 is free the log says the in-use path is covered by PORT
- Observed:

```
$ lsof -nP -iTCP:5000 -sTCP:LISTEN
lsof rc=1
$ head -1 setup.sh
#!/usr/bin/env bash
$ /bin/bash --version
GNU bash, version 3.2.57(1)-release (arm64-apple-darwin25)
$ e1.sh "command -v bash; bash --version | head -1"
/bin/bash
GNU bash, version 3.2.57(1)-release (arm64-apple-darwin25)
$ grep -c 'Building wheel' SETUP-1.log
0
$ pip install --dry-run --only-binary=:all: -r requirements.txt (tail)
Would install Flask-3.0.0 Flask-Cors-4.0.0 Jinja2-3.1.6 MarkupSafe-3.0.4 PyYAML-6.0.3 Pygments-2.21.0 Werkzeug-3.1.9 black-26.10.1 blinker-1.9.0 certifi-2026.10.23 cfgv-3.5.0 charset-normalizer-3.5.2 click-8.1.7 coverage-7.17.0 distlib-0.4.4 execnet-2.1.2 filelock-4.2.4 flake8-7.4.1 identify-2.6.20 idna-3.20 iniconfig-2.3.1 isort-9.0.2 itsdangerous-2.2.0 markdown-it-py-4.2.0 mccabe-0.7.0 mdurl-0.1
$ control: --only-binary=:all: pyyaml==5.3.1
ERROR: Could not find a version that satisfies the requirement pyyaml==5.3.1 (from versions: 6.0.3)
ERROR: No matching distribution found for pyyaml==5.3.1
$ verbose reinstall, lines matching 'Building wheel|Running setup.py'
0
```

- Evidence: `MACOS-pre.txt`, `SETUP-1.log`, `MACOS-wheels-only.log`, `MACOS-wheels-only-control.log`, `MACOS-verbose-buildcount.txt`
- Verdict: PASS · Severity: — · Known: instrument: the spec's `grep -c 'Building wheel'` cannot fail under `setup.sh`'s `--quiet`; the wheels-only dry run, which its control shows can fail, carries the criterion. `:5000` is free on this Mac (`lsof` rc=1), so the in-use path is covered by PORT. The verbose reinstall replaced the venv's packages with the same versions.

### SETUP-1 — setup.sh on a fresh clone under E1
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `$SB/e1.sh "cd <clone> && chmod +x setup.sh && time ./setup.sh"`, exit code read on its own line.
- Expected: Setup completes
- Observed:

```
  Terminal 2: npm run dev
  Then open http://localhost:3000

real	0m7.123s
user	0m6.585s
sys	0m2.778s
SETUP-1 rc=0 (read on its own line, see the session's command output)
```

- Evidence: `SETUP-1.log`
- Verdict: PASS · Severity: — · Known: 7.1 s real: the pip and npm caches in `$SB/home` came from the previous install (Task 8.2 Step 2b), as a friend's home keeps them

### SETUP-2 — installed environment
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `venv/bin/python --version`, `venv/bin/pip list`, `npm ls --depth=0`, `ls -l frontend/dist/index.html`.
- Expected: venv, Python packages, node modules and the built frontend exist
- Observed:

```
$ venv/bin/python --version
Python 3.14.3
$ python3 --version (E1)
Python 3.14.3
crossword-helper@1.0.0 /private/tmp/claude-501/-Users-apa-projects-crossword-helper/***/scratchpad/p8sb.Y6J6/e1/crossword-helper
$ ls -l frontend/dist/index.html
-rw-r--r--@ 1 apa  wheel  1107 Oct 26 08:42 frontend/dist/index.html
```

- Evidence: `SETUP-2.txt`
- Verdict: PASS · Severity: — · Known: —

### SETUP-3 — the tree stays clean
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `git status --short` and `git diff --stat` in the clone after setup.
- Expected: both empty
- Observed:

```
$ git status --short
$ git diff --stat
end
```

- Evidence: `SETUP-3.txt`
- Verdict: PASS · Severity: — · Known: —

### SERVE-1 — the app serves with debug off
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `source venv/bin/activate`, `python3 run.py` in the background, `curl` of `/` and `/api/health`, the server banner.
- Expected: 200 with `<div id="root">`; health ok; no "Debugger is active", no PIN
- Observed:

```
$ curl -s -o /dev/null -w %{http_code} http://127.0.0.1:5000/
200
$ curl -s http://127.0.0.1:5000/ | grep -c "<div id=\"root\">"
1
$ curl -s http://127.0.0.1:5000/api/health
{"architecture":"cli-backend","components":{"api_server":"ok","cli_adapter":"ok"},"status":"healthy","version":"2.0.0"}

$ server banner
 * Serving Flask app 'backend.app'
 * Debug mode: off
[31m[1mWARNING: This is a development server. Do not use it in a production deployment. Use a production WSGI server instead.[0m
 * Running on http://localhost:5000
[33mPress CTRL+C to quit[0m
127.0.0.1 - - [26/Oct/2026 08:43:17] "GET /api/health HTTP/1.1" 200 -
127.0.0.1 - - [26/Oct/2026 08:43:17] "GET / HTTP/1.1" 200 -
127.0.0.1 - - [26/Oct/2026 08:43:17] "GET / HTTP/1.1" 200 -
127.0.0.1 - - [26/Oct/2026 08:43:17] "GET /api/health HTTP/1.1" 200 -
$ grep -cE "Debugger is active|Debugger PIN" banner
0
```

- Evidence: `SERVE-1.txt`
- Verdict: PASS · Severity: — · Known: —

### CLEAN-PREV — fresh install over a cleaned previous install
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: Task 8.2 Step 2b (storage of 127.0.0.1:5000 and localhost:3000 backed up and cleared; `4678406` set up, served, one grid `OLDSAVE` saved; its folder deleted, browser storage kept), then the fresh clone, SETUP-1, SERVE-1, and the app opened at `http://127.0.0.1:5000` with console tracking started before the load.
- Expected: Setup builds a new `venv/` whose `venv/bin/python --version` equals E1's `python3 --version`; `which -a python3 node npm npx pip3` under E1 pasted; the app loads with no blank page and its console-error count pasted; each of the old version's saved entries opens or is reported in a plain message, never a crash
- Observed:

```
== which -a python3 node npm npx pip3
$SB/bin/python3
/usr/bin/python3
$SB/bin/node
$SB/bin/npm
$SB/bin/npx
/usr/bin/pip3
which rc=0
$ venv/bin/python --version
Python 3.14.3
$ python3 --version (E1)
Python 3.14.3
home = /opt/homebrew/opt/python@3.14/bin
version = 3.14.3
executable = /opt/homebrew/Cellar/python@3.14/3.14.3_1/Frameworks/Python.framework/Versions/3.14/bin/python3.14
old storage keys (4678406): ["crossword_saved_grid","xw_theme","crossword_symmetry_enabled"]
new storage keys after load (e4e881e): ["crossword_saved_grids","xw_theme","crossword_symmetry_enabled"]
banner: Restored "Saved grid" (saved 2026-10-26 08:37); Open saved row: Saved grid 15×15 · 2026-10-26 08:37 Open Delete; grid shows OLDSAVE
console errors from load: 0 (read_console_messages, onlyErrors, tracking started before navigation)
```

- Evidence: `old-setup.log`, `clean-prev-old-storage.json`, `clean-slate.txt`, `env1-probe.txt`, `SETUP-2.txt`, `CLEAN-PREV-venv.txt`, `clean-prev-new-storage.json`, `CLEAN-PREV-restored.jpg`, `old-serve.log`
- Verdict: PASS · Severity: — · Known: the old version saved under `crossword_saved_grid` (singular); the new one migrated it into `crossword_saved_grids` and removed the old key. `pip3` under E1 is `/usr/bin/pip3` (only four tools are linked); setup never calls it. The old version served with the Werkzeug debugger on (`old-serve.log`: `Debugger is active!`).

### ZIP — a Download-ZIP extract, following the README
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `git archive --format=zip` of `e4e881e`, `unzip` into an empty directory, `chmod -x setup.sh`, then the README's `chmod +x setup.sh && ./setup.sh`, its `pattern` and `fill` examples verbatim, `python3 run.py`, and in the browser Search `C?T`.
- Expected: Setup completes; the examples run; Search for `C?T` returns CAT, COT and CUT; `chmod +x` alone is enough
- Observed:

```
$ ls -l setup.sh (as extracted)
-rwxr-xr-x  1 apa  wheel  3972 Oct 26 08:23 $SB/zip/extract/crossword-helper-e4e881e/setup.sh
$ chmod -x setup.sh (GitHub ZIP does not reliably keep the mode)
ZIP setup rc=0
pattern rc=0
fill rc=0
-rw-r--r--  1 apa  wheel  2734 Oct 26 08:44 $SB/zip/extract/crossword-helper-e4e881e/filled.json
pattern: CAT/COT/CUT hits in the JSON output: CAT=1 COT=1 CUT=1
browser Search C?T: 7 results, CAT, COT and CUT present (DOM read of `.result-item`)
```

- Evidence: `ZIP.txt`, `ZIP-setup.log`, `ZIP-pattern.txt`, `ZIP-fill.txt`
- Verdict: PASS · Severity: — · Known: `ZIP.txt` also holds a traceback from my own result parser (the last output line is not JSON); the raw output was read instead

### ZIP-analyze — the README `analyze` example
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: Look for an `analyze` example in README "CLI Usage".
- Expected: the spec's ZIP row names a README `analyze` example
- Observed:

```
README "CLI Usage" examples: pattern, fill, validate, new, export. `git log -S'cli.src.cli analyze' -- README.md`: no commit.
```

- Evidence: README.md
- Verdict: UNSPECIFIED · Severity: — · Known: the spec row names an example the README never had; reported to Arthur

### PORT — PORT, a port in use, and the Vite proxy
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: (a) hold :5000, `PORT=5057 python3 run.py`; (c) `PORT=5057 npm run dev`, `curl :3000/api/health`; (b) hold 5057, `PORT=5057 python3 run.py`, plainly and with `FLASK_DEBUG=1`.
- Expected: the app serves on the other port; the in-use case prints `Port <n> is in use. Start with PORT=<other> python3 run.py`, no traceback
- Observed:

```
=== PORT (a): :5000 held, PORT=5057
$ lsof :5000
Python  6760  apa    3u  IPv4 0x3c9087f22106dc76      0t0  TCP 127.0.0.1:5000 (LISTEN)
{"architecture":"cli-backend","components":{"api_server":"ok","cli_adapter":"ok"},"status":"healthy","version":"2.0.0"}
 * Running on http://localhost:5057
=== PORT (c): Vite proxy with the same PORT
{"architecture":"cli-backend","components":{"api_server":"ok","cli_adapter":"ok"},"status":"healthy","version":"2.0.0"}
 200
=== PORT (b): PORT=5057 while 5057 is in use
Port 5057 is in use. Start with PORT=<other> python3 run.py
exit=1
=== PORT (b, debug): FLASK_DEBUG=1 PORT=5057 while 5057 is in use (Task 1.4 Step 6)
Port 5057 is in use. Start with PORT=<other> python3 run.py
exit=1
=== SETUP-MISSING (FLASK_DEBUG=1): debug on only when asked
 * Running on http://localhost:5000
=== end; listeners on 5000/5057/3000:
```

- Evidence: `PORT.txt`
- Verdict: PASS · Severity: — · Known: —

### SETUP-MISSING — setup.sh with each tool absent; debug only with FLASK_DEBUG=1
- Phase: 8.3 · Env: E1 · Viewport: —
- Steps: `setup.sh` under `env -i` with a PATH lacking python3 (symlinks of `/usr/bin` without `python3*`), node, then npm; `FLASK_DEBUG=1 python3 run.py`.
- Expected: each prints `Missing: <tool> <minimum version> — install from <url>` and exits 1; debug is off unless `FLASK_DEBUG=1`
- Observed:

```
=== SETUP-MISSING: python3 absent
=== Crossword Helper Setup ===
Missing: python3 3.9 or later — install from https://python.org/downloads
exit=1
=== SETUP-MISSING: node absent
=== Crossword Helper Setup ===
Missing: node 18 or later — install from https://nodejs.org
exit=1
=== SETUP-MISSING: npm absent
=== Crossword Helper Setup ===
Missing: npm (installed with Node.js 18 or later) — install from https://nodejs.org
exit=1
=== clone after the three runs
status rc=0
 * Debug mode: off
=== SETUP-MISSING (FLASK_DEBUG=1): debug on only when asked
 * Debug mode: on
 * Debugger is active!
 * Debug mode: off
```

- Evidence: `SETUP-MISSING.txt`, `PORT.txt`, `SERVE-1.txt`
- Verdict: PASS · Severity: — · Known: npm's line carries "(installed with Node.js 18 or later)" in place of a bare minimum version, as `setup.sh` ships it


### F-TOUR — README "Using the app", followed literally (stopped at the Autofill step)
- Phase: 8.5a · Env: E1 (clone `e4e881e`, `python3 run.py` from `$SB/e1.sh`) · Browser: Chrome at `http://127.0.0.1:5000`, inner 1920×907
- Deviation from "literally": the README says "Open http://localhost:5000"; the run uses `http://127.0.0.1:5000` because plan 8.5a Step 1 binds that origin (a separate localStorage origin from `localhost:5000`).
- Pre-run: 127.0.0.1:5000 storage cleared with no backup (`8.5a-clean-storage.txt`); first load wrote `xw_theme`, `crossword_symmetry_enabled`, cleared again, reloaded.
- Steps and observed:
  - Grid, type letters: clicked the top-left square, typed `CAT` → C, A, T in row 1; Filled 1.3%.
  - `Black square` button on row 3 col 5, Space on row 6 col 1, `.` on row 8 col 9, `Symmetry` on → each placed with its mirror: `Total225 | Black6·2.7% | Filled1.4% | Words39`.
  - `Symmetry` off (class `on` removed), Space on row 2 col 2 → no mirror: `Total225 | Black7·3.1% | Filled1.4% | Words39`.
  - New grid `11×11` over letters → "Replace the current grid? Unsaved changes are lost." `Replace` / `Cancel`; Replace → `Total121 | Black0·0.0% | Filled0.0% | Words22`, `Undo` disabled.
  - `21×21` → `Total441 | Black0·0.0% | Filled0.0% | Words42`; `15×15` → `Total225 | Black0·0.0% | Filled0.0% | Words30` (empty grids, no confirm).
  - `Open saved` → one entry `15×15 2026-10-26 09:04` with `Open` and `Delete`.
  - Lists: panel shows the shipped lists; README's `Upload` is the submit button inside the `📤 Upload Wordlist` form (buttons: `Cancel Upload · [file] · Upload · Cancel`).
  - Search: `C?T`, Comprehensive Dictionary ticked by default, `Search` → `Results (7)`: CAT, CIT, COT, CRT, CST, CDT, …
  - Theme: `Choose File` with `fixture-theme-workflow.txt` (PUZZLE, CROSSWORD, ANAGRAM) → "Loaded Words (3)"; `Apply All Best Placements` → toast "Applied 3 theme words successfully!", three words on the grid with lock marks: `Total225 | Black6·2.7% | Filled10.0% | Words42`.
  - **Autofill, as written ("The tool rail on the left switches between tools"):** with the Theme panel open, clicking `Autofill` in the rail (coordinate click, ref click and DOM `.click()`) changes nothing visible: the rail's `on` class stays on `Theme`, the Theme Words panel stays over the inspector. Only after the panel's `×` does the Autofill panel show (rail `on`: `Autofill,Symmetry`). Source: `src/App.jsx` `selectTool` — Theme is an overlay, any other rail id sets `currentTool` underneath it, and `ToolRail` is passed `tool={showThemePanel ? 'theme' : currentTool}`. The README names no `×` step.
- Console errors so far: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- Network so far: 33 `/api/` requests in the browser tool's log, one with a 5xx: `GET /api/progress/4c27cd42-…` statusCode 503 (the `C?T` search's progress stream). The server log has the same request as 200 (`serve-8.5a.log` line 40); Resource Timing reports it as `initiatorType "other"`, `responseStatus 0`; a curl replay of the search returns `200 OK`, `text/event-stream`. `stream_progress` (`backend/api/progress_routes.py`) has no 503 path (its only error return is 404 "Task not found"). Control: a second in-browser `C?T` search → browser tool `GET /api/progress/1dd9b02f-…` statusCode 200, server log line 76 200. So 1 of 2 browser-tool 503s against 2 of 2 server 200s for the same requests. (The control cleared the browser tool's network log; the 33-entry list above was read before that.)
- **Contamination, from 09:08 on:** the server log holds requests this run did not make while the driver was in the shell: `POST /api/fill/with-progress` 202 at 09:08:25 (plus `/api/progress/c46682d2-…`, validate, number), Lists-panel content views of `foreign_classics`, `foreign_words` and `demo_words` at 09:08:37–49, two grid writes at 09:09:21–22. The grid then showed `Total225 | Black10·4.4% | Filled10.2% | Words48` (four black squares not placed by this run). The browser viewport also changed size three times during the run (1440×813 → 1440×757 → 1568×741 screenshot frames). Another person was using the same tab (Arthur, confirmed 2026-10-26); no observation after 09:08 is attributed to this run's actions.
- Evidence: `8.5a-clean-storage.txt`, `serve-8.5a.log`, `fixture-theme-workflow.txt`, `F-TOUR-autofill-click-under-theme.png`, `F-TOUR-after-theme-close.jpg`
- Instrument note: the browser tool's key name `period` does not type `.`; the key text `.` does.
- Verdict: FAIL (owner 2026-10-26: FAIL, filed and fixed in Phase 6, row re-run cold) · Severity: minor (the `×` is visible, nothing is lost) · Known: none filed (`gh issue list --state all` for "theme panel", "overlay", "rail", "Theme Words"); nearest is #50 item 3, the Theme panel covering the top bar, fixed in `b303186`, a different defect

### F-TOUR — README "Using the app", followed literally (re-run cold on `494ddb8`, after #91)
- Phase: 8.5a · Env: E1, fresh clone of `494ddb8` (`clone2-494ddb8.txt`, `SETUP-494ddb8.log`), served by `$SB/e1.sh` · Browser: Chrome at `http://127.0.0.1:5000`, a tab group of this run's own (no other tab drove the origin), served bundle hash `zj6fU8fZ` (the same hash as the #91 branch build driven before the merge)
- Deviation from "literally": `127.0.0.1:5000` in place of the README's `localhost:5000`, as in the first run (plan ENV-3).
- Pre-run: storage cleared from `/api/health` before the app loaded (`F-TOUR2-clean-storage.txt`: 3 keys → 0, no IndexedDB).
- Steps and observed:
  - Grid, type letters: top-left square, `CAT` → `letters: "CAT" | Total225 | Black0·0.0% | Filled1.3% | Words30`.
  - `Black square`, Space, `.` with `Symmetry` on → `Total225 | Black6·2.7% | Filled1.4% | Words39` (each with its mirror); `Symmetry` off (`xw-tool-btn xw-tool-btn-small `), Space → `Total225 | Black7·3.1% | Filled1.4% | Words39`; back on (`... on`).
  - `11×11` → "Replace the current grid? Unsaved changes are lost." → Replace → `Total121 | Black0·0.0% | Filled0.0% | Words22 | undoDisabled=true`; `21×21` → `Total441 | ... | Words42 | confirm=false`; `15×15` → `Total225 | ... | Words30 | confirm=false`.
  - `Open saved` with no save stored → the list renders empty and nothing else changes (observation below).
  - Lists: rail `on` `["Lists","Symmetry"]`, "Word List Management"; `📤 Upload Wordlist` form buttons `Cancel Upload · [file] · Upload · Cancel`.
  - Search `C?T`, Comprehensive Dictionary ticked by default → `Results (7)`.
  - Theme `Choose File` (`fixture-theme-workflow.txt`) → `Loaded Words (3)`; `Apply All Best Placements` → "Applied 3 theme words successfully!", `Total225 | Black6·2.7% | Filled10.0% | Words42`, letters `ANAGRAMCROSSWORDPUZZLE`, panel open, rail `["Theme","Symmetry"]`.
  - **Autofill (the #91 step):** rail `Autofill` with the Theme panel open → `{"panel":false,"railOn":["Autofill","Symmetry"],"startAutofill":true,"header":"Autofill · 40 empty slots, 2 theme words"}` (`F-TOUR2-autofill-rail-closes-theme.jpg`).
  - `Start Autofill` (Repair, 5 min, Comprehensive Dictionary): busy state 7 ms after the click ("Starting autofill… / 0% / Cancel"); result within 3 s: "No word fits the highlighted letters." with `Reset`, column 8 highlighted. Server: `POST /api/fill/with-progress` 202, progress 200.
  - Import: `Upload File`, `Paste JSON`, "Choose JSON file". Export: "JSON (for reimport) / HTML (printable) / Text (simple) / Preview / Export"; `Preview` (JSON) → `{ "size": 15, "grid": [ ...`.
  - `Undo` → `Total225 | Black0·0.0% | Filled0.0% | Words30`, no letters (the whole Apply All); `Redo` → `Black6·2.7% | Filled10.0% | Words42`, `ANAGRAMCROSSWORDPUZZLE`. Cmd+Z and Cmd+Shift+Z, focus on BODY: the same two states.
  - `Verify words` → "4 of 18 words flagged — 1 invalid: PUZZLE; 3 unfillable: RP______, _______SZ______, ANAGRAMSZ______" (PUZZLE is not in `comprehensive.txt`; ANAGRAM and CROSSWORD are).
  - `Clean grid` → "Nothing removed: theme-locked letters are kept."
  - `Save grid` → "Name this grid", suggested `15×15 2026-10-26 10:00` → `Save` → status "saved locally · just now"; `Open saved` → `15×15 2026-10-26 10:00 / 15×15 · 2026-10-26 10:04 / Open / Delete`.
  - `Open` → "Replace the current grid? Unsaved changes are lost." → Replace → `undoDisabled:true, redoDisabled:true`, grid restored (`Black6·2.7% | Filled10.0% | Words42`).
- Theme placement: Apply All placed ANAGRAM down column 8 with no black square after its M, so the down entry runs through CROSSWORD's S and PUZZLE's Z (grid read from the page; `#` black, `.` empty):

```
 1 .......A.......
 2 .......N.......
 3 .......A.......
 4 .......G.......
 5 .......R.......
 6 .......A.......
 7 ....#..M...#...
 8 ..#CROSSWORD#..
 9 ...#PUZZLE#....
10 ...............
```

  ANAGRAM is the first 7 letters of a 15-letter entry, which is why the Autofill header counts 2 theme words (`getThemeEntries` counts only fully theme-locked slots) and why autofill and Verify report column 8. The first run produced the same placement from the same fixture. This is #19 defect 3, ruled out of scope (spec §4 item 4, §1 keeps #19's backend half stretch).
- Observation (no spec text; not judged): `Open saved` with nothing saved renders an empty list and no message, so the click shows no response. Saves exist only after `Save grid` or the 30 s autosave (`AUTOSAVE_MS`), which the first run's slower pace reached and this one did not.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 55 requests (`serve-F-TOUR2.log`); browser tool 1, `GET /api/progress/7eb849ef-…` 503 on the `C?T` search, which the server log records as 200.
- Evidence: `F-TOUR2-clean-storage.txt`, `clone2-494ddb8.txt`, `SETUP-494ddb8.log`, `serve-F-TOUR2.log`, `F-TOUR2-autofill-rail-closes-theme.jpg`
- Verdict: PASS · Severity: — · Known: #19 defect 3 (theme word abutting fill), out of scope

### F-WORKFLOW — the whole basic workflow from the README and visible controls (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab group
- Pre-run: storage cleared from `/api/health` (3 keys → 0), app reloaded; console and network logs cleared. Fixture `fixture-theme-workflow2.txt` (CROSSWORD, ENIGMA, REBUS, all in `comprehensive.txt`); black pattern copied by hand from `data/grids/example_15x15.json` (36 squares).
- Steps and observed:
  - W1 New grid `15×15` → `Total225 | Black0·0.0% | Filled0.0% | Words30`, no confirm (empty grid).
  - W2 Black squares, `Symmetry` on (`... on`): 18 squares via click + `.`, mirrors placed → `Total225 | Black36·16.0% | Filled0.0% | Words78`, the example's pattern.
  - W3 Theme `Choose File` → `Loaded Words (3)`.
  - W4 `Apply All Best Placements` → toasts "Applied "CROSSWORD" to grid!", "Applied "ENIGMA" to grid!", "Applied "REBUS" to grid!"; `Total225 | Black38·16.9% | Filled10.7% | Words82` (2 boundary blacks added). ENIGMA down column 10 rows 1-6, REBUS across row 7 cols 11-15, CROSSWORD across row 8 cols 4-12, each ended by a black square or the edge.
  - W5 Fill one slot from Search: selected 1-Across (r1c1); rail `Search` closed nothing and showed "Selected: Row 1, Col 1 (across)" / "Click a word to fill it in the grid"; pattern `?????` → `Results (50)`; clicked the first result → row 1 `AEONS....E.....`, Filled 13.4%.
  - W6 `Start Autofill` (header "Autofill · 78 empty slots, 3 theme words"; Repair, 5 min, Comprehensive Dictionary): busy 7 ms after the click; "Repairing: 8 conflicts left / 85% / Cancel" at 5 s; ended before 141 s with "Filled 80/80 slots — 8 entries may be invalid (use Verify Words to check)", `Keep fill` / `Reset`. `Keep fill` → `Filled100.0%`, theme words unchanged.
  - W7 `Verify words` → "8 of 80 words flagged — 8 invalid: EAEN, OSRS, NRECE, RPYRO, ABEIT, NSSS, SENRR, ELANH", flagged letters red (`F-WORKFLOW-verify.jpg`).
  - W8 `Clean grid` → "Clean will remove 34 letters" / `Clean` / `Cancel` → `Clean` → "Removed 8 invalid words (37 cells cleared), kept 72 valid words"; `Filled81.8%` (153 letters of 187: 34 removed, as the confirm said; the toast's 37 counts kept theme-locked letters, #78).
  - W9 `Undo` → `Filled100.0%`; `Redo` → `Filled81.8%`, 153 letters.
  - W10 `Save grid` → "Name this grid", typed `Workflow theme grid` → `Save` → "saved locally · just now"; storage `[{"name":"Workflow theme grid","savedAt":"2026-10-26T09:18:19.991Z"}]`.
  - W11 Reload → "Restored "Workflow theme grid" (saved 2026-10-26 10:18)" with `Start blank`; grid string identical to the one read before the reload.
  - W12 `Open saved` → `Workflow theme grid / 15×15 · 2026-10-26 10:18 / Open / Delete` → `Open` → "Replace the current grid? Unsaved changes are lost." → `Replace` → identical grid, `Undo` disabled.
  - W13 Export JSON, HTML, Text → toasts "Generating JSON file...", "Generating HTML file...", "Generating TEXT file..."; `~/Downloads/crossword.json`, `.html`, `.txt` (copied as `F-WORKFLOW-export.*`). JSON grid vs the screen: letters and blanks match, 38 blacks, 153 letters; text == JSON; HTML 225 cells == JSON.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 55 requests in the F-WORKFLOW window (`serve-F-WORKFLOW.log`); browser tool 0 of 40 `/api/` requests (its log after the W11 reload).
- Observations (not judged against a criterion): `Keep fill` is not named in the README but is the visible next step; W12's confirm says "Unsaved changes are lost" when the grid open is the save itself, unchanged; opening it shows no message, and the grid does not visibly change.
- Evidence: `fixture-theme-workflow2.txt`, `serve-F-WORKFLOW.log`, `F-WORKFLOW-verify.jpg`, `F-WORKFLOW-export.json`, `F-WORKFLOW-export.html`, `F-WORKFLOW-export.txt`
- Verdict: PASS · Severity: — · Known: #78 (Clean's toast count)

### F-IMPORT — Upload File and Paste JSON, replace confirm, malformed input (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab group
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), app reloaded; console and network logs cleared. This clears the earlier F-WORKFLOW row's save "Workflow theme grid" (that row is recorded PASS with its evidence), so an empty `Open saved` is expected here. Server log start line 216. Fixtures: `example_11x11.json`, `example_15x15.json`, `example_21x21.json` copied from the clone's `data/grids/`; own fixtures `fixture-malformed-truncated.json` (first 300 bytes of `example_11x11.json`) and `fixture-malformed-paste.txt` ("this is not JSON at all, just words").
- Steps and observed (the grid is read from the page's SVG: size from its width, black squares from the filled `rect`s, letters from its `text` nodes; each compared with the file's `grid` rows joined by `|`):
  - I1 Import tab → `Upload File` → `example_11x11.json` → Preview "Size: 11×11 / Cells: 121 / Filled: 0" → `Import Grid` (grid was blank, no confirm). Page: size 11, 20 black squares; file: size 11, 20 `#`; row strings identical (`True`). Stats `Total 121 | Black 20·16.5% | Filled 0.0% | Words 44`.
  - I2 `example_15x15.json` uploaded over the 11x11 (20 blacks, no letters): `Import Grid` → "Replace the current grid? Unsaved changes are lost." with `Replace` / `Cancel`. `Cancel` → grid unchanged (11, 20 blacks). `Import Grid` again → `Replace` → "Processing..." at 1 ms, grid changed by 318 ms. Page: size 15, 36 blacks; file: 15, 36 `#`; identical (`True`). Stats `Total 225 | Black 36·16.0% | Filled 0.0% | Words 78`. The confirm also appears over a grid that holds only black squares (criterion silent on that case; recorded, not judged).
  - I3 Clicked cell (r1,c1), typed `CAT` → row 1 `CAT..#....#....`, `Filled 1.6%`. Uploaded `example_21x21.json` → Preview "Size: 21×21 / Cells: 441 / Filled: 0" → `Import Grid` → "Replace the current grid? Unsaved changes are lost." → `Cancel` → grid unchanged (size 15, row 1 `CAT..#....#....`) → `Import Grid` → `Replace` → "Processing..." at 2 ms, grid by 317 ms. Page: size 21, 72 blacks; file: 21, 72 `#`; identical (`True`); the letters are gone (`Filled 0.0%`, `Total 441 | Black 72·16.3% | Words 144`).
  - I4 `Paste JSON` with the 11x11 file's content (same data, whitespace compacted) → `Validate JSON` → Preview "Size: 11×11 / Cells: 121 / Filled: 0" → `Import Grid` → the same replace confirm (grid was the 21x21 with blacks) → `Replace` → "Processing..." 303 ms, grid by 617 ms. Page: size 11, 20 blacks; identical to the file (`True`).
  - I5 Typed `HI` (cells r1c2, r1c3): grid `.HI#...#...|...#...#...|...........|###....#...|......#....|...#...#...|....#......|...#....###|...........|...#...#...|...#...#...`, `Total 121 | Black 20·16.5% | Filled 2.0% | Words 44`. Uploaded `fixture-malformed-truncated.json` → the panel shows "Error:" "Failed to parse file: Unexpected end of JSON input", no Preview, no `Import Grid` button; the grid read back is identical to the grid before (`same: true`).
  - I6 `Paste JSON` with "this is not JSON at all, just words" → `Validate JSON` → "Error:" "Invalid JSON: Unexpected token 'h', "this is not"... is not valid JSON"; no `Import Grid` button; grid read back identical to before (`same: true`), same stats `Filled 2.0%` (`F-IMPORT-malformed-paste.jpg`).
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 29 requests in the window (start line 216, `serve-F-IMPORT.log`; the log helper: `requests: 29 5xx: 0 4xx: 0`); browser tool 0 of 16 `/api/` requests.
- F-FEEDBACK notes: upload and paste show a Preview at once (within 2 s); `Import Grid` over a non-blank grid shows the replace confirm at 1 ms; `Replace` shows "Processing..." within 3 ms and the grid changes within 0.65 s; an import over a blank grid changes the grid with no message. Errors: "Failed to parse file: Unexpected end of JSON input" and "Invalid JSON: Unexpected token 'h', "this is not"... is not valid JSON" — a plain "Error:" heading, no stack trace, raw JSON or HTTP code, but the browser's own parser wording follows the plain prefix.
- Observations (not judged against a criterion): the replace confirm also shows when the grid has black squares and no letters; both error texts carry the JS parser's message after the prefix. The first Upload File import (I1) was not preceded by a confirm because the grid was entirely blank.
- Evidence: `fixture-malformed-truncated.json`, `fixture-malformed-paste.txt`, `serve-F-IMPORT.log`, `F-IMPORT-malformed-paste.jpg`
- Verdict: PASS · Severity: — · Known: —

### F-EDIT — typing, keys, black squares with Symmetry on and off, undo and redo (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab group
- Pre-run: continues in the F-IMPORT tab and storage (no clean start needed; every case starts from `New grid`); console and network logs cleared; server log start line 249. The grid is read from the page's SVG (size, black squares, letters, the selected cell by its accent outline, the direction by the accent-tinted word cells), the stats line from the page text, and the numbers shown are compared with the numbers computed from the page's own black squares (a 2-or-more-letter entry start gets the next number).
- Hint line read from the page: "Type letters · Arrows move · Space or . black square · Enter switch direction · Tab next word · Backspace clear". Spec §3.9 read: one letter, one black-square toggle together with its mirror, are each one undo step; keys Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y.
- Steps and observed:
  - E1 `New grid` `11×11` over a grid with letters and blacks → a replace confirm, `Replace` → `Total 121 | Black 0·0.0% | Filled 0.0% | Words 22`, `Undo` and `Redo` disabled; `Symmetry` on.
  - E2 Clicked r1c1, typed `CAT` → row 1 `CAT........`, selection r1c4 across, `Filled 2.5%`.
  - E3 `Backspace` on the empty r1c4 → selection r1c3, nothing cleared (`Filled 2.5%`); `Backspace` again on `T` → row 1 `CA.........`, `Filled 1.7%`, selection stays r1c3.
  - E4 Arrows from r1c3 (across): ArrowDown → r2c3 down; ArrowRight → r2c4 across; ArrowUp → r1c4 down; ArrowLeft → r1c3 across. `Enter` → r1c3 down (direction switched, cell unchanged). `Tab` → r1c4 down (next word start; focus stays on the grid).
  - E5 `Space` on r3c3 with Symmetry on → blacks r3c3 and r9c9 (the mirror), `Black 2·1.7%`, `Words 26`; numbering 25 shown, 25 expected, 0 mismatches. `Cmd+Z` → no blacks, `Words 22`, `Undo` and `Redo` both enabled; `Cmd+Shift+Z` → r3c3 and r9c9 back, `Redo` disabled.
  - E6 One step at a time: from `CAT` + clear-`T` + black pair, `Cmd+Z` twice → black pair gone and `T` back (`CAT........`, `Filled 2.5%`); a third `Cmd+Z` → `CA.........` (`Filled 1.7%`); `Ctrl+Y` → `CAT`. Each press moved exactly one edit.
  - E7 Typed after undo: clicked r5c6, `.` → blacks r5c6 and r7c6, `Black 2·1.7%`, `Words 25`, and `Redo` became disabled (the redo stack was dropped).
  - E8 Symmetry toggled off (button loses `on`; `localStorage` `crossword_symmetry_enabled` `false`): `.` on r2c2 → blacks r2c2, r5c6, r7c6 only (no mirror), `Black 3·2.5%`, `Words 25`. `Cmd+Z` → r2c2 gone only; `Cmd+Shift+Z` → back; `Space` on r2c2 → removed alone (`Black 2·1.7%`).
  - E9 Symmetry toggled on (`localStorage` `true`): `Space` on black r5c6 → both r5c6 and r7c6 removed (`Black 0·0.0%`, `Words 22`); `Cmd+Z` → both back (`Black 2`); `Cmd+Shift+Z` → both gone.
  - E10 `New grid` `15×15` over letters → replace confirm "Replace the current grid? Unsaved changes are lost.", `Replace` → `Total 225 | Black 0·0.0% | Filled 0.0% | Words 30`, `Undo` and `Redo` disabled. Typed `HELLO` at r1c1 → `Filled 2.2%`, selection r1c6 across. ArrowDown → r2c6 down, `Enter` → r2c6 across. `.` on r4c4 → blacks r4c4 and r12c12, `Black 2·0.9%`, `Words 34`, numbering 33 shown, 33 expected, 0 mismatches. `Cmd+Z` → no blacks, `Words 30`, 29 numbers, 0 mismatches; `Cmd+Shift+Z` → both back, `Words 34`, 33 numbers, 0 mismatches.
  - E11 `New grid` `21×21` over letters → the same confirm, `Replace` → `Total 441 | Black 0·0.0% | Filled 0.0% | Words 42`, `Undo` and `Redo` disabled. Typed `WORD` at r1c1 → `Filled 0.9%`, selection r1c5. `Space` on r6c6 → blacks r6c6 and r16c16, `Black 2·0.5%`, `Words 46`, numbering 45 shown, 45 expected, 0 mismatches. `Cmd+Z` → no blacks, `Words 42`, 41 numbers, 0 mismatches; `Cmd+Z` → `WOR`, `Filled 0.7%`; `Cmd+Shift+Z` twice → `WORD` and both blacks back, `Words 46`, 45 numbers, 0 mismatches. `Ctrl+Z` → no blacks (`Black 0·0.0%`); `Ctrl+Shift+Z` → both blacks back, `Redo` disabled.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 54 requests in the window (start line 249, `serve-F-EDIT.log`; the log helper: `requests: 54 5xx: 0 4xx: 0`); browser tool 0 of 54 `/api/` requests (`/api/number`, `/api/grid/validate`, `/api/health`, all 200).
- F-FEEDBACK notes: typing, arrows, `Enter`, `Tab`, `Backspace`, black squares, undo and redo all change the grid and the stats line at once (same read after the key, well under 2 s); `New grid` over content shows the replace confirm at once, then the new grid on `Replace`. No message or toast appears for any of them and none is needed beyond the grid change. No error message arose.
- Observations (not judged against a criterion): `Backspace` on an empty cell moves back one cell without clearing; the browser tool's `period` key name did not reach the app (the `.` key typed as text did), a tool artefact, not an app defect; the `Black square` tool button in the Grid panel was not driven here (the key path was). The first 11×11 `New grid` confirm text was not read in E1 (a script error preceded the read); the 15×15 and 21×21 ones are quoted above.
- Evidence: `serve-F-EDIT.log`
- Verdict: PASS · Severity: — · Known: —

### F-THEME-LOAD — theme file with lowercase, blank and duplicate lines; a file with an invalid word (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab (new tab, same Chrome group)
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), app reloaded; console and network logs cleared. This clears the earlier rows' saved grids (those rows are recorded with their evidence). Server log start line 309 (the file had 305 lines before an API-only dry run of the fixture words, which added 4). Both cases run on a `New grid` `15×15` (Grid rail, `15×15`: `Total 225 | Black 0·0.0% | Filled 0.0% | Words 30`). Fixtures `fixture-theme-load-a.txt` (lines: `crossword`, an empty line, `PUZZLE`, `ANAGRAM`, `PUZZLE`) and `fixture-theme-load-b.txt` (the same five lines plus `AB` and `INTERNATIONALIZATION`, 20 letters).
- Steps and observed:
  - T1 (a) Theme rail → `Choose File` → `theme-load-a.txt`. Panel: `Loaded Words (3)` listing `CROSSWORD (9)`, `PUZZLE (6)`, `ANAGRAM (7)` — read from the page text: uppercase, each once (the lowercase `crossword` shown as `CROSSWORD`, the duplicate `PUZZLE` once, the blank line gone). `Placement Suggestions` appeared with `CROSSWORD (9 letters)` first: "Row 7, Col 3 (across)", "100/100", "Centered placement (symmetric), Good horizontal position, Long word (9 letters)".
  - T2 (a) Clicked the first `✓ Apply This Placement` (CROSSWORD, "Row 7, Col 3 (across)"). Toast: `Applied "CROSSWORD" to grid!`; stats `Total 225 | Black 2·0.9% | Filled 4.0% | Words 34`. Grid read from the SVG: letters `CROSSWORD` in row 8, columns 4-12 (the suggestion's row and column are 0-based). Theme-lock mark: `CrosswordGrid.jsx` draws a folded-corner `path` (`fill="var(--accent)"`) only for `cell.isThemeLocked && !cell.isBlack`; in the DOM exactly 9 cells carry that path: r8c4:C r8c5:R r8c6:O r8c7:S r8c8:S r8c9:W r8c10:O r8c11:R r8c12:D — the 9 letters of the word and no other cell.
  - T3 (b) With that grid and the three words loaded, `Choose File` → `theme-load-b.txt`. Message shown in the panel under the file name, as two lines: `AB: Too short (minimum 3 letters)` and `INTERNATIONALIZATION: Too long for 15×15 grid`; the toast read: `Invalid theme words: AB: Too short (minimum 3 letters)`. Panel below the message still reads `Loaded Words (3)` `CROSSWORD (9)` `PUZZLE (6)` `ANAGRAM (7)`, the same list as in T1, and the grid keeps its theme-locked CROSSWORD (`Filled 4.0%` before and after); the suggestions were fetched again for the same three words.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 25 requests in the window (start line 309, `serve-F-THEME-LOAD.log`; the log helper: `requests: 25 5xx: 0 4xx: 0`); browser tool 0 of 11 `/api/` requests, all 200 (`/api/theme/upload` twice, `suggest-placements` twice, `apply-placement` once).
- F-FEEDBACK notes: `Choose File` shows the loaded list and the suggestions within the 1.5 s of my first read (the read was after a fixed wait, so a tighter bound was not measured); `Apply This Placement` shows the toast `Applied "CROSSWORD" to grid!` and the grid change by the 1.2 s read; the invalid-file message appears in the panel and as a toast within the 1.5 s read. Error wording is plain: `AB: Too short (minimum 3 letters)`, `INTERNATIONALIZATION: Too long for 15×15 grid`; no stack trace, raw JSON or HTTP code.
- Observations (not judged against a criterion): the toast names only the first invalid word (`AB`) while the panel lists both; the criterion's "nothing loads" is read as "the loaded list is unchanged", since a list was already loaded from (a); the panel keeps the old list rather than clearing it.
- Evidence: `fixture-theme-load-a.txt`, `fixture-theme-load-b.txt`, `serve-F-THEME-LOAD.log`
- Verdict: PASS · Severity: — · Known: —

### F-LISTS — Lists panel, Show Stats, upload with Preview, Add Words, tick in Search and Autofill, delete (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), app reloaded; console log cleared before the reload, the network log cleared after it. Server log start line 337 (window = lines 338 on, `serve-F-LISTS.log`). Fixture `fixture-lists-upload.txt`: `QWERTYZEBRA`, `FLIBBERTY`, `moonpie`, `SKYLARK`, `CATNIPS` (plain ASCII). <!-- docs-check: allow (moonpie is a word-list entry, not a code identifier) -->
- Unique-word proof, one command over the clone's `data/wordlists/` by explicit path (`-rixc`, whole line, case-insensitive; only files with a non-zero count are shown), then the substring form (`-rilc`, which prints a count per file) for `QWERTYZEBRA`:
```
== QWERTYZEBRA
(non-zero files above)
== AAAMAP        (control: a word seen in the head of comprehensive.txt)
.../data/wordlists/comprehensive.txt:1
.../data/wordlists/raw/top_200k.txt:1
.../data/wordlists/raw/comprehensive_intl.txt:1
(non-zero files above)
== substring QWERTYZEBRA: every one of the 17 files printed `:0`, rc=1
```
  The control word is found in three files; the unique word in none. The whole-line form cannot match a `WORD;score` line, which is why the substring form was also run (also 0 everywhere).
- Steps and observed:
  - L1 Lists rail → "Word List Management", `Upload Wordlist`, category buttons, and `ALL WORDLISTS (6)`: Comprehensive Dictionary, Classic Crosswordese, Expressions & Slang, Foreign Classics, Foreign Words, Demo Words. Default selection read from the checkboxes: Search tab — only `Comprehensive Dictionary` ticked (the other five unticked); Autofill tab, `WORD LISTS`, `BUILT-IN` / `CUSTOM` — the same, only `Comprehensive Dictionary` ticked. The code default is `useState(['comprehensive'])` in `PatternMatcher.jsx`. See Observations for the criterion's wording.
  - L2 Clicked `Classic Crosswordese` → the card shows `Show Stats` and `Add Words`; clicked `Show Stats` → the button became `Hide Stats` and the card reads "Words that appear frequently in crossword puzzles / Category: core / Words: 431 / Difficulty: medium / Words (431)" followed by the words `ERA ERE ERR EEL ATE ALE ALI ARE AGE ADO ASP END ...`. The file has 431 distinct non-comment, non-blank lines (`sort -u | wc -l` → 431; 437 before dedup).
  - L3 `Upload Wordlist` → form with `Wordlist Name:` (prefilled `lists-upload`) and `Select File:`; chose the fixture → "Selected: lists-upload.txt (0.0 KB)" → `Upload` → `Preview`: "5 valid words" / "0 skipped" and the words `QWERTYZEBRA FLIBBERTY MOONPIE SKYLARK CATNIPS` (the lowercase `moonpie` shown in uppercase) with `Confirm` / `Cancel`. `Confirm` → `ALL WORDLISTS (7)`, new card `Lists-Upload` with tags `custom`, `uploaded`; its detail: "Uploaded from lists-upload.txt / Category: custom / Words: 5 / Words (5)": `CATNIPS FLIBBERTY MOONPIE QWERTYZEBRA SKYLARK`. <!-- docs-check: allow (moonpie is a word-list entry, not a code identifier) -->
  - L4 `Add Words` → `Add Words to List` with a textarea "Enter words (one per line)"; entered `ZEBRAFINCH` and `quokka` → `Add Words to List` → "Words: 7 / Words (7)": `CATNIPS FLIBBERTY MOONPIE QUOKKA QWERTYZEBRA SKYLARK ZEBRAFINCH`.
  - L5 Search tab: the new list is in the selector, unticked, as `Lists-Upload (7 words)`; ticked it (Comprehensive still ticked). Pattern `QWERTYZEBRA` → `Results (1)`: `QWERTYZEBRA`, score `47`, source `lists-upload`, `11 letters`. Unticked Comprehensive (only `Lists-Upload (7 words)` ticked) → `Results (1)`, the same result. Control: only `Comprehensive Dictionary` ticked, same pattern → "No matching words found".
  - L6 Autofill tab: the selector, under `CUSTOM`, lists `Lists-Upload (7)`, unticked; ticking it gives ticked = `Comprehensive Dictionary`, `Lists-Upload (7)`.
  - L7 Lists tab, the `Lists-Upload` card selected, native `window.confirm` stubbed immediately before the `Delete` click (the native dialog blocks the browser extension; the stub records the message and returns true): `window.__confirms` → `["Delete wordlist \"custom/lists-upload\"? This cannot be undone."]`. After: `ALL WORDLISTS (6)`, no `Lists-Upload` card. Search selector: six lists, no `Lists-Upload`; Autofill selector: six lists, no `Lists-Upload` (the box ticked in L6 is gone with it); `GET /api/wordlists/custom/lists-upload` → 404; the clone's `data/wordlists/custom/` lists only `demo_words.txt`.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 41 requests in the window (`requests: 41 5xx: 0 4xx: 1`; the one 4xx is my own deliberate `GET /api/wordlists/custom/lists-upload` → 404 in L7, after the delete); browser tool: 2 of 31 `/api/` requests reported 503, both `GET /api/progress/<id>` (SSE) that the server log records as 200 (the known tool artefact).
- F-FEEDBACK notes: file choice shows "Selected: lists-upload.txt (0.0 KB)" at once; `Upload` shows the `Preview` (counts and words) within the 1.5 s read; `Confirm` adds the card, `Words (5)` and the count (7) within 2 s, with no toast; `Add Words to List` updates `Words: 7` within 1.8 s, no toast; `Delete` asks the confirm (stubbed, message captured) and the card is gone within 2 s, no toast. Search shows `Results (1)` or "No matching words found" within 2 s. No error arose.
- Observations (not judged against a criterion): (1) the criterion says "the shipped lists are shown and selected by default": all six shipped lists are shown, but only one, Comprehensive Dictionary, is ticked by default, in both Search and Autofill; read as "a default selection is in force", this passes, read as "all six ticked" it would not — the owner was asked to rule on the wording and did not; the PASS reading stands by default (the code default `useState(['comprehensive'])` in `PatternMatcher.jsx` and spec §4's absent-`wordlists` rule agree with it). (2) the uploaded list's name was derived from the file name (`lists-upload`) and shown as `Lists-Upload`; the upload form's `Wordlist Name:` was prefilled and not edited. (3) a newly uploaded list is unticked in Search and Autofill until the user ticks it. (4) `Show Stats` shows the same fields (Category, Words, Difficulty) that the card already carries; the toggle changes only its label to `Hide Stats`. (5) the delete message names the path `custom/lists-upload`, not the display name.
- Evidence: `fixture-lists-upload.txt`, `serve-F-LISTS.log`
- Verdict: PASS · Severity: — · Known: —

### F-SEARCH — default lists: `C?T`, a 6-letter all-`?` pattern, a no-match pattern, placing a result (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 2 → 0; keys `xw_theme`, `crossword_symmetry_enabled`; the earlier row's list was already deleted and no grid was saved), app reloaded to the default blank 15×15 grid (`Total 225 | Black 0·0.0% | Filled 0.0% | Words 30`); console log cleared before the reload, network log after it. Server log start line 381 (window = lines 382 on, `serve-F-SEARCH.log`).
- Default lists, read from the Search tab's checkboxes: ticked = `Comprehensive Dictionary`; unticked = `Classic Crosswordese (431 words)`, `Expressions & Slang`, `Foreign Classics`, `Foreign Words`, `Demo Words`.
- Steps and observed (each result list read from the page's `.result-item` elements; the script checks every displayed word against the pattern as a regex, `?` → `[A-Z]`, anchored, so length is checked too):
  - S1 Pattern `C?T` → `Results (7)`: `CAT, CIT, COT, CRT, CST, CDT, CUT`; mismatches against the pattern and length: 0. Independent count on the list file: `grep -ixE 'C[A-Z]T(;.*)?' data/wordlists/comprehensive.txt` → `CAT CDT CIT COT CRT CST CUT`, the same seven.
  - S2 Pattern `??????` → `Results (50)`, 50 items, lengths found `[6]`, mismatches: 0 (first six: `ARENOT, ARIOSE, ARISEN, ARISTO, ARNIES, ARTIES`). The list file holds 7329 six-letter words (`grep -icE '^[A-Z]{6}(;.*)?$'`); the code passes `maxResults: 50` (`PatternMatcher.jsx:73`), so the panel shows 50 of them under the header `Results (50)`.
  - S3 Pattern `Q?Z??` → no `Results` header and no result items; the panel shows the message "No matching words found" (read from the page text beside `Min Score: 0`). The file holds 0 words matching `^Q[A-Z]Z[A-Z]{2}`.
  - S4 Place a result: clicked cell r1c1 (blank grid) → "Selected: Row 1, Col 1 (across)" / "Click a word to fill it in the grid", the slot being row 1, 15 cells. Grid before: 15 rows of 15 `.`. Pattern `???????????????` (15) → `Results (50)`, mismatches 0, first `BURSTINTOFLAMES`, `DRAWINGTOACLOSE`, `GATHERINGCLOUDS`. Clicked the second result, `DRAWINGTOACLOSE`. Grid after, read from the SVG: row 1 `DRAWINGTOACLOSE`; rows 2-15 all `...............`; 15 letters in the grid, all in that slot; stats `Total 225 | Black 0·0.0% | Filled 6.7% | Words 30`; no black square touched. No toast (toast elements read empty).
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 20 requests in the window (`requests: 20 5xx: 0 4xx: 0`); browser tool 2 of 10 `/api/` requests reported 503, both `GET /api/progress/<id>` that the server log records as 200 (the known tool artefact).
- F-FEEDBACK notes: each search shows `Results (N)` or "No matching words found" within the 2.5 s of my fixed-wait read (a tighter bound was not measured); clicking a result changes the grid by the 1.2 s read, with no toast or message. No error arose.
- Observations (not judged against a criterion): (1) the Results header reads `Results (50)` for the 6-letter pattern although 7329 words match, so a user cannot tell from the header that the list is capped at 50 (same for the 15-letter pattern); (2) selecting a cell does not copy the slot's pattern into the Search field (it still held `Q?Z??` after the click, until I typed the new pattern); (3) the grid was a 15-letter slot, a placement over a longer slot than a typical entry.
- Evidence: `serve-F-SEARCH.log`
- Verdict: PASS · Severity: — · Known: —

### F-EXPORT — Preview and Export of JSON, HTML and Text, JSON round trip (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tabs (two, one after the other)
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), app reloaded; console and network logs cleared. Server log start line 406 (window = lines 407-465, `serve-F-EXPORT.log`). Grid: `New grid` `11×11`; black squares with `Symmetry` on (2 placed by `.` plus mirrors, 4 squares); theme fixture `fixture-theme-export.txt` (`crossword`, `PUZZLE`, `ANAGRAM`) via `Choose File`, then the first `Apply This Placement` (CROSSWORD, "Row 5, Col 1 (across)"), which also added 2 boundary blacks; letters `CAT` (row 2) and `ARENA` (row 9) typed with real key events.
- Grid read from the page before export (`#` black, `.` blank): `...#.......` / `CAT........` / `...........` / `...........` / `#..........` / `#CROSSWORD#` / `..........#` / `...........` / `..ARENA....` / `...........` / `.......#...`; stats `Total 121 | Black 6·5.0% | Filled 14.8% | Words 26`; theme-lock marks (folded-corner path, as F-THEME-LOAD read them) on exactly r6c2..r6c10 `CROSSWORD`.
- Steps and observed:
  - X1 JSON `Preview`: a `pre` block holding the JSON text (`size` 11, `grid` rows, `numbering`; keys `["size","grid","numbering"]`, 1856 chars); its grid rows equal the page's rows (script: `previewMatchesPage: true`). `Export` → toast `Generating JSON file...`. `ls -lt ~/Downloads | head` after it: `-rw-r--r--@  1 apa  staff  1856 Oct 26 11:20 crossword (1).json` (new, by mtime; `cmp` with `F-EXPORT-export.json` identical).
  - X2 HTML `Preview`: the panel shows `HTML preview not available - use Export to download`. `Export` clicked twice (once by `.click()`, once by a real click at the button) → toast `Generating HTML file...` the first time. **No new file appeared in `~/Downloads`**: the `ls -lt ~/Downloads | head` after each attempt, 3 s and then 6 s later, lists only `crossword (1).json`, `iris-bridge-return-2026-10-26.bundle` (10:43), `crossword.txt` and `crossword.html` (both 10:19), `crossword.json` (10:19); `find ~ -newermt '2026-10-26 11:21'` for `crossword*` or `*.crdownload` found nothing. The same was repeated after a reload and in a second fresh tab.
  - X3 Text `Preview`, read from its `pre`: `Crossword Puzzle (11×11)` then 11 lines of `_ _ _ ■ _ ...` (script `F-EXPORT-cmp.txt`: it equals the JSON rows, `text preview == json rows: True`). `Export` (`.click()` and a real click) → toast `Generating TEXT file...`; again **no new file** in `~/Downloads`.
  - X4 Content check of the one file received, `F-EXPORT-export.json`, against the page grid (script `F-EXPORT-cmp.txt`): `json rows == page rows: True`; `letters 17 blacks 6 blanks 98`; keys `['size','grid','numbering']`; `'lock' in raw: False`. HTML and Text could not be compared as files (not delivered); the Text preview equals the JSON, the HTML has no preview.
  - X5 Round trip: reload (restore from autosave: `Restored "11×11 2026-10-26 11:20" (saved 2026-10-26 11:20)` with `Start blank`, grid and the 9 lock marks identical), `New grid` `11×11` → in-page modal `Replace the current grid? Unsaved changes are lost.` / `Replace` / `Cancel` → `Replace` → empty grid (0 non-blank cells, `Black 0·0.0%`). Import → `Upload File` with `crossword (1).json`: panel shows `Preview` `Size: 11×11` `Cells: 121` `Filled: 17`; `Import Grid` → grid rows equal the pre-export rows (`eq: true`), `Black 6·5.0% | Filled 14.8% | Words 26`; theme-lock marks: none (0 of the 9). Locks did not survive, which the plan allows.
  - X6 README `Known Limitations` (quoted from `/Users/apa/projects/crossword-helper-p8/README.md`, this branch's copy; it differs from `494ddb8` only in the Task 8.1 tour): "A JSON export keeps the letters and black squares but not which words are theme-locked, so after importing it the theme words can be overwritten; `Save grid` keeps the locks."
  - X7 Re-run of X2 and X3 by hand (owner, 2026-10-26, own clicks on `Export` in a `127.0.0.1:5000` tab on the same grid; no Chrome prompt reported), after the FAIL below was first committed as `bfef2d0`. `ls -lt ~/Downloads | head`, pasted: `-rw-r--r--@  1 apa  staff  1856 Oct 26 11:35 crossword (2).json`, `-rw-r--r--@  1 apa  staff  2677 Oct 26 11:36 crossword (1).html`, then `-rw-r--r--@  1 apa  staff  2677 Oct 26 16:13 crossword (2).html`, `-rw-r--r--@  1 apa  staff  1856 Oct 26 16:13 crossword (3).json`, `-rw-r--r--@  1 apa  staff  292 Oct 26 16:13 crossword (1).txt`. `cmp`: `crossword (2).json` == `crossword (1).json` (X1, == page rows in X4); `crossword (3).json` == `crossword (2).json`; `crossword (2).html` == `crossword (1).html`. Script over the files: HTML `html rows 11 cells 121`, `html rows == json rows: True`; Text first line `'Crossword Puzzle (11×11)'`, `text rows 11 text rows == json rows: True`.
- Console errors: browser tool, onlyErrors (second tab) → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 59 requests in the F-EXPORT window (`requests: 59 5xx: 0 4xx: 0`; the export is client-side, no `/api/` export request exists); browser tool: the second tab's `/api/` log was empty (no `/api/` request after its load), the first tab's log showed 17 `/api/` requests, all 200.
- F-FEEDBACK notes: `Preview` (JSON, HTML, Text) shows its result within the 1.5 s read; `Export` shows the toast `Generating JSON file...` / `Generating HTML file...` / `Generating TEXT file...` within 0.4 s, then the app gives no confirmation that a file was saved (on the agent's automated clicks the HTML and Text exports showed the same "Generating" toast and produced no file, with no message that it failed; on the owner's clicks in X7 each produced its file); the upload shows the `Preview` stats within 1.2 s; `Import Grid` changes the grid within 1.2 s; `New grid` asks the in-page confirm and clears the grid within 0.9 s. No error message appeared.
- Observations: (1) Instrument fault, not an app defect: after the first download in the agent's tab, its later automated `Export` clicks from `127.0.0.1:5000` saved no file, while the owner's manual clicks on the same code saved all three formats (X7), as F-WORKFLOW's exports did. The exact browser mechanism is not established (Chrome's multiple-downloads block, whose prompt the browser tool cannot see or answer, is suspected; the owner reported no prompt). The app code (`ExportPanel.jsx` `downloadFile`: Blob, anchor `download`, 500 ms `setTimeout`) is the same for all three formats. (2) The app shows no failure or success message after `Export` beyond `Generating ... file...`. (3) Autosave restored the grid with its locks across a reload (relevant to F-RESTORE).
- Evidence: `fixture-theme-export.txt`, `serve-F-EXPORT.log`, `F-EXPORT-cmp.txt`, `F-EXPORT-export.json`, `F-EXPORT-manual-export.json`, `F-EXPORT-manual-export.html`, `F-EXPORT-manual-export.txt` (X7; X2 and X3 delivered no file)
- Verdict: PASS (on X7's manual exports; first committed FAIL in `bfef2d0` on X2 and X3, reclassified as an instrument fault) · Severity: — · Known: —

### F-RESTORE — reload and `Open saved` of a named save with letters, black squares and a theme lock (`494ddb8`)
- Phase: 8.5a · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this run's own tab (new tab, closed at the end)
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), app reloaded; console log cleared. Server log start line 1340 (window = lines 1341-1380, `serve-F-RESTORE.log`). Fixture `fixture-theme-restore.txt` (`crossword`, `PUZZLE`, `ANAGRAM`).
- Build: `New grid` `11×11` (the 15×15 default replaced, no confirm on the empty grid); black square at row 1, column 4 by `.` with `Symmetry` on (mirror at row 11, column 8); Theme rail `Choose File` → `Loaded Words (3)`; first `Apply This Placement` (ANAGRAM, "Row 2, Col 5 (down)") → toast `Applied ANAGRAM to grid` (added boundary blacks at row 2 and row 10, column 6); letters `CAT` (row 1) and `ARENA` (row 11) typed with real key events (the `.` black square was sent as a dispatched `keydown` on the grid container, which the app's handler accepted). Stats `Total 121 | Black 4·3.3% | Filled 12.8% | Words 26`.
- Snapshot (`#` black, `.` blank, read from the SVG: a cell is black when its fill rect carries the shadow filter; locked when it has the folded-corner `path`): `CAT#.......` / `.....#.....` / `.....A.....` / `.....N.....` / `.....A.....` / `.....G.....` / `.....R.....` / `.....A.....` / `.....M.....` / `.....#.....` / `ARENA..#...`; locked cells `r3c6 r4c6 r5c6 r6c6 r7c6 r8c6 r9c6` (ANAGRAM, 7). `Save grid` → "Name this grid" prompt prefilled `11×11 2026-10-26 16:30`, replaced by typing `Restore theme grid` → `Save` → header "saved locally · just now". Storage entry: name `Restore theme grid`, `savedAt` `2026-10-26T15:30:24.960Z`, size 11, 7 cells with `isThemeLocked` in the saved grid.
- Steps and observed:
  - R1 Path 1, reload: the panel read `Restored "Restore theme grid" (saved 2026-10-26 16:30)` with `Start blank`. Script comparison of the read-back with the snapshot literal: `rowsEqual: true`, `locksEqual: true`; read-back rows and locks identical to the snapshot above (`gs` 121 cells, locks `r3c6 ... r9c6`).
  - R2 Path 2: `New grid` `15×15` → in-page modal "Replace the current grid? Unsaved changes are lost." / `Replace` / `Cancel` → `Replace` → empty 15×15 (`Total 225 | Black 0·0.0% | Filled 0.0%`, 0 locks). `Open saved` → "Restore theme grid / 11×11 · 2026-10-26 16:30 / Open / Delete" → `Open`: **no confirm appeared** (the grid was empty, as with `New grid` at W1) and the grid became 11×11 at once. Script comparison: `rowsEqual: true`, `locksEqual: true`; stats `Total 121 | Black 4·3.3% | Filled 12.8% | Words 26`; `Undo` disabled.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 40 requests in the window (`requests: 40 5xx: 0 4xx: 0`; `/api/health` 10, `validate` 7, `number` 7, `theme/upload` 1, `suggest-placements` 2, `apply-placement` 1). Browser tool: its network log was started only after the row (first call at the end), so it reported no `/api/` requests; the server log is the count.
- F-FEEDBACK notes: `Apply This Placement` → toast and grid change by the first read (about 1.2 s); `Save grid` → prompt at once, header "saved locally · just now" after `Save` within 0.8 s; reload shows the restore message at once (read after 1 s); `New grid` modal and clear within 0.6 s; `Open` replaces the grid within 0.6 s but shows **no message** that a save was opened. No error message appeared.
- Observations (not judged against a criterion): (1) The `Open` of a save onto an empty grid asks nothing and says nothing; W12 of F-WORKFLOW showed the confirm when the grid held letters. (2) The default name offered by `Save grid` is `11×11 <date time>`, local time (16:30) while `savedAt` stores UTC (15:30). (3) The synthetic `.` keydown instead of a real key press is the only non-real input; every letter went through real key events.
- Evidence: `fixture-theme-restore.txt`, `serve-F-RESTORE.log`
- Verdict: PASS · Severity: — · Known: —

### G1 — New 15×15 grid from the Grid tool (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (closed at the end). The G1, G3, G8 and G9 blocks share one tab, one server-log window and one console read (stated in each).
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded. Server log start line 1389 (window = lines 1390-1435, `serve-Grid.log`, shared by G1/G3/G8/G9). Case definition read from `2026-10-22-fresh-install-run.md` `### G1` (then NOT-IMPLEMENTED: "There is no control to create a new grid or choose another size").
- Steps and observed:
  - Grid panel text read from the page: "Grid / Black square / New grid / 11×11 / 15×15 / 21×21 / Saved grids / Open saved". Stats on load `Total 225 Black 0·0.0% Filled 0.0% Words 30`.
  - Clicked `11×11` → `Total 121 Black 0·0.0% Filled 0.0% Words 22`; clicked `15×15` → `Total 225 Black 0·0.0% Filled 0.0% Words 30`. No confirm appeared (the grid was empty). The grid SVG's `aria-label` after `15×15`: "15 by 15 crossword grid".
- Console errors: see the end of G9 (one read for the area).
- 5xx: see G9.
- F-FEEDBACK notes: `11×11` and `15×15` each changed the grid and the stats line by the first read (0.7 s wait); no message or toast, none needed; no error arose.
- Observations: the 2026-10-22 finding (no control to create a grid) no longer holds: the `New grid` group with three sizes is in the Grid panel.
- Evidence: `serve-Grid.log`
- Verdict: PASS · Severity: — · Known: —

### G3 — Place a black square, discoverable (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: same tab as G1 · Pre-run: continues G1's tab and storage; case definition read from `### G3` of the 2026-10-22 log (then FAIL: "Nothing in the page names it").
- Steps and observed:
  - Visible hint line read from the page: "Type letters · Arrows move · Space or . black square · Enter switch direction · Tab next word · Backspace clear". The Grid panel shows a `Black square` button, read as `disabled=true` before any cell is selected (the first button list: "Black square [disabled]").
  - Real click on a cell (row 3, column 3) → `Black square` read `disabled=false`. Clicked it (DOM `.click()`): `Total 225 Black 0·0.0% … Words 30` → `Total 225 Black 2·0.9% Filled 0.0% Words 34`; black squares read from the SVG (cells whose fill rect carries the `blacksq` shadow filter) `["r3c3","r13c13"]` (the 180° mirror, `Symmetry` on); `Undo` became enabled.
  - Key path: real click on another cell, typed `.` with the computer tool's type action → black squares `["r3c3","r6c8","r10c8","r13c13"]`, `Black 4·1.8% Words 38` (r6c8 and its mirror r10c8).
- Console errors / 5xx: see G9.
- F-FEEDBACK notes: the `Black square` click and the `.` key each changed the grid and stats within the first read (0.6 s wait); no message, none needed. No error arose.
- Observations: the control is discoverable two ways on the page (the button, the hint line); it is greyed until a cell is selected and offers no text saying why (a novice who opens the panel first sees a disabled button with no hint beside it; the hint line is below the grid). Not judged against the criterion.
- Evidence: `serve-Grid.log`
- Verdict: PASS · Severity: — · Known: —

### G8 — No Heatmap toggle (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: same tab as G1 · Pre-run: continues G1's tab; case definition read from `### G8` of the 2026-10-22 log (then FAIL, Known I8: an inert `Heatmap` toggle).
- Steps and observed:
  - Full button list read from the page on load (text, `aria-label` or title): `Undo`, `Redo`, `Verify words`, `Clean grid`, `Save grid`, `◑` (Toggle theme), `Grid`, `Search`, `Autofill`, `Theme`, `Lists`, `Import`, `Export`, `Symmetry`, `Black square`, `11×11`, `15×15`, `21×21`, `Open saved`. No `Heatmap`.
  - For each rail panel (Grid, Search, Autofill, Theme, Lists, Import, Export) the page text was tested with `/heat/i` after opening it: `false` for all seven. Elements with a `title` or `aria-label` matching `/heat/i`: 0.
  - Server log window: no `/api/constraints` request (the window's requests: `/api/health`, `/api/grid/validate`, `/api/number`, `/api/wordlists`, assets).
- Console errors / 5xx: see G9.
- F-FEEDBACK notes: no grid or server action in this case.
- Evidence: `serve-Grid.log`
- Verdict: PASS · Severity: — · Known: —

### G9 — Save, reload, grid persists, restore message (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: same tab as G1 · Pre-run: continues G1's tab; case definition read from `### G9` of the 2026-10-22 log (then FAIL: blank grid after reload, no restore control).
- Steps and observed:
  - Grid before saving: `15×15`, black squares `["r3c3","r6c8","r10c8","r13c13"]`, real click on row 1 column 1 and typed `CAT` → stats `Total 225 Black 4·1.8% Filled 1.4% Words 38`.
  - `Save grid` → an in-page "Name this grid" prompt, text input prefilled `15×15 2026-10-26 16:35`, buttons `Save` / `Cancel`. The header already read `saved locally · just no…` while the prompt was open (autosave). `Save` → header "saved locally · just now". `localStorage` `crossword_saved_grids`: 1 entry, `["15×15 2026-10-26 16:35",15,"2026-10-26T15:35:38.837Z"]` (name, size, savedAt).
  - Reload (`http://127.0.0.1:5000/`): the page shows `Restored "15×15 2026-10-26 16:35" (saved 2026-10-26 16:35)` with a `Start blank` button and a close `×`. Read back from the SVG: letters `CAT`, black squares `["r3c3","r6c8","r10c8","r13c13"]`, stats `Total 225 Black 4·1.8% Filled 1.4% Words 38`, identical to before the save.
- Console errors (one read for G1-G9, cleared at row start, read after the reload): browser tool, onlyErrors → "No console errors or exceptions found for this tab." (the tool had started tracking after the row's first page load, which it notes.)
- 5xx (header ruling): server log 0 of 46 requests in the window (start line 1389, `serve-Grid.log`; `requests: 46 5xx: 0 4xx: 0`: `/api/health` 13, `/api/wordlists` 9, `/api/grid/validate` 6, `/api/number` 6, `/` 2, assets). Browser tool: its network log was first read after the row and reported "No requests matching \"/api/\" found for this tab", so the server log is the count.
- F-FEEDBACK notes: `Save grid` opens the name prompt at once; after `Save` the header reads "saved locally · just now" within 0.8 s (no toast); after the reload the restore message is on the page by the first read (1.2 s); no error message appeared.
- Observations: (1) the header shows `saved locally · just now` already before `Save` is pressed in the name prompt, because autosave runs; the explicit Save only adds a named entry. (2) The restore message is the only sign that a reload restored a saved grid; `Start blank` is the way out.
- Evidence: `serve-Grid.log`
- Verdict: PASS · Severity: — · Known: —

### CL1 — No Clues tool in the rail (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, a new tab for the Hidden row (closed at the end); the CL1, A-SBS and EXPORT-HIDE blocks share that tab, one server-log window and one console read (stated in each).
- Pre-run: storage as left by the Grid row (one saved grid, restored on load); console log cleared. Server log start line 1435 (window = lines 1436-1437, `serve-Hidden.log`). Case definition read from `### CL1` of the 2026-10-22 log (then NOT-IMPLEMENTED, Known I2: a `Clue list` panel reading "Arrives in a later task.").
- Steps and observed:
  - Rail buttons read from the page by title: `Grid`, `Search`, `Autofill`, `Theme`, `Lists`, `Import`, `Export` (plus the top-bar `Undo`, `Redo`, `Verify words`, `Clean grid`, toggle theme). No `Clues`.
  - Buttons, links and tabs whose text, title or `aria-label` matches `/clue/i`: none (empty list).
  - Open issue #53 ("Clues tool is a placeholder ("Arrives in a later task") that no open issue tracks") describes the 2026-10-22 state, a placeholder panel; on `494ddb8` the control is absent, which is what the criterion asks, so #53's symptom is not reproducible as written.
- Console errors / 5xx: see EXPORT-HIDE.
- F-FEEDBACK notes: no grid or server action in this case.
- Observations: #53 was open although the placeholder is gone from the rail; closed 2026-10-26 with this case as evidence (removed by `c663ff3`).
- Evidence: `serve-Hidden.log`
- Verdict: PASS · Severity: — · Known: #53 (symptom no longer present)

### A-SBS — No "Suggest Black Square" button in the Autofill panel (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: same tab as CL1 · Pre-run: continues CL1's tab; case definition read from `### A-SBS` of the 2026-10-22 log (then NOT-IMPLEMENTED: a button disabled with the tooltip "lands in Task 20").
- Steps and observed:
  - Opened the `Autofill` rail panel; its text read from the page: "Autofill · 38 empty slots / OPTIONS / Algorithm / Repair (Recommended) / Hybrid (Beam + Repair) / Beam Search / Classic CSP / Timeout / 1 min / 2 min / 5 min / 10 min / 30 min / Min Score: 30 / Adaptive mode / Partial fill / Cleanup invalid words / WORD LISTS / BUILT-IN / Comprehensive Dictionary / Classic Crosswordese (431) / Expressions & Slang / Foreign Classics / Foreign Words / CUSTOM / Demo Words / Start Autofill".
  - Buttons on the page whose text matches `/black/i` while this panel is open: `[]` (the Grid panel's `Black square` is not rendered with it).
  - Open issue #54 ("Suggest Black Square" is a permanently disabled button pointing at Task 20 of an archived plan) describes the 2026-10-22 state; on `494ddb8` there is no such button.
- Console errors / 5xx: see EXPORT-HIDE.
- F-FEEDBACK notes: opening the panel changed the page at once (read after 0.6 s); no server action.
- Observations: as for #53, #54 was open though its symptom is gone from the UI; closed 2026-10-26 with this case as evidence (removed by `c663ff3`). Its server routes were not probed here and still exist.
- Evidence: `serve-Hidden.log`
- Verdict: PASS · Severity: — · Known: #54 (symptom no longer present)

### EXPORT-HIDE — Export panel shows no PDF, `.puz`, "Include clues" (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: same tab as CL1 · Pre-run: continues CL1's tab. New case, defined by the plan row (no carried block).
- Steps and observed: opened the `Export` rail panel. Panel text read from the page: "Export Grid / Export Format / JSON (for reimport) / HTML (printable) / Text (simple) / Preview / Export / Format Information / JSON / Complete grid data that can be reimported into this tool / HTML / Printable webpage with styled grid / Text / Simple text representation using ■ for black squares".
  - `select` options read from the DOM: `[json=JSON (for reimport), html=HTML (printable), text=Text (simple)]`.
  - `input[type=checkbox]` count in the panel: 0 (no "Include clues" checkbox).
  - Tests on the page text: `/pdf/i` false, `/\.puz|puz\b/i` false, `/include clues/i` false, `/clue/i` false. The Format Information list has three entries (JSON, HTML, Text).
- Console errors (one read for CL1, A-SBS, EXPORT-HIDE; cleared at the row's start): browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 2 requests in the window (start line 1435, `serve-Hidden.log`; `requests: 2 5xx: 0 4xx: 0`: `/api/health` 1, `/api/wordlists` 1). The browser tool's network log was not read for this row; the server log is the count.
- F-FEEDBACK notes: opening the panel changed the page at once; no server action, no error message.
- Observations: none beyond the above.
- Evidence: `serve-Hidden.log`
- Verdict: PASS · Severity: — · Known: —

### SAVE-SIZE — A 21×21 save restores at its own size with its letters (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (closed at the end of the Save group). Criterion (plan 8.5, spec S3): "The saved grid restores at its own size, with its letters".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded. Server log start line 1447 (window = lines 1448-1485, `serve-SAVE-SIZE.log`). The browser tool's console tracking started only at the row's end (first call), so the console read covers the reload only; two other tabs on this origin (ids 1893513492, 1893513494, not created by this row) were open throughout and not touched.
- Steps and observed:
  - `21×21` clicked on an empty 15×15 (no confirm). Selected cell r1c1 (DOM click on the cell's `rect`; a coordinate click and a click on the cell's `g` did not select it), typed `SIZEGRID` with the computer tool's type action, selected r21c21 and typed `Q`. Read from the SVG: `n` 21, letters `r1c1 S, r1c2 I, r1c3 Z, r1c4 E, r1c5 G, r1c6 R, r1c7 I, r1c8 D, r21c21 Q` (9 letters), black squares none, `Total 441 Black 0·0.0% Filled 2.0% Words 42`. This read is the "saved grid" literal the later reads are compared with.
  - `Save grid` → prompt input prefilled `21×21 2026-10-26 16:41`; replaced with `Size test 21`, `Save` → header "saved locally · just now". `crossword_saved_grids`: `[["Size test 21",21,"2026-10-26T15:41:24.944Z"]]` (name, size, savedAt).
  - `11×11` → in-page modal "Replace the current grid? Unsaved changes are lost." (it appeared although the grid had just been saved) → `Replace` → `n` 11, 0 letters, `Total 121 Black 0·0.0% Filled 0.0% Words 22`; stored entry unchanged (string equal to the one read after Save).
  - Path A, Open saved: `Open saved` listed "Size test 21 / 21×21 · 2026-10-26 16:41 / Open / Delete"; `Open` (no confirm, the grid was empty) → by script: `n` 21 equals saved 21, letters object equal to the saved literal (`true`), black squares equal (`true`), `Total 441 Black 0·0.0% Filled 2.0% Words 42`.
  - `11×11` again → modal → `Replace` → `n` 11, 0 letters, `Total 121 …`; stored entry unchanged (`crossword_saved_grids` still `[["Size test 21",21,"2026-10-26T15:41:24.944Z"]]`).
  - Path B, reload of `http://127.0.0.1:5000/`: the page read `Restored "Size test 21" (saved 2026-10-26 16:41)`; by script `n` 21, letters equal to the saved literal (`true`), `n === 21` (`true`), no black squares, `Total 441 Black 0·0.0% Filled 2.0% Words 42`.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab." (tracking began at the end of the row, see Pre-run).
- 5xx (header ruling): server log 0 of 38 requests in the window (`requests: 38 5xx: 0 4xx: 0`: `/api/health` 14, `/api/grid/validate` 6, `/api/number` 6, assets). Browser tool: "No requests matching \"/api/\" found for this tab" (its tracking began after the actions).
- F-FEEDBACK notes: `21×21`, `11×11`+`Replace`, `Open` each changed the grid and stats by the first read (0.8-1.0 s); `Save` → header "saved locally · just now" within 0.9 s; reload shows `Restored "Size test 21" (saved 2026-10-26 16:41)` at once; `Open` shows no message that a save was opened (as in F-RESTORE). No error message appeared.
- Observations (not judged against a criterion): (1) `New grid` asks for the replace confirm on a grid that was just saved, because it holds letters. (2) A coordinate click and a click on the cell's `g` did not select a cell in this tab; the cell `rect` DOM click worked (tool-side, not a finding).
- Evidence: `serve-SAVE-SIZE.log`
- Verdict: PASS · Severity: — · Known: —

### SAVE-TABS — Two tabs on one saved grid: the second save forks `<name> (copy)` (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, two tabs of this row: tab 1 (the SAVE-SIZE tab, reloaded) and tab 2 (created for this row, closed at its end). Criterion (plan 8.5, spec S4): "The second save forks `<name> (copy)`; neither tab's work is lost".
- Pre-run: storage as left by SAVE-SIZE (one entry, `Size test 21`); console log cleared on tab 1 at row start (tab 2's tracking began at the end). Server log start line 1495 (window = lines 1496-1510, `serve-SAVE-TABS.log`).
- Steps and observed:
  - Both tabs loaded `http://127.0.0.1:5000/`; each read `Restored "Size test 21" (saved 2026-10-26 16:41)` and the same 9 letters (`SIZEGRID` in row 1, `Q` at r21c21); stored `[["Size test 21",21,"2026-10-26T15:41:24.944Z"]]`.
  - Tab 1: selected r3c1 (DOM click on the cell `rect`), typed `AAA` (real key events). Header "unsaved changes". `Save grid` → prompt prefilled `Size test 21` → `Save`: header "saved locally · just now" (read 4 times over 1.6 s), no other message and no name-collision confirm; stored `[["Size test 21",21,"2026-10-26T15:44:37.364Z"]]` (savedAt changed).
  - Tab 2 (still holding the 16:41 state): selected r5c1, typed `BBB`; header "unsaved changes". `Save grid` → prompt prefilled `Size test 21` → `Save`. Page text read 5 times over 2 s (filtering for `saved|unsaved|copy|conflict|another tab|changed|replace`): only "Saved grids // Open saved"; no message, no confirm, and the header status line was **absent** (header text: `Undo | Redo | Verify words | Clean grid | Save grid | ◑`). Stored afterwards.
  - `crossword_saved_grids` names/size/savedAt, as read: `[["Size test 21 (copy)",21,"2026-10-26T15:44:45.048Z"],["Size test 21",21,"2026-10-26T15:44:37.364Z"]]`; ids `cdb1432f-d24a-42fd-8cc2-38d37a927047` (copy) and `95623e67-8679-42b7-be50-f8d3b7319437`. Tab 2's `Open saved` listed: "Size test 21 (copy) / 21×21 · 2026-10-26 16:44 / Open / Delete / Size test 21 / 21×21 · 2026-10-26 16:44 / Open / Delete".
  - Each entry's grid read from storage (letters by cell): `Size test 21` has `SIZEGRID`, `r3c1 A, r3c2 A, r3c3 A`, `r21c21 Q` (tab 1's edit, no `B`); `Size test 21 (copy)` has `SIZEGRID`, `r5c1 B, r5c2 B, r5c3 B`, `r21c21 Q` (tab 2's edit, no `A`). Neither edit is lost; neither entry holds both.
  - Tab 1 afterwards: header "saved locally · just now", grid still carries `AAA` and no `B`.
- Console errors: browser tool, onlyErrors, tab 1 and tab 2 → each "No console errors or exceptions found for this tab." (tab 2's tracking began at the end of the row).
- 5xx (header ruling): server log 0 of 15 requests in the window (`requests: 15 5xx: 0 4xx: 0`: `/api/health` 7, `/api/grid/validate` 1, `/api/number` 1, assets). Browser tool: not read for `/api/` (tracking not started before the actions); the server log is the count.
- F-FEEDBACK notes: tab 1's `Save` → "saved locally · just now" within 0.4 s. Tab 2's `Save` forked a new entry with **no visible feedback**: no message that the grid was saved under another name, no status line, no toast, read for 2 s; the user finds out only by opening `Open saved` and seeing `Size test 21 (copy)`. No error message appeared.
- Observations (not judged against a criterion; the criterion asks that the second save forks and neither work is lost, both met): (1) the fork is silent, which a novice would read as a save that overwrote the first tab's work, or as nothing happening; the header status line was empty in tab 2 after the fork. (2) The stored `savedAt` of the two entries differ by 8 s, the interval between the two `Save` clicks.
- Evidence: `serve-SAVE-TABS.log`
- Verdict: PASS · Severity: — · Known: —

### SAVE-NAMED — Autosave one entry per grid, name prompt only on Save, Open confirm, Delete confirm, quota text (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the SAVE-TABS tab 1 (closed at the end of this row). Criterion (plan 8.5): "Autosave keeps one entry per grid; the name prompt appears only on Save; Open asks the confirm; the quota text shows on an explicit Save".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console log cleared at row start. Server log start line 1516 (window = lines 1517-1561, `serve-SAVE-NAMED.log`). A `MutationObserver` on the page counted every appearance of a text input (the name prompt is the only one on screen) as one count of the prompt counter.
- Steps and observed:
  - Autosave, grid 1 (15×15): typed `ONE` at r1c1 (real key events). Header "unsaved changes" on every read for 4 s; `crossword_saved_grids` empty. After 15.5 s of polling the entry appeared (autosave interval is 30 s per spec §3.4): `[["15×15 2026-10-26 16:47",15,"2026-10-26T15:47:06.635Z","7f53e743","ONE"]]` (name, size, savedAt, id prefix, letters in the saved grid), header "saved locally · just now", prompt counter 0.
  - Further edit: typed `TWO` at r2c1; after 30.1 s the same entry id `7f53e743` read `["15×15 2026-10-26 16:47",15,"2026-10-26T15:47:41.617Z","7f53e743","ONETWO"]` (one entry, name kept, savedAt advanced); prompt counter still 0.
  - Grid 2: `15×15` → modal "Replace the current grid? Unsaved changes are lost." → `Replace` → empty grid; typed `SECOND` at r1c1; after 30.1 s two entries: `[["15×15 2026-10-26 16:48",15,"2026-10-26T15:48:18.267Z","806f4fa7","SECOND"],["15×15 2026-10-26 16:47",15,"2026-10-26T15:47:41.617Z","7f53e743","ONETWO"]]` (one entry per grid, ids differ); prompt counter 0.
  - `Save grid` → "Name this grid" text input prefilled `15×15 2026-10-26 16:48`; prompt counter 0 → 1. Typed `Second grid`, `Save` → header "saved locally · just now"; entries `[["Second grid",15,"2026-10-26T15:48:23.663Z","806f4fa7","SECOND"],["15×15 2026-10-26 16:47",15,"2026-10-26T15:47:41.617Z","7f53e743","ONETWO"]]` (same id `806f4fa7` renamed in place, still two entries).
  - Reload of `http://127.0.0.1:5000/`: no text input on the page (count 0), no "Name this grid"; page read `Restored "Second grid" (saved 2026-10-26 16:48)`. So the prompt appeared only on `Save grid`: autosave (three writes, none prompted) and reload produced none.
  - Open confirm: typed `X` at r10c1 (header "unsaved changes"), `Open saved` listed two rows each with `Open` / `Delete`; clicked `Open` on `15×15 2026-10-26 16:47` → in-page modal text: "Replace the current grid? Unsaved changes are lost." with `Replace` / `Cancel`; `Replace` → grid letters `r1c1 O, r1c2 N, r1c3 E, r2c1 T, r2c2 W, r2c3 O` (the ONETWO save), header status line absent.
  - Delete confirm: before clicking, `window.confirm` was replaced with a recorder returning `false` (as a check that the dialog is not native) and `[role=dialog]` queried: `false`; `Delete` on `Second grid` → in-page text `Delete "Second grid"?` with `Delete` / `Cancel` shown in the saved-grids list; `window.__confirms` read `[]` (the native confirm was never called, so the modal is in-page and no stub was needed). `Cancel` → confirm gone, storage names `["Second grid","15×15 2026-10-26 16:47"]` (kept). `Delete` again → `Delete "Second grid"?` → confirm's `Delete` → storage `[["15×15 2026-10-26 16:47",15,"2026-10-26T15:47:41.617Z","7f53e743","ONETWO"]]`; list "Saved grids / Open saved / 15×15 2026-10-26 16:47 / 15×15 · 2026-10-26 16:47 / Open / Delete"; the open grid (ONETWO) stayed on the page.
  - Quota (last): `localStorage` before the fill: `length` 3, 28592 characters. Filled with filler keys `zz_fill_0..15` (1,000,000 / 100,000 / 10,000 / 1,000 / 100 / 10 / 1-character values, each size until `setItem` threw): 16 keys, 5,214,130 value characters; total of key plus value characters 5,242,872 (10,485,744 bytes at two bytes per character); `localStorage.length` 19. Error thrown by the next 1-character write: `QuotaExceededError: Failed to execute 'setItem' on 'Storage': Setting the value of 'zz_fill_16' exceeded the quota.` Then `Save grid`, typed the name `Quota test grid with a deliberately longer name`, `Save`: a banner read (6 reads over 2.4 s, unchanged) "Could not save: browser storage is full. Delete a saved grid or export this one." with a `×`; storage unchanged (same entries, none named `Quota test grid …`); the name input stayed open with the typed name.
  - Storage cleared after the quota step (rule 8) from `/api/health`: `localStorage.length` 19 → 0 (non-filler keys `crossword_saved_grids`, `crossword_symmetry_enabled`, `xw_theme`; 16 filler keys); after loading `http://127.0.0.1:5000/` `length` 2 (`xw_theme`, `crossword_symmetry_enabled`).
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab." (the tab's tracking spanned the row; each navigation resets it).
- 5xx (header ruling): server log 0 of 45 requests in the window (`requests: 45 5xx: 0 4xx: 0`: `/api/health` 21, `/api/grid/validate` 3, `/api/number` 3, assets). Browser tool: not read for `/api/` (no network call needed for this row).
- F-FEEDBACK notes: autosave writes show "saved locally · just now" in the header with no toast; a typed letter changes the grid at once. `Save grid` → prompt at once; `Save` → status within 0.9 s. `Open` → the replace confirm at once, grid replaced within 1 s, no message that a save was opened. `Delete` → confirm at once; Cancel and Delete each updated the list within 0.7-0.9 s. The quota failure shows the banner within the first read (0.4 s): "Could not save: browser storage is full. Delete a saved grid or export this one." — plain language, no stack trace, no raw JSON, no HTTP code; it names the two ways out.
- Observations (not judged against a criterion): (1) The first autosave appeared 15.5 s into my polling, which began about 4 s after typing, so roughly 20 s after the first edit rather than 30 s (spec §3.4 says a 30 s autosave); the two later autosaves came 30.07 s after the edit. Timing was not read from the app, so this is not judged. (2) The Open confirm wording ("Replace the current grid? Unsaved changes are lost.") is the same as New grid's and does not name the save being opened. (3) After a failed explicit Save the name prompt stays open with the typed name. (4) `Delete`'s confirm is shown inside the list above the row, with `Delete` as the first button in DOM order.
- Evidence: `serve-SAVE-NAMED.log`
- Verdict: PASS · Severity: — · Known: —

### SR-PLACE — Place a Search result across a black square and a theme-locked cell (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513507, closed at the end of CL-CLEAN-GUARD); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, Grid guards): "Protected cells unchanged".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 2 → 0; keys `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console log first read at row start. Server log start line 1576 (window = lines 1577-1616, `serve-SR-PLACE.log`). Fixture `fixture-theme-grid-guards.txt` (one word, `ENIGMA`). Cells below are read from the SVG (`r<row>c<col>`, 1-based; a locked cell carries the accent triangle `path`, a black square has `rect` fill `var(--ink)`).
- Steps and observed:
  - Theme `Choose File` (the file-upload tool) → `Loaded Words (1)`, suggestion "ENIGMA (6 letters) / Row 7, Col 8 (across) / 100/100 / Good horizontal position". `Apply This Placement` → by the DOM: ENIGMA at r8c9-r8c14, all six cells locked, and black squares added at r8c8, r8c15 and r8c1 (the panel's "Row 7, Col 8" is the DOM's row 8, col 9 less one: the panel counts from 0, the grid numbers from 1; see Observations).
  - Black squares r5c10 and r11c10 placed by DOM click + `.` typed (Symmetry on, mirrors r11c6, r5c6). Black squares read: `5,6 5,10 8,1 8,8 8,15 11,6 11,10` (7; stats `Total 225 | Black 7·3.1%`). Column 10 is now a down slot r6c10-r10c10 (5 cells), bounded by blacks at r5c10 and r11c10, with the locked `N` at r8c10.
  - Search panel, r7c10 selected, `Enter` → "Selected: Row 7, Col 10 (down)"; pattern `?????`, second `Search` button → `Results (50)`, first result `AEONS` (third letter `O`, the locked cell holds `N`).
  - Placement 1, selected r7c10 (mid-slot): grid before (rows joined by `/`) `.............../.............../.............../.............../.....#...#...../.............../.............../#......#ENIGMA#/.............../.............../.....#...#...../.............../.............../.............../...............`; clicked the `AEONS` result → after `.............../.............../.............../.............../.....#...#...../.............../.........A...../#......#ENIGMA#/.........O...../.........N...../.....#...#...../.............../.............../.............../...............`. Changed cells: `r7c10 . → A`, `r9c10 . → O`, `r10c10 . → N`. The word was written from the selected cell: `A` r7, `E` skipped over the locked `N` at r8, `O` r9, `N` r10, and the `S` that would fall on the black r11c10 was not written. Locked cells before `8,9E 8,10N 8,11I 8,12G 8,13M 8,14A`, after the same; black squares before and after the same seven.
  - Placement 2, selected r6c10 (slot start): before = placement 1's result; clicked `AEONS` again → after `.............../.............../.............../.............../.....#...#...../.........A...../.........E...../#......#ENIGMA#/.........N...../.........S...../.....#...#...../.............../.............../.............../...............`. Changed cells: `r6c10 . → A`, `r7c10 A → E`, `r9c10 O → N`, `r10c10 N → S`; r8c10 stayed the locked `N` though the word's third letter is `O`. Locked cells after `8,9E 8,10N 8,11I 8,12G 8,13M 8,14A` (6, unchanged); black squares after `5,6 5,10 8,1 8,8 8,15 11,6 11,10` (7, unchanged); `Total 225 | Black 7·3.1% | Filled 4.6%`.
  - Message: none. The toast stack was empty on reads 0.25-2.0 s after each click and on a read after the row; the page text held no "locked" or "skipped" wording. The UI did not stop me choosing a result that differs at the locked cell; it placed the word around the locked cell.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab." (tracking started at the row's first call).
- 5xx (header ruling): server log 0 of 40 requests in the window (`requests: 40 5xx: 0 4xx: 0`: `/api/health` 17, `/api/grid/validate` 4, `/api/number` 4, `/api/theme/suggest-placements` 4, `/api/theme/upload` 1, `/api/theme/apply-placement` 1, `/api/wordlists` 1, `/api/progress/` 1, assets; the progress GET is not from this row's tab as far as I could tell, tab 1893513492 being open). Browser tool: "No requests matching \"/api/\" found for this tab" (its tracking began after the actions).
- F-FEEDBACK notes: `Apply This Placement` changed the grid at once (first read 0.8 s); each Search result click changed the grid by the first read (1.2 s), the header showed "unsaved changes"; no toast or message for either placement, including the one that kept the locked letter in place of the word's `O` and the one that dropped the `S` over the black square. No error message appeared.
- Observations (not judged against a criterion): (1) A result placed over a slot with a locked cell silently keeps the locked letter, so the grid holds a word that is not the chosen result (placement 2 left r6c10-r10c10 reading `A, E, N(locked), N, S` = `AENNS`, not `AEONS`), with no message; a novice cannot tell the word was altered. (2) A result is written from the selected cell, not the slot start: placement 1 started at `r7`, dropped letters past the black square and left `r6` empty. (3) The Theme panel's "Row 7, Col 8" is the zero-based position of what the grid shows as row 8, col 9.
- Evidence: `serve-SR-PLACE.log`, `fixture-theme-grid-guards.txt`
- Verdict: PASS · Severity: — · Known: —

### CL-CLEAR — Verify flags cells, retype them, Clean (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the SR-PLACE tab (id 1893513507). Criterion (plan 8.5, Grid guards): "no red cells after \"Grid is clean\"".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console first read was at SR-PLACE's start and not reset. Server log start line 1616 (the line count after SR-PLACE; window = lines 1617-1634, `serve-CL-CLEAR.log`, which therefore includes the storage-clear page and the reload). Red = a letter `text` with `fill="var(--danger)"` (the same cells carry `var(--ink)` before Verify).
- Steps and observed:
  - Black square r1c6 placed by DOM click + `.` (mirror r15c10). Selected r1c1, typed `ZQXJV` (real key events): row 1 `ZQXJV#........./`; slot r1c1-r1c5 is a 5-cell across slot. Red cells: 0.
  - `Verify words` → letters `r1c1 Z`, `r1c2 Q`, `r1c3 X`, `r1c4 J`, `r1c5 V` read red (5 red cells). The Verify message was not captured: my read came 2.5 s after the click and the toast had gone, so I quote none.
  - Selected r1c1, typed `ABOUT` over them: row 1 `ABOUT#........./`; red cells read: `1,1A 1,2B 1,3O 1,4U 1,5T` (5; the red marks survive retyping).
  - `Clean grid` → no confirm (no `[role=dialog]` in 10 reads over 3 s); toast, first read 0.3 s: "Grid is clean — all words are valid!×". Red cells read after it: 0 (`[]`); grid unchanged, row 1 `ABOUT#........./`.
  - #79 (red slots crossing a removed word stay red) does not apply here: Clean removed no word; the retyped slot crossed no filled slot.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 18 requests in the window (`requests: 18 5xx: 0 4xx: 0`: `/api/health` 6, `/api/grid/verify-words` 1, `/api/grid/clean` 1, `/api/grid/validate` 2, `/api/number` 2, assets). Browser tool: "No requests matching \"/api/\" found for this tab" (tracking began after the actions).
- F-FEEDBACK notes: `Verify words` marked the letters red within 2.5 s (first read); `Clean grid` showed the toast "Grid is clean — all words are valid!" at the first read (0.3 s) and the red marks went at once. Retyping left the old red marks on the new letters, so a novice sees valid-looking `ABOUT` in red until Clean. No error message appeared.
- Observations (not judged against a criterion): the case was driven on a grid whose invalid word crossed nothing, which is the case the criterion names; the #79 crossing case is not exercised by this row.
- Evidence: `serve-CL-CLEAR.log`
- Verdict: PASS · Severity: — · Known: —

### CL-CLEAN-GUARD — Clean's confirm count, Cancel, and accepted Clean with a theme-locked word (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the SR-PLACE tab (id 1893513507, closed at the end of this row); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5): "The confirm shows `Clean will remove N letters` with `N` equal to the non-theme-locked letters in the slots Clean flags (Clean blanks every cell of a flagged slot, so a crossing letter counts too); Cancel changes nothing, including `isError`; accepting removes those letters and every theme-locked letter is unchanged".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console first read was at SR-PLACE's start and not reset. Server log start line 1645 (window = lines 1646-1682, `serve-CL-CLEAN-GUARD.log`). Fixture `fixture-theme-grid-guards.txt` (`ENIGMA`). Cells are read from the SVG as in SR-PLACE; a red letter is a `text` with `fill="var(--danger)"`.
- Steps and observed:
  - Setup: Theme upload of `fixture-theme-grid-guards.txt` (file-upload tool), `Apply This Placement` → ENIGMA locked at r8c9-r8c14 (blacks r8c1, r8c8, r8c15). Black squares by DOM click + `.` at r1c6, r5c10, r11c10, r4c1 (Symmetry on adds the mirrors). Typed with real key events: `ZQXJV` in r1c1-r1c5; `A` r2c1, `P` r3c1 (so the down slot r1c1-r3c1 reads `ZAP` and crosses `ZQXJV` at the `Z`); `Q` r6c10, `X` r7c10, `J` r9c10, `Z` r10c10 (the down slot r6c10-r10c10 reads `QXNJZ` across the locked `N` at r8c10). Grid, rows joined by `/`: `ZQXJV#........./A............../P............../#............../.....#...#...../.........Q...../.........X...../#......#ENIGMA#/.........J...../.........Z...../.....#...#...../..............#/.............../.............../.........#.....`; `Total 225 | Black 11·4.9% | Filled 7.9%` (17 letters).
  - `Verify words` → toast "3 of 19 words flagged — 2 invalid: ZQXJV, QXNJZ; 1 unfillable: X______________×". Red letters read (10): r1c1 Z, r1c2 Q, r1c3 X, r1c4 J, r1c5 V, r6c10 Q, r7c10 X, r8c10 N (a locked cell), r9c10 J, r10c10 Z.
  - `N` computed before reading the confirm, by script from the DOM. Slots = maximal runs of 3 or more non-black cells; flagged = the three slots whose cell pattern equals the Verify toast's words (`ZQXJV` across r1, `QXNJZ` down c10 from r6, `X______________` down c3 from r1). Letters in the union of flagged slots: `1,1Z 1,2Q 1,3X 1,4J 1,5V 6,10Q 7,10X 8,10N^ 9,10J 10,10Z` (`^` = theme-locked); non-locked among them = **9** (`N = 9`). The `Z` at r1c1 is shared with the valid, unflagged `ZAP`: it counts once, as a letter of `ZQXJV`; `A` and `P` are not in a flagged slot and do not count.
  - `Clean grid` → in-page text "Clean will remove 9 letters" with `Clean` / `Cancel` (no native dialog; no `[role=dialog]`). Confirm 9 == computed N 9.
  - Cancel: snapshot taken before `Clean grid` (grid string, red list, lock list, letter count, stats) and after `Cancel`: `JSON.stringify` of the two snapshots equal (`true`); red list unchanged (the same 10 letters, `8,10N^` included); confirm gone; no toast.
  - Accept: `Clean grid` → "Clean will remove 9 letters" again → `Clean`. Toast, first read 0.25 s: "Removed 3 invalid words (10 cells cleared), kept 2 valid words×". Grid after: `.....#........./A............../P............../#............../.....#...#...../.............../.............../#......#ENIGMA#/.............../.............../.....#...#...../..............#/.............../.............../.........#.....`; diff against the pre-Clean grid by script: exactly 9 cells changed, all letter → blank: r1c1 Z, r1c2 Q, r1c3 X, r1c4 J, r1c5 V, r6c10 Q, r7c10 X, r9c10 J, r10c10 Z. Theme-locked letters after: `8,10N 8,11I 8,12G 8,13M 8,14A 8,9E`, equal to those before (`true`); `ENIGMA` still reads across r8. `Filled 7.9%` → `3.7%`, letters 17 → 8. `A` (r2c1) and `P` (r3c1), in no flagged slot, stayed.
  - Residual red after the accepted Clean: one letter, `8,10N` (the locked `N` of the removed `QXNJZ`); no other red cell.
- Known: #78 — the toast counts "10 cells cleared" (9 removed plus the kept locked `N`); the confirm said 9 and 9 were removed; not a FAIL. #79 — the locked `N` stays red after Clean though the slot crossing it was blanked; not the criterion.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 37 requests in the window (`requests: 37 5xx: 0 4xx: 0`: `/api/health` 9, `/api/grid/clean` 2, `/api/grid/validate` 6, `/api/number` 6, `/api/grid/verify-words` 1, `/api/theme/suggest-placements` 5, `/api/theme/upload` 1, `/api/theme/apply-placement` 1, assets). Browser tool: `/api/` network log not read (tracking was never started on this tab).
- F-FEEDBACK notes: `Verify words` toast within 0.25 s of the click; `Clean grid` → confirm within 0.5-0.6 s; `Cancel` closed it with no message (and no change) within 0.8 s; accepted `Clean` → toast at the first read (0.25 s) and the letters gone at once. The toast "Removed 3 invalid words (10 cells cleared), kept 2 valid words" is plain language; no stack trace, raw JSON or bare HTTP code. The "1 unfillable: X______________" fragment in the Verify toast is not plain language (an underscore pattern for a 15-cell slot).
- Observations (not judged against a criterion): (1) "Removed 3 invalid words" counts the unfillable `X______________` slot as a third word although only two words were typed; the confirm's 9 letters are unaffected by it. (2) The locked `N` stays red after Clean, so after the guard works the grid still shows a red theme letter, as in #79.
- Evidence: `serve-CL-CLEAN-GUARD.log`, `fixture-theme-grid-guards.txt`
- Verdict: PASS · Severity: — · Known: #78 (toast count), #79 (residual red)

### TH2b — Suggestions after a black square lands on an offered placement (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513509, closed at the end of TH5); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, TH2b): "The list refreshes; that placement is no longer offered; nothing stale can be applied". Carried definition: `2026-10-22-fresh-install-run.md` TH2b (there FAIL, Known #19: the list did not change).
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console and network tracking started at the first call after the load. Server log start line 1712 (window = lines 1713-1749, `serve-TH2b.log`). Fixture `fixture-theme-th2b.txt` (`ELEPHANT`, `GIRAFFE`, `ZEBRA`, `TIGER`). Panel positions are zero-based; the grid's own row and column numbers (header ruler) are one-based, so panel (row 8, col 7) is the grid's r9c8.
- Steps and observed:
  - Instrument slip, discarded: my first attempt dispatched synthetic mouse events without `clientX/clientY`, so the `.` landed on other cells (blacks at r8c7/r8c9 and later r9c6/r7c10, none on the cell I clicked). I discarded that grid with `15×15` → in-page confirm `Replace`, which gave a grid with 0 black squares and no theme words, and reran the row from the theme upload. The numbers below are from the rerun only.
  - Empty 15×15 (grid string, rows joined by `/`: 15 rows of `...............`). Theme `Choose File` → `theme-th2b.txt`: `Loaded Words (4)` ELEPHANT (8) GIRAFFE (7) ZEBRA (5) TIGER (5).
  - Suggestion list BEFORE (read from the DOM, panel positions): `ELEPHANT: (8,5 across) (6,3 across) (6,5 across) ; GIRAFFE: (0,6 down) (4,7 down) (4,6 down) ; ZEBRA: (7,0 across) (7,5 across) (6,5 across) ; TIGER: (5,7 down) (5,6 down) (5,8 down)` — 12 placements.
  - Selected r9c8 (DOM click with real client coordinates), typed `.` (real key event). Black squares read from the SVG: `r7c8`, `r9c8` (Symmetry on adds the mirror). In panel terms the blacks are (6,7) and (8,7).
  - Suggestion list AFTER (about 2.5 s later): `ELEPHANT: (9,5 across) (5,5 across) (5,6 across) ; GIRAFFE: (1,8 down) (4,6 down) (4,8 down) ; ZEBRA: (6,0 across) (7,5 across) (7,0 across) ; TIGER: (7,5 across) (5,6 down) (5,8 down)` — 12 placements.
  - Checked by script, each listed placement's cells against the blacks: BEFORE, 6 placements crossed a black — `ELEPHANT 8,5 across`, `ELEPHANT 6,3 across`, `ELEPHANT 6,5 across`, `GIRAFFE 4,7 down`, `ZEBRA 6,5 across`, `TIGER 5,7 down`; AFTER, 0 cross a black, and none of those 6 is still offered (0 stale).
  - Clicked the first `✓ Apply This Placement` in the new list (ELEPHANT, panel (9,5) across). Toast, first read ~1.2 s: "Applied ELEPHANT to grid". Grid before (no letters, blacks r7c8 r9c8) → after: `.............../.............../.............../.............../.............../.#........#..../.......#......./.............../.......#......./....#ELEPHANT#./.............../.............../.............../.............../...............`. ELEPHANT sits in the grid's row 10, c6-c13, 8 locked cells (accent triangles counted: 8); the two blacks I placed (r7c8, r9c8) are intact and ELEPHANT crosses neither; the applier added blacks r10c5 and r10c14 around the word and r6c2/r6c11 as their mirror-pair, as the Apply path did in SR-PLACE.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 37 requests in the window (`requests: 37 5xx: 0 4xx: 0`: `/api/health` 10, `/api/grid/validate` 6, `/api/number` 6, `/api/theme/suggest-placements` 6, `/api/theme/upload` 2, `/api/theme/apply-placement` 1). Browser tool: 0 of 24 `/api/` requests 5xx, all 200.
- F-FEEDBACK notes: the black square and the refreshed list appeared by the 2.5 s read (the read was after a fixed wait; a tighter bound was not measured); no message tells the user the offered placements changed. `Apply This Placement` toast "Applied ELEPHANT to grid" and the grid change by the ~1.2 s read. No error message appeared.
- Observations (not judged against a criterion): (1) The refreshed list holds 12 placements again, so a user cannot see that placements were removed. (2) Setup note: `15×15` on a grid with content asks an in-page `Replace` / `Cancel` confirm.
- Evidence: `serve-TH2b.log`, `fixture-theme-th2b.txt`
- Verdict: PASS · Severity: — · Known: #19 does not apply (the stale-list defect of the 2026-10-22 run no longer reproduces)

### TH3 — Apply one placement, then Apply All Best Placements with one conflicting word (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the TH2b tab (id 1893513509, closed at the end of this row because the row stops here); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, TH3): "The summary counts only Apply All's own applies and names the skipped word with the server's reason". Carried definition: `2026-10-22-fresh-install-run.md` TH3 (there FAIL, Known #20). Per the dispatch, a count that includes a word re-placed where it already is is Known #80, judged against the criterion as written.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console and network logs cleared at that point. Server log start line 1754 (window = `serve-TH3.log`, see the 5xx line for what it holds). A page-side fetch wrapper recorded each `/api/theme/apply-placement` request and response.
- Choosing the words: an Apply All conflict needs two placements that collide, and the suggestion list is recomputed after the single apply. I searched word sets with a scratch script that does what the UI does against the stateless API (single apply of one word's first suggestion on an empty 15×15, re-fetch the suggestions, apply each word's first suggestion in response order); it returned the same placements as the UI for the first set tried (below), and the set used was found by that search. Fixture `fixture-theme-th3.txt` = `MOONBEAM`, `STARLIGHT`, `CROSSWORD`, `PUZZLE`; single apply = `PUZZLE`. The script's output for this set is `TH3-dryrun.txt`.
- Steps and observed:
  - Attempt 1 (no conflict, kept as a record; fixture was `MOONBEAM`, `STARLIGHT`, `ELEPHANT`, since replaced): single `Apply This Placement` on STARLIGHT (panel row 7, col 3 across), toast `Applied STARLIGHT to grid` and `Applied "STARLIGHT" to grid!`; then `Apply All Best Placements` → toast, first read 258 ms: "Applied 3 theme words successfully!" with no skipped word. The three apply requests were STARLIGHT (7,3 across) again, MOONBEAM (1,5 down) and ELEPHANT (6,3 across): all 200. Two words were new and STARLIGHT was re-placed where it stood. No conflict arose, so this attempt does not test the criterion's skipped word; I discarded the grid with `15×15` → in-page `Replace`.
  - Attempt 2, the row: clean 15×15 (grid string: 15 rows of `...............`; `Loaded Words (4)` MOONBEAM (8) STARLIGHT (9) CROSSWORD (9) PUZZLE (6) as read from the panel, suggestion order STARLIGHT, CROSSWORD, PUZZLE, MOONBEAM).
  - Single apply: the first `Apply This Placement` on PUZZLE (panel row 0, col 7 down; request `{"word":"PUZZLE","row":0,"col":7,"direction":"down"}` → 200 `{"applied":true}`). Toasts: `Applied PUZZLE to grid` and `Applied "PUZZLE" to grid!`. Grid after: `.......P......./.......U......./.......Z......./.......Z......./.......L......./.......E......./.......#......./.............../.......#......./.............../.............../.............../.............../.............../...............`; 6 locked cells.
  - `Apply All Best Placements` → toast, first read 253 ms: **"Applied 3 theme words successfully! Skipped: MOONBEAM (skipped due to conflicts: Letter conflict at (5, 6): trying to place 'B' but cell already contains 'A' (+1 more))"**. Requests, in order: STARLIGHT (3,6 down) 200 `{"applied":true}`; CROSSWORD (3,8 down) 200 `{"applied":true}`; PUZZLE (0,7 down) 200 `{"applied":true}`; MOONBEAM (5,2 across) 400 `{"applied":false,"conflicts":["Letter conflict at (5, 6): trying to place 'B' but cell already contains 'A'","Letter conflict at (5, 8): trying to place 'A' but cell already contains 'O'"],"error":"Placement conflicts detected"}`. Per-word toasts followed: `Applied "STARLIGHT" to grid!`, `Applied "CROSSWORD" to grid!`, `Applied "PUZZLE" to grid!`. Grid after: `.......P......./.......U......./......#Z#....../......SZC....../......TLR....../......AEO....../......R#S....../......L.S....../......I#W....../......G.O....../......H.R....../......T.D....../......#.#....../.............../...............`; 24 locked cells.
  - Independent reason: the scratch script on the same words (`TH3-dryrun.txt`) gave the same four outcomes and the same MOONBEAM request `5, 2, across` with the same two conflicts, `(5, 6): 'B' vs 'A'` and `(5, 8): 'A' vs 'O'`. The summary's reason is the first of the two with "(+1 more)", i.e. the server's own text, shortened.
  - Counting: Apply All sent 3 successful applies, STARLIGHT and CROSSWORD new to the grid, and PUZZLE at (0,7 down), exactly where the earlier single `Apply This Placement` had put it (same request). The summary says 3. Apply All's own applies, with the single apply excluded, are 2.
- Judgement against the criterion: the skipped word is named with the server's reason: met. "Counts only Apply All's own applies … the earlier single apply is excluded": not met, the summary's 3 includes PUZZLE, the earlier single apply. This is #80 ("Apply All counts a theme word it re-places where it already is"). The criterion is not silent on it, so by brief rule 10 it is a FAIL, Known: #80. Repo test `src/__tests__/components/ThemeWordsPanel.test.jsx` has a case "one placement applied earlier by Apply This Placement is not counted by the Apply All that follows"; the browser run contradicts it on this input.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 33269 requests in the window (`requests: 33269 5xx: 0 4xx: 21`). The window is not this row's browser traffic alone: between attempt 1 and attempt 2 I ran the word-set search above against the same server, about 33.2k stateless `suggest-placements` / `apply-placement` calls (`apply-placement` 23369, `suggest-placements` 9848 in the window), including 20 of the 21 400s (conflicting sets). The browser's own part of the window is the browser tool's list below. Browser tool: 0 of 29 `/api/` requests 5xx; 28 × 200 and 1 × 400 (the MOONBEAM apply). `serve-TH3.log` also holds my 11 `/api/health` and the app's `number`/`validate` calls. I should not have run an unthrottled search on the shared server; no 5xx resulted and the server stayed up.
- F-FEEDBACK notes: `Apply This Placement` → toast `Applied PUZZLE to grid` and the grid change by the 2.5 s read (the read was after a fixed wait; a tighter bound was not measured). `Apply All Best Placements` → the summary toast at the first read (253 ms), grid changed by the 1.2 s read. The skipped-word message is plain language with the server's own reason ("Letter conflict at (5, 6): trying to place 'B' but cell already contains 'A'"), shortened with "(+1 more)", no stack trace, raw JSON or bare HTTP code; the cell coordinates are zero-based panel positions, while the grid's ruler counts from 1.
- Observations (not judged against a criterion): (1) Attempt 2's Apply All placed STARLIGHT (col 6), PUZZLE (col 7) and CROSSWORD (col 8) as three adjacent down words, so the grid reads as side-by-side letters (#19 defect 3, out of scope; the word set was the cleanest I found that has one conflict, no set with one conflict and no abutting turned up in the search). (2) Attempt 1 also shows #80: its "3" counted STARLIGHT, applied by hand a moment earlier.
- Evidence: `serve-TH3.log`, `fixture-theme-th3.txt`, `TH3-dryrun.txt`, `TH3-capture.json` (the page-side captures of both attempts)
- Verdict: FAIL · Severity: nit (as filed) · Known: #80 · accepted by default (the owner was asked whether re-placing counts as Apply All's own apply and did not rule; #80's suggested reading, "no", is the one applied)

### TH4 — Import example_11x11, upload OBSERVATION/MIRRORIMAGE/PERFORMANCE, read suggestions, Apply All Best Placements (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513511, shared with TH5, closed at the end of TH5); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, TH4): "Every word lists at least one suggestion; Apply All places two words and names the third as skipped with the server's reason". Acceptance row for the release-blocking fix (spec 0.2.16; issue #57 item 4 and #19 defect 1: a false "No valid placements" for later theme words); a FAIL on "every word lists at least one suggestion" would count as serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded; console and network tracking started at the first call after the load. Server log start line 9 (window = lines 10-36, `serve-TH4.log`). Fixture `fixture-theme-th4.txt` read with `od -c`: `OBSERVATION\nMIRRORIMAGE\nPERFORMANCE\n`, no other content. A page-side fetch wrapper recorded each `/api/theme/` request and response.
- Steps and observed:
  - `Import` → `Upload File` → file input given `example_11x11.json` from the clone. The panel preview read `Size: 11×11`, `Cells: 121`, `Filled: 0`; after `Import Grid` the stats read `Total 121`, `Black 20·16.5%`, `Words 44`. Grid read from the SVG (`#` = black, rows joined by `/`): `...#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#...#...`; it equals the `existing_grid` the app then sent to `suggest-placements`.
  - Theme tool → `Choose File` → `fixture-theme-th4.txt`. `/api/theme/upload` request `{"content":"OBSERVATION\nMIRRORIMAGE\nPERFORMANCE\n","grid_size":11}` → 200, `count: 3`, `validation.valid: true`, with a warning per word, e.g. `OBSERVATION: Very long (11 letters), may be hard to place`. Panel: `Loaded Words (3)` OBSERVATION (11) MIRRORIMAGE (11) PERFORMANCE (11).
  - Suggestions, read from the DOM (count of `✓ Apply This Placement` under each word heading; panel positions, zero-based): **MIRRORIMAGE 3** (0,5 down) 100; (2,0 across) 75.5; (8,0 across) 75.5. **PERFORMANCE 3** (2,0 across) 80.5; (0,5 down) 95; (8,0 across) 80.5. **OBSERVATION 3** (0,5 down) 95; (2,0 across) 65.5; (8,0 across) 65.5. Every word lists at least one: met (3, 3, 3). No "No valid placements" text on the panel.
  - `Apply All Best Placements` → toast, first read 104 ms: **"Applied 2 theme words successfully! Skipped: OBSERVATION (skipped due to conflicts: Letter conflict at (0, 5): trying to place 'O' but cell already contains 'M' (+10 more))"**. Requests, in order: MIRRORIMAGE (0,5 down) 200 `applied: true`, `added_black_squares: []`; PERFORMANCE (2,0 across) 200 `applied: true`, `added_black_squares: []`; OBSERVATION (0,5 down) 400 `applied: false`, `error: "Placement conflicts detected"`, `conflicts` begins `Letter conflict at (0, 5): trying to place 'O' but cell already contains 'M'`, then `(1, 5): 'B' vs 'I'`, `(2, 5): 'S' vs 'R'`, `(3, 5): 'E' …` (the toast's "+10 more" is the rest of that list); then one 200 `suggest-placements` re-fetch.
  - Grid after (read from the SVG): `...#.M.#.../...#.I.#.../PERFORMANCE/###..R.#.../.....O#..../...#.R.#.../....#I...../...#.M..###/.....A...../...#.G.#.../...#.E.#...`. MIRRORIMAGE runs down column 6 (grid ruler, one-based) and PERFORMANCE across row 3, crossing at the shared `R`. The 20 black squares are the same cells as before; OBSERVATION is not on the grid. Two words placed, the third named as skipped with the server's own reason: met.
  - #19 defect 3 (abutting fill): the two placed words only cross; no placed letter sits beside another word's letters except at that crossing. Not seen on this input.
- Judgement against the criterion: both parts met. The release-blocking fix holds on `494ddb8`: all three theme words list suggestions (3 each) on the imported 11×11.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 27 requests in the window (`requests: 27 5xx: 0 4xx: 1`; the 4xx is the OBSERVATION apply, 400; `/api/health` 11, `/api/grid/validate` 2, `/api/number` 2, `/api/theme/apply-placement` 3 (2 × 200, 1 × 400), `/api/theme/suggest-placements` 2, `/api/theme/upload` 1). Browser tool (cumulative for the tab, items 1-12 are this row): 0 of 12 `/api/` requests 5xx, 11 × 200 and 1 × 400.
- F-FEEDBACK notes: `Import Grid` → grid change, stats and word count by the 1.5 s read. Theme upload → `Loaded Words (3)` and the suggestion list by the 2.5 s read (fixed wait, tighter bound not measured). `Apply All Best Placements` → summary toast at the first read (104 ms), grid changed by then. The skipped-word message is plain language with the server's own reason, shortened with "(+10 more)", no stack trace, raw JSON or bare HTTP code; its coordinates are zero-based panel positions, while the grid ruler counts from 1.
- Observations (not judged against a criterion): (1) OBSERVATION's skipped placement is the very cell line MIRRORIMAGE had just taken (0,5 down), the highest-scored suggestion shown for it, though the other two (2,0 across, 8,0 across) were also on offer; the list shown before Apply All promises 3 positions per word and gives no hint that only one word can have its first choice. (2) Warnings in the upload response say each word is "Very long (11 letters), may be hard to place"; not shown in the panel text read.
- Evidence: `serve-TH4.log`, `fixture-theme-th4.txt`
- Verdict: PASS · Severity: — · Known: none needed (#19 defect 1 does not reproduce; defect 3 not seen)

### TH5 — Theme panel open: top bar and Save visible and clickable at 1440×900 and 1024×768 (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the TH4 tab (id 1893513511, closed at the end of this row); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, TH5): "The top bar and Save are visible and clickable; Save succeeds with the panel open". Carried definition: `2026-10-22-fresh-install-run.md` TH5 (there FAIL, S3: the Theme panel covered the right end of the top bar). Method: the header's ENV-3 iframe method, a same-origin iframe on `/api/health` loading `/`.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`; the TH4 autosave); server log start line 36, window = lines 37-61 (`serve-TH5.log`). Theme tool opened with the DOM `.click()` in each iframe.
- Steps and observed:
  - 1440×900: iframe's own `innerWidth × innerHeight` = `[1440,900]`. Header rect `[0,0,1440,54]`; `.theme-words-panel` rect `[990,54,450,846]`, `position: fixed`, so it starts under the header, not over it. Controls (rect x,y,w,h; centre; `elementFromPoint` at the centre returned the control or a descendant): Undo `[886.4,13,52.1,27]` (disabled), Redo `[948.4,13,50.6,27]` (disabled), Verify words `[1009,13,115.6,27]` centre (1067,27), Clean grid `[1134.6,13,101.3,27]` centre (1185,27), **Save grid `[1245.9,7.3,113.1,38.5]` centre (1302,27)**, `◑` `[1388,12.5,32,28]`. All six inside the viewport and hit: true (the Undo/Redo, Verify, Clean and Save hits were a `SPAN` inside the button; `◑` the `BUTTON.xw-mode-btn` itself).
  - 1024×768 (a fresh iframe): `innerWidth × innerHeight` = `[1024,768]`. Header `[0,0,1024,54]`; panel `[574,54,450,714]`. Undo `[470.4,13,52.1,27]`, Redo `[532.4,13,50.6,27]`, Verify words `[593,13,115.6,27]`, Clean grid `[718.6,13,101.3,27]`, **Save grid `[829.9,7.3,113.1,38.5]` centre (886,27)**, `◑` `[972,12.5,32,28]`; all inside the viewport, hit: true.
  - Save with the panel open, 1440×900: `Save grid` click opened an in-page prompt "Name this grid" with a text field (default `15×15 2026-10-26 21:35`), `Save` and `Cancel`. The prompt's three controls are in `.xw-save-prompt` (z-index 20, absolute, rect `[941,54,260,123]`); the panel is z-index 1000 at `x ≥ 990`, so it overlaps the prompt: at the controls' centres `elementFromPoint` returned `H2` (field), `DIV.panel-content` (Save) and `DIV.panel-content` (Cancel), none the control. The screenshot (`TH5-1440-save-prompt-behind-panel.jpg`) shows the prompt behind the panel with only "Name…", the field's left edge and a sliver `Sav` visible. A real mouse click on that visible sliver of `Save` submitted it: the prompt closed, the status read `saved locally · just now`, and `crossword_saved_grids` held 1 entry (`15×15 2026-10-26 21:35`, keys `id, size, grid, numbering, symmetryEnabled, name, savedAt`). `localStorage` after: `crossword_saved_grids` 28522 chars, `xw_theme` 5, `crossword_symmetry_enabled` 4. A script `.click()` on the covered Save button earlier did the same save (same entry, same name, still 1 entry).
  - Save with the panel open, 1024×768: new iframe load read the toast-like line `Restored "15×15 2026-10-26 21:35" (saved 2026-10-26 21:36)`. `Save grid` → same prompt; its field rect `[696,92,234,27]`, Save `[696,127,151,39]`, Cancel `[855,127,75,39]` all lie inside the panel (x ≥ 574), and `elementFromPoint` returned `DIV.panel-header` (field), `DIV.panel-content` (Save) and `DIV.panel-content` (Cancel): fully covered, no visible sliver. The field has focus; a real key press `Return` submitted it: the prompt closed, `saved locally · just now`, `crossword_saved_grids` still 1 entry with `savedAt` `2026-10-26T20:37:14.420Z` (was `…20:36:51…`), storage 28522 / 5 / 4 chars as above.
- Judgement against the criterion: the top bar and `Save grid` are visible, not overlapped and clickable at both widths, and Save succeeds with the panel open (message and storage above): met as written. The name prompt that the click opens is overlapped by the Theme panel (partly at 1440, completely at 1024), so with a mouse the Save and Cancel buttons of the prompt are unreachable at 1024 and only Enter in the focused field completes it. The criterion does not say how Save is completed; I record it as an Observation and ask for a ruling (nit if accepted as a defect). I found no matching open issue (checked `issues-open.txt` for save, panel, theme: #81, #83 and #84 do not concern this).
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 25 requests in the window (`requests: 25 5xx: 0 4xx: 0`: `/api/health` 9, `/api/grid/validate` 2, `/api/number` 2, `GET /` 2 and 10 static `/assets/` files: the two iframe loads). Browser tool: 0 of 10 `/api/` requests in this row 5xx, all 200 (items 12-21 of the cumulative list).
- F-FEEDBACK notes: Save → `saved locally · just now` in the header by the first read (150 ms after the submit) and the entry in `localStorage`; no toast text for the save itself beyond that status. The prompt gives no hint that part of it is hidden under the Theme panel; no error message appeared.
- Observations (not judged against a criterion): (1) the Save name prompt sits under the Theme panel (z-index 20 against 1000), described above; (2) at both widths the panel starts below the 54 px header, so the 2026-10-22 defect (panel over the top bar) does not reproduce.
- Evidence: `serve-TH5.log`, `TH5-1440-save-prompt-behind-panel.jpg`
- Verdict: PASS · Severity: — · Known: none matched; Observation 1 filed as #93 (`serious`, owner 2026-10-26: in scope for the next fix session)

### UNDO — undo and redo of every step kind of §3.9, the last save, typing after an undo, New grid and Import, Cmd/Ctrl+Z in the Search field (`494ddb8`)
- Phase: 8.5 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513513, closed at the end); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.5, UNDO): "Each step undoes and redoes as one step, restoring letters, black squares and theme locks exactly, and autofill marks as read from the saved entry in `localStorage` after a Save (they are not drawn on the grid), with no red cell left; undoing back to the last save clears `unsaved changes`; typing after an undo greys `Redo`; New grid and Import grey both buttons; Cmd/Ctrl+Z in the Search field edits the text only". A lost letter, black square or lock on undo or redo would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 → 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), then `http://127.0.0.1:5000/` loaded. Server log start line 68 (window = lines 69-150, `serve-UNDO.log`). The console and network tracking of the browser tool began only at the end of the row (first call), so their reads below are weak; the server log is the count. Instrument: a page-side `__snap()` reads the grid from the SVG (`#` black = first `rect` fill `var(--ink)`, letter = `text.xw-cell-letter`, lock = the cell's folded-corner `path`, red = a letter with fill `var(--danger)`), the `Undo`/`Redo` `disabled` state, the header text and the stats line; `__eq` compares size, rows, lock list and red list of two snapshots; the page-side checker records each comparison (all in `UNDO-checks.json`). Every undo or redo below was compared by script with the before- or after-snapshot of that step. Letters were typed with real key events, `.` as typed text; undo and redo with real `Cmd+Z` / `Cmd+Shift+Z` / `Ctrl+Z` / `Ctrl+Y` key presses or with a DOM `.click()` on the header buttons, as stated per step. The theme-lock toggle (right-click on a cell, `CrosswordGrid.jsx` `handleRightClick`) was sent as a dispatched context-menu event, not a real mouse right-click. One harness slip: my first `X` typing missed (my script clicked the cell's number text, not its click rect), and a `Cmd+Z` / `Cmd+Shift+Z` pair I then pressed moved one step back and forward again; U1 was redone cleanly afterwards.
- Steps and observed (EQ = the script found the restored rows, lock list and red list identical to the snapshot; red = red-cell count read after that undo or redo):
  - U1 Letter. Before: r3c1 blank on a 15×15 with `CAT` at r1c1-c3 and a black pair r1c4/r15c12. Typed `X` at r3c1 (real key) → row 3 `X..............`, header `unsaved changes`. Undo with `Cmd+Z` → EQ true, red 0, `Redo` enabled; redo with `Cmd+Shift+Z` → EQ true, red 0, `Redo` disabled. Keys.
  - U2 Black square with its mirror. `.` at r6c6 (Symmetry on) → blacks `r1c4 r6c6 r10c10 r15c12`. Undo with the `Undo` button (one click) → both r6c6 and r10c10 gone, EQ true, red 0 (stats `Black 2·0.9%`); `Redo` button (one click) → both back, EQ true, red 0 (`Black 4·1.8%`, `Words 36`). Buttons.
  - U3 Theme lock. Right-click on r1c1 (`C`) → locks `r1c1`. `Ctrl+Z` → locks empty, EQ true, red 0; `Ctrl+Y` → locks `r1c1`, EQ true, red 0. Keys (Ctrl).
  - U4 Search placement. Search tool, r12c2 selected, pattern `C??T` → 21 results, first `CANT`; clicking it → row 12 `.CANT..........`. Focus stayed in the pattern field after the click (`INPUT.pattern-input`), and a `Cmd+Z` pressed there reverted only the field text (see U10), grid unchanged. With the field blurred (focus on body, as after a click on a non-focusable result row), `Cmd+Z` → EQ true, red 0; `Cmd+Shift+Z` → EQ true, red 0. Keys.
  - U5 `Apply This Placement`. After `Import` of `example_15x15.json` and `CAT` typed at r15c1-c3, theme `fixture-theme-workflow2.txt` (`Loaded Words (3)`: CROSSWORD, ENIGMA, REBUS; nine suggestions). `Apply This Placement` on ENIGMA's first suggestion → toasts "Applied ENIGMA to grid" and "Applied \"ENIGMA\" to grid!", locks r1c10 to r6c10 (6), black count 36 → 36. `Cmd+Z` → locks empty, EQ true, red 0; `Cmd+Shift+Z` → the six locks back, EQ true, red 0. Keys.
  - U6 Three-word `Apply All Best Placements`. ENIGMA undone first (`Undo` button, EQ true). `Apply All Best Placements` → toasts "Applied \"CROSSWORD\" to grid!", "Applied \"ENIGMA\" to grid!", "Applied \"REBUS\" to grid!"; rows `.....#...E#..../…/....#....#REBUS/..#CROSSWORD#../…`, 20 locks (r1c10 to r6c10, `r7c11-r7c15`, `r8c4-r8c12`), blacks 36 → 38. One click on `Undo` → the whole step reverted (36 blacks, locks empty, EQ true, red 0, `Filled 1.6%`); one click on `Redo` → all three words, 20 locks and 38 blacks back, EQ true, red 0 (`Black 38·16.9%`, `Filled 12.3%`, `Words 82`). Buttons.
  - U7 Accepted Clean. `ZQXJV` typed at r1c1-c5; `Verify words` → "1 of 31 words flagged — 1 invalid: ZQXJV", five red letters; `Clean grid` → "Clean will remove 5 letters" → `Clean` → toast "Removed 1 invalid word (5 cells cleared), kept 3 valid words", row 1 `.....#...E#....`, 20 locks unchanged, red 0. `Cmd+Z` → row 1 `ZQXJV#...E#....`, EQ true (against the pre-Verify snapshot), red 0; `Cmd+Shift+Z` → cleaned again, EQ true, red 0. Keys.
  - U7b Red marks after an undo. From the state with `ZQXJV` back: `Verify words` → reds `r1c1Z r1c2Q r1c3X r1c4J r1c5V`; one `Undo` click (it undoes the typed `V`, a letter step) → row 1 `ZQXJ.#...E#....`, red count 0. The red marks went with the undo, as §3.9 says.
  - U8 Finished autofill run. `New grid` `11×11` (replace confirm "Replace the current grid? Unsaved changes are lost.") then `CAT` typed down column 1; Autofill panel, Algorithm `Repair (Recommended)`, Timeout set to `1 min`, `Start Autofill`. The tab's script call blocked for 45 s (a polling loop of mine, tool timeout); on the next read the panel said "Filled 22/22 slots — 9 entries may be invalid (use Verify Words to check)" with `Keep fill` / `Reset`; the grid still showed only `CAT` (rows `C........../A........../T........../…`). `Keep fill` → grid `CASEINPOINT/AFTERSHOCKS/THUMBPRINTS/BODYENGLISH/USSNAUTILUS/RETIREMENTS/GWENSTEFANI/LORETTALYNN/ASKINGPRICE/REESTABLISH/SPLITSECOND`, `Filled 100.0%`, red 0, `Undo` enabled. Saved entry read after `Save grid` (Enter in the name field), `crossword_saved_grids` entry `11×11 2026-10-26 21:48`, `savedAt` `2026-10-26T20:48:59.540Z`, cells carry the keys `letter, isBlack, number, isError, isHighlighted, isThemeLocked, isAutofilled`:
    - Reading 1 (after the run, before undo): `autofilledCount` 118 of 121 cells (`isAutofilled` true on every cell except r1c1 `C`, r2c1 `A`, r3c1 `T`; typed letters read `CAT`), first `r1c2A r1c3S r1c4E …`, last `… r11c10N r11c11D`.
    - `Cmd+Z` once → EQ true against the pre-run snapshot (`CAT` only, `Filled 2.5%`), red 0, `Redo` enabled. `Save grid` again (same name; the entry was overwritten, `savedAt` `2026-10-26T20:49:11.243Z`, not added).
    - Reading 2 (after undo, saved again): `autofilledCount` 0, typed letters `CAT`.
    - `Cmd+Shift+Z` → EQ true against the post-run snapshot, red 0, `Redo` disabled; `Save grid` a third time → `autofilledCount` 118 and the list identical to Reading 1 (`true`): provenance comes back with the letters. Saved entries then: 3 in total (the 11×11 once, two earlier 15×15 grids).
    - Undo by key, redo by key.
  - U9 Undo back to the last save; typing after an undo; New grid and Import. Header text read from `.xw-saved-meta`.
    - Last save: after an explicit `Save grid` (15×15, `15×15 2026-10-26 21:45`) the header read `saved locally · just now`; typed `Q` at r2c1 → `unsaved changes`; one `Undo` click → `saved locally · just now`, EQ true against the saved snapshot. The same two texts were seen on U1 (before `X`: `saved locally · just now`; after: `unsaved changes`; after the undo: `saved locally · just now`).
    - Typing after an undo: with `Redo` enabled (after undoing the `V`, U7b), typed `A` at r1c5 → row 1 `ZQXJA#...E#....`, `Redo` disabled (`disabled` attribute true), `Undo` enabled; F-EDIT E7 recorded the same for `.`.
    - `New grid` over a grid with both buttons enabled (`Undo` and `Redo` both enabled before) → confirm "Replace the current grid? Unsaved changes are lost." → `Replace` → both disabled (`Total 121 | Black 0·0.0% | Filled 0.0% | Words 22`).
    - `Import` → `Upload File` with `example_15x15.json` over a grid with both buttons enabled (`Undo` false, `Redo` false for `disabled`) → confirm "Replace the current grid? Unsaved changes are lost." → `Replace` → both disabled (`Black 36·16.0%`, `Words 78`).
  - U10 `Cmd+Z` in the Search pattern field. Grid snapshot taken, field typed `C??T` (real keys), `Cmd+Z` → field value `""`, grid EQ true, `Undo` unchanged (enabled), `Redo` still disabled, stats unchanged (`Total 225 Black 4·1.8% Filled 1.8% Words 36`). Repeated after the U4 placement (field retyped and searched, one result clicked, focus still in the field): `Cmd+Z` → field value `""`, the placed `CANT` still on the grid (EQ true against the post-placement snapshot). Text only, in both.
- Judgement against the criterion: each step kind undid and redid as one step with letters, black squares and locks equal by script (U1-U8), no red cell after any undo or redo (red 0 on every read, U7b included), the saved entry's `isAutofilled` read 118 → 0 → 118 across Save / undo / Save / redo / Save, undoing back to the save restored `saved locally · just now`, typing after an undo greyed `Redo`, `New grid` and `Import` greyed both, and `Cmd+Z` in the Search field edited the text only: met as written.
- Console errors: browser tool, onlyErrors → "No console errors or exceptions found for this tab." (tracking began at the end of the row, so this read covers only the page's state at that call; no error surfaced in the page during the drive that I could see.)
- 5xx (header ruling): server log 0 of 82 requests in the window (`requests: 82 5xx: 0 4xx: 0`: `/api/health` 28 (this tab and tab 1893513492), `/api/grid/validate` 13, `/api/number` 13, `/api/theme/suggest-placements` 8, `/api/theme/apply-placement` 4, `/api/wordlists` 2, `/api/grid/verify-words` 2, `/api/grid/clean` 1, `/api/theme/upload` 1, `/api/fill/with-progress` 1 (202), `/api/pattern/with-progress` 1, `/api/progress/` 2). Browser tool: its network tracking began after the row; "No requests matching \"/api/\" found for this tab".
- F-FEEDBACK notes: typing, black squares, lock toggles, undo and redo change the grid and the stats line at once (read within about 0.4 s after the click or key); Search result click → grid at the 0.8 s read, no toast; `Apply This Placement` → two toasts ("Applied ENIGMA to grid", "Applied \"ENIGMA\" to grid!") at the 1.8 s read; `Apply All Best Placements` → three toasts at the 5 s read (not timed tighter); `Verify words` → toast within 2.5 s; `Clean grid` → confirm within 0.8 s, accepted `Clean` → toast within 1.5 s; autofill → finished within the 45 s the script blocked, `Keep fill` → grid at once (1.5 s read). Undo and redo give no toast or message of their own; the grid change is the only feedback. No error message arose.
- Observations (not judged against a criterion): (1) The header goes back to `saved locally · just now` after undo even when the state it returns to was only autosaved (U1, U4, U7), and after a few seconds autosave itself flips `unsaved changes` back to `saved locally`; so `unsaved changes` is visible only briefly, and the row's "last save" evidence was taken after an explicit Save (U9). (2) After an autofill run the grid shows the filled words only after `Keep fill`; the run's result sits in the panel until then. I did not press `Undo` during that wait. (3) A second explicit `Save grid` under the default name overwrote the same entry rather than adding one (one entry per grid). (4) Two Theme toasts for one `Apply This Placement` ("Applied ENIGMA to grid" and "Applied \"ENIGMA\" to grid!"), same as on earlier rows.
- Evidence: `serve-UNDO.log`, `UNDO-checks.json`
- Verdict: PASS · Severity: — · Known: none needed

### AF-LOCK — Typed letters survive a Repair run, a cancelled run and a finished run, in every progress sample (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513515, closed at the end of the PROV-SAME row); tab 1893513492, not created by this row, was open throughout and not touched. Criterion (plan 8.6, AF-LOCK): "Type letters, run Repair on the 11x11, cancel and let one run end" -> "Typed letters intact in every progress sample and at the end". A typed letter changed or lost by autofill would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0; keys `crossword_saved_grids`, `xw_theme`, `crossword_symmetry_enabled`), `http://127.0.0.1:5000/` loaded, then the first console-messages and network-requests reads of the browser tool (clear) on the tab before any action. Server log start line 157 (window = lines 158-201, `serve-AF-LOCK.log`). Fixture `example_11x11.json` (copied as `fixture-example_11x11.json`) imported with `Import` -> `Upload File` -> `Import Grid` (empty grid, no confirm; `Total 121`).
- Instrument (rule 13): the `fetch` / `EventSource` patch installed after the page load and before the first Start. Proof, from the first run: `__fills[0].body` non-empty and containing `"locked_cells":[[0,0],[0,1],[0,2],[4,4],[4,5],[8,0],[8,1],[8,2]]`; `__fills[0].resp` `{"ceiling_seconds":480,"progress_url":"/api/progress/9386785b-f02e-478e-8f87-4556b6bfadd9","task_id":"9386785b-f02e-478e-8f87-4556b6bfadd9"}`, status 202; `__sse.length` 11 after that run. Files written through the receiver and confirmed with `ls -l`: `AF-LOCK-fills.json` 5055 bytes, `AF-LOCK-sse.json` 45304 bytes (all four runs; the run-1-only copies `AF-LOCK-run1-*.json` are kept). Page-side `__snap()` reads the grid from the SVG (`#` black, letter from `text.xw-cell-letter`, else `.`).
- Typed letters (real key events, grid focused): `CAT` at r1c1-c3, `DOG` at r5c5 (only `DO` landed: r5c7 is a black square, so `G` was dropped), `ERA` at r9c1-c3. Snapshot from the DOM before Start: `CAT#...#.../...#...#.../.........../###....#.../....DO#..../...#...#.../....#....../...#....###/ERA......../...#...#.../...#...#...`, header `Filled 7.9%`; typed cell indexes (row*11+col) `{0:C,1:A,2:T,48:D,49:O,88:E,89:R,90:A}`, 8 letters.
- Steps and observed:
  - R1 Repair (panel defaults: `Repair (Recommended)`, 5 min, Comprehensive Dictionary, Min Score 30), `Start Autofill`: `Autofill · 43 empty slots` -> at the 2.5 s read `Autofill · 0 empty slots` / `Successfully filled 44/44 slots!` / `Reset`. The run lasted under 1 s (SSE first to last `timestamp` 0.66 s), so it could not be cancelled mid-run. `locked_cells` sent = the 8 typed cells (script: locked `[0,1,2,48,49,88,89,90]` equals typed, `true`). End grid `CAT#SLR#SRA/ISA#YAO#HES/SHRINKWRAPS/###NOES#ROI/ESTADO#RPMS/ATH#SNO#EAT/RAES#TRAINS/NRC#RAPS###/ERASERHEADS/SER#NIA#NAE/TDS#EON#ENA`, `Filled 100.0%`, the 8 typed cells unchanged (mismatches 0). The result is on the grid at completion; `Reset` only clears the panel result (grid unchanged). `Undo` (one click) returned the grid to the typed-only snapshot, equal by script.
  - R2 Narrow list (`Classic Crosswordese` only, Repair): the run ended at once with the panel text `No word fits the highlighted letters.` (SSE final `success:false`, `blocked:true`, `reason:"no_word_fits"`, `blocked_cells` `[[0,0],[0,2]]`; the list has 431 words). Grid unchanged and equal to the typed snapshot. Not the cancel case: noted as an Observation.
  - R3 Cancel. Repair on this grid cannot be cancelled mid-run, so Cancel was exercised under `Beam Search` (Comprehensive Dictionary, 5 min), the one setting of the panel that runs for seconds: `Start Autofill` -> polls every 1 s: `Beam search: slot 3/43 | 30%` (0.97 s), `slot 23/43 | 58%` (2.97 s), `slot 29/43 | 70%` (4.97 s); `Cancel` clicked by DOM `.click()` at about 5 s -> next poll (5.97 s) `Autofill · 43 empty slots` / `Cancelled by user` / `Keep partial fill` / `Reset`. Server: `POST /api/fill/cancel/09e7b1f1-9392-45ed-86c8-419710054ca2` 200. The grid read back after Cancel equals the typed snapshot (script `true`); `Keep partial fill` was not pressed in this row.
  - R4 Repair again (Comprehensive), `Start Autofill`, left to end: `Successfully filled 44/44 slots!` at the 4 s read, `locked_cells` again equal to the typed cells (`true`), end grid identical to R1's, typed cells unchanged.
- Progress samples (scripted check of `window.__sse`, all four runs, `__checkSSE`): 64 samples captured; 33 carry `data.grid` (the 30 mid-run beam samples, progress 30 to 70, and the `complete` samples of R1, R2 and R4); every typed cell compared in each of the 33: mismatches 0. The other 31 samples (`Starting CLI process...`, `Loading grid...`, `Loaded N words`, `Analyzing grid`) carry no grid. In addition 12 one-second polls of the grid on screen during R3 and R4 (`AF-LOCK-run1-polls.json` holds R1's): typed-cell mismatches 0 in each.
- `locked_cells` in the request vs the typed cells, per run (script, `__lockCheck`): R1 true, R2 true, R3 true, R4 true (4 of 4 equal).
- Judgement against the criterion: typed letters intact in all 33 grid-carrying progress samples, in the polled on-screen grid, after the cancel and at the end of both completed runs; the request's lock list equals the typed cells: met as written, with the Repair/Cancel limitation stated above (the cancelled run is a Beam run).
- Console errors: browser tool, onlyErrors, read at the end with tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 38 requests in the window (`requests: 38 5xx: 0 4xx: 0`: `/api/health` 10, `POST /api/grid/validate` 6, `POST /api/number` 6, `GET /api/progress/` 4, `GET /api/wordlists` 1, `POST /api/fill/cancel/` 1, and the 4 `POST /api/fill/with-progress` 202). Browser tool: 1 of 25 `/api/` requests was 5xx, a 503 on the `GET /api/progress/09e7b1f1-...` (the beam run) that the server logged as 200 (the known SSE artefact, rule 3).
- F-FEEDBACK notes: `Start Autofill` -> the panel's `Autofill · N empty slots` header and `Beam search: slot N/43 | P% | Cancel` busy state within the 1 s poll; a finished run -> `Successfully filled 44/44 slots!` and the grid filled at once (within the 2.5 s read), no toast; Cancel -> `Cancelled by user` with `Keep partial fill` / `Reset` within the next 1 s poll; blocked run -> `No word fits the highlighted letters.` within the 2.5 s read (plain language, no stack trace or bare code).
- Observations (not judged against a criterion): (1) Repair on the 11x11 with the Comprehensive Dictionary finishes in under 1 s, so "Cancel mid-run" is reachable only with Beam on that grid. (2) After a successful run the filled grid is already on screen with `Reset` as the only button; the F-WORKFLOW row's `Keep fill` appeared for a run that ended with invalid entries. (3) After a cancelled run the on-screen grid went back to the typed letters only; the beam's mid-run fills were visible in the polls (empties 76 -> 17) and vanished at Cancel. (4) A letter typed onto `DOG` hit a black square at r5c7 and was dropped; expected.
- Evidence: `AF-LOCK-fills.json`, `AF-LOCK-sse.json`, `AF-LOCK-run1-fills.json`, `AF-LOCK-run1-sse.json`, `AF-LOCK-run1-polls.json`, `serve-AF-LOCK.log`, `fixture-example_11x11.json`
- Verdict: PASS · Severity: — · Known: none needed

### AF-REFILL — Keep partial fill, type a letter, Start again: the lock list excludes the autofilled letters and includes the typed one (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, tab 1893513515 (created by this run; tab 1893513492 not mine, untouched). Criterion (plan 8.6, AF-REFILL): "Run Repair, choose "Keep partial fill", type a letter, press Start again" -> "The typed letter is intact; the run is not refused because of the autofilled letters; the lock list sent excludes them". A typed letter changed or lost would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0; same three keys), `http://127.0.0.1:5000/` loaded, console and network reads (clear) before the first action. Server log start line 209 (window = lines 210-241, `serve-AF-REFILL.log`). `example_11x11.json` imported (`Total 121`); rule 13 patch installed after the load and before Start; `CAT` typed at r1c1-c3 (real key events). Snapshot before the first Start: `CAT#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#...#...`.
- Steps and observed:
  - A1 A partial result is needed. Repair finishes this 11x11 in under 1 s (see AF-LOCK), so the partial came from Beam Search with Cancel, as in AF-LOCK: `Start Autofill` -> at 5 s `Autofill · 37 empty slots` / `Beam search: slot 7/43` / `30%` / `Cancel`; `Cancel` (DOM click) -> panel `Cancelled by user`, buttons shown (read from the panel's buttons): `Keep partial fill`, `Reset`; grid equal to the typed snapshot.
  - A2 `Keep partial fill` -> grid `CAT#...#.../TRA#...#.../STOREFRONTS/###A...#.../...E..#..../...#...#.../....#....../...#....###/.........../...#...#.../...#...#...`, `Filled 18.8%`, header `unsaved changes`; panel `Autofill · 37 empty slots` / `Cancelled by user` / `Reset` (the `Keep partial fill` button is gone). Autofilled cells = those that differ from the typed snapshot: 16 cells, indexes (row*11+col) `11,12,13,22,23,24,25,26,27,28,29,30,31,32,36,47` (`AF-REFILL-autofilled.json`). The typed `CAT` unchanged (mismatches 0).
  - A3 Typed `S` at r9c1 (index 88, real key event; the cell was empty) -> `S` shown. The panel at that moment offered only `Reset`: there is no `Start Autofill` button while the cancelled-run result is shown. `Reset` -> panel `Autofill · 37 empty slots`, `Start Autofill` enabled (disabled false), grid unchanged by `Reset` (script `true`).
  - A4 Algorithm set to `Repair`, `Start Autofill` (Comprehensive Dictionary, 5 min) -> `POST /api/fill/with-progress` 202, task `2f613d46-7368-4d48-9331-8e13f59a3420`; at the 4 s read `Autofill · 0 empty slots` / `Successfully filled 44/44 slots!` / `Reset`. Not refused. Grid before Start: `CAT#...#.../TRA#...#.../STOREFRONTS/###A...#.../...E..#..../...#...#.../....#....../...#....###/S........../...#...#.../...#...#...`; end: `CAT#CIS#SAL/TRA#ANE#ACE/STOREFRONTS/###ASET#REL/TYPEAS#PEDI/WAR#RTE#MOE/IMON#AARONS/NAB#ATRI###/SHOPLIFTING/EAN#IOU#NEA/TSO#ENL#ASI`; typed cells 0, 1, 2 and 88 (`C`, `A`, `T`, `S`) unchanged (mismatches 0).
  - A5 Request body of the second run, pasted from `__fills[1].body`: `"locked_cells":[[0,0],[0,1],[0,2],[8,0]]`, `"algorithm":"repair"`, `"wordlists":["comprehensive"]`. By script: lock indexes `[0,1,2,88]` equal the typed set `{0,1,2,88}` (`true`); intersection of the lock list with the 16 autofilled cells of A2: empty (`[]`).
  - A6 Provenance cross-check from the save entry (`Save grid`, name `af-refill`, entry read from `crossword_saved_grids`): of 121 cells, 97 carry `isAutofilled` true; the letters with `isAutofilled` false (and not black) are exactly indexes `[0,1,2,88]` — the lock list. (Taken after the run; the pre-Start autofilled set is the diff of A2.)
- Progress samples of the second run: 1 of its 11 carries `data.grid` (the `complete` sample); the four typed cells in it match (mismatches 0). The cancelled beam run's samples were not scripted here (AF-LOCK did that); the grid on screen after Cancel and after `Keep partial fill` kept `CAT`.
- Judgement against the criterion: typed letter `S` intact (and `CAT`); the run was not refused; the lock list sent is the four typed cells and contains none of the 16 autofilled cells: met as written. The partial fill came from a cancelled Beam run; the "Start again" needed `Reset` first (Observation).
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 26 requests in the window (`requests: 26 5xx: 0 4xx: 0`; includes the two `POST /api/fill/with-progress` 202, one `POST /api/fill/cancel/` 200). Browser tool: 0 of 14 `/api/` requests 5xx (this time no SSE 503).
- F-FEEDBACK notes: Cancel -> `Cancelled by user` with `Keep partial fill` / `Reset` within about 2 s (read at 2 s); `Keep partial fill` -> letters on the grid and `Filled 18.8%` within the 1.2 s read, no toast; `Reset` -> panel back to the options within 0.6 s; `Start Autofill` -> finished before the 4 s read (`Successfully filled 44/44 slots!`); no error message arose.
- Observations (not judged against a criterion): (1) After a cancelled run and `Keep partial fill` the panel shows `Cancelled by user` and `Reset` only; `Start Autofill` returns after `Reset`, which the plan's "press Start again" does not mention. (2) The partial-fill option was reached through Cancel; a run that ends partially by itself was not produced (the Repair run on this grid fills 44/44). (3) A saved entry's cells carry `isAutofilled`, as the UNDO row found.
- Evidence: `AF-REFILL-fills.json`, `AF-REFILL-sse.json`, `AF-REFILL-autofilled.json`, `serve-AF-REFILL.log`
- Verdict: PASS · Severity: — · Known: none needed

### PROV-SAME — An autofilled letter retyped with the same letter is sent as a locked letter on the next Start (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, tab 1893513515 (created by this run, closed at the end; tab 1893513492 not mine, untouched). Criterion (plan 8.6, PROV-SAME): "Autofill a letter, retype the same letter, Start again" -> "The letter is in the lock list (S5)". Spec S5: "Every other UI writer clears it on every cell it writes, a cell given the same letter included ... A cell the user retypes with the same letter is user-typed." A typed letter lost or changed by autofill would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0; same three keys), `http://127.0.0.1:5000/` loaded, console and network reads (clear) before the first action. Server log start line 247 (window = lines 248-278, `serve-PROV-SAME.log`). `example_11x11.json` imported (`Total 121`); rule 13 patch installed after the load and before Start; `CAT` typed at r1c1-c3.
- Steps and observed:
  - P1 Autofill a letter. A full Repair run would leave no empty cell (Start is disabled on a full grid, P18), so the partial came from a Beam run cancelled at about 5 s (panel `Beam search: slot 17/43` / `45%` / `Cancel`) and `Keep partial fill`: grid `CAT#BIT#.../INA#RNA#.../STOREFRONTS/###ANES#.../ASSETS#..../...#STS#.../....#AT..../...#.TE.###/.....IR..../...#.OO#.../...#SNL#...`; panel `Autofill · 27 empty slots` / `Cancelled by user` / `Reset`. Autofilled cells (differ from the typed snapshot): 44, from index 4 (`B`, r1c5) to 116 (`L`); list in `PROV-SAME-result.json`.
  - P2 Retyped the same letter: clicked r1c5 (index 4, shown `B`), typed `B` with a real key event. Grid read after: identical to P1's (script `true`), r1c5 still `B`.
  - P3 Provenance read from a save entry (`Save grid`, name `prov-same`, entry read from `crossword_saved_grids`) before pressing Start: letters with `isAutofilled` false and not black: indexes `[0,1,2,4]` (`CAT` and the retyped `B`); 43 cells (44 - 1) with `isAutofilled` true, equal by script to P1's autofilled list without index 4 (`savedAutoEqualsExpected` `true`; index 4 `isAutofilled`: `false`).
  - P4 `Reset` (panel back to the options), algorithm `Repair`, `Start Autofill` -> `POST /api/fill/with-progress` 202, task `ff6f8892-03cf-4f4e-ac09-f677c4c8a5b0`; at the 4 s read `Autofill · 0 empty slots` / `Successfully filled 44/44 slots!`. Request body, from `__fills[1].body`: `"locked_cells":[[0,0],[0,1],[0,2],[0,4]]`. Index 4 is in the lock list (`true`); lock list equals the typed set `[0,1,2,4]` (`true`); intersection with the other 43 autofilled cells: empty. Typed cells `C`, `A`, `T`, `B` unchanged at the end (mismatches 0). End grid `CAT#BAE#CST/INA#ELS#LAO/AERIALPHOTO/###ATNO#SIN/BRUNEI#VENI/EOS#NGO#TOE/AMBI#HURONS/TAP#ATIE###/SNOWLEOPARD/MIR#TRU#NEA/EAT#ASI#IAN`.
- Progress samples of the second run: 1 carries `data.grid` (`complete`); the four typed cells match (mismatches 0).
- Judgement against the criterion: the retyped letter at r1c5 is in the lock list sent (`[0,4]`) while the 43 other autofilled letters are not: met as written (S5 observed on the wire and in the saved provenance).
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 25 requests in the window (`requests: 25 5xx: 0 4xx: 0`). Browser tool: 0 of 13 `/api/` requests 5xx.
- F-FEEDBACK notes: Cancel -> `Cancelled by user` with `Keep partial fill` / `Reset` within the 2 s read; `Keep partial fill` -> letters on the grid within 1.2 s, no toast; the retyped letter -> no visible change at all (the same letter on screen; autofill provenance is not drawn); `Save grid` -> name prompt within 0.6 s; `Start Autofill` -> finished before the 4 s read; no error message arose.
- Observations (not judged against a criterion): (1) The retyped letter is visually indistinguishable from the autofilled one; only the saved entry and the lock list show the difference. (2) As in AF-REFILL, the panel needed `Reset` before `Start Autofill` was offered again.
- Evidence: `PROV-SAME-fills.json`, `PROV-SAME-sse.json`, `PROV-SAME-result.json`, `serve-PROV-SAME.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-GATE — Every grid writer is disabled or inert while an autofill run is live (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513517; tab 1893513492, not created by this row, was open throughout and not touched). Criterion (plan 8.6, AF-GATE): "Start a run, then use every writer in §2.3's D1 list: typing, Backspace, black-square and theme-lock toggles, Search placement, theme apply, import, Verify, Clean, grid size, New grid, Open saved, Undo and Redo (buttons and keys)" -> "None of them changes the grid; `Editing is paused while autofill runs.` shows". A grid change during a run would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded, then the first console-messages and network-requests reads of the browser tool (clear) on the tab before any action. Server log start line 286 (window = lines 287-343, `serve-AF-GATE.log`).
- Run used: a blank 15×15 (the default grid after the clear) with `CAT` typed at r1c1-c3 (real key events), one black square at r8c8 (Shift-click) and a theme lock on the `T` at r1c3 (Cmd+L), so Undo was enabled and the grid had a typed letter, a black square and a lock to be changed. Run 1: `Beam Search`, Comprehensive Dictionary, 5 min, Start at t0; the writers were used from about 10 s to about 230 s; I pressed `Cancel` at 238.7 s (length read from the page: 238739 ms), so the run was still live for every writer below (panel `Autofill · 30 empty slots`, last autofill SSE sample `Beam search: slot 18/32` / `running`). Run 2 (see Undo / Redo below): `Repair`, ended by itself at 30.8 s (first to last sample) with `Filled 32/32 slots — 13 entries may be invalid (use Verify Words to check)` / `Keep fill` / `Reset`; the writers were used at 8 to 23 s.
- Instrument (rule 13): the `fetch` / `EventSource` patch installed before Start. Proof: `__fills[0].body` non-empty, it starts `{"size":15,"grid":[["C","A","T",".",...` and has `"#"` at r8c8; `__fills[0].resp` `{"ceiling_seconds":480,"progress_url":"/api/progress/e811d837-3215-4fc6-bb84-f061336b706b","task_id":"e811d837-3215-4fc6-bb84-f061336b706b"}`, status 202; the run's samples are in the page's SSE capture array. Files via the receiver, confirmed with `ls -l`: `AF-GATE-fills.json` 3729 bytes, `AF-GATE-sse.json` 77489 bytes (both runs; the patched `EventSource` also logged the Search tab's own stream, `/api/progress/cd27a356-...`, which carries `data.results`, not a grid; I counted it in the sample deltas below, which only makes the "no sample arrived in between" test stricter).
- Method per writer: a page script compares the grid before and 0.5 s after the action (`gridSame`: per cell the letter and its colour, black, lock and red marks, over all 225 cells, focus shading excluded) and counts SSE samples that arrived in between (`sseDelta`). While a run is live the machine's own merges rewrite empty and autofilled cells with each progress sample (the `Filled` figure moved 19.2% -> 25.0% -> 12.9% over the run from those samples), so a full compare is valid only where `sseDelta` is 0; where a sample did land, only black squares, locks and the typed `CAT` were compared. The banner was read after each writer (`runAfter=true`). Keys were sent both as real key events (`computer` key/type) and as script `KeyboardEvent`s on the grid element (to fit several into the window); the real ones are marked.
- Banner: `Editing is paused while autofill runs.` (a `role="status"` line above the grid, read from `[role=status]` on the Import panel and from the page text on the Grid, Search, Theme, Import and Autofill tabs) was present in every read during both runs and gone after Cancel / Reset (`paused false`). It is one banner, not a per-writer message: it showed for every writer below, and none printed a message of its own.
- Writers observed during run 1 (all `runBefore=true runAfter=true`, grid unchanged where `sseDelta=0`):
  - Disabled (the `disabled` attribute read true, and a script `.click()` on it changed nothing, `gridSame=true`): `Black square` button; grid size `11×11`, `15×15`, `21×21` (the New grid buttons); `Open saved` (one saved entry existed, `15×15 2026-10-26 22:10`, so it was not disabled for lack of saves); `Undo` and `Redo` buttons (Undo was enabled before Start: `Undo disabled=false`); `Verify words`; `Clean grid`; Theme panel `Apply All Best Placements` and every `Apply This Placement` (after uploading `theme-th4.txt`: OBSERVATION / MIRRORIMAGE / PERFORMANCE, suggestions listed); Import panel `Import Grid` (after `example_15x15.json` was loaded into the preview, `Size: 15×15`, `Filled: 0`; and under `Paste JSON` the `Import Grid` and `Validate JSON` buttons were disabled with an empty box). The click on grid-size `15×15` had `sseDelta=2` (two samples landed in the 0.5 s), so its full-grid compare is void; the button's `disabled` attribute read true, and the `11×11`, `21×21` and `Open saved` clicks around it had delta 0 and unchanged grids.
  - Not disabled, inert: Shift-click and Alt-click on an empty cell and on the typed `A` (black toggle) `gridSame=true`; right-click on the typed `A`, on the locked `T` and on an empty cell (lock toggle) `gridSame=true`; Shift-click on the existing black square `gridSame=true`; real key `Z` typed over a filled cell (`N` stayed `N`, Z count 0 -> 0, protected cells equal); real key `BackSpace` (`N` stayed `N`); script keys `Z`, `Backspace`, `Delete`, space and `.` (black toggle), Cmd+L (lock toggle), Cmd+Z, Cmd+Shift+Z, Ctrl+Z, Ctrl+Y: each `protectedSame=true`, Z count 0 -> 0, target letter unchanged, `sseDelta=0`; real `cmd+z` and `cmd+shift+z` likewise (`protectedSame=true`). Search placement: pattern `C??T`, 21 results, first result `CANT 4 letters`, clicked with an empty slot focused (r13c5): `gridSame=true`, nothing placed, `Filled` unchanged at 12.9%.
  - Still enabled, not a D1 writer: `Save grid` (disabled=false; S2 is AF-SAVE-RUN's), the Search box and button, theme file upload, import file choice (preview only).
  - A first attempt at the real-key `Z` (sseDelta 3, cell empty at the time) was inconclusive and was repeated with `sseDelta=0`.
- Undo / Redo with a non-empty redo stack (run 2): after the run-1 Cancel, `Undo` once (it undid the lock on `T`) -> `Undo disabled=false`, `Redo disabled=false`; `Start Autofill` (the panel had reset its algorithm to `Repair`; `Reset` was needed first, as in AF-REFILL) -> `Undo D=true Redo D=true` within 1.5 s; Redo and Undo button clicks, script Cmd+Shift+Z, Ctrl+Y, Cmd+Z and a real `cmd+shift+z` at 22.6 s (run live: `paused=true`, Cancel button present) left black / lock / `CAT` equal to Start (`0:C 1:A 2:T 112:B`, no lock on `T`, so the redo of the lock did not apply).
- End state: after Cancel (run 1) the grid went back to the Start grid: `CAT............/.../.......#......./...` with the lock on `T` and the black square (`prot` `0:C 1:A 2:LT 112:B`), letters equal to the Start snapshot (`true`), panel `Cancelled by user`, banner gone. Run 2 ended with `Keep fill` / `Reset`; `Reset` -> `Start Autofill` offered, banner gone, grid `CAT` only.
- Judgement against the criterion: every writer on §2.3's D1 list was either disabled (buttons) or inert (cell clicks, keys, Search placement) during a live run, in every read the black squares, locks and typed letters were unchanged, and the banner `Editing is paused while autofill runs.` showed throughout: met as written. Not shown: a per-writer message (the criterion names only the banner).
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 51 requests in the window (`requests: 51 5xx: 0 4xx: 0`; two `POST /api/fill/with-progress` 202, one `POST /api/fill/cancel/` 200, one `POST /api/pattern/with-progress`, one `POST /api/theme/upload`, one `POST /api/theme/suggest-placements`). Browser tool: 0 of 34 `/api/` requests 5xx.
- F-FEEDBACK notes: `Start Autofill` -> the `Editing is paused while autofill runs.` banner, disabled buttons and `Cancel` within the 1.5 s read; typing and the other keys, clicks and Search placement during a run -> no message of their own and no grid change (silent); disabled buttons give no explanation beyond the banner; `Cancel` -> `Cancelled by user` and the Start grid within 2.5 s; no error message arose.
- Observations (not judged against a criterion): (1) The banner is general, so a user who clicks a result in Search or types sees nothing per action; the greyed buttons and the banner are the only signal. (2) After run 1 the panel went to `Cancelled by user`; after `Cancel` and `Reset` the panel offered `Repair` again, not the `Beam Search` chosen for run 1. (3) The Search tab's own progress stream is also an `EventSource`, so the rule-13 patch logs it among the autofill samples.
- Evidence: `AF-GATE-fills.json`, `AF-GATE-sse.json`, `serve-AF-GATE.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-VERIFY-STALE — A letter typed while Verify or Clean is in flight survives the response; typing dismisses an open Clean confirm (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513517; tab 1893513492, not created by this row, untouched). Criterion (plan 8.6, AF-VERIFY-STALE): "Press Verify (and, separately, Clean), type a letter while the request is in flight" -> "The typed letter survives the response; an open Clean confirm is dismissed by the typing (S1)". A typed letter lost would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded, then console and network reads (clear) before the first action (tracking on this tab had already been started by the previous row's reads; the page was reloaded). Server log start line 350 (window = lines 351-369, `serve-AF-VERIFY-STALE.log`).
- Instrument, stated plainly: Verify and Clean answer in milliseconds, so I wrapped `window.fetch` in the page to hold the response of `POST /api/grid/verify-words` and `POST /api/grid/clean` back after the server had answered. The delay is an instrument, not app behaviour. I wrapped those two endpoints because `src/api/client.js` sends Verify and Clean there; `/api/grid/validate` is the live validity call and neither button uses it. The brief's 2 s was too short for the tool round trip, so two wrappers stacked (2 s + 4 s): about 6 s of added delay per request. Nothing else in the page was changed.
- Steps and observed:
  - V0 Typed `ZQXJV` at r1c1-c5 (real key events, grid focused). Grid `ZQXJV........../...` , `Filled 2.2%`, no red cell.
  - V1 Verify. Focus on r5c5 (DOM click), `Verify words` clicked (DOM `.click()`), and in the same tool batch the real key `K` was sent. Read 0.26 s after the click: `K` at r5c5, no red cell, button still `Verify words`, request not yet answered. Read 7.3 s after the click: row 1 `ZQXJV..........`, row 5 `....K..........`, red cells `[0,1,2,3,4]` (the five letters of `ZQXJV`), `K` still at r5c5 and not red; toast `3 of 6 words flagged — 3 unfillable: ZQXJV__________, Z______________, X______________` (the DOM read returned the toast text three times from nested elements; quoted once). The typed `K` survived the response; the flags from the response were applied (`isError` only).
  - V2 Clean confirm dismissed by typing. `Clean grid` clicked; after the held response the confirm showed `Clean will remove 6 letters` with buttons `Clean` / `Cancel` (read 8 s after the click). A cell (r10c10) was clicked by DOM click with the confirm open (confirm still open, `true`; the grid held focus), then the real key `M` was sent: 0.5 s later the `Clean` / `Cancel` buttons were gone (confirm closed), `M` at r10c10, the other letters unchanged (`ZQXJV`, `K`), red still `[0,1,2,3,4]`. Nothing was cleaned.
  - V3 Clean request in flight. `Clean grid` clicked again; 0.27 s later (request held) the real key `W` was sent at r13c13: `W` shown. The confirm then opened from the held response with `Clean will remove 6 letters` (found open by the `Clean` button in a check made about a minute after the click, the `W` still in place; the read at 9 s used a selector that cannot see the modal, Observation 1). `Clean` accepted: row 1 and row 5 emptied (`ZQXJV` and `K` removed, 6 letters), `M` and `W` kept (`.........M...../.../............W../`), red `[]`, confirm closed, toast `Removed 4 invalid words (6 cells cleared), kept 0 valid words`.
- Judgement against the criterion: the letters typed during the Verify request (`K`) and during the Clean request (`W`) survived the responses, the confirm was dismissed by typing (`M`), and the later Clean removed only the flagged letters it had been asked about, keeping both later-typed letters: met as written.
- Console errors: browser tool, onlyErrors -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 19 requests in the window (`requests: 19 5xx: 0 4xx: 0`; page load, `POST /api/grid/validate`, `POST /api/number`, one `POST /api/grid/verify-words`, two `POST /api/grid/clean`). Browser tool: 0 of 6 `/api/` requests 5xx (read since the clear after load; it counts `verify-words` 1, `clean` 2 and `health` 3).
- F-FEEDBACK notes: typed letters appeared at once (within the 0.26 s read) while a request was held; `Verify words` gave no busy state (button text unchanged at 0.26 s; the request itself was held by the instrument, so the 2 s test does not apply to it) and the result came as a red-marked word plus one error toast; `Clean grid` also showed no busy state and the confirm came only after the response; typing closed the confirm without a message; the accepted Clean gave one toast. No error wording arose.
- Observations (not judged against a criterion): (1) In-page modal for Clean has no `role="dialog"` (my first selector for it found none); I located it by its buttons. (2) The `Clean will remove 6 letters` figure counted `ZQXJV` plus the lone `K`, and the toast then said `Removed 4 invalid words (6 cells cleared)`. (3) The Verify toast flags the down words `Z______________` and `X______________` as well as `ZQXJV__________`.
- Evidence: `serve-AF-VERIFY-STALE.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-SAVE-RUN — A save made during a run holds the Start grid, and a reload mid-run restores it (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513517; tab 1893513492, not created by this row, untouched). Criterion (plan 8.6, AF-SAVE-RUN): "Start a run, wait for autosave, reload mid-run" -> "The restored grid is the Start grid (S2)". Spec S2: "While `autofill.state` is `submitting` or `running`, the Save button and autosave write the Start snapshot, not the live grid, so a reload mid-run restores the grid as it was at Start." A save that overwrote the Start grid with mid-run letters would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded, then console and network reads (clear) before the first action. Server log start line 374 (window = lines 375-408, `serve-AF-SAVE-RUN.log`).
- Run used: blank 15×15, `Beam Search` (Comprehensive Dictionary, 5 min), `CAT` typed at r1c1-c3 (real key events) and a black square at r8c8 (Shift-click). The run was still live at 36.9 s (last sample `Beam search: slot 3/32`, banner `Editing is paused while autofill runs.`) and I reloaded then; the run's length was therefore not measured to its end (see the cancel note below). The run was left to its own server task and cancelled after the check, with one call to `POST /api/fill/cancel/0367febf-dff0-4b68-914e-41d1ccfa1205` (200, `Autofill cancelled`), so the shared server was not left running it; the server logged `CLI process failed with return code -15` for that cancel (SIGTERM), not a 5xx.
- Instrument (rule 13): patch installed before Start. Proof: `__fills[0].body` non-empty and starts `{"size":15,"grid":[["C","A","T",".",".",".",".",".",".",".",`; status 202; task `0367febf-dff0-4b68-914e-41d1ccfa1205`; 8 SSE samples by the time of the check. `AF-SAVE-RUN-fills.json` 1864 bytes, `AF-SAVE-RUN-sse.json` 6535 bytes, confirmed with `ls -l`.
- Steps and observed:
  - S1 Start grid, read from the DOM just before Start: `CAT............/.............../.............../.............../.............../.............../.............../.......#......./.............../.............../.............../.............../.............../.............../...............`, `Total 225 Black 1·0.4% Filled 1.3% Words 32`, header `unsaved changes`. `crossword_saved_grids` held 0 entries at Start (the three keys were cleared at the start of the row; keys then present: `xw_theme`, `crossword_symmetry_enabled`), so the autosave was still pending when the run began.
  - S2 `Start Autofill` (t0). Polling `localStorage` every 0.5 s: the save appeared at 29.8 s after Start. Entry name `15×15 2026-10-26 22:24`, `savedAt` `2026-10-26T21:24:06.296Z`; header `saved locally · just now`. There was no earlier `savedAt` to compare with, so "changes after Start" is read as "appears after Start". The entry's cells, read from `crossword_saved_grids` and compared by script with the S1 string: equal (`savedEqStart` true). At the same moment the live grid had run letters (`CATCHAGLIMPSEOF/............A../............S../...` and so on), not equal to the Start grid (`liveEqStart` false). A second read at 36.9 s: still 1 entry, same `savedAt`, still equal to the Start grid, live grid still different.
  - S3 Reload mid-run (`navigate` to `http://127.0.0.1:5000/` at 36.9 s). After the load, 2 s wait: banner `Restored "15×15 2026-10-26 22:24" (saved 2026-10-26 22:24)` with `Start blank`; grid read from the DOM `CAT............/.../.......#......./...`, compared with the S1 string by script: equal (`eqStart` true); `Total 225 Black 1·0.4% Filled 1.3% Words 32`; no pause banner (`paused` false, the new page has no run); `crossword_saved_grids` still 1 entry, same `savedAt` (the leave-the-page save wrote nothing newer).
- Judgement against the criterion: the autosave made during the run holds the Start grid (not the mid-run letters) and the grid restored after the mid-run reload equals the Start grid by script: met as written.
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 28 requests in the window (`requests: 28 5xx: 0 4xx: 0`; one `POST /api/fill/with-progress` 202, one `GET /api/progress/`, my one `POST /api/fill/cancel/` 200). Browser tool: 0 of 9 `/api/` requests 5xx (read after the reload; it counts the load, the run's `with-progress` 202 and `progress` 200, two `number` and two `validate`).
- F-FEEDBACK notes: `Start Autofill` -> the pause banner and `Cancel` within the 1 s read; the autosave gave no message of its own during the run, only the header turning `saved locally · just now` after 29.8 s; the reload gave the `Restored "..."` banner at once; no error message arose.
- Observations (not judged against a criterion): (1) The first autosave came 29.8 s after Start, so a user who types and starts within that time has the Start grid saved only after the run is under way. (2) The orphaned run after a reload continued on the server until cancelled; the new page showed no sign of it (idle panel).
- Evidence: `AF-SAVE-RUN-fills.json`, `AF-SAVE-RUN-sse.json`, `serve-AF-SAVE-RUN.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-SUB2 — A second progress stream opened and closed on a running task: the panel still reaches its terminal state (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513517, closed at the end of this row; tab 1893513492, not created by this row, untouched). Criterion (plan 8.6, AF-SUB2): "Open a second progress stream on a running task and close it" -> "The panel still reaches its terminal state". A panel stuck in `running` after the second stream would be serious.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded, then console and network reads (clear) before the first action. Server log start line 413 (window = lines 414-432, `serve-AF-SUB2.log`).
- Run used: blank 15×15, `Repair (Recommended)` (the panel default), Comprehensive Dictionary, 5 min, `CAT` typed at r1c1-c3 (real key events). The run lasted 30.7 s from first to last progress sample of the page's own stream (the page's reads put the terminal state at 37.8 s after the Start click), so there was time to open and close a second stream inside it.
- Instrument (rule 13): patch installed before Start. Proof: `__fills[0].body` non-empty and starts `{"size":15,"grid":[["C","A","T",".",".",".",".","."`, `"algorithm":"repair"`; status 202; task `c5fd6f3c-4161-4603-b15f-4bc2d3b99f60`; 8 SSE samples by the 1.5 s read. `AF-SUB2-fills.json` 1866 bytes, `AF-SUB2-sse.json` 32432 bytes, confirmed with `ls -l`.
- Steps and observed:
  - Z1 Start grid (DOM): `CAT............/.../...............` (only `CAT`). `Start Autofill` clicked at t0; at 1.5 s the pause banner was up and the panel was running.
  - Z2 Second stream, from Bash, at about 6 s into the run (wall clock 22:26:27): `curl -sN -m 15 http://127.0.0.1:5000/api/progress/c5fd6f3c-4161-4603-b15f-4bc2d3b99f60 > .../AF-SUB2-curl.txt`. It closed itself by its timeout at 22:26:42 (`curl` exit 28, 15 s). File: `wc -l` 2 lines, 1296 bytes; line 1 is the one SSE event received, starting `data: {"progress": 60, "message": "Greedy pass 1: 30 slots left", "status": "running", "timestamp": 1793049991.0482922, "data": {"grid": [["C", "A", "T", ".", ...` (1294 characters; script-parsed: `60 running Greedy pass 1: 30 slots left`); line 2 is empty (the blank line that ends an SSE event). So first and last lines are that event and the blank line; the second stream received one sample in its 15 s and then no more before it was cut off.
  - Z3 The page's own stream, polled after the curl had closed: at 29.3 s `Autofill · 27 empty slots` / `Repairing 13 invalid words` / `80%` / `Cancel` (still running, banner up); at 37.8 s the last sample for the task was `complete | Complete` with `success` false (a partial result), the banner gone (`paused` false), and the final panel text: `Autofill · 30 empty slots | Filled 30/30 slots — 13 entries may be invalid (use Verify Words to check) | Keep fill | Reset`. Grid on screen equal to the Start grid (only `CAT`; the result sits in the panel until `Keep fill`, as in UNDO U8). `Reset` -> only `Start Autofill`, no banner, panel idle.
  - Z4 Server log: two `GET /api/progress/c5fd6f3c-...` 200 lines in the window (the page's at 22:26:20, the curl's at 22:26:31) and one `POST /api/fill/with-progress` 202; no 5xx.
- Judgement against the criterion: a second stream opened on the running task and closed 15 s later; the page's panel kept running and reached its terminal state (`Filled 30/30 slots — 13 entries may be invalid ...`, `Keep fill` / `Reset`) and returned to idle on `Reset`: met as written.
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 19 requests in the window (`requests: 19 5xx: 0 4xx: 0`). Browser tool: 1 of 7 `/api/` requests was 5xx, a 503 on `GET /api/progress/c5fd6f3c-...` that the server logged as 200 (the known SSE artefact, rule 3); the server's count decides.
- F-FEEDBACK notes: `Start Autofill` -> banner, `Cancel` and progress text within the 1.5 s read; the finished run -> `Filled 30/30 slots — 13 entries may be invalid (use Verify Words to check)` with `Keep fill` / `Reset` within the polling interval (read at 37.8 s); no error message arose and the second stream gave the page no sign.
- Observations (not judged against a criterion): (1) The run is "partial" (`success` false) yet the panel says `Filled 30/30 slots`; the wording is as UNDO U8 recorded. (2) A second stream joined at about 6 s received one sample (the latest) and none after it in 15 s; it did not replay the earlier samples.
- Evidence: `AF-SUB2-curl.txt`, `AF-SUB2-fills.json`, `AF-SUB2-sse.json`, `serve-AF-SUB2.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-BLOCK — `QX` in the first two cells of a 3-letter slot: the run is blocked in pre-flight, exactly those two cells are red, a valid word elsewhere stays black (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513519, shared with AF-BLOCK-LEN and closed after it; tab 1893513492, not created by this row, untouched). Criterion (plan 8.6, AF-BLOCK): "Type a partial pattern no word fits (e.g. `QX` in the first two cells of a 3-letter slot, pattern `QX?`; a fully typed off-list word is case 2, not a block)" -> "Run does not start; those cells red; message as §2.3. A valid word typed elsewhere in the grid stays black, not red (C1: only directly dead slots count)".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded, then the first console-messages and network-requests reads of the browser tool (clear) on the tab before any action. Server log start line 440 (window = lines 441-462, `serve-AF-BLOCK.log`). Fixture `example_11x11.json` (`fixture-example_11x11.json`) imported with `Import` -> `Upload File` -> `Import Grid`; panel defaults (Repair, 5 min, Comprehensive Dictionary, Min Score 30).
- Instrument (rule 13): the `fetch` / `EventSource` patch installed before Start. Proof: `__fills[0].body` non-empty, starting `{"size":11,"grid":[["Q","X",".","#",".",".",".","#",...`; status 202; task `76571977-fe92-45b1-a8c9-f4eff9a027f1`; 6 progress samples captured. `AF-BLOCK-fills.json` 1249 bytes, `AF-BLOCK-sse.json` 2388 bytes, confirmed with `ls -l`. Cell colour read from the DOM: a cell is red when its first `rect` has `fill="var(--danger)"` with `fill-opacity` 0.25 (`__red()`).
- Typed letters (real clicks and key events): `QX` at r0c0-c1 (row 0 is `...#...#...`, so the slot is r0c0-c2, pattern `QX?`) and `ERA` at r10c4-c6 (the valid word elsewhere; ERA is in both Comprehensive Dictionary and Classic Crosswordese). Grid from the DOM before Start: `QX.#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#ERA#...`.
- Steps and observed:
  - B1 `Start Autofill` clicked. Within the 2.5 s read the panel text was `Autofill · 43 empty slots` / `No word fits the highlighted letters.` / `Reset`; no pause banner, no `Cancel`.
  - B2 Did the run start? The server did not refuse the request: `POST /api/fill/with-progress` returned 202 with a task id and one progress stream was opened (`__fills.length` 1; the server log shows the POST 202 and one `GET /api/progress/76571977-...` 200). The block happened in the CLI pre-flight, before any solver ran: the last SSE sample is `status` `complete`, `progress` 100, `message` `Complete`, `success` false, `blocked` true, `reason` `no_word_fits`, `blocked_cells` `[[0,0],[0,1]]`, `blocked_slots` `[{"col":0,"direction":"across","length":3,"pattern":"QX?","row":0}]`, `off_list_cells` `[]`, `stuck_cells` `[]`; 6 samples in all: five `running` ones (`Starting CLI process...`, `CLI process running...`, `Loading grid from ...`, `Loading wordlist 1/1`, `Loaded 44024 words, starting autofill`; script over `AF-BLOCK-sse.json`) and the `complete` one; no solver progress sample. The grid read from the DOM after the run is the same string as the one before Start.
  - B3 Request lock list (`__fills[0].body`): `locked_cells` `[[0,0],[0,1],[10,4],[10,5],[10,6]]`: the five typed cells.
  - B4 Red cells read from the DOM (`__red()`): `[[0,0],[0,1]]`: exactly the `Q` and `X` cells. The cells of `ERA` (r10c4-c6, indexes 114-116) have `fill="transparent"` on their rect, not red. No other cell is red.
  - B5 Message vs §2.3: observed `No word fits the highlighted letters.`; the spec table row ("blocked, `"no_word_fits"`") gives `No word fits the highlighted letters.`: identical.
- Judgement against the criterion: the run did not solve anything (pre-flight blocked it; the HTTP request itself was accepted, 202, so "does not start" is met at the solver, not at the request); the red cells are exactly the `QX` cells; `ERA` stayed black (C1); the message is §2.3's, verbatim: met as written.
- Console errors: browser tool, onlyErrors, tracking started before the first action -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 22 requests in the window (`requests: 22 5xx: 0 4xx: 0`). Browser tool: 0 of the tab's `/api/` requests were 5xx (10 read at row end).
- F-FEEDBACK notes: `Start Autofill` -> `No word fits the highlighted letters.` in the panel and the two cells red, within the 2.5 s read (plain language, no stack trace, raw JSON or bare HTTP code); no toast; no busy state was visible.
- Observations (not judged against a criterion): (1) The request is accepted (202) and the block arrives as a `complete` event with `blocked: true`, which is §2.2's design; "Run does not start" therefore means no solver, not no request. (2) The panel header still reads `Autofill · 43 empty slots` beside the block message.
- Evidence: `AF-BLOCK-fills.json`, `AF-BLOCK-sse.json`, `serve-AF-BLOCK.log`, `fixture-example_11x11.json`
- Verdict: PASS · Severity: — · Known: none needed

### AF-BLOCK-LEN — A single list with no words of some slot length: blocked with `no words of length ...`, no red cell, on a grid with a typed word and on an empty grid (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the AF-BLOCK row's tab (id 1893513519, closed at the end of this row; tab 1893513492 untouched). Criterion (plan 8.6, AF-BLOCK-LEN): "Tick a single list that has no word of some slot length in the grid (`awk '{print length($1)}' <list> | sort -n | uniq -c` shows which lengths it has); type a valid word elsewhere; Start" -> "Run does not start; `The selected word lists have no words of length N.`; no cell red, including the typed word. Repeat on an empty grid: the same block (M2)".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded; the console and network tracking on this tab was started before the AF-BLOCK row's first action and the console was cleared again at this row's start (read with `clear`, no messages). Server log start line 463 (window = lines 464-487, `serve-AF-BLOCK-LEN.log`). Fixture `example_11x11.json` imported (`Import` -> `Upload File` -> `Import Grid`).
- List chosen: `Classic Crosswordese` (`data/wordlists/core/crosswordese.txt`), chosen because its lengths are 3 to 5 only; the panel's `Comprehensive Dictionary` was unticked after ticking it, so it is the single ticked list (DOM: ticked labels `["Classic Crosswordese"]`; request `wordlists` `["core/crosswordese"]`). The grid has slots of length 6, 7 and 11 (the `blocked_slots` below).
- Plan command, run from Bash on that list (raw file, which has `#` comment lines and blank lines, so lengths 0 and 1 are comments/blanks):
```
$ awk '{print length($1)}' core/crosswordese.txt | sort -n | uniq -c
   4 0
   6 1
  20 3
 320 4
  97 5
```
  The words, comments excluded (`grep -v '^#' | awk -F';' '{print length($1)}'`, no `;` in the file): 20 of length 3, 320 of length 4, 97 of length 5. The list has no word of length 6, 7 or 11 (and none of 8, 9, 10, which the grid does not need). The server loaded `431` words from it (the last `running` sample: `Loaded 431 words, starting autofill`).
- Instrument (rule 13): patch installed before Start. Proof: `__fills[0].body` non-empty with keys `size, grid, locked_cells, wordlists, timeout, min_score, algorithm, ...`, `"locked_cells":[[10,4],[10,5],[10,6]]`; status 202; task `233ee861-98d7-47ab-a97c-86ae3aeff40a`; 6 progress samples. Files (`ls -l`): `AF-BLOCK-LEN-fills.json` 1241 bytes, `AF-BLOCK-LEN-sse.json` 3501 bytes (typed-word run); `AF-BLOCK-LEN-empty-fills.json` 1221 bytes, `AF-BLOCK-LEN-empty-sse.json` 3500 bytes (empty-grid run).
- Steps and observed:
  - L1 Typed word: `ERA` at r10c4-c6 (real clicks and key events; `ERA` is in the ticked list, as `grep -c` of `^ERA` gave 1). Grid before Start (DOM): `...#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#ERA#...`. `Start Autofill`: at the 2.5 s read the panel was `Autofill · 43 empty slots` / `The selected word lists have no words of length 6, 7, 11.` / `Reset`; no banner, no `Cancel`.
  - L2 Last SSE sample: `complete`, `success` false, `blocked` true, `reason` `no_word_of_length`, `blocked_cells` `[]`, `off_list_cells` `[]`; `blocked_slots` 13 entries, with lengths 11 (r2c0 across, r8c0 across, c5 down from r0), 6 (r4c0 across, r6c5 across, c4 down from r0, c6 down from r5) and 7 (c0, c1, c2 down from r4; c8, c9, c10 down from r0). One of the 11-long down slots has the typed `R` in it (pattern `??????????R`) and is still reported as a length block, with `blocked_cells` empty.
  - L3 Red cells read from the DOM (`__red()`): `[]`: none, including `ERA`. The grid after the run is the same string as before Start. The request was accepted (`POST /api/fill/with-progress` 202); the block is the `complete` event of the stream, no solver progress sample.
  - L4 Empty grid (M2): `Reset`, then `ERA` removed by clicking r10c6 with three `Backspace` and r10c4 with one (the first attempt left the `E`; the DOM read `...#E..#...`, then all removed); the DOM grid before Start has no letter (script `true`). Same list. `Start Autofill`: `Autofill · 44 empty slots` / `The selected word lists have no words of length 6, 7, 11.` / `Reset`; `locked_cells` `[]`; status 202; last sample `complete`, `blocked` true, `reason` `no_word_of_length`, `blocked_cells` `[]`, the same 13 slots; `__red()` `[]`.
- Message vs the criterion: the criterion writes `The selected word lists have no words of length N.`; the observed text lists every missing length, `The selected word lists have no words of length 6, 7, 11.`, as spec §2.3 / PD-5F ("distinct lengths ascending joined by `, `") says. The grid needs three missing lengths, so a single `N` cannot occur on it; recorded as met.
- Judgement against the criterion: blocked with the length message on the grid with a typed valid word and on the empty grid; no cell red in either (the typed word stays black); no solver ran (the request itself is accepted, 202, as in AF-BLOCK): met as written.
- Console errors: browser tool, onlyErrors, tracking on before the first action of the AF-BLOCK row, read at the end of this row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 24 requests in the window (`requests: 24 5xx: 0 4xx: 0`; 2 `POST /api/fill/with-progress` 202). Browser tool: 0 of 28 `/api/` requests (cumulative for the tab since the AF-BLOCK row) were 5xx.
- F-FEEDBACK notes: `Start Autofill` (typed word) -> the message above in the panel within the 2.5 s read; `Start Autofill` (empty grid) -> the same message within the 2.5 s read; no toast, no red cell; plain language, no stack trace, raw JSON or bare HTTP code.
- Observations (not judged against a criterion): (1) The panel header says `43 empty slots` / `44 empty slots` beside the block message. (2) A slot holding a typed letter but with no word of its length at all is reported as a length block, not `no_word_fits`, so no cell goes red; that is the check order of spec §2.1 as the run shows it.
- Evidence: `AF-BLOCK-LEN-fills.json`, `AF-BLOCK-LEN-sse.json`, `AF-BLOCK-LEN-empty-fills.json`, `AF-BLOCK-LEN-empty-sse.json`, `serve-AF-BLOCK-LEN.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-OFFLIST — A fully typed word not in the selected list: the run proceeds, its cells are red, the toast names the word (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the AF-BLOCK row's tab (id 1893513519, closed at the end of the last row of this group; tab 1893513492 untouched). Criterion (plan 8.6, AF-OFFLIST): "Type a word not in the lists (case 2), Start" -> "The run proceeds; those cells show red; the toast `Typed words not in the selected word lists: <WORD>` shows".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded; console and network tracking on this tab were started before the AF-BLOCK row's first action and the console cleared again at this row's start. Server log start line 502 (window = lines 503-520, `serve-AF-OFFLIST.log`). Fixture `example_11x11.json` imported; panel defaults (Repair, 5 min, Comprehensive Dictionary only ticked: DOM ticked labels `["Comprehensive Dictionary"]`, Min Score 30).
- Absence check (Bash, `data/wordlists/comprehensive.txt` of the clone), with a positive control: `TTE in comprehensive.txt: 0`; control `ERA in comprehensive.txt: 1`; `grep -n -i '^TTE'` printed nothing.
- Instrument (rule 13): patch installed before Start, plus a `MutationObserver` on `document.body` collecting the text of added nodes (to catch the toast). Proof: `__fills[0].body` non-empty, `"locked_cells":[[10,4],[10,5],[10,6]]`; status 202; task `4e8964ca-9d62-4b5f-93b5-91e3b40d500c`; 12 progress samples. Files (`ls -l`): `AF-OFFLIST-fills.json` 1237 bytes, `AF-OFFLIST-sse.json` 4183 bytes.
- Typed word: `TTE` at r10c4-c6 (real clicks and key events). Grid before Start (DOM): `...#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#TTE#...`.
- Steps and observed:
  - O1 `Start Autofill`. Progress samples (server timestamps relative to the first): `Starting CLI process...` 0 ms, `Loaded 44024 words, starting autofill` 315 ms, then at 396 ms a `running` sample, progress 35, message `Typed words not in the selected word lists: TTE`, carrying `off_list_cells` `[[10,4],[10,5],[10,6]]`; then `Analyzing grid`, `43 empty slots, 0 dead ends, 0 blocking words`, `Complete! 44/44 slots filled` (576 ms) and the `complete` event (608 ms) with `success` true, `blocked` false, `stuck_cells` `[]`, `off_list_cells` the same three cells, and `warnings` `["Typed words not in the selected word lists: TTE"]`.
  - O2 The run proceeded: no block, the solver ran and filled. Panel at the 1 s, 2 s, 3 s and 4 s reads: `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset`. End grid (DOM): `NEA#ACE#AMI/ANE#NRA#LIN/EARPIERCING/###STAN#MAR/DEPART#NORA/OER#AIG#NET/OROS#OOCYTE/RIM#INAT###/DEPOSITSLIP/IST#ASE#ABE/ETS#TTE#INA`: the typed `TTE` at r10c4-c6 is unchanged.
  - O3 Red cells read from the DOM at the end (`__red()`): `[[10,4],[10,5],[10,6]]`: exactly the three `TTE` cells, and they stay red on the filled grid.
  - O4 Toast: the observer recorded an added node with the text `Typed words not in the selected word lists: TTE×` (the `×` is its close button). It had gone by the time the 4 s read ran (no element with that text left in the DOM), so it lives longer than the first poll but under about 4 s; I did not time it more closely.
- Judgement against the criterion: the run proceeded and filled; the three cells of the off-list word are red; the toast text is the criterion's, with `TTE` for `<WORD>`: met as written.
- Console errors: browser tool, onlyErrors, tracking on before the first action of the AF-BLOCK row, read at the end of this row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 18 requests in the window (`requests: 18 5xx: 0 4xx: 0`; 1 `POST /api/fill/with-progress` 202). Browser tool: 0 of 13 `/api/` requests since the last read were 5xx.
- F-FEEDBACK notes: `Start Autofill` -> progress and then the toast `Typed words not in the selected word lists: TTE` within about 0.4 s of the first sample (the sample is at 396 ms); the finished run -> `Successfully filled 44/44 slots!` and the grid filled within the 1 s read; plain language, no error.
- Observations (not judged against a criterion): (1) The three `TTE` cells stay red after a successful fill, with `Successfully filled 44/44 slots!` beside them. (2) The toast is gone within about 4 s.
- Evidence: `AF-OFFLIST-fills.json`, `AF-OFFLIST-sse.json`, `serve-AF-OFFLIST.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-LOCKED-CROSS — Repair with a typed off-list word and a typed listed word below the score floor, each crossed by open slots: the crossing slots are filled, `stuck_cells` empty (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the AF-BLOCK row's tab (id 1893513519, closed at the end of this row; tab 1893513492 untouched). Criterion (plan 8.6, AF-LOCKED-CROSS): "Under Repair, type an off-list word and a listed word below the score floor, each crossed by open slots; Start" -> "The run fills the crossing slots or reports them in `"stuck_cells"`; it never rejects every placement".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded; console and network tracking on this tab were started before the AF-BLOCK row's first action and the console cleared again at this row's start. Server log start line 523 (window = lines 524-551, `serve-AF-LOCKED-CROSS.log`). Fixture `example_11x11.json` imported; panel defaults (algorithm `repair`, 5 min, Comprehensive Dictionary, `Min Score: 30`; request `min_score` 30, `algorithm` `repair`).
- Words and the floor. The floor is the panel's Min Score, 30. Scores are the CLI's own scorer (`cli/src/fill/word_list.py`, `WordList(...)` over `comprehensive.txt`, run read-only from Bash; the plain shipped lists carry no per-word scores, so this is the score the run uses):
```
SEE 6
TTE None
STA 36   EAN 36   EIN 36   IFAT 43   CREATIONIST 107   ANGLEE 32
```
  Typed listed word below the floor: `SEE` (in `comprehensive.txt`: `grep -c` 1; score 6 < 30) at r0c0-c2. Typed off-list word: `TTE` (`grep -c` 0; the AF-OFFLIST check, control `ERA` 1) at r10c4-c6; no score. The slot r0c0-c2 is crossed by down slots c0, c1, c2 (3 letters each, r0-r2); `TTE` is crossed by down slots c4 (r7-r10), c5 (r0-r10) and c6 (r5-r10).
- Instrument (rule 13): patch installed before Start (and the `MutationObserver` of AF-OFFLIST). Proof: `__fills[0].body` non-empty, `"locked_cells":[[0,0],[0,1],[0,2],[10,4],[10,5],[10,6]]`; status 202; task `04798d75-3917-4a26-864a-455d919bce9a`; 12 progress samples. Files (`ls -l`): `AF-LOCKED-CROSS-fills.json` 1255 bytes, `AF-LOCKED-CROSS-sse.json` 4184 bytes.
- Steps and observed:
  - X1 Typed with real clicks and key events. Grid before Start (DOM): `SEE#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/.........../...#...#.../...#TTE#...`.
  - X2 `Start Autofill`. Panel at the 1 s to 6 s reads: `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset`. The last SSE sample: `complete`, `success` true, `blocked` false, `stuck_cells` `[]`, `off_list_cells` `[[10,4],[10,5],[10,6]]`; the run did not reject any placement.
  - X3 End grid (DOM): `SEE#ACE#LAT/TAI#NRA#EGO/ANNIVERSARY/###DIAN#DEO/DESALT#ASET/ELA#SIA#TOA/PETA#ONIONS/OVI#INGA###/SEATFILLERS/INT#ASE#ANI/TSE#TTE#RAE`. The typed cells are unchanged. Crossing slots, final state (read from that grid): down c0 r0-r2 `STA`, down c1 r0-r2 `EAN`, down c2 r0-r2 `EIN`; down c4 r7-r10 `IFAT`, down c5 r0-r10 `CREATIONIST`, down c6 r5-r10 `ANGLEE`. All six are filled; their scores above (36, 36, 36, 43, 107, 32) are all at or above the floor of 30.
  - X4 Red cells (`__red()`): `[[10,4],[10,5],[10,6]]`: the off-list `TTE` only; `SEE`, listed but below the floor, is not red. The toast `Typed words not in the selected word lists: TTE×` was recorded by the observer.
- Judgement against the criterion: both words were typed and crossed by open slots; the run filled every crossing slot (stuck_cells `[]`) and rejected no placement: met as written. The floor did not stop a locked below-floor word from standing or its crossings from being filled.
- Console errors: browser tool, onlyErrors, tracking on before the first action of the AF-BLOCK row, read at the end of this row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 28 requests in the window (`requests: 28 5xx: 0 4xx: 0`; 1 `POST /api/fill/with-progress` 202). Browser tool: 0 of 16 `/api/` requests since the last read were 5xx.
- F-FEEDBACK notes: `Start Autofill` -> the filled grid and `Successfully filled 44/44 slots!` within the 1 s read; the off-list toast as in AF-OFFLIST; no error message arose.
- Observations (not judged against a criterion): (1) The `stuck_cells` path was not exercised: the run filled everything, so only the "fills the crossing slots" arm of the criterion was observed. (2) `ANGLEE` (score 32) is the only crossing word within 2 points of the floor.
- Evidence: `AF-LOCKED-CROSS-fills.json`, `AF-LOCKED-CROSS-sse.json`, `serve-AF-LOCKED-CROSS.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-NOLISTS — Every word list unticked: Start is disabled with `Select at least one word list` (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, a new tab (id 1893513521, closed at the end of the last row of this group; tab 1893513492 untouched). Criterion (plan 8.6, AF-NOLISTS; spec I5): "Untick every word list" -> "Start is disabled with `Select at least one word list` (I5)".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), `http://127.0.0.1:5000/` loaded; the browser tool's console and network reads were first called on this tab right after the page load, before the first action, console cleared then. Server log start line 557 (window = lines 558-569, `serve-AF-NOLISTS.log`). Empty default grid (no import).
- Steps and observed:
  - N1 Clicked `Autofill`. Panel header `Autofill · 30 empty slots`; DOM ticked list checkboxes before the change: Comprehensive Dictionary only (of Comprehensive Dictionary, Classic Crosswordese, Expressions & Slang, Foreign Classics, Foreign Words, Demo Words); `Start Autofill` `disabled` false.
  - N2 Clicked the Comprehensive Dictionary checkbox (DOM `.click()`), the only ticked list, which leaves every list unticked. Read from the DOM after 600 ms: ticked labels `[]`; `Start Autofill` button `<button class="xw-primary-btn" disabled="">Start Autofill</button>`, `disabled` = `true`; the hint element (`xw-insp-mini`) textContent `Select at least one word list`.
  - N3 No `/api/fill` request was made (browser tool's `/api/` list since the page load: `GET /api/wordlists` 200 and the load requests only; no POST).
- Judgement against the criterion: Start is disabled and the text is exactly the criterion's: met as written.
- Console errors: browser tool, onlyErrors, tracking on before the first action, read at the end of the row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 12 requests in the window (`requests: 12 5xx: 0 4xx: 0`). Browser tool: 0 of 1 `/api/` requests in the last read were 5xx (`GET /api/wordlists` 200).
- F-FEEDBACK notes: unticking the last list -> Start disabled and the hint `Select at least one word list` visible by the 600 ms read (not timed more closely); no server call, no error message.
- Observations (not judged against a criterion): none.
- Evidence: `serve-AF-NOLISTS.log`
- Verdict: PASS · Severity: — · Known: none needed

### FULL-GRID — A grid with every white cell filled: the Autofill panel's Start is disabled and the hint says to clear cells (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the AF-NOLISTS row's tab (id 1893513521; tab 1893513492 untouched). Criterion (plan 8.6, FULL-GRID; spec P18): "Fill every cell, open the Autofill panel" -> "Start is disabled; the hint says to clear cells (P18)".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 2 -> 0), `http://127.0.0.1:5000/` loaded; the browser tool's console and network tracking had been on in this tab since before AF-NOLISTS's first action, the console cleared again at this row's start. Server log start line 569 (window = lines 570-584, `serve-FULL-GRID.log`).
- How the grid was filled: `Import` -> Upload File with the shipped fixture `data/grids/example_15x15_filled_complete.json` of the clone (copied to the scratch dir, uploaded through the browser tool's file-upload action; copy in the evidence dir as `fixture-example_15x15_filled_complete.json`), then `Import Grid`. Not typed.
- Steps and observed:
  - F1 Import preview (DOM text): `Size: 15×15`, `Cells: 225`, `Filled: 195`. After `Import Grid` the sidebar stats read (DOM): `Total 225`, `Black 30·13.3%`, `Filled 100.0%`, `Words 70`. 195 + 30 = 225, so every white cell holds a letter.
  - F2 Clicked `Autofill`. Panel header `Autofill · 0 empty slots`; `Start Autofill` button `disabled` = `true`; the hint element (`xw-insp-mini`) textContent `Clear some cells to run autofill again`. Ticked list: Comprehensive Dictionary (default).
- Judgement against the criterion: Start is disabled and the hint tells the user to clear cells, in the wording the spec gives for P18: met as written.
- Console errors: browser tool, onlyErrors, read at the end of the row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 15 requests in the window (`requests: 15 5xx: 0 4xx: 0`; no `/api/fill` request). Browser tool: 0 of 8 `/api/` requests in the last read were 5xx.
- F-FEEDBACK notes: `Import Grid` -> the grid filled and the sidebar stats updated within the 1 s read; opening Autofill -> Start disabled with the hint at once (600 ms read); plain language, no error.
- Observations (not judged against a criterion): none.
- Evidence: `serve-FULL-GRID.log`, `fixture-example_15x15_filled_complete.json`
- Verdict: PASS · Severity: — · Known: none needed

### A2 — Autofill with panel defaults on the 11x11 grid, letters typed first (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the AF-NOLISTS row's tab (id 1893513521; tab 1893513492 untouched). Carried definition: A2 of `docs/dev/qa/2026-10-22-fresh-install-run.md` (panel defaults on the 11x11). Criterion (plan 8.6, Autofill: A2, A3, A4): "Panel returns to idle by itself; every letter typed before Start is unchanged".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 2 -> 0), `http://127.0.0.1:5000/` loaded; the browser tool's console and network tracking on since before AF-NOLISTS's first action, console cleared at this group's start. Server log start line 595 for the whole Autofill group (A2, A3, A4: window = lines 596-661, `serve-Autofill.log`). Fixture `example_11x11.json` imported (Import -> Upload File -> Import Grid; copy `fixture-example_11x11.json`).
- Panel defaults (DOM): algorithm `Repair (Recommended)` (value `repair`), timeout `5 min` (value 300), Min Score 30, ticked lists `["Comprehensive Dictionary"]`. Note the 2026-10-22 run's default Min Score was 50; it is 30 here.
- Typed (real clicks and key events) `SEE` at r0c0-c2 and `ARE` at r8c0-c2. Grid before Start (DOM): `SEE#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/ARE......../...#...#.../...#...#...`.
- Instrument (rule 13): patch installed before Start. Proof: the captured request body is non-empty, `"locked_cells":[[0,0],[0,1],[0,2],[8,0],[8,1],[8,2]]`, `algorithm` `repair`, `min_score` 30, `timeout` 300, `wordlists` `["comprehensive"]`; status 202; task `6c7d80d6-60e6-4c92-a65d-f8bdef86f20c`; 11 progress samples (last: status `complete`, message `Complete`). Files (`ls -l`): `A2-fills.json` 1252 bytes, `A2-sse.json` 3737 bytes.
- Steps and observed:
  - T1 `Start Autofill`, polled each 1 s with the typed cells compared against the DOM at every poll: the first poll (1 s) already read `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset`; typed-cell mismatches over all polls: 0. Progress messages (SSE): `Starting CLI process...`, `Loading wordlist 1/1`, `Loaded 44024 words, starting autofill`, `43 empty slots, 0 dead ends, 0 blocking words`, `Stripped 0 blocking words`, `Complete! 44/44 slots filled`, `Successfully filled 44/44 slots`.
  - T2 Terminal state after 3 more seconds (DOM): panel `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset`, buttons `["Reset"]`; no run-in-progress control, no Cancel. Grid after: `SEE#SAN#FRI/ANS#ONA#LON/CLAYPIGEONS/###OHMS#ODE/BOSNIA#BREA/ESA#ALS#IAM/MTNS#HIATUS/OER#NOTI###/AREYOUALONE/NIM#ISR#NEA/SAO#RES#EON`, no `.` left.
  - T3 Typed-letter comparison by script (letters non-`.` in the before grid against the same cell after): changed cells `[]`; `SEE` and `ARE` unchanged.
- Judgement against the criterion: the panel left the running state by itself (within 1 s) at `Successfully filled`, and all six typed letters are unchanged: met as written. The 2026-10-22 A2 FAIL (S2, run never ended at min score 50) does not reproduce at the panel's current defaults.
- Console errors: browser tool, onlyErrors, read at the end of the Autofill group (after A4) -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): see the group line under A4: server log 0 of 60 requests. Browser tool: `POST /api/fill/with-progress` 202.
- F-FEEDBACK notes: `Start Autofill` -> `Successfully filled 44/44 slots!` and the filled grid within 1 s; no toast read; no error message.
- Observations (not judged against a criterion): none.
- Evidence: `A2-fills.json`, `A2-sse.json`, `serve-Autofill.log`
- Verdict: PASS · Severity: — · Known: none needed

### A3 — Cancel a run on the 15x15 grid, letters typed first (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the same tab (id 1893513521). Carried definition: A3 of `docs/dev/qa/2026-10-22-fresh-install-run.md` (Cancel on the 15x15, defaults). Criterion (plan 8.6, Autofill: A2, A3, A4): "Panel returns to idle by itself; every letter typed before Start is unchanged"; the carried expectation is that the UI is back to idle after Cancel.
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), page reloaded; console cleared at the group's start; server window as under A2. Fixture `example_15x15.json` imported (blank grid, `Filled: 0`; copy `fixture-example_15x15.json`). Panel defaults as in A2 (Repair, 5 min, Min Score 30, Comprehensive Dictionary), header `Autofill · 78 empty slots`.
- Typed `SEE` at r0c0-c2 and `CAT` at r6c0-c2. Grid before Start (DOM): `SEE..#....#..../.....#....#..../.....#....#..../###........#.../......#......../...#...##....##/CAT.#....#...../.............../.....#....#..../##....##...#.../........#....../...#........###/....#....#...../....#....#...../....#....#.....`.
- Instrument (rule 13): patch installed before Start. Proof: request body non-empty, `"locked_cells":[[0,0],[0,1],[0,2],[6,0],[6,1],[6,2]]`; status 202; task `03b71c44-4fda-4108-bb7d-9583ee61b354`; 10 progress samples. Files (`ls -l`): `A3-fills.json` 1884 bytes, `A3-sse.json` 3719 bytes.
- Steps and observed:
  - C1 `Start Autofill`, polled every 0.5 s: `Autofill · 78 empty slots | Stripped 0 blocking words | 30%` with a `Cancel` button at 0.5 s to 2.0 s, then `Autofill · 35 empty slots | Filling: 43/78 slots (500 steps) | 53%` at 2.5 s and 3.0 s (the on-screen header count fell while a progress grid was shown; the typed-letter check ran at each poll, see C3).
  - C2 `Cancel` clicked (DOM `.click()`) at 3.0 s after Start. Within 0.5 s the panel read `Autofill · 78 empty slots | Cancelled by user | Keep partial fill | Reset`, and stayed so over the 5 s of polling that followed (no further change, no Cancel button). The network log shows `POST /api/fill/cancel/03b71c44-4fda-4108-bb7d-9583ee61b354` 200. The last SSE sample is `error` with message `CLI Error (code -15): Unknown error`; the panel text did not show it, it showed `Cancelled by user`.
  - C3 Typed letters: mismatches against the DOM at every poll (6 before Cancel, 10 after): 0; the one progress sample that carries a grid (the `Filling: 43/78 slots (500 steps)` one) matches the six typed cells; grid after Cancel equals the before grid (changed cells `[]`).
  - C4 Clicked `Reset`: panel `Autofill · 78 empty slots | OPTIONS`, buttons `["Start Autofill"]`, `Start Autofill` enabled; grid still equal to the before grid. So the idle state with Start is reached after `Reset`; after Cancel the panel itself shows the terminal state `Cancelled by user` with `Keep partial fill` / `Reset` (the §2.3 cancelled row, as in AF-LOCK and AF-REFILL).
- Judgement against the criterion: the run stopped on Cancel, the panel is out of the running state and offers `Keep partial fill` / `Reset`, Start returns after `Reset`, and no typed letter changed: met as written. Read on one point: "idle" is taken as spec 2.3's cancelled state (not running, no Cancel), as AF-LOCK did; Start is not shown until `Reset` is pressed.
- Console errors: see the group line under A4: "No console errors or exceptions found for this tab."
- 5xx (header ruling): see the group line under A4. Server log lines for the cancel: `CLI process failed with return code -15` (the cancelled solver, as in the 2026-10-22 A3) and `POST /api/fill/cancel/03b71c44-4fda-4108-bb7d-9583ee61b354` 200.
- F-FEEDBACK notes: `Start Autofill` -> progress text and `Cancel` within 0.5 s; `Cancel` -> `Cancelled by user` with `Keep partial fill` / `Reset` within 0.5 s; `Reset` -> options and `Start Autofill` back within 0.8 s; no error text shown in the panel.
- Observations (not judged against a criterion): (1) The cancelled run's last SSE sample is an `error` event with `CLI Error (code -15): Unknown error`; the UI does not show it. (2) The Repair run on this 15x15 was still running 3 s in and had made no complete fill, so Cancel hit a live run.
- Evidence: `A3-fills.json`, `A3-sse.json`, `serve-Autofill.log`
- Verdict: PASS · Severity: — · Known: none needed

### A4 — Autofill, option "Repair (Recommended)" on the 11x11 grid, letters typed first (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the same tab (id 1893513521). Carried definition: A4 of `docs/dev/qa/2026-10-22-fresh-install-run.md` (option "Repair (Recommended)", 11x11; that run also set 2 min, here every other setting is the panel default). Criterion (plan 8.6, Autofill: A2, A3, A4): "Panel returns to idle by itself; every letter typed before Start is unchanged".
- Pre-run: storage cleared from `/api/health` (`localStorage.length` 3 -> 0), page reloaded; `example_11x11.json` imported; `SEE` at r0c0-c2 and `ARE` at r8c0-c2 typed as in A2 (grid before Start identical to A2's).
- The option, read from the select (DOM): options `Repair (Recommended)|repair`, `Hybrid (Beam + Repair)|hybrid`, `Beam Search|beam`, `Classic CSP|trie`. Selected by setting the select's value to the option whose text is `Repair (Recommended)` and firing `change`; read back: selected text `Repair (Recommended)`, value `repair`; timeout `5 min`, Min Score 30, lists `["Comprehensive Dictionary"]`.
- Instrument (rule 13): patch installed before Start. Proof: request body non-empty, `"locked_cells":[[0,0],[0,1],[0,2],[8,0],[8,1],[8,2]]`, `algorithm` `repair`, `min_score` 30, `timeout` 300, `wordlists` `["comprehensive"]`; status 202; task `b2610c60-8e68-4003-a7e0-7bc81b586573`; 11 progress samples, last `complete`. Files (`ls -l`): `A4-fills.json` 1252 bytes, `A4-sse.json` 3736 bytes.
- Steps and observed:
  - R1 `Start Autofill`, polled each 0.5 s: `Autofill · 43 empty slots | Stripped 0 blocking words | 30%` at 0.5 s, `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset` at 1.0 s; typed-cell mismatches over all polls: 0.
  - R2 After 3 more seconds: panel `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset`, buttons `["Reset"]`. Grid after: `SEE#SAN#FRI/ANS#ONA#LON/CLAYPIGEONS/###OHMS#ODE/BOSNIA#BREA/ESA#ALS#IAM/MTNS#HIATUS/OER#NOTI###/AREYOUALONE/NIM#ISR#NEA/SAO#RES#EON` (equal to A2's: the run is deterministic on the same input). Typed cells compared by script against the before grid: changed `[]`.
- Judgement against the criterion: the panel left the running state by itself at `Successfully filled`, typed letters unchanged: met as written. The 2026-10-22 A4 FAIL (S2, partial 20/44 at min score 50) does not reproduce at the current defaults; this run did not set 2 min or min score 50, so it says nothing about that setting.
- Console errors (group A2, A3, A4): browser tool, onlyErrors, tracking on since before AF-NOLISTS's first action, read after A4 -> "No console errors or exceptions found for this tab."
- 5xx (header ruling, group A2, A3, A4): server log 0 of 60 requests in the window (`requests: 60 5xx: 0 4xx: 0`; 3 `POST /api/fill/with-progress` 202, 1 `POST /api/fill/cancel/...` 200). Browser tool: 0 of 4 `/api/fill` requests were 5xx (three 202, one 200).
- F-FEEDBACK notes: `Start Autofill` -> `Successfully filled 44/44 slots!` and the filled grid by the 1.0 s poll; no error message.
- Observations (not judged against a criterion): none beyond A2.
- Evidence: `A4-fills.json`, `A4-sse.json`, `serve-Autofill.log`
- Verdict: PASS · Severity: — · Known: none needed

### AF-DEFAULTS — Start with all panel defaults on the shipped 11x11 and 15x15 grids after typing letters: filled, or a partial with the typed letters intact and the panel at idle (`494ddb8`)
- Phase: 8.6 · Env: E1, the `494ddb8` clone (restarted server, log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, the same tab as the Autofill group (id 1893513521, closed at the end of this row; tab 1893513492 untouched). Criterion (plan 8.6, AF-DEFAULTS): "Press Start with all panel defaults on the shipped 11x11 and 15x15 example grids, after typing a few letters" -> "`Successfully filled`, **or** a partial result with every typed letter intact and the panel back at idle; the log records which".
- Pre-run: storage cleared from `/api/health` before each grid (`localStorage.length` 3 -> 0 for the 11x11, 3 -> 0 for the 15x15), `http://127.0.0.1:5000/` loaded; console and network tracking on since before AF-NOLISTS's first action, console cleared at this row's start. Server log start line 665 (window = lines 666-710, `serve-AF-DEFAULTS.log`). Fixtures `example_11x11.json` and `example_15x15.json` imported through Import -> Upload File -> Import Grid (copies `fixture-example_11x11.json`, `fixture-example_15x15.json`).
- Panel defaults on both grids (DOM): algorithm `Repair (Recommended)`, timeout `5 min`, Min Score 30, ticked lists `["Comprehensive Dictionary"]`; request body on each run: `algorithm` `repair`, `min_score` 30, `timeout` 300.
- Instrument (rule 13): patch installed before each Start. Files (`ls -l`): `AF-DEFAULTS-11a-fills.json` 1252 bytes, `AF-DEFAULTS-11a-sse.json` 2404; `AF-DEFAULTS-11b-fills.json` 1252, `AF-DEFAULTS-11b-sse.json` 3732; `AF-DEFAULTS-15-fills.json` 1884, `AF-DEFAULTS-15-sse.json` 15523.
- Steps and observed:
  - D1 11x11, attempt a (my choice of letters was poor): typed `CAT` at r0c0-c2 and `OAR` at r8c0-c2. `Start Autofill` -> at 0.5 s the panel read `Autofill · 43 empty slots | No word fits the highlighted letters. | Reset`; the request was accepted (status 202, task `a84f85f7-da7f-423b-a992-af056bffc308`, `locked_cells` the six typed cells), the run completed with no fill. This is the pre-flight block of AF-BLOCK: the DOM shows the row r8 cells (the 11-letter slot containing `OAR`) with the red tint (`rgba(184, 48, 24, 0.06)` on the slot, a stronger red letter fill on the typed cells), r8c3 `0.14`; no word of 11 letters starts `OAR`, which I did not check beforehand. Typed letters unchanged (mismatches over the polls 0; before and after grids identical), `Reset` shown. Not an answer to the criterion (a deliberate dead pattern is AF-BLOCK's case); recorded for completeness and re-run with fitting letters.
  - D2 11x11, attempt b: `Reset` (panel back to `Start Autofill`, enabled), `ARE` typed over `OAR` at r8c0-c2, `CAT` kept. Grid before Start (DOM): `CAT#...#.../...#...#.../.........../###....#.../......#..../...#...#.../....#....../...#....###/ARE......../...#...#.../...#...#...`. `locked_cells` `[[0,0],[0,1],[0,2],[8,0],[8,1],[8,2]]`; status 202; task `771bfca7-4e90-46dc-9746-abcd0a0aede8`; 11 progress samples, last `complete`. Panel: `Autofill · 43 empty slots | Stripped 0 blocking words | 30%` at 0.5 s, `Autofill · 0 empty slots | Successfully filled 44/44 slots! | Reset` at 1.0 s; buttons `["Reset"]`. Grid after: `CAT#OTE#NAP/ANE#BON#IMA/NICHEMARKET/###ARAS#IRT/ELLIOT#ATIE/MAE#NOG#AGR/ITAS#SEASON/REN#SARI###/AREYOUALONE/TOR#ACR#ERA/ENS#RED#RAN`. Typed letters compared by script: changed cells `[]`, mismatches at every 0.5 s poll 0.
  - D3 15x15 (blank shipped example, `Filled: 0`, header `Autofill · 78 empty slots`): typed `SEE` at r0c0-c2 and `CAT` at r6c0-c2. Grid before Start (DOM): `SEE..#....#..../.....#....#..../.....#....#..../###........#.../......#......../...#...##....##/CAT.#....#...../.............../.....#....#..../##....##...#.../........#....../...#........###/....#....#...../....#....#...../....#....#.....`. `Start Autofill`: `locked_cells` `[[0,0],[0,1],[0,2],[6,0],[6,1],[6,2]]`; status 202; task `2fe3f7dd-0686-4983-9558-d6f4fb0f2875`; 17 progress samples, last `complete`. Panel (0.5 s polls, changes only; times from Start): `Stripped 0 blocking words | 30%` 0.5 s; `Filling: 43/78 slots (500 steps) | 53%` 2.5 s; `Filling: 40/78 slots (1500 steps)` 5.5 s; `(2500 steps)` 8.6 s; `Filling: 43/78 slots (3500 steps)` 11.6 s; `Filling: 40/78 slots (4500 steps)` 14.6 s; `Filling: 50/78 slots (5500 steps) | 59%` 17.1 s; `Autofill · 0 empty slots | Successfully filled 78/78 slots! | Reset` at 18.6 s (the run's own end; nobody clicked anything). Grid after: `SEEIN#TBAS#ISAK/RAISA#ERNE#LETO/ANNES#NAIR#ACER/###RHODESIA#RIA/ADIEUS#SEANPENN/SEN#ARE##LSAT##/CATE#INAS#ELSOL/ONESECONDPLEASE/TERNS#SEAR#ONCD/##SETA##KAI#TAU/HOTSAUCE#TSGARP/ENA#BLANKETS###/IATE#AMSO#LUAUS/NIES#IRON#EILAT/ERST#TYRA#STERN`, no empty cell. Typed letters: changed cells `[]`; mismatches at every 0.5 s DOM poll 0; the 7 of 17 progress samples that carry a grid (checked from `AF-DEFAULTS-15-sse.json` by script): 0 mismatches on the six typed cells.
- Which happened, per grid (the log must record it): 11x11 -> `Successfully filled` (44/44, attempt b; attempt a was a pre-flight block from the letters I chose); 15x15 -> `Successfully filled` (78/78 after 18.6 s).
- Judgement against the criterion: both shipped grids reached `Successfully filled` at panel defaults with the panel back at its terminal state by itself (`Reset` shown, no Cancel) and every typed letter unchanged: met as written.
- Console errors: browser tool, onlyErrors, tracking on since before the first action of AF-NOLISTS, read at the end of this row -> "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 45 requests in the window (`requests: 45 5xx: 0 4xx: 0`; 3 `POST /api/fill/with-progress` 202). Browser tool: 0 of 26 `/api/` requests in its list (since the last clear) were 5xx.
- F-FEEDBACK notes: `Start Autofill` on the 11x11 -> `Successfully filled 44/44 slots!` and the filled grid by the 1.0 s poll; blocked attempt a -> `No word fits the highlighted letters.` with the slot tinted red within 0.5 s (plain language, no stack trace); on the 15x15, progress text updated about every 3 s and the final `Successfully filled 78/78 slots!` appeared at 18.6 s with the grid filled at once; no error text, no toast read.
- Observations (not judged against a criterion): (1) 15x15 Repair at defaults took 18.6 s here; the 2026-10-22 run's A3 on this grid never reached an end because it was cancelled at 3 s, so there is no earlier time to compare. (2) The panel's `Autofill · N empty slots` header counts fell and rose between progress samples on the 15x15 (35, 38, 28) while a run was live, then read 0 at the end.
- Evidence: `AF-DEFAULTS-11a-fills.json`, `AF-DEFAULTS-11a-sse.json`, `AF-DEFAULTS-11b-fills.json`, `AF-DEFAULTS-11b-sse.json`, `AF-DEFAULTS-15-fills.json`, `AF-DEFAULTS-15-sse.json`, `serve-AF-DEFAULTS.log`, `fixture-example_11x11.json`, `fixture-example_15x15.json`
- Verdict: PASS · Severity: — · Known: none needed

### L11 — Upload fixture F7 (non-ASCII): accented words fold, `ß`/`Æ`/`Ø` words are skipped with `not letters only` (`494ddb8`)
- Phase: 8.7 · Env: E1, the `494ddb8` clone (server log `serve-494ddb8-b.log`) · Browser: Chrome at `http://127.0.0.1:5000`, this row's own tab (id 1893513523, closed at the end; tab 1893513492 untouched). Carried definition: L11 of `docs/dev/qa/2026-10-22-fresh-install-run.md` (there UNSPECIFIED, `CAFÉ` stored with its accent). Criterion (plan 8.7, spec §4 item 1): "the accented words appear folded (`CAFÉ`→`CAFE`, `NAÏVE`→`NAIVE`, `ÜBER`→`UBER`) and `ß`/`Æ`/`Ø` words are skipped with `not letters only`".
- Pre-run: console and network tracking started right after the tab was created and the page loaded, both read once with `clear: true` (console: "No console messages found for this tab."), then the page was reloaded and the first action followed. Storage not cleared for this row (`localStorage.length` 3; the grid restored on load is irrelevant to Lists). Server log start line 714 (window = lines 715 to 769, `serve-Lists-CLI.log`, shared by the four cases of this task). Fixture `fixture-F7-nonascii.txt` (six lines, copied from `$SB/fixtures/F7-nonascii.txt`): `CAFÉ`, `NAÏVE`, `ÜBER`, `STRAßE`, `ÆTHER`, `SMØRBRØD`.
- Steps and observed:
  - U1 Lists rail → `Upload Wordlist` (`ALL WORDLISTS (6)`); the form shows `Wordlist Name:` (prefilled `F7-nonascii` from the file) and `Select File:`. the browser tool's file-input upload of the fixture → "Selected: F7-nonascii.txt (0.0 KB)". `Upload` → the dry-run Preview, pasted from `.wordlist-panel` text:
    ```
    Preview

    3 valid words

    3 skipped

    not letters only: 3
    CAFE	
    NAIVE	
    UBER	
    Confirm
    Cancel
    ```
    The Preview names the three kept words folded and gives the skip reason only as a count (`not letters only: 3`); it does not list which words were skipped.
  - U2 To see which words were skipped, the same dry run was replayed once from Bash (`POST /api/wordlists/import`, body `name` `f7-dry`, the fixture `content`, `dry_run` true; `GET /api/wordlists/custom/f7-dry` afterwards → 404, so nothing was stored). Response:
    ```
    {"skipped":[{"line":4,"reason":"not letters only","text":"STRAßE"},{"line":5,"reason":"not letters only","text":"ÆTHER"},{"line":6,"reason":"not letters only","text":"SMØRBRØD"}],"words":[{"score":null,"word":"CAFE"},{"score":null,"word":"NAIVE"},{"score":null,"word":"UBER"}]}
    ```
    The skipped words are `STRAßE` (line 4), `ÆTHER` (5) and `SMØRBRØD` (6), each with reason `not letters only`.
  - U3 `Confirm` → `POST /api/wordlists/import` 201 (the preceding dry run 200), `ALL WORDLISTS (7)`, card `F7-Nonascii` with tags `custom`, `uploaded`; its detail: "Uploaded from F7-nonascii.txt / Category: custom / Words: 3 / Words (3)": `CAFE`, `NAIVE`, `UBER`.
  - U4 Stored list, `GET /api/wordlists/custom/f7-nonascii` → 200:
    ```
    {"metadata":{"key":"custom/f7-nonascii","name":"F7-Nonascii","word_count":3},"words":["CAFE","NAIVE","UBER"]}
    ```
    Folds: `CAFÉ`→`CAFE`, `NAÏVE`→`NAIVE`, `ÜBER`→`UBER` observed in the Preview, the card and the stored list; `ß`, `Æ`, `Ø` words skipped with `not letters only`.
  - U5 Cleanup. The native `window.confirm` was stubbed immediately before the `Delete` click (it blocks the browser extension; the stub records the message and returns true): `window.__confirms` → `["Delete wordlist \"custom/F7-nonascii\"? This cannot be undone."]`. After: `ALL WORDLISTS (6)`, no `F7-Nonascii` card, `GET /api/wordlists` lists six keys with no `f7`, `data/wordlists/custom/` in the clone holds only `demo_words.txt`. The clone's custom lists are as before the row.
- Console errors: browser tool, onlyErrors, tracking on since before the first action, read after SR2 (covers all four browser cases) → "No console errors or exceptions found for this tab."
- 5xx (header ruling): server log 0 of 55 requests in the window, which covers L11, SR4, SR2 and CLI-normalize (`requests: 55 5xx: 0 4xx: 2`; the two 4xx are my own deliberate GETs: `custom/f7-dry` → 404 in U2 and `custom/F7-nonascii` → 404 after the delete). Browser tool: 2 of 30 `/api/` requests reported 503, both `GET /api/progress/<id>` (SSE, SR2's two searches) that the server log records as 200 (the known tool artefact).
- F-FEEDBACK notes: file choice shows "Selected: F7-nonascii.txt (0.0 KB)" at once; `Upload` shows the Preview (counts, reason count, folded words) within the 1.5 s read; `Confirm` adds the card, `Words (3)` and the count (7) within 1.5 s, no toast; `Delete` asks the confirm (stubbed, message captured) and the card is gone within 1.5 s, no toast. No error arose.
- Observations (not judged against a criterion): (1) the Preview reports skipped words only as a reason count, not by name; a novice who loses `STRAßE` is not told which word. (2) After the delete, `GET /api/wordlists/custom/f7-nonascii` (lowercase) still answered 200 with the three words (browser fetch at 23:05:38 and curl at 23:05:42, server log lines 29 and 31) while the exact-case `custom/F7-nonascii` answered 404, the file was gone from disk, and `GET /api/wordlists` no longer listed it. Whether that is a case-insensitive lookup or a stale cache I did not establish; no UI path reads that URL. (3) The upload name was derived from the file name (`F7-nonascii`) and shown as `F7-Nonascii`; the key is the lowercased `custom/f7-nonascii` but the delete message names `custom/F7-nonascii`.
- Evidence: `fixture-F7-nonascii.txt`, `serve-Lists-CLI.log`
- Verdict: PASS · Severity: — · Known: none needed

### SR4 — With every word list unticked the Search button is disabled with `Select at least one word list` (`494ddb8`)
- Phase: 8.7 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the tab of L11. Carried definition: SR4 of `docs/dev/qa/2026-10-22-fresh-install-run.md` (there UNSPECIFIED: the search ran and returned `CAT` from a source `builtin`, the button not disabled). Criterion (plan 8.7, spec §4 item 2): "untick every list, Search tab: the Search button is disabled with `Select at least one word list`".
- Pre-run: as L11 (same tab, tracking on, window as under L11).
- Steps and observed:
  - V1 Search tab, `Search in wordlists:` six boxes read from the DOM: `Comprehensive Dictionary` ticked, the other five unticked (no `F7-Nonascii` entry, deleted in L11).
  - V2 Pattern `C?T` entered (so an empty pattern cannot be the reason for a disabled button). Search button before unticking: `{disabled: false, text: "Search"}`.
  - V3 Unticked the one ticked box (DOM `.click()`). Boxes read back: `[false,false,false,false,false,false]`. Search button: `{disabled: true, text: "Search"}`; pattern still `C?T`. Panel text, top: `Pattern Search / Search / Select at least one word list / Use ? for unknown letters. Example: C?T finds CAT, COT, CUT / Search in wordlists: ...`. The hint `Select at least one word list` is shown.
- Console errors, 5xx: see L11 (one window, one console read for the four cases).
- F-FEEDBACK notes: unticking the last box disables the button and shows the hint within 0.5 s; no request is sent, no error text.
- Observations (not judged against a criterion): none. The 2026-10-22 SR4 behaviour (search ran on a `builtin` source) does not reproduce.
- Evidence: —
- Verdict: PASS · Severity: — · Known: none needed

### SR2 — After a Search, the first result lies inside the inspector's visible rect with no user scroll, at 1440×900 and 1024×768 (`494ddb8`)
- Phase: 8.7 · Env: E1, the `494ddb8` clone · Browser: Chrome at `http://127.0.0.1:5000`, the tab of L11, navigated to `/api/health` and a same-origin iframe added (ENV-3) at each size. Criterion (plan 8.7, spec §4 item 2 and 0.2.15): "default list ticked, search `C?T` in the Search tab at 1440×900 and 1024×768 (the iframe method): once results render, the first `.result-item` lies inside `.xw-inspector`'s visible rect with no user scroll".
- Pre-run: as L11. Per size: a fresh iframe loaded `/`, Search tab opened, the default list read (only `Comprehensive Dictionary` ticked, as in F-LISTS), pattern `C?T` entered, `.xw-inspector` `scrollTop` read before pressing Search, then the Search button clicked by script; no wheel, key or scroll call was made by me.
- Steps and observed (rects in the iframe's own viewport pixels, from `getBoundingClientRect`):
  - W1 1440×900. iframe `innerWidth`×`innerHeight` = 1440×900. Before Search: `.xw-inspector` `scrollTop` 0, `scrollHeight` 846, `clientHeight` 846. Results header `Results (7)`; first `.result-item` text `CAT / 31 / comprehensive / 3 letters`.
    ```
    .xw-inspector      {"x":981,"y":54,"w":459,"h":846,"top":54,"bottom":900,"left":981,"right":1440}   visible rect (clipped to viewport): top 54, bottom 900, left 981, right 1440
    first .result-item {"x":1013,"y":467.8046875,"w":379,"h":56.71875,"top":467.8046875,"bottom":524.5234375,"left":1013,"right":1392}
    after: scrollTop 340.5, scrollHeight 1186, clientHeight 846
    ```
    467.8 ≥ 54 and 524.5 ≤ 900, 1013 ≥ 981 and 1392 ≤ 1440: inside.
  - W2 1024×768. iframe `innerWidth`×`innerHeight` = 1024×768. Before Search: `scrollTop` 0, `scrollHeight` 747, `clientHeight` 706. `Results (7)`; first `.result-item` text `CAT / 31 / comprehensive / 3 letters`.
    ```
    .xw-inspector      {"x":645,"y":54,"w":379,"h":714,"top":54,"bottom":768,"left":645,"right":1024}   visible rect: top 54, bottom 768, left 645, right 1024
    first .result-item {"x":677,"y":327.8046875,"w":299,"h":56.71875,"top":327.8046875,"bottom":384.5234375,"left":677,"right":976}
    after: scrollTop 480.5, scrollHeight 1186, clientHeight 706
    ```
    327.8 ≥ 54 and 384.5 ≤ 768, 677 ≥ 645 and 976 ≤ 1024: inside.
  - W3 `scrollTop` went from 0 to 340.5 (1440×900) and to 480.5 (1024×768) by itself after the results rendered; that is the panel scrolling the results into view (spec §4 item 2), not a user scroll.
- Console errors, 5xx: see L11 (the two browser-tool 503s are the SSE GETs of these two searches, logged 200 by the server).
- F-FEEDBACK notes: results appeared and the section scrolled into view within the 0.25 s polling steps plus 1.2 s settle; no spinner reading was taken beyond that; no error text.
- Observations (not judged against a criterion): at 1024×768 the first result sits at y 328 of 768, at 1440×900 at y 468 of 900; both below the panel top, so the checklist and the word-list boxes are scrolled off, as the spec intends.
- Evidence: —
- Verdict: PASS · Severity: — · Known: none needed

### CLI-normalize — `normalize 'Hello, World!'` returns `HELLOWORLD` (`494ddb8`)
- Phase: 8.7 · Env: E1, the `494ddb8` clone · Browser: none (Bash). Criterion (plan 8.7, spec §4 item 3): `normalize "Hello, World!"` → `HELLOWORLD`, `normalized` `HELLOWORLD`.
- Pre-run: the command as given, `$SB/e1.sh "cd $SB/e1/crossword-helper && python -m cli.src.cli normalize 'Hello, World!' --json-output"`, first returned `/bin/bash: python: command not found` (rc 127): under E1 `$SB/bin` links `python3`, not `python`, and the clone's `venv` is not active. Re-run with `source venv/bin/activate &&` before it, as the task allowed.
- Steps and observed: `$SB/e1.sh "cd $SB/e1/crossword-helper && source venv/bin/activate && python -m cli.src.cli normalize 'Hello, World!' --json-output"` → rc 0, output:
  ```
  {
    "original": "Hello, World!",
    "normalized": "HELLOWORLD",
    "rule": {
      "type": "default",
      "description": "Letters only",
      "explanation": "No specific pattern matched - keeping letters only, uppercased",
      "examples": [],
      "confidence": "medium"
    },
    "alternatives": []
  }
  ```
  `normalized` is `HELLOWORLD`.
- Console errors, 5xx: not a browser case; the command does not touch the server.
- F-FEEDBACK notes: not applicable (CLI).
- Observations (not judged against a criterion): the README-style invocation `python -m cli.src.cli ...` needs the venv active under E1; without it `python` does not exist on `$SB/bin`. That is the E1 sandbox (symlinks to `python3` only), not the app.
- Evidence: `CLI-normalize.txt` (the venv run's output and rc 0 as shown above; the file holds the output only)
- Verdict: PASS · Severity: — · Known: none needed

## Close (Task 8.7 Steps 2–3, 2026-10-26)

Code under test: `494ddb8` (origin/main) for every row from F-TOUR's re-run on; the 8.3 install rows ran on
`e4e881e` (header). Verdicts per area are the Coverage table above; its counts, by command:

```
$ sed -n '/^## Coverage/,/^## Cases/p' <run-log> | awk -F'|' '/^\| /{...print the Verdict's first word, plus "(nit)"}' | sort | uniq -c
   2 FAIL (nit)
  42 PASS
```

Coverage check (plan Step 2): `areas.txt` holds 44 spec §6 areas; the loop printed nothing against this log.
Positive control: on a copy with the `| New: TH4 |` row deleted it printed `MISSING: New: TH4`. The check is
a substring match, so it proves each area name appears, not that its row is filled; the empty-Verdict scan
found only `New: F-FEEDBACK`, closed below.

### FAIL and BLOCKED, with owning phase

| Area | Verdict | Owning phase | Disposition |
|---|---|---|---|
| New: TH3 | FAIL (nit) | Phase 6 (Theme panel, spec §3.8) | Known #80 (`nit`): Apply All counts a word it re-places where the single apply already put it. Accepted by default; the owner did not rule. |
| New: F-FEEDBACK | FAIL (nit) | Phase 6 (saves) | See below. No matching open issue. |
| New: F-TOUR | PASS on `494ddb8` | Phase 6 (Theme panel) | FAIL on `e4e881e`, fixed by #92 (`494ddb8`), re-run cold PASS. |

No row is BLOCKED. Serious findings: none failed a criterion; one Observation was filed as serious: **#93**
(TH5: Save grid's name prompt opens under the Theme panel; at 1024 px its field, Save and Cancel cannot be
clicked, only Enter saves), put in scope for the next fix session by the owner.

### F-FEEDBACK verdict

Judged across every browser row's `F-FEEDBACK notes:` line (rows before the brief added that line —
the install rows, F-TOUR and F-WORKFLOW — are judged from their steps).

- **Within 2 s:** no note records a reaction later than 2 s; autofill and imports show a busy state.
- **Visible feedback — FAIL (nit):** a Save that forks `<name> (copy)` (SAVE-TABS) shows no message, no
  status line and no toast, so a novice cannot tell the grid was saved under another name. Silent but not
  judged a failure, because the grid or the panel visibly changes: `Open saved` (grid replaced, no message;
  onto an unchanged or empty grid nothing changes), a Search placement written around a theme-locked cell
  (SR-PLACE), the refreshed theme suggestions (TH2b), typing during a run (AF-GATE, banner shown), and
  Export (only "Generating … file..." — no message when no file arrives, F-EXPORT X2/X3).
- **Error wording — PASS with rough edges:** no stack trace, raw JSON or bare HTTP code was seen. Rough
  edges: import errors append the browser's parser text after "Error:" (F-IMPORT I5, I6); Verify's
  "1 unfillable: X______________" shows the slot as an underscore pattern (CL-CLEAN-GUARD); Apply All's
  skip reason gives zero-based coordinates, "Letter conflict at (5, 6)" (TH3, TH4), and the Theme panel lists
  placements as zero-based "Row 7, Col 8" while the grid counts from 1 (SR-PLACE).

### Issues touched by this run

- Filed: #91 (`serious`, fixed in #92), #93 (`serious`, next fix session).
- Closed with evidence: #53, #54 (both removed from the UI by `c663ff3`; CL1 and A-SBS above).
- Known and unchanged: #78 (Clean toast count), #79 (a crossing letter stays red after Clean), #80 (TH3).

### Instrument notes for the next run

- The browser tool's automated `Export` clicks save no file after a tab's first download (F-EXPORT X2/X3).
- Its SSE `/api/progress/` statuses are unreliable (503 logged for a 200); the server log is the oracle.
- Its console and network logs record only after the first read on a tab; start them before the first action.
- `window.confirm` is used only by word-list delete (`WordListPanel.jsx`); stub it at that click.
- The server log has two files: `serve-494ddb8.log` up to F-RESTORE's group and TH3, `serve-494ddb8-b.log`
  after the server was restarted at 21:3x on the same clone. TH3's window holds ~33k scripted calls from its
  own word search and is not a usable request count (0 5xx).
- Plan 8.7's CLI-normalize command needs `source venv/bin/activate &&` under E1, which links `python3` only.
