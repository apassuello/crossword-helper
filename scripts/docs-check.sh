#!/usr/bin/env bash
# Documentation guard. Fails on four ways this repo's docs rot:
#   1. dead relative links
#   2. derivable state asserted in prose (counts, pass rates, "FIXED")
#   3. a backtick-cited code path that resolves to no tracked file
#   4. a backtick-cited identifier that appears nowhere in the tracked tree
# Checks 1-2 are the 2026-08 originals. Checks 3-4 landed 2026-09-20; their
# primary record is the PRIMARY RECORD block above PREDICATE_EXCLUDE below.
#
# Scope note: archives, the fabrication log and imported research reports are
# EXCLUDED. Archived docs are historical records and are allowed to be stale
# (charter Rule 2); FABRICATION-LOG.md necessarily quotes the banned strings it
# exists to document; and docs/resources/research/ holds verbatim reports of
# external literature whose figures describe that literature's scope, not this
# repo's state. Those reports are also mirrored in the gitignored research
# bundle, so editing them here to satisfy a guard would fork the two copies.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

# Marker file: the link check runs its inner loop in a subshell (grep | while),
# so a plain variable would not survive. Clear any stale marker from a prior run.
MARKER=$(mktemp "${TMPDIR:-/tmp}/docs-check.XXXXXXXX")
trap 'rm -f "$MARKER"' EXIT

EXCLUDE='^(docs/archive/|\.archive/|docs/resources/research/|docs/dev/FABRICATION-LOG\.md)'

live_docs() { git ls-files '*.md' | grep -vE "$EXCLUDE"; }

# ---------------------------------------------------------------------------
# PRIMARY RECORD for the two citation predicates below. Everything needed to
# judge, amend or delete them is here; the plan that produced them is archived
# at docs/archive/completed-plans/2026-09-20-doc-truth-guards.md and is a
# historical record, not a live reference. Amend this block, not that file.
#
# WHAT A FLAG MEANS. Measured 2026-09-20 over the live surface: predicate 1
# extracted 285 spans and flagged 12; predicate 2 extracted 435 and flagged 6.
# Exactly ONE was a real defect -- a spec cited `probe_lookup.py` in a code
# span, but that file is untracked, living only in the gitignored research
# bundle, so the span read as a citation of a tracked file. Fixed in the doc.
# Every other flag was correct documentation that a regex cannot distinguish
# from a stale citation, because the difference lives in the surrounding prose.
# Six such classes, all irreducible (5 and 6 added by audit S8, below):
#   1. negative assertion   -- the doc's point is that the file is absent
#                              ("there is no setup.py")
#   2. forward reference    -- a spec naming a module its own build order
#                              lists as not yet built
#   3. historical record    -- a changelog citing a since-deleted file
#   4. external vocabulary  -- stdlib, pytest markers and third-party tools
#                              (isabs, xfail, psutil, pstats): real names,
#                              never defined here, so no scope widening
#                              absorbs them
#   5. data value           -- a string from the data, not the code, that has
#                              an identifier's shape (a word-list entry quoted
#                              in a QA run)
#   6. rejected alternative -- a design doc naming the file or placement it
#                              decided against, which was never built
# Class 4 surfaced during implementation, after the first three had already
# been settled, and classes 5 and 6 when audit S8 tightened both predicates
# (S8-6 suffix match, S8-7 word match) -- so treat this list as open, not
# closed. If a new flag fits none of the six it is a TRUE POSITIVE: fix the
# document, do not annotate it. The one real defect above was first
# misclassified as a forward reference and nearly annotated, so a first
# classification is a draft.
#
# BASELINE. Reaching green needed 17 new `docs-check: allow` annotations, on
# top of 3 that predated this work. The tripwire is that standing total, not
# zero: growth beyond it without true positives following is the signal to
# revisit whether these predicates earn their keep. Count the live-doc total
# with the same enumeration the predicates use -- NOT a bare
# `git grep -- '*.md'`, which also counts archived docs and returns a larger,
# meaningless number:
#   git ls-files '*.md' | grep -vE "$EXCLUDE" | tr '\n' '\0' \
#     | xargs -0 grep -h 'docs-check: allow' | wc -l
# That printed 20 on 2026-09-20, the day the predicates landed. It printed 31
# on 2026-12-12 with audit S8 (PR 155) applied, against 25 on main at aac6420
# just before it: S8's tightened predicates needed five annotations, in
# classes 1, 3, 5 and 6, and the command also counts a line of prose that
# quotes the marker (the S8 note in docs/dev/audit/ledger.md). The growth from
# 20 to 25 predates S8. The tripwire is now the 2026-12-12 total.
#
# (The first draft of this block asserted "17" beside a command that returns
# 30. A hand-written value next to a command producing a different one is the
# exact defect these predicates exist to catch, committed inside their own
# primary record. Re-run the command; do not trust the number beside it.)
#
# SELF-REFERENCE TRAP. Predicate 2 searches the whole tracked tree except
# Markdown -- which includes this file. The selftest's positive-control
# identifier therefore found ITS OWN fixture text here and silently never
# fired; the first green run was a false green. Both fixture identifiers are
# assembled from split literals so the full token never appears contiguously
# in this source. Do not "tidy" them back together.
# ---------------------------------------------------------------------------
#
# Exclusions for the "does this citation resolve" predicates. Shared by both,
# defined once:
#   E2: a plan under docs/superpowers/plans/ names files it is about to
#       create -- forward reference is what a plan *is*.
#   E3: docs/resources/SOURCES.md is a bibliography indexing *other*
#       codebases; its filenames/identifiers belong to those repos, not this
#       one.
PREDICATE_EXCLUDE='^(docs/superpowers/plans/|docs/resources/SOURCES\.md)'

