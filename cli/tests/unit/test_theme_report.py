"""
Tests for ``crossword theme report`` (milestone-1 spec, section 4, Decisions 8 to 13 and 34, and
section 6, Decision 29, which adds the status and the field ``aside``).

Decision 8 says the output is the same with or without ``--json-output``, so every row runs in both
modes (a module-level parametrisation of ``mode``) and asserts the same exit code and the same parsed
JSON. The comparison is on the parsed object, never on text, and it is whole: a report equals the
expected dict exactly and a refusal equals exactly ``{"success": False, "error": msg}`` (Decision 13,
rows 2 to 6) or ``{"success": False, "code": "INVALID_THEME", "error": msg}`` (rows 7 to 11), so a stray
or a missing key fails.

Where a row names a ``normalized`` value, the test takes it from a run of the ``normalize`` command
(``ent`` below), not from the spec's table and not from the code under test. The two literals are the
plan's worked examples: the one of Task 4 and the one of Task 7 (``aside``).
The messages of Decision 13 are written out here, copied from the spec, except
the parts the spec leaves to Python or to the OS (``<type>``, ``<value>``, ``<reason>``): for those the
refusal is compared whole with what ``import-grid`` prints for the same file, which the spec says is
the same message ("The messages of rows 2, 3, 4 and 6 are the ones `import-grid` prints").
"""

import functools
import json
from unittest.mock import ANY

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

MODES = [["--json-output"], []]
MODE_IDS = ["json-output", "no-flag"]

# Every test takes ``mode`` and runs once with the flag and once without it (Decision 8).
pytestmark = pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)

# Decision 13, rows 7 to 11, and Decision 3 (which row 7 cites): copied from the spec.
THEME_NOT_OBJECT = 'Invalid grid data: "theme" must be an object'
TITLE_NOT_STRING = 'Invalid theme: "title" must be a string'
ENTRIES_BAD = 'Invalid theme: "entries" must be a list of objects that each hold a string "text"'
CENTRE_BAD = 'Invalid theme: "centre" must be true or false'
REVEALER_BAD = 'Invalid theme: "revealer" must be true or false'
ASIDE_BAD = 'Invalid theme: "aside" must be true or false'
TWO_CENTRES = 'Invalid theme: more than one entry is marked "centre"'


# --- helpers ----------------------------------------------------------------


@functools.lru_cache(maxsize=None)
def norm(text):
    """The grid form of ``text``, from a run of the ``normalize`` command."""
    result = CliRunner().invoke(cli, ["normalize", text, "--json-output"])
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)["normalized"]


def ent(index, text, status, *, centre=False, revealer=False, aside=False, must=False):
    """The expected report object of one entry; ``normalized`` and ``length`` come from the normaliser."""
    grid_form = norm(text)
    return {
        "index": index,
        "text": text,
        "normalized": grid_form,
        "length": len(grid_form),
        "centre": centre,
        "revealer": revealer,
        "aside": aside,
        "must": must,
        "status": status,
    }


def lengths_of(*pairs):
    """``lengths_of((7, 0), (10, 1, 2))`` -> the ``lengths`` list for those (length, *indexes) tuples."""
    return [{"length": length, "indexes": list(indexes)} for length, *indexes in pairs]


def report(size=15, title=None, entries=(), lengths=(), orphans=(), centre=None):
    """
    The expected success object of Decision 10, every key present. Decision 34's count is made from the statuses
    the test wrote; its guides have tests of their own.
    """
    counted = [entry for entry in entries if entry["status"] in ("orphan", "paired", "centre")]
    return {
        "success": True,
        "size": size,
        "title": title,
        "entries": list(entries),
        "lengths": list(lengths),
        "orphans": list(orphans),
        "centre": centre,
        "theme_size": {
            "entries": len(counted),
            "letters": sum(entry["length"] for entry in counted),
            "guides": ANY,
        },
    }


def refusal(message):
    """Decision 13, rows 2 to 6."""
    return {"success": False, "error": message}


def theme_refusal(message):
    """Decision 13, rows 7 to 11."""
    return {"success": False, "code": "INVALID_THEME", "error": message}


def theme_doc(entries, size=15, **theme_keys):
    """A file that holds only ``size`` and ``theme``."""
    return {"size": size, "theme": {"entries": entries, **theme_keys}}


def write_json(tmp_path, doc, name="doc.json"):
    path = tmp_path / name
    path.write_text(json.dumps(doc), encoding="utf-8")
    return path


def run_report(path, mode):
    return CliRunner().invoke(cli, ["theme", "report", str(path), *mode])


def assert_report(tmp_path, doc, mode, expected):
    path = write_json(tmp_path, doc)
    result = run_report(path, mode)
    assert result.exit_code == 0, result.output
    assert json.loads(result.stdout) == expected


def assert_refused(tmp_path, doc, mode, expected):
    path = write_json(tmp_path, doc)
    result = run_report(path, mode)
    assert result.exit_code == 1, result.output
    assert json.loads(result.stdout) == expected


def assert_same_as_import_grid(path, mode):
    """Rows 2, 3, 4 and 6 print what ``import-grid`` prints: the whole object, and both exit 1."""
    theirs = CliRunner().invoke(cli, ["import-grid", str(path)])
    assert theirs.exit_code == 1, theirs.output
    ours = run_report(path, mode)
    assert ours.exit_code == 1, ours.output
    assert json.loads(ours.stdout) == json.loads(theirs.stdout)
    return json.loads(ours.stdout)


# (id, text, status when alone in its set at size 15). The first nine are the value classes of the spec's
# table in its order; "no letter" is three rows.
SOLO_CLASSES = [
    ("grid-form", "TINAFEY", "orphan"),
    ("named-rule", "Tina Fey", "orphan"),
    ("accents-and-spaces", "café au lait", "orphan"),
    ("digits-dropped", "30 Rock", "orphan"),
    ("letter-outside-a-to-z", "Æon Flux", "orphan"),
    ("no-letter-punctuation", "!!!", "too_short"),
    ("no-letter-spaces-only", "   ", "too_short"),
    ("no-letter-empty-string", "", "too_short"),
    ("one-or-two-letters", "Hi", "too_short"),
    ("longer-than-the-grid", "It's a Wonderful Life", "too_long"),
]
SOLO_IDS = [row[0] for row in SOLO_CLASSES]


