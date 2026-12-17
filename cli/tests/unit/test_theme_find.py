"""
Tests for ``crossword theme find`` (theme-assistant spec, section 3, Decisions 12, 13, 27, 28 and 32,
and the first four bullets, the sixth and the six defaults of section 3's open-points block).

Every test drives the command through ``CliRunner`` on list files the test writes in ``tmp_path``,
except the two ``broda.owl`` rows, and compares the parsed JSON, never text. A report is compared whole
and so is each result row, so a stray or a missing key fails. A refusal is compared on its keys (exactly
``success``, ``code`` and ``error``), its code and a non-empty ``error``: the wording of ``error`` is not
specified.

Where a row names a ``normalized`` value, the test takes it from a run of the ``normalize`` command
(``norm`` below), as ``test_theme_report.py`` does, except in the worked example, whose table is
transcribed from the task. The module behind the command is not imported: it is the implementer's.

A row of section 3.1 whose line is skipped searches a word the line would match if it were kept, and
puts a second, kept line in the same file; the expected result is exactly that second line. Without it an
empty result passes for a file that was never read.
"""

import functools
import json
import string
from itertools import product
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

REPO_ROOT = Path(__file__).resolve().parents[3]
BRODA = REPO_ROOT / "data" / "wordlists" / "external" / "broda.owl"


# --- helpers ----------------------------------------------------------------


@functools.lru_cache(maxsize=None)
def norm(text):
    """The grid form of ``text``, from a run of the ``normalize`` command."""
    result = CliRunner().invoke(cli, ["normalize", "--json-output", "--", text])
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)["normalized"]


def write_list(tmp_path, name, lines):
    """A list file of ``lines``, UTF-8, LF line ends; an empty ``lines`` is an empty file."""
    path = tmp_path / name
    path.write_bytes("".join(line + "\n" for line in lines).encode("utf-8"))
    return str(path)


def write_bytes_list(tmp_path, name, data):
    """A list file holding exactly ``data`` (bytes): no line end is added."""
    path = tmp_path / name
    path.write_bytes(data)
    return str(path)


def row(text, match, list_, *, score=None, lists=None):
    """The expected result row of one entry; ``normalized`` and ``length`` come from the normaliser."""
    grid_form = norm(text)
    return {
        "text": text,
        "normalized": grid_form,
        "length": len(grid_form),
        "score": score,
        "list": list_,
        "lists": [list_] if lists is None else list(lists),
        "match": match,
    }


def report(word, rows, *, at="any", lengths=(), total=None, truncated=False):
    """The expected success object of section 3.4, every key present."""
    return {
        "success": True,
        "word": word,
        "normalized": norm(word),
        "at": at,
        "lengths": list(lengths),
        "total": len(rows) if total is None else total,
        "truncated": truncated,
        "results": list(rows),
    }


def run_find(word, lists, *options):
    args = ["theme", "find", word]
    for path in lists:
        args += ["-w", path]
    args += list(options)
    return CliRunner().invoke(cli, args)


def assert_no_crash(result):
    """``CliRunner`` gives exit code 1 for an uncaught exception as well as for a refusal: rule it out first."""
    assert result.exception is None or isinstance(result.exception, SystemExit), repr(result.exception)


def assert_report(result, expected):
    """No crash, exit 0, then the whole parsed object."""
    assert_no_crash(result)
    assert result.exit_code == 0, result.output
    assert json.loads(result.stdout) == expected


def assert_refusal(result, code):
    """No crash, exit 1 and ``{"success": false, "code": ..., "error": <non-empty string>}`` and nothing else."""
    assert_no_crash(result)
    assert result.exit_code == 1, result.output
    parsed = json.loads(result.stdout)
    assert set(parsed) == {"success", "code", "error"}, parsed
    assert parsed["success"] is False
    assert parsed["code"] == code
    assert isinstance(parsed["error"], str) and parsed["error"].strip() != ""


def find_one(tmp_path, lines, word, *options, name="list.txt"):
    """Write one list of ``lines`` and run the command on it. Returns (result, list path)."""
    path = write_list(tmp_path, name, lines)
    return run_find(word, [path], *options), path


# --- section 3.1: reading a list --------------------------------------------