# Fenced code blocks are stripped before extraction for the citation
# predicates -- a line-based toggle on ``` and ~~~, because grep alone
# cannot track fence state across lines.
strip_fences() {
  awk '
    /^[[:space:]]*(```|~~~)/ { infence = !infence; next }
    !infence { print }
  ' "$1"
}

# Lexically resolve the `.` and `..` segments of a repo-relative path and
# print the result. Fails, printing nothing, for an absolute path or one that
# climbs above the repo root: neither names a tracked file. Lexical, not
# realpath: the path need not exist, and `realpath -m` is not on macOS.
collapse_path() {
  local seg
  local -a segs out=()
  case "$1" in /*) return 1 ;; esac
  IFS=/ read -ra segs <<< "$1"
  for seg in "${segs[@]}"; do
    case "$seg" in
      ''|.) ;;
      ..)
        [ "${#out[@]}" -eq 0 ] && return 1
        unset "out[$(( ${#out[@]} - 1 ))]"
        ;;
      *) out+=("$seg") ;;
    esac
  done
  [ "${#out[@]}" -eq 0 ] && return 1
  (IFS=/; printf '%s\n' "${out[*]}")
}

# Predicate 1: a `backtick-spanned` path-shaped citation must resolve to a
# tracked file. Resolution is git ls-files, never a filesystem check -- see
# the PRIMARY RECORD block above. A basename living only in
# a sibling worktree, node_modules, or build output must NOT resolve here.
#
# Input is arguments, never an internal enumeration ($@ = paths to scan), so
# --selftest can feed it a fixture invisible to live_docs()'s git ls-files.
check_cited_paths() {
  local exts='py|sh|js|jsx|mjs|ts|tsx|yml|yaml|ini|cfg|toml'
  local anchor="^[A-Za-z0-9_./-]+\\.($exts)\$"
  local f line span inner resolved rel top
  for f in "$@"; do
    if [[ "$f" =~ $PREDICATE_EXCLUDE ]]; then continue; fi
    while IFS= read -r line; do
      case "$line" in *'docs-check: allow'*) continue ;; esac
      while IFS= read -r span; do
        [ -z "$span" ] && continue
        inner="${span#\`}"; inner="${inner%\`}"
        if [[ "$inner" =~ $anchor ]]; then
          # Suffix match, not basename (audit S8-6): `fill/autofill.py` still
          # resolves to cli/src/fill/autofill.py, but a citation whose
          # directories are wrong -- a moved file -- no longer passes because
          # its filename survives somewhere else.
          inner="${inner#./}"
          # A `/`-led citation is either repo-rooted (`/cli/src/x.py`: its
          # first segment is a top-level entry tracked in this repo) or a
          # machine path (`/Users/...`, `/tmp/...`). A repo-rooted one is
          # checked as the repo path with the leading `/` removed and must
          # name a tracked file exactly; a machine path names no tracked
          # file, nothing here can decide it, and it is skipped. A `../`
          # citation is resolved from the citing doc's directory and must
          # then name a tracked file exactly; one that climbs out of the
          # repo is dead. Both used to reach git ls-files as given, which
          # refuses a pathspec outside the repository, and the refusal read
          # as DEAD PATH (2026-12-12 review of PR 155). Skipping every
          # `/`-led citation, as the first fix did, also skipped the
          # repo-rooted ones that main checked by basename.
          case "$inner" in
            /*)
              rel="${inner#/}"
              top="${rel%%/*}"
              if [ -z "$top" ] \
                 || [ -z "$(git --literal-pathspecs ls-files -- "$top" 2>/dev/null)" ]; then
                continue
              fi
              if resolved=$(collapse_path "$rel") \
                 && [ -n "$(git ls-files -- "$resolved" 2>/dev/null)" ]; then
                continue
              fi
              echo "  DEAD PATH  $f: ${resolved:-$rel}"
              echo "deadpath" >> "$MARKER"
              continue
              ;;
            ../*)
              if resolved=$(collapse_path "$(dirname -- "$f")/$inner") \
                 && [ -n "$(git ls-files -- "$resolved" 2>/dev/null)" ]; then
                continue
              fi
              echo "  DEAD PATH  $f: ${resolved:-$inner}"
              echo "deadpath" >> "$MARKER"
              continue
              ;;
          esac
          if [ -z "$(git ls-files -- "$inner" "*/$inner")" ]; then
            echo "  DEAD PATH  $f: $inner"
            echo "deadpath" >> "$MARKER"
          fi
        fi
      done < <(grep -oE '`[^`]+`' <<<"$line")
    done < <(strip_fences "$f")
  done
}

# Predicate 2: a `backtick-spanned` identifier-shaped citation must resolve
# somewhere in the tracked tree (E5 scope: the whole tree except Markdown --
# not "cli backend"; a name defined in pytest.ini, .pre-commit-config.yaml or
# src/ is a real reference, not a dead one). Resolution is git grep, never a
# filesystem grep -- see the PRIMARY RECORD block above. A
# symbol surviving only in a stale gitignored .pyc must NOT resolve here.
#
# Input is arguments, never an internal enumeration ($@ = paths to scan), same
# contract as check_cited_paths.
check_cited_identifiers() {
  local anchor='^[a-z_][a-z0-9_]{4,}$'
  local sha_anchor='^[0-9a-f]{7,40}$'
  local f line span inner
  for f in "$@"; do
    if [[ "$f" =~ $PREDICATE_EXCLUDE ]]; then continue; fi
    while IFS= read -r line; do
      case "$line" in *'docs-check: allow'*) continue ;; esac
      while IFS= read -r span; do
        [ -z "$span" ] && continue
        inner="${span#\`}"; inner="${inner%\`}"
        if [[ "$inner" =~ $anchor ]]; then
          [[ "$inner" =~ $sha_anchor ]] && continue   # E4: commit-SHA-shaped token
          # -w (audit S8-7): a fixed-string match without it let a deleted
          # name resolve through any surviving name that contains it. The
          # generated user-guide site is out of scope: it is rendered from
          # the Markdown being checked, so a citation found only there is
          # finding itself (the SELF-REFERENCE TRAP above, one layer out).
          if ! git grep -w -F -q -- "$inner" -- ':!*.md' ':!docs/user-guide/site/'; then
            echo "  DEAD ID    $f: $inner"
            echo "deadid" >> "$MARKER"
          fi
        fi
      done < <(grep -oE '`[^`]+`' <<<"$line")
    done < <(strip_fences "$f")
  done
}

# Check 1: a relative Markdown link must name a tracked file or directory.
# Input is arguments ($@ = docs to scan), the same contract as the citation
# predicates, so --selftest can feed it a fixture.
check_links() {
  local f dir
  for f in "$@"; do
    dir=$(dirname -- "$f")
    # markdown links to relative paths; skip urls, anchors, mailto
    grep -oE '\]\([^)#][^)]*\)' "$f" 2>/dev/null | sed 's/^](//;s/)$//' | while IFS= read -r link; do
      case "$link" in http*|mailto:*|'#'*) continue ;; esac
      target="${link%%#*}"
      [ -z "$target" ] && continue
      # Resolved from the doc's own directory only, and against git's index,
      # not the disk (audit S8-5). GitHub resolves a relative link from the
      # doc's directory, so a root-relative fallback passed links that 404 on
      # the rendered page; and a filesystem test passed links into gitignored
      # or untracked files that no clone has. git normalises `..` in pathspecs.
      # --literal-pathspecs: a target is a file name, not a pattern; as a
      # pathspec, `*`, `?` and `[..]` matched real files and a broken link
      # passed (2026-12-12 review of PR 155).
      if [ -z "$(git --literal-pathspecs ls-files -- "$dir/$target" 2>/dev/null)" ]; then
        echo "  DEAD LINK  $f -> $link"
        echo "dead" >> "$MARKER"
      fi
    done
  done
}