def solo_expected(text, status):
    one = ent(0, text, status)
    counted = status == "orphan"
    return report(
        entries=[one],
        lengths=lengths_of((one["length"], 0)) if counted else [],
        orphans=[0] if counted else [],
    )


# --- the worked example -----------------------------------------------------


def test_worked_example_of_the_plan(tmp_path, mode):
    doc = {
        "size": 15,
        "theme": {
            "title": "Thirty Rock",
            "entries": [
                {"text": "Tina Fey"},
                {"text": "AMYPOEHLER"},
                {"text": "café au lait"},
                {"text": "Kenneth", "centre": True},
                {"text": "tinafey"},
                {"text": "Hi"},
                {"text": "It's a Wonderful Life", "revealer": True},
            ],
        },
    }
    expected = {
        "success": True,
        "size": 15,
        "title": "Thirty Rock",
        "entries": [
            {
                "index": 0,
                "text": "Tina Fey",
                "normalized": "TINAFEY",
                "length": 7,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "orphan",
            },
            {
                "index": 1,
                "text": "AMYPOEHLER",
                "normalized": "AMYPOEHLER",
                "length": 10,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "paired",
            },
            {
                "index": 2,
                "text": "café au lait",
                "normalized": "CAFEAULAIT",
                "length": 10,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "paired",
            },
            {
                "index": 3,
                "text": "Kenneth",
                "normalized": "KENNETH",
                "length": 7,
                "centre": True,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "centre",
            },
            {
                "index": 4,
                "text": "tinafey",
                "normalized": "TINAFEY",
                "length": 7,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "duplicate",
            },
            {
                "index": 5,
                "text": "Hi",
                "normalized": "HI",
                "length": 2,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "too_short",
            },
            {
                "index": 6,
                "text": "It's a Wonderful Life",
                "normalized": "ITSAWONDERFULLIFE",
                "length": 17,
                "centre": False,
                "revealer": True,
                "aside": False,
                "must": False,
                "status": "too_long",
            },
        ],
        "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 2]}],
        "orphans": [0],
        "centre": {"index": 3, "fits": True},
        "theme_size": {"entries": 4, "letters": 34, "guides": ANY},
    }
    assert_report(tmp_path, doc, mode, expected)


def aside_example_entries():
    """The six elements of Task 7's worked example (file at size 15)."""
    return [
        {"text": "Tina Fey"},
        {"text": "AMYPOEHLER"},
        {"text": "Seth Meyers", "aside": True},
        {"text": "tinafey", "aside": True},
        {"text": "TINA FEY"},
        {"text": "seth meyers"},
    ]


def test_aside_worked_example_of_task_7(tmp_path, mode):
    # Transcribed literally from the plan's table, not built with ``ent``.
    expected = {
        "success": True,
        "size": 15,
        "title": None,
        "entries": [
            {
                "index": 0,
                "text": "Tina Fey",
                "normalized": "TINAFEY",
                "length": 7,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "orphan",
            },
            {
                "index": 1,
                "text": "AMYPOEHLER",
                "normalized": "AMYPOEHLER",
                "length": 10,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "paired",
            },
            {
                "index": 2,
                "text": "Seth Meyers",
                "normalized": "SETHMEYERS",
                "length": 10,
                "centre": False,
                "revealer": False,
                "aside": True,
                "must": False,
                "status": "aside",
            },
            {
                "index": 3,
                "text": "tinafey",
                "normalized": "TINAFEY",
                "length": 7,
                "centre": False,
                "revealer": False,
                "aside": True,
                "must": False,
                "status": "aside",
            },
            {
                "index": 4,
                "text": "TINA FEY",
                "normalized": "TINAFEY",
                "length": 7,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "duplicate",
            },
            {
                "index": 5,
                "text": "seth meyers",
                "normalized": "SETHMEYERS",
                "length": 10,
                "centre": False,
                "revealer": False,
                "aside": False,
                "must": False,
                "status": "paired",
            },
        ],
        "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 5]}],
        "orphans": [0],
        "centre": None,
        "theme_size": {"entries": 3, "letters": 27, "guides": ANY},
    }
    assert_report(tmp_path, theme_doc(aside_example_entries()), mode, expected)


def test_aside_example_without_index_5_leaves_index_1_an_orphan(tmp_path, mode):
    # Decision 29: a set-aside entry is not counted for pairs, so the 10-letter entry 1 has no partner.
    expected = report(
        entries=[
            ent(0, "Tina Fey", "orphan"),
            ent(1, "AMYPOEHLER", "orphan"),
            ent(2, "Seth Meyers", "aside", aside=True),
            ent(3, "tinafey", "aside", aside=True),
            ent(4, "TINA FEY", "duplicate"),
        ],
        lengths=lengths_of((7, 0), (10, 1)),
        orphans=[0, 1],
    )
    assert_report(tmp_path, theme_doc(aside_example_entries()[:5]), mode, expected)


# --- Decision 29: the status `aside` and the field `aside` ----------------------


def test_aside_a_set_aside_entry_that_is_too_short_has_the_status_aside(tmp_path, mode):
    expected = report(entries=[ent(0, "Hi", "aside", aside=True)])
    assert_report(tmp_path, theme_doc([{"text": "Hi", "aside": True}]), mode, expected)


def test_aside_a_set_aside_entry_that_is_too_long_has_the_status_aside(tmp_path, mode):
    expected = report(entries=[ent(0, "It's a Wonderful Life", "aside", aside=True)])
    assert_report(tmp_path, theme_doc([{"text": "It's a Wonderful Life", "aside": True}], size=15), mode, expected)


def test_aside_a_set_aside_repeat_of_an_earlier_entry_has_the_status_aside(tmp_path, mode):
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "tinafey", "aside", aside=True)],
        lengths=lengths_of((7, 0)),
        orphans=[0],
    )
    doc = theme_doc([{"text": "TINAFEY"}, {"text": "tinafey", "aside": True}])
    assert_report(tmp_path, doc, mode, expected)