# (id, line as the file has it, WORD, expected text, score, label). One row per kept row of the table.
KEPT_LINES = [
    ("cat-nap-80", "cat nap,80", "cat", "cat nap", 80, "word"),
    ("semicolon-separator", "CATNAP;50", "catnap", "CATNAP", 50, "exact"),
    ("no-separator-no-score", "CATNAP", "catnap", "CATNAP", None, "exact"),
    ("quoted-text-with-comma", '"si, senor",75', "si senor", "si, senor", 75, "exact"),
    ("doubled-quote", '"says ""ah""",59', "says ah", 'says "ah"', 59, "exact"),
    ("accent-kept-in-text", "café au lait,70", "cafe au lait", "café au lait", 70, "exact"),
]


@pytest.mark.parametrize(
    "line, word, text, score, match",
    [row_[1:] for row_ in KEPT_LINES],
    ids=[row_[0] for row_ in KEPT_LINES],
)
def test_3_1_kept_line(tmp_path, line, word, text, score, match):
    result, path = find_one(tmp_path, [line], word)
    assert_report(result, report(word, [row(text, match, path, score=score)]))


# (id, line skipped, WORD the line would match if kept, kept line that also matches, its score, its label)
SKIPPED_LINES = [
    ("header-word-score", "word,score", "word", "wordy,40", "wordy", 40, "letters"),
    (
        "30-letters",
        "Damn the torpedoes; full speed ahead,75",
        "damn",
        "damned,40",
        "damned",
        40,
        "letters",
    ),
    (
        "24-letters",
        "record scratch; freeze frame,80",
        "record",
        "recorder,40",
        "recorder",
        40,
        "letters",
    ),
    ("separator-no-score", "oh, hi", "hi", "high,40", "high", 40, "letters"),
    ("two-letters", "ox,90", "ox", "box,40", "box", 40, "letters"),
]


@pytest.mark.parametrize(
    "skipped, word, kept_line, kept_text, kept_score, kept_match",
    [row_[1:] for row_ in SKIPPED_LINES],
    ids=[row_[0] for row_ in SKIPPED_LINES],
)
def test_3_1_skipped_line(tmp_path, skipped, word, kept_line, kept_text, kept_score, kept_match):
    result, path = find_one(tmp_path, [skipped, kept_line], word)
    assert_report(result, report(word, [row(kept_text, kept_match, path, score=kept_score)]))


@pytest.mark.parametrize(
    "comment",
    ["# cat nap,80", "   # cat nap,80", "#cat nap,80"],
    ids=["hash-first", "blanks-before-hash", "hash-no-space"],
)
def test_3_1_comment_lines_are_skipped(tmp_path, comment):
    # Rule 1 and the last default of the open-points block (blanks before the "#").
    result, path = find_one(tmp_path, [comment, "cat flap,40"], "cat")
    assert_report(result, report("cat", [row("cat flap", "word", path, score=40)]))


def test_3_1_blank_lines_are_skipped(tmp_path):
    lines = ["cat nap,80", "", "cat flap,40", "   ", "cat"]
    result, path = find_one(tmp_path, lines, "cat")
    assert_report(
        result,
        report(
            "cat",
            [
                row("cat", "exact", path),
                row("cat nap", "word", path, score=80),
                row("cat flap", "word", path, score=40),
            ],
        ),
    )


def test_3_1_edge_of_rule_7_21_letters_kept_22_skipped(tmp_path):
    kept = "cat " + "x" * 18  # 21 letters, 22 characters
    skipped = "cat " + "x" * 19  # 22 letters
    result, path = find_one(tmp_path, [skipped, kept], "cat")
    assert_report(result, report("cat", [row(kept, "word", path)]))
    assert json.loads(result.stdout)["results"][0]["length"] == 21


def test_3_1_edge_of_rule_7_3_letters_kept(tmp_path):
    result, path = find_one(tmp_path, ["ox,90", "box,40", "oxo,30"], "ox")
    assert_report(
        result,
        report("ox", [row("box", "letters", path, score=40), row("oxo", "letters", path, score=30)]),
    )


@pytest.mark.parametrize(
    "line, text, score",
    [
        ("  cat nap  ,80", "cat nap", 80),
        ("cat nap ;  80  ", "cat nap", 80),
        ("   cat nap   ", "cat nap", None),
        ('"cat nap"', "cat nap", None),
    ],
    ids=["blanks-around-text", "blanks-around-score", "blanks-no-separator", "quoted-no-separator"],
)
def test_3_1_blanks_around_text_and_score(tmp_path, line, text, score):
    # Rule 6, and the default "blanks around a score are ignored".
    result, path = find_one(tmp_path, [line], "cat")
    assert_report(result, report("cat", [row(text, "word", path, score=score)]))