# --selftest: exercises check_cited_paths against a fixture the normal run
# never sees (live_docs() is git ls-files, blind to a temp file). Covers the
# normative cases from the plan: dead path flags, live path passes, the
# docs-check: allow hatch suppresses, a fenced span is never examined, a glob
# and a shell command are rejected by the anchored charset, and -- the case
# a filesystem-based check would get wrong -- a path that exists on disk but
# is untracked by git still flags.
run_selftest() {
  local tmpdir fixture ghost rc=0 flagged
  tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/docs-check-selftest.XXXXXXXX")
  ghost="cli/src/fill/__selftest_ghost_$$.py"

  cleanup_selftest() { rm -rf "$tmpdir"; rm -f "$ghost"; }
  trap cleanup_selftest RETURN

  : > "$ghost"   # exists on disk, untracked -- must still flag as dead

  fixture="$tmpdir/fixture.md"
  cat > "$fixture" <<EOF
Live path: \`cli/src/fill/autofill.py\`
Live path by suffix: \`fill/autofill.py\`
Wrong-directory path whose basename lives elsewhere: \`cli/src/core/autofill.py\`
Dead path: \`cli/src/fill/inverted_index.py\`
Allowed dead path: \`cli/src/fill/inverted_index.py\` <!-- docs-check: allow (selftest) -->
Glob, not a path: \`*.py\`
A command, not a path: \`grep -n 'id:' .pre-commit-config.yaml\`
Untracked-on-disk path: \`$ghost\`

\`\`\`
Fenced dead path, must not be examined: \`cli/src/fill/inverted_index.py\`
\`\`\`
EOF

  : > "$MARKER"
  check_cited_paths "$fixture" > "$tmpdir/out.log" 2>&1
  flagged=$(grep -c '^deadpath$' "$MARKER" 2>/dev/null)
  flagged=${flagged:-0}

  if [ "$flagged" -ne 3 ] || ! grep -q "DEAD PATH.*cli/src/core/autofill.py\$" "$tmpdir/out.log"; then
    echo "SELFTEST FAILED: expected 3 flags (dead, wrong-directory and untracked-on-disk paths), got $flagged"
    echo "--- output ---"
    cat "$tmpdir/out.log"
    rc=1
  else
    echo "SELFTEST OK: check_cited_paths flags dead/wrong-directory/untracked-on-disk paths; passes live/suffix/glob/command/allowed/fenced"
  fi
  return $rc
}

# --selftest for check_cited_identifiers: covers the normative cases from the
# plan (Task 4) -- a defined identifier passes, the mandatory positive control
# (a name that survives only in a stale gitignored .pyc, not in tracked
# source) flags, a commit-SHA-shaped token is dropped by E4, a config key
# resolves via git grep's whole-tree scope (E5), the docs-check: allow hatch
# suppresses, a fenced span is never examined, and a multi-word span is
# rejected by the anchored single-token regex.
#
# The positive-control identifier is assembled from two literals at runtime,
# never written contiguously in this file: E5's scope is the whole tracked
# tree EXCEPT Markdown, so this .sh file is itself in-scope, and a literal
# occurrence here would make git grep find its own fixture text and silently
# stop the positive control from firing -- the exact failure mode this
# selftest exists to catch.
run_selftest_identifiers() {
  local tmpdir fixture rc=0 flagged ghost_id
  tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/docs-check-selftest-id.XXXXXXXX")
  trap 'rm -rf "$tmpdir"' RETURN

  # Same self-reference hazard as ghost_id: this .sh file is in E5's scope, so
  # the multi-word fixture's fragment word is also assembled at runtime,
  # never written contiguously.
  ghost_id="hamming_distance_at_cross""ings"
  local multiword_frag="undefined_selftest_""phrase"
  # Audit S8-7: a strict prefix of a live name (normalize_grid_to_cli) must
  # flag; without -w it resolved through the longer name. Split for the same
  # self-reference reason.
  local substring_id="normalize_grid""_to"
  fixture="$tmpdir/fixture.md"
  cat > "$fixture" <<EOF
Live identifier: \`canonical_words\`
Positive control, must flag (removed from source, survives only in a stale
gitignored .pyc): \`${ghost_id}\`
Substring of a live name, must flag: \`${substring_id}\`
SHA-shaped token, dropped by E4: \`cd75876\`
Config key resolved via whole-tree scope (E5): \`testpaths\`
Allowed dead identifier: \`${ghost_id}\` <!-- docs-check: allow (selftest) -->
Multi-word span, rejected by the anchor (the phrase itself is absent verbatim
from the tracked tree -- only the anchor stops the unanchored substring
match from being extracted and searched for):
\`some ${multiword_frag} here\`

\`\`\`
Fenced dead identifier, must not be examined: \`${ghost_id}\`
\`\`\`
EOF

  : > "$MARKER"
  check_cited_identifiers "$fixture" > "$tmpdir/out.log" 2>&1
  flagged=$(grep -c '^deadid$' "$MARKER" 2>/dev/null)
  flagged=${flagged:-0}

  # A bare count is not enough: a mutant that narrows scope (e.g. to "cli
  # backend" instead of the whole tree) can trade one false negative for
  # another and still land on flagged==1, passing for the wrong reason. Assert
  # WHICH identifier flagged, not just how many did.
  if [ "$flagged" -ne 2 ] \
     || ! grep -q "DEAD ID.*${ghost_id}\$" "$tmpdir/out.log" \
     || ! grep -q "DEAD ID.*${substring_id}\$" "$tmpdir/out.log" \
     || grep -q "DEAD ID.*testpaths\$" "$tmpdir/out.log" \
     || grep -q "DEAD ID.*${multiword_frag}" "$tmpdir/out.log"; then
    echo "SELFTEST FAILED: expected exactly 2 flags, naming $ghost_id and $substring_id; got $flagged"
    echo "--- output ---"
    cat "$tmpdir/out.log"
    rc=1
  else
    echo "SELFTEST OK: check_cited_identifiers flags the positive control and a substring of a live name; passes live/sha/config/allowed/fenced/multi-word"
  fi
  return $rc
}

# --selftest for what resolves against the citing doc's own directory: a
# link, and a path citation that starts with `../`. The fixture sits inside the
# repo (untracked, under docs/dev/) because those resolve from its directory;
# a fixture under $TMPDIR has no in-repo directory to resolve from.
# From the 2026-12-12 review of PR 155:
#   - a `../` citation reached git ls-files as given; git refuses a pathspec
#     outside the repository, the refusal went to stderr, the empty stdout
#     read as DEAD PATH, and a citation that resolves from its doc was flagged;
#   - a link target went to git ls-files as a pathspec, so `*`, `?` and `[..]`
#     matched real files and a broken link passed.
run_selftest_doc_relative() {
  local fixture rc=0 out flagged
  fixture="docs/dev/__docs_check_selftest_$$.md"
  trap 'rm -f "$fixture"' RETURN
  cat > "$fixture" <<'FIXTURE'
Doc-relative citation that resolves: `../../cli/src/fill/autofill.py`
Doc-relative citation that does not: `../cli/src/fill/autofill.py`
Doc-relative citation that leaves the repo: `../../../outside_the_repo.py`
Machine path (first segment is no tracked top-level entry), skipped: `/tmp/probe.py`
Repo-rooted citation that resolves: `/cli/src/fill/autofill.py`
Repo-rooted citation that does not: `/cli/src/fill/no_such_module_xyz.py`
[link that resolves](DEVELOPMENT.md)
[link through ..](../../README.md)
[glob that matches tracked files](*.md)
[bracket glob that matches a tracked file](DEVELOPMENT.[m]d)
FIXTURE

  : > "$MARKER"
  out=$( { check_cited_paths "$fixture"; check_links "$fixture"; } 2>&1 )
  flagged=$(grep -c . "$MARKER")
  if [ "$flagged" -ne 5 ] \
     || ! grep -q 'DEAD PATH.*: docs/cli/src/fill/autofill.py$' <<< "$out" \
     || grep -q 'DEAD PATH.*: \.\./\.\./cli/src/fill/autofill.py$' <<< "$out" \
     || ! grep -q 'DEAD PATH.*outside_the_repo.py' <<< "$out" \
     || grep -q 'DEAD PATH.*/tmp/probe.py' <<< "$out" \
     || ! grep -q 'DEAD PATH.*: cli/src/fill/no_such_module_xyz.py$' <<< "$out" \
     || grep -q 'DEAD PATH.*: cli/src/fill/autofill.py$' <<< "$out" \
     || ! grep -q 'DEAD LINK.*-> \*\.md$' <<< "$out" \
     || ! grep -q 'DEAD LINK.*-> DEVELOPMENT\.\[m\]d$' <<< "$out"; then
    echo "SELFTEST FAILED: expected 5 flags (a ../ citation that misses, one that leaves the repo, a dead repo-rooted one, two glob links); got $flagged"
    echo "--- output ---"
    printf '%s\n' "$out"
    rc=1
  else
    echo "SELFTEST OK: doc-relative citations and links resolve from their doc; glob links, citations outside the repo and dead repo-rooted citations flag; machine paths are skipped"
  fi
  return $rc
}

if [ "${1:-}" = "--selftest" ]; then
  rc=0
  run_selftest || rc=1
  run_selftest_identifiers || rc=1
  run_selftest_doc_relative || rc=1
  exit $rc
fi

# Source comments are documentation too. The 2026-08 audit found the SAME false
# figure ("454k words") in cli/ docstrings as in the docs, which is why checking  # docs-check: allow (names the banned figure to explain the rule)
# docs against code silently failed - see docs/dev/FABRICATION-LOG.md. Only the
# banned-claim check runs over these; the link check stays markdown-only.
#
# Defined by EXCLUSION, deliberately. This function used to read
#   git ls-files '*.py' | grep -E '^(cli|backend)/'
# and that shape is the repo's third recorded instance of a filter that
# enumerates what it covers and so goes stale in silence - after pytest.ini's
# testpaths and the pre-commit ruff hook. It cost two real misses: scripts/ and
# src/ were never scanned at all (src/components/PatternMatcher.jsx asserted a
# speedup that matches a BANNED pattern exactly and was never fed to it), and
# globbing '*.py' missed cli/crossword and cli/cli/crossword, which are tracked
# Python scripts with no extension - found only because pre-commit detects them
# by shebang. An exclusion cannot orphan a new file; an include list always can.
#
# .handoff/ is out of scope BY DESIGN, not by oversight: it is gitignored, so
# git ls-files cannot reach it either way, and its entries are dated records
# whose Build: fields assert test counts as their whole purpose. See
# CONTRIBUTING.md section 4.
# docs/resources/research/ is excluded here for the same reason EXCLUDE carries
# it: those files are imported verbatim from external papers, so a banned string
# inside one is a quotation nobody may edit. 786d369 added it to EXCLUDE and not
# to CODE_EXCLUDE, and the gap stayed invisible only because live_code() then
# scanned three extensions, none of which it matched.
CODE_EXCLUDE='^(docs/archive/|\.archive/|data/research/|docs/resources/research/)'
live_code() {
  git ls-files | grep -vE "$CODE_EXCLUDE" | while IFS= read -r f; do
    case "$f" in
      # The ONLY filter is this skip list, and it holds formats with no prose to
      # check: rendered/binary assets, lockfiles, and *.md (live_docs already
      # yields those). Everything else is scanned.
      #
      # This case statement used to read `*.py|*.js|*.jsx) echo` first, with a
      # `*)` arm that echoed a file only if its first line was a python shebang.
      # That made the whole function an include list one layer below the one this
      # comment claims to have abolished: a .sh, .ts or .rs file matched neither
      # arm, failed the shebang test, and was never scanned. Measured cost: the
      # guard's own source violated it -- the comment block above this function quotes the
      # "454k words" figure, matches BANNED, and passed for as long as the include  # docs-check: allow (names the banned figure to explain the rule)
      # list existed. Inverting is a strict superset, 209 files -> 326.
      *.md|*.pdf|*.png|*.jpg|*.jpeg|*.gif|*.ico|*.pkl|*.lock|*.woff|*.woff2|*.ttf) ;;
      *) [ -f "$f" ] && echo "$f" ;;
    esac
  done
}

echo "==> Checking relative links"
# Same pinned call shape as check_cited_paths below.
# shellcheck disable=SC2046
check_links $(live_docs)

echo "==> Checking cited paths resolve"
# git ls-files output has no spaces in this repo; check_cited_paths takes
# paths as $@ by contract, not a list it enumerates itself, so
# this is the pinned call shape.
# shellcheck disable=SC2046
check_cited_paths $(live_docs)

echo "==> Checking cited identifiers exist"
# Same pinned call shape as check_cited_paths.
# shellcheck disable=SC2046
check_cited_identifiers $(live_docs)

echo "==> Checking for banned derivable-state claims"
# Each pattern is a way of asserting state that goes stale silently.
BANNED=(
  '[0-9]{3,} tests'
  '[0-9]+/[0-9]+ tests passing'
  'Status:[[:space:]]*Complete'
  '✅[[:space:]]*FIXED'
  '\*\*FIXED\*\*'
  '[0-9]+k\+? words'
  '[0-9]+[x×] faster'
  '[0-9]+[-–][0-9]+[x×] (faster|speedup)'
  # Coverage percentages, both orders. Anchored on the vocabulary rather than on
  # '%' alone: a bare percent pattern fires on black-square density, fill
  # thresholds, timeout ratios and URL-encoded badge links, none of which go
  # stale, and a guard with that many false positives just teaches everyone to
  # reach for the escape hatch.
  '(coverage|covered|pass rate)[^0-9]{0,40}[0-9]+(\.[0-9]+)?[[:space:]]*%'
  '[0-9]+(\.[0-9]+)?[[:space:]]*%[^0-9]{0,40}(coverage|covered|pass rate)'
)
# Escape hatch: a line containing "docs-check: allow" is exempt. Needed for lines
# that legitimately quote a banned string - the contributing guide documenting the
# rule, or a complexity discussion citing a capacity rather than a stale count.
# Deliberately per-line and greppable, so every exemption stays auditable. Use a
# pathspec-free enumeration -- the guard no longer scans only .md and .py, and an
# audit command that names extensions is the same include list this file just
# stopped using:
#   git ls-files | xargs grep -n "docs-check: allow\" 
for pat in "${BANNED[@]}"; do
  while IFS= read -r f; do
    if out=$(grep -InE "$pat" "$f" 2>/dev/null | grep -v 'docs-check: allow'); then
      echo "  BANNED     $f"
      echo "$out" | sed 's/^/               /'
      echo "banned" >> "$MARKER"
    fi
  done < <(live_docs; live_code)
done

if [ -s "$MARKER" ]; then
  n=$(wc -l < "$MARKER" | tr -d ' ')
  echo ""
  echo "FAILED: $n documentation issue(s)."
  echo "Fix, or if the number is genuinely needed, print the command that produces it instead."
  exit 1
fi

echo ""
echo "OK: links resolve, cited paths and identifiers exist, no derivable state asserted in prose."