def test_aside_a_set_aside_entry_marked_centre_is_aside_and_the_centre_does_not_fit(tmp_path, mode):
    # Length 7 and size 15 are both odd: `fits` would be true if the status were ignored.
    expected = report(
        entries=[ent(0, "Kenneth", "aside", centre=True, aside=True)],
        centre={"index": 0, "fits": False},
    )
    doc = theme_doc([{"text": "Kenneth", "centre": True, "aside": True}], size=15)
    assert_report(tmp_path, doc, mode, expected)


def test_aside_false_is_accepted_and_counts_for_nothing(tmp_path, mode):
    expected = report(
        entries=[ent(0, "APPLE", "paired"), ent(1, "MANGO", "paired")],
        lengths=lengths_of((5, 0, 1)),
    )
    doc = theme_doc([{"text": "APPLE", "aside": False}, {"text": "MANGO"}])
    assert_report(tmp_path, doc, mode, expected)


# --- value classes (the spec's table), at size 15 -----------------------------


@pytest.mark.parametrize("text,status", [row[1:] for row in SOLO_CLASSES], ids=SOLO_IDS)
def test_value_class_alone_in_its_set(tmp_path, mode, text, status):
    assert_report(tmp_path, theme_doc([{"text": text}]), mode, solo_expected(text, status))


def test_value_class_no_letter_has_the_empty_string_and_length_zero(tmp_path, mode):
    expected = report(
        entries=[ent(0, "!!!", "too_short"), ent(1, "   ", "too_short"), ent(2, "", "too_short")],
    )
    assert all(e["normalized"] == "" and e["length"] == 0 for e in expected["entries"])
    doc = theme_doc([{"text": "!!!"}, {"text": "   "}, {"text": ""}])
    assert_report(tmp_path, doc, mode, expected)


def test_value_class_the_grid_form_of_an_earlier_entry_is_a_duplicate(tmp_path, mode):
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "Tina Fey", "duplicate")],
        lengths=lengths_of((7, 0)),
        orphans=[0],
    )
    assert expected["entries"][1]["normalized"] == "TINAFEY"
    assert_report(tmp_path, theme_doc([{"text": "TINAFEY"}, {"text": "Tina Fey"}]), mode, expected)


# --- "Normalising a grid form returns it unchanged" (pinned over the value classes) ----------------


@pytest.mark.parametrize("text,status", [row[1:] for row in SOLO_CLASSES], ids=SOLO_IDS)
def test_grid_form_of_each_value_class_is_its_own_normalized(tmp_path, mode, text, status):
    grid_form = norm(text)
    path = write_json(tmp_path, theme_doc([{"text": grid_form}]))
    result = run_report(path, mode)
    assert result.exit_code == 0, result.output
    payload = json.loads(result.stdout)
    assert payload == solo_expected(grid_form, status)
    assert payload["entries"][0]["text"] == grid_form
    assert payload["entries"][0]["normalized"] == grid_form


# --- the list under the value-class table -----------------------------------


def test_list_one_counted_entry_of_a_length_is_an_orphan(tmp_path, mode):
    expected = report(entries=[ent(0, "APPLE", "orphan")], lengths=lengths_of((5, 0)), orphans=[0])
    assert_report(tmp_path, theme_doc([{"text": "APPLE"}]), mode, expected)


def test_list_two_counted_entries_of_a_length_are_paired(tmp_path, mode):
    expected = report(
        entries=[ent(0, "APPLE", "paired"), ent(1, "MANGO", "paired")],
        lengths=lengths_of((5, 0, 1)),
        orphans=[],
    )
    assert_report(tmp_path, theme_doc([{"text": "APPLE"}, {"text": "MANGO"}]), mode, expected)


def test_list_three_counted_entries_of_a_length_are_all_paired(tmp_path, mode):
    expected = report(
        entries=[ent(0, "APPLE", "paired"), ent(1, "MANGO", "paired"), ent(2, "LEMON", "paired")],
        lengths=lengths_of((5, 0, 1, 2)),
        orphans=[],
    )
    assert_report(tmp_path, theme_doc([{"text": "APPLE"}, {"text": "MANGO"}, {"text": "LEMON"}]), mode, expected)


def test_list_lengths_are_shortest_first_whatever_the_order_of_the_file(tmp_path, mode):
    # Decision 11: "one object per length found among the counted entries, shortest first". The file lists
    # the 7 before the 5, so file order and ascending order differ.
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "APPLE", "orphan")],
        lengths=lengths_of((5, 1), (7, 0)),
        orphans=[0, 1],
    )
    assert_report(tmp_path, theme_doc([{"text": "TINAFEY"}, {"text": "APPLE"}]), mode, expected)


def test_list_orphans_are_the_indexes_of_the_orphans_in_rising_order(tmp_path, mode):
    # Decision 11: "`orphans` holds the indexes whose status is `orphan`, in rising order". Three orphans
    # of three lengths, so no two share a `lengths` row.
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "APPLE", "orphan"), ent(2, "JORDAN", "orphan")],
        lengths=lengths_of((5, 1), (6, 2), (7, 0)),
        orphans=[0, 1, 2],
    )
    doc = theme_doc([{"text": "TINAFEY"}, {"text": "APPLE"}, {"text": "JORDAN"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_a_length_of_exactly_3_is_counted(tmp_path, mode):
    expected = report(entries=[ent(0, "CAT", "orphan")], lengths=lengths_of((3, 0)), orphans=[0])
    assert_report(tmp_path, theme_doc([{"text": "CAT"}]), mode, expected)


def test_list_a_length_equal_to_size_is_counted(tmp_path, mode):
    word = "INTERNATIONALLY"
    size = len(norm(word))
    expected = report(
        size=size,
        entries=[ent(0, word, "orphan")],
        lengths=lengths_of((size, 0)),
        orphans=[0],
    )
    assert_report(tmp_path, theme_doc([{"text": word}], size=size), mode, expected)


def test_list_a_repeat_whose_first_copy_has_no_other_partner_leaves_the_first_an_orphan(tmp_path, mode):
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "tinafey", "duplicate")],
        lengths=lengths_of((7, 0)),
        orphans=[0],
    )
    assert_report(tmp_path, theme_doc([{"text": "TINAFEY"}, {"text": "tinafey"}]), mode, expected)