def test_3_1_blank_before_the_score(tmp_path):
    result, path = find_one(tmp_path, ["cat nap, 80"], "cat")
    assert_report(result, report("cat", [row("cat nap", "word", path, score=80)]))


@pytest.mark.parametrize(
    "line",
    ["cat nap,-5", "cat nap,7.5", "cat nap,1e3", "cat nap,", "cat nap;", "cat nap,abc", "cat nap;80x"],
    ids=["negative", "decimal", "exponent", "empty-after-comma", "empty-after-semicolon", "word", "digits-then-text"],
)
def test_3_1_separator_not_followed_by_digits_is_skipped(tmp_path, line):
    # The first bullet of the open-points block: skipped by rule 3, not kept as text.
    result, path = find_one(tmp_path, [line, "cat flap,40"], "cat")
    assert_report(result, report("cat", [row("cat flap", "word", path, score=40)]))


@pytest.mark.parametrize(
    "line, text",
    [("tick; tock,60", "tick; tock"), ("tick, tock;60", "tick, tock")],
    ids=["semicolon-then-comma", "comma-then-semicolon"],
)
def test_3_1_mixed_separators_cut_at_the_last_one(tmp_path, line, text):
    # Rule 2: both rows are kept (8 letters), so a reader that cuts at the first separator fails.
    result, path = find_one(tmp_path, [line], "tick")
    assert_report(result, report("tick", [row(text, "word", path, score=60)]))


def test_3_1_crlf_line_ends(tmp_path):
    path = tmp_path / "crlf.txt"
    path.write_bytes(b"cat nap,80\r\ncat flap\r\n")
    result = run_find("cat", [str(path)])
    assert_report(
        result,
        report(
            "cat",
            [row("cat nap", "word", str(path), score=80), row("cat flap", "word", str(path))],
        ),
    )


# --- part E of the task contract: line ends, a byte-order mark, the digit rule -

BOM = b"\xef\xbb\xbf"


def test_e1_bom_is_dropped_from_a_scored_first_line(tmp_path):
    path = write_bytes_list(tmp_path, "bom.txt", BOM + b"cat nap,80\ncat flap,40\n")
    result = run_find("cat", [path])
    assert_report(
        result,
        report("cat", [row("cat nap", "word", path, score=80), row("cat flap", "word", path, score=40)]),
    )


def test_e1_bom_before_a_hash_is_still_a_comment(tmp_path):
    path = write_bytes_list(tmp_path, "bom.txt", BOM + b"# cat nap,80\ncat flap,40\n")
    result = run_find("cat", [path])
    assert_report(result, report("cat", [row("cat flap", "word", path, score=40)]))


def test_e1_bom_before_a_quote_still_opens_the_quotes(tmp_path):
    path = write_bytes_list(tmp_path, "bom.txt", BOM + b'"cat, nap",80\ncat flap,40\n')
    result = run_find("cat", [path])
    assert_report(
        result,
        report("cat", [row("cat, nap", "word", path, score=80), row("cat flap", "word", path, score=40)]),
    )


def test_e2_lone_carriage_return_ends_a_line(tmp_path):
    path = write_bytes_list(tmp_path, "cr.txt", b"cat nap,80\rcat flap,40\r")
    result = run_find("cat", [path])
    assert_report(
        result,
        report("cat", [row("cat nap", "word", path, score=80), row("cat flap", "word", path, score=40)]),
    )


@pytest.mark.parametrize(
    "data",
    [b"cat nap,80\ncat flap,40", b"cat nap,80\r\ncat flap,40"],
    ids=["lf-no-final-line-end", "crlf-no-final-line-end"],
)
def test_the_last_line_without_a_line_end_is_kept(tmp_path, data):
    path = write_bytes_list(tmp_path, "no-end.txt", data)
    result = run_find("cat", [path])
    assert_report(
        result,
        report("cat", [row("cat nap", "word", path, score=80), row("cat flap", "word", path, score=40)]),
    )


def test_e3_blanks_just_inside_the_quotes_are_dropped(tmp_path):
    result, path = find_one(tmp_path, ['" cat nap ",80'], "cat")
    assert_report(result, report("cat", [row("cat nap", "word", path, score=80)]))


@pytest.mark.parametrize(
    "tail",
    ["\u00b2", "\u0668\u0660", "9" * 5000],
    ids=["superscript-two", "arabic-indic-80", "5000-digits"],
)
def test_score_that_is_not_ascii_digits_or_is_too_long_is_skipped(tmp_path, tail):
    # Not ASCII digits (rule 3 with the digit rule) or more than about 4,000 digits (E5): skipped, and
    # the kept line beside it proves the file was read.
    result, path = find_one(tmp_path, ["cat nap," + tail, "cat flap,40"], "cat")
    assert_report(result, report("cat", [row("cat flap", "word", path, score=40)]))


# --- section 3.2: matching and labels ---------------------------------------

# (id, entry as the list has it, --at, WORD, label or None for no match): the 27 rows of the table.
MATCH_ROWS = [
    ("cat-any", "cat", "any", "cat", "exact"),
    ("cat-nap-any", "cat nap", "any", "cat", "word"),
    ("cat-nap-start", "cat nap", "start", "cat", "word"),
    ("cat-nap-end", "cat nap", "end", "cat", None),
    ("copy-cat-start", "copy cat", "start", "cat", None),
    ("copy-cat-end", "copy cat", "end", "cat", "word"),
    ("hyphen-cuts", "Cat-like", "any", "cat", "word"),
    ("scatter-plot", "scatter plot", "any", "cat", "letters"),
    ("catalog-start", "catalog", "start", "cat", "letters"),
    ("tomcat-end", "tomcat", "end", "cat", "letters"),
    ("fat-cat-sat-start", "fat cat sat", "start", "cat", None),
    ("fat-cat-sat-any", "fat cat sat", "any", "cat", "word"),
    ("mosaic-atlas", "mosaic atlas", "any", "cat", "letters"),
    ("one-longer-piece", "CATNAP", "any", "cat", "letters"),
    ("apostrophe-piece", "cat's cradle", "any", "cat", "letters"),
    ("ampersand-dropped", "cat & dog show", "any", "cat dog", "word"),
    ("dog-nap", "dog nap", "any", "cat", None),
    ("ice-cream-exact", "ice cream", "any", "ice cream", "exact"),
    ("icecream-exact", "ICECREAM", "any", "ice cream", "exact"),
    ("ice-cream-cone-any", "ice cream cone", "any", "ice cream", "word"),
    ("ice-cream-cone-start", "ice cream cone", "start", "ice cream", "word"),
    ("ice-cream-cone-end", "ice cream cone", "end", "ice cream", None),
    ("vanilla-ice-cream-end", "vanilla ice cream", "end", "ice cream", "word"),
    ("hyphen-in-entry", "ice-cream cone", "any", "ice cream", "word"),
    ("hyphen-in-word", "ice cream cone", "any", "ice-cream", "word"),
    ("nice-cream", "nice cream", "any", "ice cream", "letters"),
    ("ice-cold-cream", "ice cold cream", "any", "ice cream", None),
    # The three rows the task adds, which its label rule decides.
    ("ice-nice-cream", "ice nice cream", "any", "ice cream", "letters"),
    ("catalog-cat-start", "catalog cat", "start", "cat", "letters"),
    ("cat-tomcat-end", "cat tomcat", "end", "cat", "letters"),
]


@pytest.mark.parametrize(
    "entry, at, word, match",
    [row_[1:] for row_ in MATCH_ROWS],
    ids=[row_[0] for row_ in MATCH_ROWS],
)
def test_3_2_match_and_label(tmp_path, entry, at, word, match):
    result, path = find_one(tmp_path, [entry], word, "--at", at)
    rows = [] if match is None else [row(entry, match, path)]
    assert_report(result, report(word, rows, at=at))


@pytest.mark.parametrize(
    "blank",
    ["\t", "\u00a0"],
    ids=["tab", "no-break-space"],
)
def test_e4_pieces_are_cut_at_the_space_and_the_hyphen_only(tmp_path, blank):
    # With WORD "cat" the entry is one piece, longer than WORD: letters, not word.
    entry = "cat" + blank + "nap"
    result, path = find_one(tmp_path, [entry], "cat")
    assert_report(result, report("cat", [row(entry, "letters", path)]))