def test_list_three_copies_of_one_entry_one_counted_and_two_duplicate(tmp_path, mode):
    expected = report(
        entries=[
            ent(0, "TINAFEY", "orphan"),
            ent(1, "Tina Fey", "duplicate"),
            ent(2, "tinafey", "duplicate"),
        ],
        lengths=lengths_of((7, 0)),
        orphans=[0],
    )
    doc = theme_doc([{"text": "TINAFEY"}, {"text": "Tina Fey"}, {"text": "tinafey"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_an_entry_longer_than_the_grid_is_too_long(tmp_path, mode):
    expected = report(entries=[ent(0, "It's a Wonderful Life", "too_long")])
    assert_report(tmp_path, theme_doc([{"text": "It's a Wonderful Life"}]), mode, expected)


def test_list_a_repeat_of_an_earlier_entry_that_is_longer_than_the_grid_is_too_long(tmp_path, mode):
    expected = report(
        entries=[ent(0, "It's a Wonderful Life", "too_long"), ent(1, "its a wonderful life", "too_long")],
    )
    assert expected["entries"][0]["normalized"] == expected["entries"][1]["normalized"]
    doc = theme_doc([{"text": "It's a Wonderful Life"}, {"text": "its a wonderful life"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_two_too_long_entries_of_one_length_are_neither_paired(tmp_path, mode):
    first, second = "It's a Wonderful Life", "Mississippi Rivers"
    assert len(norm(first)) == len(norm(second)) > 15
    expected = report(entries=[ent(0, first, "too_long"), ent(1, second, "too_long")])
    assert_report(tmp_path, theme_doc([{"text": first}, {"text": second}]), mode, expected)


def test_list_a_centre_entry_that_shares_its_length_with_one_other_entry_leaves_the_other_an_orphan(tmp_path, mode):
    expected = report(
        entries=[ent(0, "Kenneth", "centre", centre=True), ent(1, "TINAFEY", "orphan")],
        lengths=lengths_of((7, 1)),
        orphans=[1],
        centre={"index": 0, "fits": True},
    )
    doc = theme_doc([{"text": "Kenneth", "centre": True}, {"text": "TINAFEY"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_a_first_copy_marked_centre_and_a_later_copy_without_the_mark(tmp_path, mode):
    expected = report(
        entries=[ent(0, "Kenneth", "centre", centre=True), ent(1, "kenneth", "duplicate")],
        centre={"index": 0, "fits": True},
    )
    doc = theme_doc([{"text": "Kenneth", "centre": True}, {"text": "kenneth"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_centre_of_odd_length_at_odd_size_fits(tmp_path, mode):
    expected = report(entries=[ent(0, "KENNETH", "centre", centre=True)], centre={"index": 0, "fits": True})
    assert_report(tmp_path, theme_doc([{"text": "KENNETH", "centre": True}], size=15), mode, expected)


def test_list_centre_of_length_equal_to_odd_size_fits(tmp_path, mode):
    expected = report(
        size=7,
        entries=[ent(0, "KENNETH", "centre", centre=True)],
        centre={"index": 0, "fits": True},
    )
    assert len(norm("KENNETH")) == 7
    assert_report(tmp_path, theme_doc([{"text": "KENNETH", "centre": True}], size=7), mode, expected)


def test_list_centre_of_even_length_at_odd_size_does_not_fit(tmp_path, mode):
    expected = report(entries=[ent(0, "JORDAN", "centre", centre=True)], centre={"index": 0, "fits": False})
    assert_report(tmp_path, theme_doc([{"text": "JORDAN", "centre": True}], size=15), mode, expected)


def test_list_centre_of_odd_length_at_even_size_does_not_fit(tmp_path, mode):
    expected = report(
        size=14,
        entries=[ent(0, "KENNETH", "centre", centre=True)],
        centre={"index": 0, "fits": False},
    )
    assert_report(tmp_path, theme_doc([{"text": "KENNETH", "centre": True}], size=14), mode, expected)


def test_list_centre_of_even_length_at_even_size_does_not_fit(tmp_path, mode):
    expected = report(
        size=14,
        entries=[ent(0, "JORDAN", "centre", centre=True)],
        centre={"index": 0, "fits": False},
    )
    assert_report(tmp_path, theme_doc([{"text": "JORDAN", "centre": True}], size=14), mode, expected)


def test_list_centre_entry_that_is_too_short_keeps_that_status_and_does_not_fit(tmp_path, mode):
    # One letter: odd length at an odd size, so only the status can make `fits` false.
    expected = report(entries=[ent(0, "A", "too_short", centre=True)], centre={"index": 0, "fits": False})
    assert_report(tmp_path, theme_doc([{"text": "A", "centre": True}], size=15), mode, expected)


def test_list_centre_entry_that_is_too_long_keeps_that_status_and_does_not_fit(tmp_path, mode):
    # 17 letters: odd length at an odd size, so only the status can make `fits` false.
    expected = report(
        entries=[ent(0, "It's a Wonderful Life", "too_long", centre=True)],
        centre={"index": 0, "fits": False},
    )
    doc = theme_doc([{"text": "It's a Wonderful Life", "centre": True}], size=15)
    assert_report(tmp_path, doc, mode, expected)


def test_list_centre_entry_that_is_a_duplicate_keeps_that_status_and_does_not_fit(tmp_path, mode):
    # The marked copy is the later one: odd length at an odd size, so only the status can make `fits` false.
    expected = report(
        entries=[ent(0, "TINAFEY", "orphan"), ent(1, "tinafey", "duplicate", centre=True)],
        lengths=lengths_of((7, 0)),
        orphans=[0],
        centre={"index": 1, "fits": False},
    )
    doc = theme_doc([{"text": "TINAFEY"}, {"text": "tinafey", "centre": True}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_revealer_on_a_paired_entry_changes_no_status(tmp_path, mode):
    expected = report(
        entries=[ent(0, "APPLE", "paired", revealer=True), ent(1, "MANGO", "paired")],
        lengths=lengths_of((5, 0, 1)),
    )
    assert_report(tmp_path, theme_doc([{"text": "APPLE", "revealer": True}, {"text": "MANGO"}]), mode, expected)


def test_list_revealer_on_the_centre_entry_changes_no_status(tmp_path, mode):
    expected = report(
        entries=[ent(0, "KENNETH", "centre", centre=True, revealer=True)],
        centre={"index": 0, "fits": True},
    )
    doc = theme_doc([{"text": "KENNETH", "centre": True, "revealer": True}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_revealer_on_two_entries_at_once_changes_no_status(tmp_path, mode):
    expected = report(
        entries=[
            ent(0, "APPLE", "paired", revealer=True),
            ent(1, "MANGO", "paired", revealer=True),
            ent(2, "TINAFEY", "orphan"),
        ],
        lengths=lengths_of((5, 0, 1), (7, 2)),
        orphans=[2],
    )
    doc = theme_doc([{"text": "APPLE", "revealer": True}, {"text": "MANGO", "revealer": True}, {"text": "TINAFEY"}])
    assert_report(tmp_path, doc, mode, expected)


def test_list_a_title_is_reported_as_the_string_and_is_not_normalised(tmp_path, mode):
    title = "the 30 Rock Cafe!"
    expected = report(
        title=title,
        entries=[ent(0, "TINAFEY", "orphan")],
        lengths=lengths_of((7, 0)),
        orphans=[0],
    )
    assert_report(tmp_path, theme_doc([{"text": "TINAFEY"}], title=title), mode, expected)


def test_list_no_title_is_null(tmp_path, mode):
    expected = report(title=None, entries=[ent(0, "TINAFEY", "orphan")], lengths=lengths_of((7, 0)), orphans=[0])
    assert_report(tmp_path, theme_doc([{"text": "TINAFEY"}]), mode, expected)


def test_list_an_empty_string_title_is_reported_as_the_empty_string_not_null(tmp_path, mode):
    # Decision 10: "The file's `theme.title`, or `null` when there is none". An empty string is a title.
    assert_report(tmp_path, {"size": 15, "theme": {"title": "", "entries": []}}, mode, report(title=""))


def test_list_a_theme_that_holds_a_title_and_no_entries_is_an_empty_report_with_the_title(tmp_path, mode):
    assert_report(tmp_path, {"size": 15, "theme": {"title": "Only a title"}}, mode, report(title="Only a title"))


def test_list_a_title_and_an_empty_entries_array_is_an_empty_report_with_the_title(tmp_path, mode):
    assert_report(tmp_path, theme_doc([], title="Only a title"), mode, report(title="Only a title"))


def test_list_the_same_report_from_an_exported_document_and_from_size_and_theme_alone(tmp_path, mode):
    theme = {
        "title": "Thirty Rock",
        "entries": [
            {"text": "Tina Fey"},
            {"text": "AMYPOEHLER", "revealer": True},
            {"text": "café au lait"},
            {"text": "Kenneth", "centre": True},
        ],
    }
    grid_path = write_json(tmp_path, {"size": 15, "grid": [["."] * 15 for _ in range(15)], "theme": theme}, "grid.json")
    exported = CliRunner().invoke(cli, ["export", str(grid_path), "--format", "json", "-o", "-"])
    assert exported.exit_code == 0, exported.output
    exported_doc = json.loads(exported.stdout)
    assert exported_doc["theme"] == theme  # the document really carries the set; its other keys are the grid's

    expected = report(
        title="Thirty Rock",
        entries=[
            ent(0, "Tina Fey", "orphan"),
            ent(1, "AMYPOEHLER", "paired", revealer=True),
            ent(2, "café au lait", "paired"),
            ent(3, "Kenneth", "centre", centre=True),
        ],
        lengths=lengths_of((7, 0), (10, 1, 2)),
        orphans=[0],
        centre={"index": 3, "fits": True},
    )
    whole = write_json(tmp_path, exported_doc, "exported.json")
    alone = write_json(tmp_path, {"size": exported_doc["size"], "theme": exported_doc["theme"]}, "alone.json")
    results = [run_report(path, mode) for path in (whole, alone)]
    assert [r.exit_code for r in results] == [0, 0], [r.output for r in results]
    parsed = [json.loads(r.stdout) for r in results]
    assert parsed[0] == parsed[1]
    assert parsed[0] == expected


# --- Decision 13, row 1: the path does not exist ----------------------------


def test_row_1_a_path_that_does_not_exist_is_refused_by_the_argument_check(tmp_path, mode):
    missing = tmp_path / "no-such-file.json"
    result = run_report(missing, mode)
    assert result.exit_code == 2, result.output
    # The argument check refuses it (not "No such command"), and no JSON object comes out.
    assert "does not exist" in result.output, result.output
    try:
        parsed = json.loads(result.stdout)
    except ValueError:
        parsed = None
    assert not isinstance(parsed, dict)


# --- Decision 13, row 2: it cannot be read ------------------------------------


def test_row_2_a_folder_cannot_be_read(tmp_path, mode):
    folder = tmp_path / "a-folder"
    folder.mkdir()
    payload = assert_same_as_import_grid(folder, mode)
    assert payload["success"] is False
    assert payload["error"].startswith(f"Cannot read {folder}: ")
    assert set(payload) == {"success", "error"}


def test_row_2_bytes_that_are_not_utf8_cannot_be_read(tmp_path, mode):
    path = tmp_path / "latin1.json"
    path.write_bytes(b'{"size": 15, "theme": {"title": "caf\xe9"}}')
    payload = assert_same_as_import_grid(path, mode)
    assert payload["error"].startswith(f"Cannot read {path}: ")
    assert set(payload) == {"success", "error"}


# --- Decision 13, row 3: it is not JSON -------------------------------------


def test_row_3_text_that_is_not_json_is_invalid_json(tmp_path, mode):
    path = tmp_path / "broken.json"
    path.write_text("{not json at all", encoding="utf-8")
    payload = assert_same_as_import_grid(path, mode)
    assert payload["error"].startswith("Invalid JSON: ")
    assert set(payload) == {"success", "error"}


# #165: JSON that Python's reader refuses with something other than ``json.JSONDecodeError``, and the
# non-JSON values it accepts by default, are row 3 as well. The messages are this CLI's own, so they are
# compared whole.
NOT_JSON_TEXTS = [
    ('{"size": ' + "9" * 5000 + "}", "an integer of 5000 digits is too long"),
    ('{"size": 15, "theme": ' + "[" * 100_000 + "]" * 100_000 + "}", "arrays or objects are nested too deeply"),
    ('{"size": NaN}', "NaN is not a JSON value"),
    ('{"size": 15, "theme": {"title": Infinity}}', "Infinity is not a JSON value"),
    ('{"size": 15, "theme": {"entries": [-Infinity]}}', "-Infinity is not a JSON value"),
    ('{"size": 15, "theme": {"title": 1e400}}', "the number 1e400 is out of range"),
]
NOT_JSON_IDS = ["5000-digit-integer", "nested-100000-deep", "nan", "infinity", "minus-infinity", "float-overflow"]


@pytest.mark.parametrize("text,reason", NOT_JSON_TEXTS, ids=NOT_JSON_IDS)
def test_row_3_text_python_refuses_or_only_python_accepts_is_invalid_json(tmp_path, mode, text, reason):
    path = tmp_path / "odd.json"
    path.write_text(text, encoding="utf-8")
    payload = assert_same_as_import_grid(path, mode)
    assert payload == {"success": False, "error": f"Invalid JSON: {reason}"}


# --- Decision 13, row 4: it is not a JSON object ----------------------------


@pytest.mark.parametrize("value", [[], "x", 3, None], ids=["array", "string", "number", "null"])
def test_row_4_a_file_that_is_not_a_json_object_is_refused(tmp_path, mode, value):
    path = write_json(tmp_path, value)
    payload = assert_same_as_import_grid(path, mode)
    assert payload["error"].startswith("A grid file must hold a JSON object, got ")
    assert set(payload) == {"success", "error"}


# --- Decision 13, row 5: size is absent -------------------------------------


@pytest.mark.parametrize(
    "doc",
    [
        {"theme": {"entries": [{"text": "TINAFEY"}]}},
        {"grid": [], "theme": {"entries": [{"text": "TINAFEY"}]}},
        {},
    ],
    ids=["theme-only", "grid-without-size", "empty-object"],
)
def test_row_5_a_file_with_no_size_is_refused(tmp_path, mode, doc):
    assert_refused(tmp_path, doc, mode, refusal('Invalid grid data: missing "size"'))


# --- Decision 13, row 6: size is not a JSON integer from 3 to 25 ----------------


@pytest.mark.parametrize(
    "size",
    [2, 26, 15.0, "15", True, None],
    ids=["2", "26", "15.0", "string-15", "true", "null"],
)
def test_row_6_a_size_that_is_not_an_integer_from_3_to_25_is_refused(tmp_path, mode, size):
    # import-grid checks for "grid" before the size, so the file holds one.
    path = write_json(tmp_path, {"size": size, "grid": []})
    payload = assert_same_as_import_grid(path, mode)
    assert payload["error"].startswith("Invalid grid size: ")
    assert set(payload) == {"success", "error"}


def test_row_6_size_2_has_exactly_the_message_of_the_spec(tmp_path, mode):
    assert_refused(
        tmp_path,
        {"size": 2, "theme": {"entries": [{"text": "TINAFEY"}]}},
        mode,
        refusal("Invalid grid size: 2. Must be between 3 and 25."),
    )


@pytest.mark.parametrize("size", [3, 25], ids=["3", "25"])
def test_row_6_sizes_3_and_25_are_accepted(tmp_path, mode, size):
    assert_report(tmp_path, {"size": size}, mode, report(size=size))


# --- Decision 13, row 7: theme is present and is not an object ----------------


@pytest.mark.parametrize("theme", [[], "x", 3, None], ids=["array", "string", "number", "null"])
def test_row_7_a_theme_that_is_not_an_object_is_refused_with_decision_3s_message(tmp_path, mode, theme):
    assert_refused(tmp_path, {"size": 15, "theme": theme}, mode, theme_refusal(THEME_NOT_OBJECT))


# --- Decision 13, row 8: title is present and is not a string -----------------


@pytest.mark.parametrize("title", [3, None, []], ids=["number", "null", "array"])
def test_row_8_a_title_that_is_not_a_string_is_refused(tmp_path, mode, title):
    # `null` is a reading: row 8 says "present and is not a string"; it does not say "`null` is not" as rows 7, 9, 10 do.
    assert_refused(tmp_path, theme_doc([{"text": "TINAFEY"}], title=title), mode, theme_refusal(TITLE_NOT_STRING))


# --- Decision 13, row 9: entries is present and is not an array ---------------


@pytest.mark.parametrize("entries", ["x", {}, 3, None], ids=["string", "object", "number", "null"])
def test_row_9_entries_that_is_not_an_array_is_refused(tmp_path, mode, entries):
    assert_refused(tmp_path, {"size": 15, "theme": {"entries": entries}}, mode, theme_refusal(ENTRIES_BAD))


# --- Decision 13, row 10: an element of entries has a fault -------------------


@pytest.mark.parametrize("element", ["TINAFEY", None, 3], ids=["string", "null", "number"])
def test_row_10_an_element_that_is_not_an_object_is_refused(tmp_path, mode, element):
    assert_refused(tmp_path, theme_doc([element]), mode, theme_refusal(ENTRIES_BAD))


def test_row_10_an_object_with_no_text_is_refused(tmp_path, mode):
    assert_refused(tmp_path, theme_doc([{"centre": False}]), mode, theme_refusal(ENTRIES_BAD))


@pytest.mark.parametrize("text", [3, None, []], ids=["number", "null", "array"])
def test_row_10_an_object_whose_text_is_not_a_string_is_refused(tmp_path, mode, text):
    assert_refused(tmp_path, theme_doc([{"text": text}]), mode, theme_refusal(ENTRIES_BAD))


# `1` and `0` are the hazard: in Python `1 == True` and `0 == False`, so a membership test such as
# `in (True, False)` lets them through.
BAD_MARKS = [1, 0, None, "true", []]
BAD_MARK_IDS = ["one", "zero", "null", "string-true", "array"]


@pytest.mark.parametrize("value", BAD_MARKS, ids=BAD_MARK_IDS)
def test_row_10_a_centre_that_is_not_true_or_false_is_refused(tmp_path, mode, value):
    assert_refused(tmp_path, theme_doc([{"text": "TINAFEY", "centre": value}]), mode, theme_refusal(CENTRE_BAD))


@pytest.mark.parametrize("value", BAD_MARKS, ids=BAD_MARK_IDS)
def test_row_10_a_revealer_that_is_not_true_or_false_is_refused(tmp_path, mode, value):
    assert_refused(tmp_path, theme_doc([{"text": "TINAFEY", "revealer": value}]), mode, theme_refusal(REVEALER_BAD))


@pytest.mark.parametrize("value", BAD_MARKS, ids=BAD_MARK_IDS)
def test_row_10_an_aside_that_is_not_true_or_false_is_refused(tmp_path, mode, value):
    assert_refused(tmp_path, theme_doc([{"text": "TINAFEY", "aside": value}]), mode, theme_refusal(ASIDE_BAD))


def test_row_10_marks_that_are_true_or_false_are_accepted_and_false_marks_count_for_nothing(tmp_path, mode):
    expected = report(
        entries=[ent(0, "KENNETH", "centre", centre=True), ent(1, "TINAFEY", "orphan")],
        lengths=lengths_of((7, 1)),
        orphans=[1],
        centre={"index": 0, "fits": True},
    )
    doc = theme_doc(
        [
            {"text": "KENNETH", "centre": True, "revealer": False},
            {"text": "TINAFEY", "centre": False, "revealer": False},
        ]
    )
    assert_report(tmp_path, doc, mode, expected)


def test_row_10_a_clean_first_element_and_a_faulty_second_still_refuses(tmp_path, mode):
    assert_refused(tmp_path, theme_doc([{"text": "TINAFEY"}, 3]), mode, theme_refusal(ENTRIES_BAD))


def test_row_10_a_faulty_first_element_decides_over_a_faulty_second(tmp_path, mode):
    doc = theme_doc([{"centre": False}, {"text": "TINAFEY", "centre": 1}])
    assert_refused(tmp_path, doc, mode, theme_refusal(ENTRIES_BAD))


def test_row_10_a_faulty_first_centre_decides_over_a_faulty_second_text(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "centre": 1}, {"centre": False}])
    assert_refused(tmp_path, doc, mode, theme_refusal(CENTRE_BAD))


def test_row_10_within_an_element_a_missing_text_decides_over_a_bad_centre(tmp_path, mode):
    assert_refused(tmp_path, theme_doc([{"centre": 1}]), mode, theme_refusal(ENTRIES_BAD))


def test_row_10_within_an_element_a_bad_centre_decides_over_a_bad_revealer(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "centre": 1, "revealer": 1}])
    assert_refused(tmp_path, doc, mode, theme_refusal(CENTRE_BAD))


def test_row_10_within_an_element_a_bad_revealer_decides_over_a_bad_aside(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "revealer": 1, "aside": 1}])
    assert_refused(tmp_path, doc, mode, theme_refusal(REVEALER_BAD))


def test_row_10_within_an_element_a_bad_centre_decides_over_a_bad_aside(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "centre": 1, "aside": 1}])
    assert_refused(tmp_path, doc, mode, theme_refusal(CENTRE_BAD))


def test_row_10_within_an_element_a_missing_text_decides_over_a_bad_aside(tmp_path, mode):
    assert_refused(tmp_path, theme_doc([{"aside": 1}]), mode, theme_refusal(ENTRIES_BAD))


def test_row_10_a_faulty_first_aside_decides_over_a_second_element_with_no_text(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "aside": "true"}, {"centre": False}])
    assert_refused(tmp_path, doc, mode, theme_refusal(ASIDE_BAD))


# --- Decision 13, row 11: more than one entry holds "centre": true ------------


def test_row_11_a_set_aside_entry_and_another_both_marked_centre_are_refused(tmp_path, mode):
    # The set-aside one is second: a count that skipped set-aside entries would return a report.
    doc = theme_doc([{"text": "KENNETH", "centre": True}, {"text": "JORDAN", "centre": True, "aside": True}])
    assert_refused(tmp_path, doc, mode, theme_refusal(TWO_CENTRES))


def test_row_11_two_marked_entries_one_of_which_would_be_a_duplicate_are_refused(tmp_path, mode):
    doc = theme_doc([{"text": "KENNETH", "centre": True}, {"text": "kenneth", "centre": True}])
    assert_refused(tmp_path, doc, mode, theme_refusal(TWO_CENTRES))


def test_row_11_two_marked_entries_one_of_which_would_be_too_short_are_refused(tmp_path, mode):
    doc = theme_doc([{"text": "KENNETH", "centre": True}, {"text": "Hi", "centre": True}])
    assert_refused(tmp_path, doc, mode, theme_refusal(TWO_CENTRES))


# --- two faults in one file ---------------------------------------------------


def test_two_faults_no_size_with_a_null_theme_row_5_decides(tmp_path, mode):
    assert_refused(tmp_path, {"theme": None}, mode, refusal('Invalid grid data: missing "size"'))


def test_two_faults_a_faulty_centre_on_the_first_element_and_a_second_element_with_no_text(tmp_path, mode):
    doc = theme_doc([{"text": "TINAFEY", "centre": "true"}, {"centre": True}])
    assert_refused(tmp_path, doc, mode, theme_refusal(CENTRE_BAD))


def test_two_faults_a_size_of_2_with_a_null_theme_row_6_decides_over_row_7(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 6 before row 7.
    assert_refused(
        tmp_path,
        {"size": 2, "theme": None},
        mode,
        refusal("Invalid grid size: 2. Must be between 3 and 25."),
    )


def test_two_faults_a_third_element_with_no_text_after_two_marked_entries_row_10_decides_over_row_11(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 10 before row 11.
    doc = theme_doc([{"text": "KENNETH", "centre": True}, {"text": "TINAFEY", "centre": True}, {"centre": False}])
    assert_refused(tmp_path, doc, mode, theme_refusal(ENTRIES_BAD))


def test_two_faults_a_title_that_is_not_a_string_with_entries_that_is_not_an_array_row_8_decides_over_row_9(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 8 before row 9.
    assert_refused(
        tmp_path,
        {"size": 15, "theme": {"title": 3, "entries": "x"}},
        mode,
        theme_refusal(TITLE_NOT_STRING),
    )


def test_two_faults_two_marked_entries_with_a_title_that_is_not_a_string_row_8_decides(tmp_path, mode):
    doc = theme_doc([{"text": "KENNETH", "centre": True}, {"text": "TINAFEY", "centre": True}], title=3)
    assert_refused(tmp_path, doc, mode, theme_refusal(TITLE_NOT_STRING))


def test_two_faults_a_size_of_2_with_a_title_that_is_not_a_string_row_6_decides_over_row_8(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 6 before row 8.
    assert_refused(
        tmp_path,
        {"size": 2, "theme": {"title": 3}},
        mode,
        refusal("Invalid grid size: 2. Must be between 3 and 25."),
    )


def test_two_faults_no_size_with_an_element_that_has_a_bad_text_row_5_decides_over_row_10(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 5 before row 10.
    assert_refused(
        tmp_path,
        {"theme": {"entries": [{"text": 1}]}},
        mode,
        refusal('Invalid grid data: missing "size"'),
    )


def test_two_faults_a_title_that_is_not_a_string_with_an_element_with_no_text_row_8_decides_over_row_10(tmp_path, mode):
    # Decision 13: "The rows are tried from the top and the first that applies decides." Row 8 before row 10.
    assert_refused(
        tmp_path,
        {"size": 15, "theme": {"title": 3, "entries": [{"centre": True}]}},
        mode,
        theme_refusal(TITLE_NOT_STRING),
    )


# --- keys the report ignores, and empty sets ----------------------------------


def test_keys_not_named_are_ignored_in_the_file_in_theme_and_in_an_entry(tmp_path, mode):
    doc = {
        "size": 15,
        "grid": 3,  # would break a grid loader
        "clues": "junk",
        "symmetry": "none",
        "something-new": {"a": [1, 2]},
        "theme": {
            "title": "Thirty Rock",
            "colour": "red",
            "entries": [
                {"text": "Tina Fey", "note": "ignored", "weight": 3, "extra": None},
                {"text": "Kenneth", "centre": True, "mood": ["a"]},
            ],
        },
    }
    expected = report(
        title="Thirty Rock",
        entries=[ent(0, "Tina Fey", "orphan"), ent(1, "Kenneth", "centre", centre=True)],
        lengths=lengths_of((7, 0)),
        orphans=[0],
        centre={"index": 1, "fits": True},
    )
    assert_report(tmp_path, doc, mode, expected)


@pytest.mark.parametrize(
    "doc",
    [{"size": 15}, {"size": 15, "theme": {}}, {"size": 15, "theme": {"entries": []}}],
    ids=["no-theme", "empty-theme", "empty-entries"],
)
def test_an_empty_set_has_empty_lists_a_null_centre_and_a_null_title(tmp_path, mode, doc):
    assert_report(tmp_path, doc, mode, report(size=15))


def test_an_empty_set_echoes_the_size(tmp_path, mode):
    assert_report(tmp_path, {"size": 21}, mode, report(size=21))


# --- Decision 34: the theme's size beside the guides' figures -----------------


def theme_size(tmp_path, mode, entries, size=15):
    result = run_report(write_json(tmp_path, theme_doc(entries, size=size)), mode)
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)["theme_size"]


def test_theme_size_counts_the_entries_that_can_go_on_the_grid_and_their_letters(tmp_path, mode):
    entries = [
        {"text": "Tina Fey"},  # 7, no partner
        {"text": "Amy Poehler"},  # 10, paired
        {"text": "Seth Meyers", "revealer": True},  # 10, paired: a revealer counts as any other
        {"text": "Conan OBrien", "centre": True},  # 11, the centre
        {"text": "Jon Stewart", "aside": True},
        {"text": "tina fey"},  # a duplicate
        {"text": "Al"},  # too short
        {"text": "Supercalifragilistic"},  # too long at 15
    ]
    size = theme_size(tmp_path, mode, entries)
    assert (size["entries"], size["letters"]) == (4, 38)


def test_theme_size_of_a_centre_entry_that_does_not_fit_still_counts(tmp_path, mode):
    size = theme_size(tmp_path, mode, [{"text": "Amy Poehler", "centre": True}])
    assert (size["entries"], size["letters"]) == (1, 10)


def test_theme_size_of_an_empty_set_is_zero_and_still_has_the_guides(tmp_path, mode):
    size = theme_size(tmp_path, mode, [])
    assert (size["entries"], size["letters"]) == (0, 0)
    assert len(size["guides"]) == 5


def test_the_guides_for_15_wide(tmp_path, mode):
    assert theme_size(tmp_path, mode, [])["guides"] == [
        {"source": "Berry", "says": "at least 3 entries, at least 39 to 40 letters"},
        {"source": "Salomon", "says": "3 or 4 entries, 40 to 45 squares, sometimes 39"},
        {"source": "Kurzban and Rosen", "says": "at least 3 entries, 34 squares (15% of the grid)"},
        {"source": "Universal", "says": "mostly 4 or 5 entries"},
        {
            "source": "LA Times",
            "says": "4 or more entries is ideal, three 15s may do; at least 40 squares (names no grid size)",
        },
    ]


def test_the_guides_for_21_wide(tmp_path, mode):
    assert theme_size(tmp_path, mode, [], size=21)["guides"] == [
        {
            "source": "Salomon",
            "says": "at least 80 squares, nearer 90 preferred, over 100 not uncommon with very long entries; "
            "at least 8 entries if most run 9 to 12 letters, 6 or 7 with several pairs of 15 or more, "
            "5 may do if all run 16 to 21",
        },
        {"source": "Kurzban and Rosen", "says": "at least 6 entries, 66 squares (15% of the grid)"},
        {"source": "Universal", "says": "mostly 6 to 9 entries"},
    ]


@pytest.mark.parametrize("size, entries, squares", [(17, 4, 43), (19, 5, 54), (23, 6, 79)])
def test_the_guides_for_a_width_only_the_books_table_has(tmp_path, mode, size, entries, squares):
    says = f"at least {entries} entries, {squares} squares (15% of the grid)"
    assert theme_size(tmp_path, mode, [], size=size)["guides"] == [{"source": "Kurzban and Rosen", "says": says}]


@pytest.mark.parametrize("size", [3, 11, 14, 16, 25])
def test_a_width_no_guide_names_has_no_guides_and_nothing_is_scaled(tmp_path, mode, size):
    assert theme_size(tmp_path, mode, [], size=size)["guides"] == []