# --- section 3.3: folding, order and the other options ----------------------


def test_3_3_label_decides_before_the_list_order(tmp_path):
    one = write_list(tmp_path, "one.txt", ["CATNAP,50"])
    two = write_list(tmp_path, "two.txt", ["cat nap,80", "Cat Nap,60"])
    result = run_find("cat", [one, two])
    assert_report(result, report("cat", [row("cat nap", "word", two, score=80, lists=[one, two])]))


def test_3_3_a_score_ranks_before_none(tmp_path):
    one = write_list(tmp_path, "one.txt", ["cat flap", "Cat flap,70"])
    two = write_list(tmp_path, "two.txt", [])
    result = run_find("cat", [one, two])
    assert_report(result, report("cat", [row("Cat flap", "word", one, score=70)]))


def test_3_3_length_keeps_entries_of_that_grid_length(tmp_path):
    one = write_list(tmp_path, "one.txt", ["cat nap,80", "cat,90"])
    two = write_list(tmp_path, "two.txt", [])
    result = run_find("cat", [one, two], "--length", "6")
    assert_report(result, report("cat", [row("cat nap", "word", one, score=80)], lengths=[6]))


def test_3_3_max_results_cuts_after_total_is_counted(tmp_path):
    one = write_list(tmp_path, "one.txt", ["cat nap,80", "catalog,70", "cat,60"])
    two = write_list(tmp_path, "two.txt", [])
    result = run_find("cat", [one, two], "--max-results", "2")
    assert_report(
        result,
        report(
            "cat",
            [row("cat", "exact", one, score=60), row("cat nap", "word", one, score=80)],
            total=3,
            truncated=True,
        ),
    )


def test_3_3_the_list_order_decides_before_the_score(tmp_path):
    one = write_list(tmp_path, "one.txt", ["cat nap,50"])
    two = write_list(tmp_path, "two.txt", ["cat nap,80"])
    first = run_find("cat", [one, two])
    assert_report(first, report("cat", [row("cat nap", "word", one, score=50, lists=[one, two])]))
    swapped = run_find("cat", [two, one])
    assert_report(swapped, report("cat", [row("cat nap", "word", two, score=80, lists=[two, one])]))


def test_3_3_order_by_score_then_text_inside_one_label_and_list(tmp_path):
    # Scores 9, 80 and 100 order differently as text and as numbers; 0 ranks above none; the two
    # entries of score 50 order differently with and without regard to capitals ("cat apple" first,
    # where a comparison as written puts "cat Zed" first).
    lines = [
        "cat nosc",
        "cat zero,0",
        "cat nine,9",
        "cat Zed,50",
        "cat eighty,80",
        "cat apple,50",
        "cat hundred,100",
    ]
    result, path = find_one(tmp_path, lines, "cat")
    expected = [
        row("cat hundred", "word", path, score=100),
        row("cat eighty", "word", path, score=80),
        row("cat apple", "word", path, score=50),
        row("cat Zed", "word", path, score=50),
        row("cat nine", "word", path, score=9),
        row("cat zero", "word", path, score=0),
        row("cat nosc", "word", path),
    ]
    assert_report(result, report("cat", expected))


@pytest.mark.parametrize(
    "lines",
    [["cat nap,50", "Cat Nap,50"], ["Cat Nap,50", "cat nap,50"]],
    ids=["lower-first", "capital-first"],
)
def test_3_3_last_tie_break_is_the_text_as_written(tmp_path, lines):
    # One grid form, two spellings that differ only in capitals, same score: "Cat Nap" is kept.
    result, path = find_one(tmp_path, lines, "cat")
    assert_report(result, report("cat", [row("Cat Nap", "word", path, score=50)]))


@pytest.mark.parametrize(
    "length_args, lengths",
    [
        (["--length", "6", "--length", "4"], [6, 4]),
        (["--length", "4", "--length", "6"], [4, 6]),
        (["--length", "6", "--length", "6"], [6, 6]),
    ],
    ids=["six-four", "four-six", "six-six"],
)
def test_3_3_lengths_are_numbers_in_the_order_given_repeats_kept(tmp_path, length_args, lengths):
    lines = ["cat nap,80", "cats,70", "cat,90", "catalog,60"]
    result, path = find_one(tmp_path, lines, "cat", *length_args)
    rows = [row("cat nap", "word", path, score=80)]
    if 4 in lengths:
        rows.append(row("cats", "letters", path, score=70))
    assert_report(result, report("cat", rows, lengths=lengths))


def test_3_3_lists_holds_each_value_once_when_given_twice(tmp_path):
    path = write_list(tmp_path, "one.txt", ["cat nap,80"])
    result = run_find("cat", [path, path])
    assert_report(result, report("cat", [row("cat nap", "word", path, score=80, lists=[path])]))


def test_3_3_list_values_are_reported_as_given(tmp_path, monkeypatch):
    write_list(tmp_path, "one.txt", ["cat nap,80"])
    write_list(tmp_path, "two.txt", ["cat nap,70"])
    monkeypatch.chdir(tmp_path)
    result = run_find("cat", ["one.txt", "two.txt"])
    assert_report(
        result,
        report("cat", [row("cat nap", "word", "one.txt", score=80, lists=["one.txt", "two.txt"])]),
    )


def test_3_3_no_max_results_gives_100_of_101(tmp_path):
    # 101 distinct grid forms of 5 letters, written in reverse so the order is the command's.
    texts = ["cat" + "".join(pair) for pair in product(string.ascii_lowercase, repeat=2)][:101]
    assert len(set(texts)) == 101
    result, path = find_one(tmp_path, list(reversed(texts)), "cat")
    assert_report(
        result,
        report("cat", [row(t, "letters", path) for t in texts[:100]], total=101, truncated=True),
    )


def test_3_3_max_results_above_the_default(tmp_path):
    texts = ["cat" + "".join(pair) for pair in product(string.ascii_lowercase, repeat=2)][:101]
    result, path = find_one(tmp_path, texts, "cat", "--max-results", "101")
    assert_report(result, report("cat", [row(t, "letters", path) for t in texts], total=101))


# --- section 3.4: output and refusals ---------------------------------------


@pytest.fixture
def good(tmp_path):
    """A readable list that matches ``cat``."""
    return write_list(tmp_path, "good.txt", ["cat nap,80", "cat,60"])


@pytest.mark.parametrize(
    "word",
    ["a", "abcdefghijklmnopqrstuv", "!!!", "123", ""],
    ids=["one-letter", "22-letters", "no-letter-punctuation", "no-letter-digits", "no-letter-empty"],
)
def test_3_4_invalid_word(good, word):
    assert_refusal(run_find(word, [good]), "INVALID_WORD")


def test_3_4_word_of_2_letters_is_accepted(tmp_path):
    result, path = find_one(tmp_path, ["box,40"], "ox")
    assert_report(result, report("ox", [row("box", "letters", path, score=40)]))


def test_3_4_word_of_21_letters_is_accepted(tmp_path):
    word = "cat" + "x" * 18
    result, path = find_one(tmp_path, [word + ",40"], word)
    assert_report(result, report(word, [row(word, "exact", path, score=40)]))


@pytest.mark.parametrize(
    "options",
    [
        ["--at", "middle"],
        ["--at", "START"],
        ["--at", ""],
        ["--length", "2"],
        ["--length", "22"],
        ["--length", "abc"],
        ["--length", ""],
        ["--length=-5"],
        ["--length", "+6"],
        ["--length", "1_0"],
        ["--length", "6.0"],
        ["--length", "6", "--length", "2"],
        ["--max-results", "0"],
        ["--max-results", "abc"],
        ["--max-results", ""],
        ["--max-results=-5"],
        ["--max-results", "+6"],
        ["--max-results", "1_0"],
        ["--max-results", "6.0"],
    ],
    ids=[
        "at-middle",
        "at-capitals",
        "at-empty",
        "length-2",
        "length-22",
        "length-not-a-number",
        "length-empty",
        "length-negative",
        "length-plus",
        "length-underscore",
        "length-decimal",
        "length-one-good-one-bad",
        "max-results-0",
        "max-results-not-a-number",
        "max-results-empty",
        "max-results-negative",
        "max-results-plus",
        "max-results-underscore",
        "max-results-decimal",
    ],
)
def test_3_4_invalid_option(good, options):
    assert_refusal(run_find("cat", [good], *options), "INVALID_OPTION")


@pytest.mark.parametrize("option", ["--length", "--max-results"])
@pytest.mark.parametrize(
    "value",
    ["\u00b2", "\u0666"],
    ids=["superscript-two", "arabic-indic-six"],
)
def test_3_4_digits_outside_0_to_9_are_an_invalid_option(good, option, value):
    assert_refusal(run_find("cat", [good], option, value), "INVALID_OPTION")


def test_3_4_length_of_5000_digits_is_an_invalid_option(good):
    assert_refusal(run_find("cat", [good], "--length", "1" * 5000), "INVALID_OPTION")


def test_3_4_max_results_of_5000_digits_is_accepted(tmp_path):
    result, path = find_one(tmp_path, ["cat nap,80", "cat,60"], "cat", "--max-results", "1" * 5000)
    assert_report(
        result,
        report("cat", [row("cat", "exact", path, score=60), row("cat nap", "word", path, score=80)]),
    )


def test_3_4_length_06_is_6(tmp_path):
    result, path = find_one(tmp_path, ["cat nap,80", "cat,90"], "cat", "--length", "06")
    assert_report(result, report("cat", [row("cat nap", "word", path, score=80)], lengths=[6]))


def test_3_4_length_3_is_accepted(tmp_path):
    result, path = find_one(tmp_path, ["cat nap,80", "cat,90"], "cat", "--length", "3")
    assert_report(result, report("cat", [row("cat", "exact", path, score=90)], lengths=[3]))


def test_3_4_length_21_is_accepted(tmp_path):
    long_entry = "cat " + "x" * 18
    result, path = find_one(tmp_path, [long_entry, "cat,90"], "cat", "--length", "21")
    assert_report(result, report("cat", [row(long_entry, "word", path)], lengths=[21]))


def test_3_4_max_results_1_is_accepted(tmp_path):
    result, path = find_one(tmp_path, ["cat nap,80", "cat,60"], "cat", "--max-results", "1")
    assert_report(
        result,
        report("cat", [row("cat", "exact", path, score=60)], total=2, truncated=True),
    )


def test_3_4_max_results_02_is_2(tmp_path):
    lines = ["cat nap,80", "cat,60", "catalog,50"]
    result, path = find_one(tmp_path, lines, "cat", "--max-results", "02")
    assert_report(
        result,
        report(
            "cat",
            [row("cat", "exact", path, score=60), row("cat nap", "word", path, score=80)],
            total=3,
            truncated=True,
        ),
    )


def test_3_4_no_wordlist(tmp_path):
    assert_refusal(run_find("cat", []), "INVALID_WORDLIST")


def test_3_4_missing_file(tmp_path):
    assert_refusal(run_find("cat", [str(tmp_path / "missing.txt")]), "INVALID_WORDLIST")


def test_3_4_a_folder_is_not_a_list(tmp_path):
    assert_refusal(run_find("cat", [str(tmp_path)]), "INVALID_WORDLIST")


def test_3_4_file_that_is_not_utf8(tmp_path):
    path = tmp_path / "latin.txt"
    path.write_bytes(b"cat nap,80\n\xc3(\n")
    assert_refusal(run_find("cat", [str(path)]), "INVALID_WORDLIST")


def test_3_4_a_good_list_followed_by_a_missing_one(tmp_path, good):
    assert_refusal(run_find("cat", [good, str(tmp_path / "missing.txt")]), "INVALID_WORDLIST")


def test_3_4_bad_word_before_bad_option(good):
    assert_refusal(run_find("a", [good], "--at", "middle"), "INVALID_WORD")


def test_3_4_bad_word_before_no_list():
    assert_refusal(run_find("a", []), "INVALID_WORD")


def test_3_4_bad_word_before_missing_list(tmp_path):
    assert_refusal(run_find("a", [str(tmp_path / "missing.txt")]), "INVALID_WORD")


def test_3_4_bad_option_before_no_list():
    assert_refusal(run_find("cat", [], "--at", "middle"), "INVALID_OPTION")


def test_3_4_bad_option_before_missing_list(tmp_path):
    result = run_find("cat", [str(tmp_path / "missing.txt")], "--max-results", "0")
    assert_refusal(result, "INVALID_OPTION")


# --- the options the task names ---------------------------------------------


def test_word_that_starts_with_a_hyphen_after_double_dash(tmp_path):
    path = write_list(tmp_path, "list.txt", ["king", "ing", "ing along,30"])
    result = CliRunner().invoke(cli, ["theme", "find", "-w", path, "--", "-ing"])
    expected = report(
        "-ing",
        [
            row("ing", "exact", path),
            row("ing along", "word", path, score=30),
            row("king", "letters", path),
        ],
    )
    assert expected["normalized"] == "ING"
    assert_report(result, expected)


# --- the worked example -----------------------------------------------------

ONE = ["word,score", "# a comment", "", "cat nap,80", "CATNAP;50", '"si, senor",75'] + [
    "scatter plot,60",
    "copy cat,70",
    "tomcat",
    "ox,90",
    "cat,40",
]
TWO = ["Cat Nap,95", "catalog", "fat cat sat,10", "concatenate,55", "café au lait,70"]


def example_rows(one, two):
    """The table of the task's example, transcribed: text, normalized, length, score, list, lists, match."""

    def r(text, normalized, length, score, list_, lists, match):
        return {
            "text": text,
            "normalized": normalized,
            "length": length,
            "score": score,
            "list": list_,
            "lists": lists,
            "match": match,
        }

    return [
        r("cat", "CAT", 3, 40, one, [one], "exact"),
        r("cat nap", "CATNAP", 6, 80, one, [one, two], "word"),
        r("copy cat", "COPYCAT", 7, 70, one, [one], "word"),
        r("fat cat sat", "FATCATSAT", 9, 10, two, [two], "word"),
        r("scatter plot", "SCATTERPLOT", 11, 60, one, [one], "letters"),
        r("tomcat", "TOMCAT", 6, None, one, [one], "letters"),
        r("concatenate", "CONCATENATE", 11, 55, two, [two], "letters"),
        r("catalog", "CATALOG", 7, None, two, [two], "letters"),
    ]


def test_the_worked_example(tmp_path):
    one = write_list(tmp_path, "one.txt", ONE)
    two = write_list(tmp_path, "two.txt", TWO)
    result = run_find("cat", [one, two])
    assert_report(
        result,
        {
            "success": True,
            "word": "cat",
            "normalized": "CAT",
            "at": "any",
            "lengths": [],
            "total": 8,
            "truncated": False,
            "results": example_rows(one, two),
        },
    )


# --- --json-output ----------------------------------------------------------


def test_json_output_flag_changes_nothing_in_a_report(tmp_path):
    one = write_list(tmp_path, "one.txt", ONE)
    two = write_list(tmp_path, "two.txt", TWO)
    expected = report("cat", [])
    expected.update({"total": 8, "results": example_rows(one, two)})
    without = run_find("cat", [one, two])
    with_flag = run_find("cat", [one, two], "--json-output")
    assert_report(without, expected)
    assert_report(with_flag, expected)


def test_json_output_flag_changes_nothing_in_a_refusal(good):
    without = run_find("a", [good])
    with_flag = run_find("a", [good], "--json-output")
    assert_refusal(without, "INVALID_WORD")
    assert_refusal(with_flag, "INVALID_WORD")
    assert json.loads(with_flag.stdout) == json.loads(without.stdout)


# --- writes nothing ---------------------------------------------------------


def test_writes_nothing(tmp_path):
    folder = tmp_path / "lists"
    folder.mkdir()
    path = write_list(folder, "one.txt", ["cat nap,80", "# comment", "cat"])
    write_list(folder, "other.txt", ["dog,10"])
    before = {p.name: p.read_bytes() for p in folder.iterdir()}
    result = run_find("cat", [path])
    assert_report(
        result,
        report("cat", [row("cat", "exact", path), row("cat nap", "word", path, score=80)]),
    )
    after = {p.name: p.read_bytes() for p in folder.iterdir()}
    assert after == before


# --- broda.owl --------------------------------------------------------------
# Line 438 of the file is "WINEWOMENANDSONG,50" and line 2094 is "\"It's not you, it's me\",88", read
# from the file; no other line of the file holds either grid form. The file has CRLF line ends.


def test_broda_owl_plain_entry():
    result = run_find("wine women and song", [str(BRODA)])
    assert_report(
        result,
        report("wine women and song", [row("WINEWOMENANDSONG", "exact", str(BRODA), score=50)]),
    )


def test_broda_owl_quoted_entry_with_a_comma():
    result = run_find("its not you its me", [str(BRODA)])
    assert_report(
        result,
        report("its not you its me", [row("It's not you, it's me", "exact", str(BRODA), score=88)]),
    )
