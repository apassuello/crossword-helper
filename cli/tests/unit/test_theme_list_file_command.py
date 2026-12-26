"""
``theme list-file``: the file ``--out`` writes, the object it prints, and what it refuses.

The requirement page is docs/superpowers/plans/2026-12-26-theme-list-file.md; the rulings it cites are
Decisions 1 to 9 of docs/superpowers/specs/2026-12-26-theme-list-file-design.md.
"""

import json
import os
import pathlib

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.fill.word_list import WordList

MARK = "Written by the app from the theme set"
TAIL = f" {MARK}: change it in the Theme tool, a change made here is lost."
UNTITLED = "# Theme list." + TAIL
TITLED = '# Theme list of "Thirty Rock".' + TAIL

ENTRIES = [
    {"text": "Tina Fey"},
    {"text": "Kenneth", "centre": True},
    {"text": "Amy Poehler", "aside": True},
    {"text": "TV"},
    {"text": "kenneth"},
]
WORDS = ["TINAFEY", "KENNETH"]
FILE = (TITLED + "\nTINAFEY;100\nKENNETH;100\n").encode("utf-8")
OLD_FILE = (UNTITLED + "\nBLORP;100\nZAF;100\nMIRK;100\nDRONK;100\n").encode("utf-8")


def document_of(entries=ENTRIES, title="Thirty Rock", size=15):
    theme = {"entries": entries}
    if title is not None:
        theme["title"] = title
    return {"size": size, "grid": [["."] * size for _ in range(size)], "theme": theme}


def answer_of(words=WORDS):
    return {"success": True, "words": words}


@pytest.fixture
def grid_file(tmp_path):
    def write(document):
        path = tmp_path / "puzzle.json"
        path.write_text(document if isinstance(document, str) else json.dumps(document), encoding="utf-8")
        return str(path)

    return write


@pytest.fixture
def lists(tmp_path):
    """An empty folder of its own for ``--out``, so that any file left behind shows."""
    folder = tmp_path / "lists"
    folder.mkdir()
    return folder


@pytest.fixture
def out(lists):
    return lists / "theme_thirty_rock.txt"


def run(*args):
    result = CliRunner().invoke(cli, ["theme", *args])
    assert result.exit_code in (0, 1), result.output
    return result.exit_code, json.loads(result.stdout)


def list_file(path, out, *more):
    return run("list-file", path, "--out", str(out), *more)


def assert_refused(result, code):
    exit_code, answer = result
    assert (exit_code, answer["success"], answer["code"]) == (1, False, code)
    assert set(answer) == {"success", "code", "error"}
    assert isinstance(answer["error"], str) and answer["error"]


# The printed object


@pytest.mark.parametrize("flag", [["--json-output"], []], ids=["json-output", "no flag"])
def test_the_plans_example_prints_the_two_words(grid_file, out, flag):
    assert list_file(grid_file(document_of()), out, *flag) == (0, answer_of())


def test_an_entry_over_21_letters_on_a_25_grid_is_not_in_the_words_or_the_file(grid_file, out):
    over = "ABCDEFGHIJKLMNOPQRSTUV"
    path = grid_file(document_of([{"text": over}, {"text": "ZAF"}], size=25))
    assert list_file(path, out) == (0, answer_of(["ZAF"]))
    assert out.read_bytes() == (TITLED + "\nZAF;100\n").encode("utf-8")


def test_an_entry_with_a_letter_outside_a_to_z_is_not_in_the_words_or_the_file(grid_file, out):
    path = grid_file(document_of([{"text": "Smørrebrød"}, {"text": "ZAF"}]))
    assert list_file(path, out) == (0, answer_of(["ZAF"]))
    assert out.read_bytes() == (TITLED + "\nZAF;100\n").encode("utf-8")


# Without --out there is no file to write: a usage error, which names the option.
def test_out_is_required(grid_file, tmp_path, monkeypatch):
    path = grid_file(document_of())
    monkeypatch.chdir(tmp_path)
    result = CliRunner().invoke(cli, ["theme", "list-file", path])
    assert result.exit_code == 2, result.output
    assert "--out" in result.output
    assert os.listdir(tmp_path) == ["puzzle.json"]


@pytest.mark.parametrize(
    "grid",
    [None, [], "no grid", [["."] * 4] * 15],
    ids=["no grid", "empty grid", "grid not a list", "rows of the wrong length"],
)
def test_only_size_and_theme_are_read_so_a_grid_that_cannot_be_used_does_not_matter(grid_file, out, grid):
    document = document_of()
    del document["grid"]
    if grid is not None:
        document["grid"] = grid
    assert list_file(grid_file(document), out) == (0, answer_of())
    assert out.read_bytes() == FILE


# The file


def test_the_file_of_the_plans_example_byte_for_byte(grid_file, out, lists):
    list_file(grid_file(document_of()), out)
    assert out.read_bytes() == FILE
    assert os.listdir(lists) == [out.name]


@pytest.mark.parametrize(
    "title, first",
    [
        ("  Thirty \t  Rock \n", TITLED),
        (None, UNTITLED),
        ("", UNTITLED),
        ("   ", UNTITLED),
        ("Crème brûlée Ω", '# Theme list of "Crème brûlée Ω".' + TAIL),
    ],
    ids=["runs of blanks", "no title", "empty title", "blank title", "non-ASCII title"],
)
def test_the_first_line_of_the_file_follows_the_title(grid_file, out, title, first):
    list_file(grid_file(document_of([{"text": "ZAF"}], title=title)), out)
    assert out.read_bytes() == (first + "\nZAF;100\n").encode("utf-8")


def test_a_set_with_no_word_for_the_grid_writes_the_first_line_alone(grid_file, out):
    path = grid_file(document_of([{"text": "TV"}, {"text": "ZAF", "aside": True}]))
    assert list_file(path, out) == (0, answer_of([]))
    assert out.read_bytes() == (TITLED + "\n").encode("utf-8")


def test_a_document_without_a_theme_writes_the_first_line_alone(grid_file, out):
    document = document_of()
    del document["theme"]
    assert list_file(grid_file(document), out) == (0, answer_of([]))
    assert out.read_bytes() == (UNTITLED + "\n").encode("utf-8")


# A title of the kind a list line could be, which the "#" of the first line has to hide from the reader.
@pytest.mark.parametrize("title", ["Thirty Rock", "Blorp;50, or\nMIRK"], ids=["plain", "like a list line"])
def test_the_list_reader_reads_back_the_same_words_with_the_score_100(grid_file, out, title):
    entries = [*ENTRIES, {"text": "Smørrebrød"}, {"text": "30 Rock"}, {"text": "Straße"}]
    _, answer = list_file(grid_file(document_of(entries, title=title)), out)
    assert answer["words"] == ["TINAFEY", "KENNETH", "ROCK", "STRASSE"]
    assert list(WordList.read_file(str(out)).items()) == [(word, 100) for word in answer["words"]]


def test_parse_wordlist_skips_no_line_of_the_file(grid_file, out):
    list_file(grid_file(document_of([*ENTRIES, {"text": "Smørrebrød"}])), out)
    result = CliRunner().invoke(cli, ["parse-wordlist", str(out), "--json-output"])
    assert result.exit_code == 0, result.output
    assert json.loads(result.stdout) == {"words": [{"word": word, "score": 100} for word in WORDS], "skipped": []}


def test_the_grid_file_is_not_changed(grid_file, out):
    path = grid_file(document_of())
    before = pathlib.Path(path).read_bytes()
    assert list_file(path, out)[0] == 0
    assert pathlib.Path(path).read_bytes() == before


# Writing over a file


@pytest.mark.parametrize(
    "old",
    [
        OLD_FILE,
        (TITLED + "\nBLORP;100\n").encode("utf-8"),
        (UNTITLED + "\n").encode("utf-8"),
        FILE + b"HANDADDED;5\n# a note of my own\n",
        ('# Theme list of "Another name". ' + MARK + ": and then other words.\nBLORP;100\n").encode("utf-8"),
    ],
    ids=["with more words", "with a title", "first line alone", "changed by hand", "another first line with the words"],
)
def test_a_file_the_app_wrote_is_written_over_whole(grid_file, out, lists, old):
    out.write_bytes(old)
    assert list_file(grid_file(document_of()), out) == (0, answer_of())
    assert out.read_bytes() == FILE
    assert os.listdir(lists) == [out.name]


def test_a_set_with_no_entry_leaves_the_apps_file_with_its_first_line_alone(grid_file, out):
    out.write_bytes(OLD_FILE)
    assert list_file(grid_file(document_of([])), out) == (0, answer_of([]))
    assert out.read_bytes() == (TITLED + "\n").encode("utf-8")


def test_the_new_file_is_moved_over_the_old_one_not_written_into_it(grid_file, out, tmp_path):
    out.write_bytes(OLD_FILE)
    other_name = tmp_path / "the_old_file.txt"
    os.link(out, other_name)
    assert list_file(grid_file(document_of()), out)[0] == 0
    assert out.read_bytes() == FILE
    assert other_name.read_bytes() == OLD_FILE


FOREIGN = {
    "a list of his own": b"BLORP;100\nZAF;100\n",
    "another comment first": b"# my theme words\nBLORP\n",
    "the words only on the second line": ("# mine\n# " + MARK + "\nBLORP\n").encode("utf-8"),
    "a blank first line": ("\n" + UNTITLED + "\nBLORP;100\n").encode("utf-8"),
    "empty": b"",
    "not UTF-8": b"\xff\xfe\x00B\x00L\n",
}


@pytest.mark.parametrize("old", FOREIGN.values(), ids=FOREIGN.keys())
def test_a_file_the_app_did_not_write_is_refused_and_left_as_it_is(grid_file, out, lists, old):
    out.write_bytes(old)
    assert_refused(list_file(grid_file(document_of()), out), "NOT_A_THEME_LIST")
    assert out.read_bytes() == old
    assert os.listdir(lists) == [out.name]


def test_a_document_without_a_theme_does_not_write_over_a_foreign_file(grid_file, out):
    out.write_bytes(b"BLORP;100\n")
    document = document_of()
    del document["theme"]
    assert_refused(list_file(grid_file(document), out), "NOT_A_THEME_LIST")
    assert out.read_bytes() == b"BLORP;100\n"


# A write that fails


def test_a_path_under_a_file_cannot_be_written(grid_file, lists):
    in_the_way = lists / "in_the_way"
    in_the_way.write_bytes(b"kept")
    result = list_file(grid_file(document_of()), in_the_way / "theme_thirty_rock.txt")
    assert_refused(result, "CANNOT_WRITE")
    assert in_the_way.read_bytes() == b"kept"
    assert os.listdir(lists) == ["in_the_way"]


def test_a_title_that_utf8_cannot_hold_cannot_be_written(grid_file, out, lists):
    out.write_bytes(OLD_FILE)
    # Half of a surrogate pair: the grid file holds it as the escape "\ud800", which is valid JSON.
    path = grid_file(document_of([{"text": "ZAF"}], title="Thirty \ud800 Rock"))
    assert_refused(list_file(path, out), "CANNOT_WRITE")
    assert out.read_bytes() == OLD_FILE
    assert os.listdir(lists) == [out.name]


@pytest.mark.skipif(not hasattr(os, "geteuid") or os.geteuid() == 0, reason="needs a folder that refuses writes")
@pytest.mark.parametrize("old", [None, OLD_FILE], ids=["no file yet", "a file of the apps"])
def test_a_folder_that_takes_no_new_file_cannot_be_written(grid_file, out, lists, old):
    path = grid_file(document_of())
    if old is not None:
        out.write_bytes(old)
    before = os.listdir(lists)
    lists.chmod(0o500)
    try:
        result = list_file(path, out)
    finally:
        lists.chmod(0o700)
    assert_refused(result, "CANNOT_WRITE")
    assert os.listdir(lists) == before
    if old is not None:
        assert out.read_bytes() == old


@pytest.mark.parametrize("old", [None, OLD_FILE], ids=["no file yet", "a file of the apps"])
def test_a_move_that_fails_leaves_no_temporary_file_and_the_old_file_whole(grid_file, out, lists, monkeypatch, old):
    path = grid_file(document_of())
    if old is not None:
        out.write_bytes(old)
    before = os.listdir(lists)

    def failing(*args, **kwargs):
        raise OSError(28, "No space left on device")

    with monkeypatch.context() as patched:
        for owner in (os, pathlib.Path):
            patched.setattr(owner, "replace", failing)
            patched.setattr(owner, "rename", failing)
        result = list_file(path, out)

    assert_refused(result, "CANNOT_WRITE")
    assert os.listdir(lists) == before
    if old is not None:
        assert out.read_bytes() == old


# A document that is refused


def assert_refused_as_placed_refuses(path, out, code):
    """The refusal is ``theme placed``'s, whole, and the app's file that stands at ``out`` is not touched."""
    out.write_bytes(OLD_FILE)
    result = list_file(path, out)
    assert_refused(result, code)
    assert result == run("placed", path)
    assert out.read_bytes() == OLD_FILE
    assert os.listdir(out.parent) == [out.name]


@pytest.mark.parametrize("text", ["not json", "[]", ""], ids=["not json", "not an object", "empty file"])
def test_a_grid_file_that_cannot_be_read_is_refused_as_theme_placed_refuses_it(grid_file, out, text):
    assert_refused_as_placed_refuses(grid_file(text), out, "INVALID_GRID")


def test_a_grid_file_that_does_not_exist_is_refused_as_theme_placed_refuses_it(tmp_path, out):
    assert_refused_as_placed_refuses(str(tmp_path / "missing.json"), out, "INVALID_GRID")


@pytest.mark.parametrize(
    "theme",
    [
        3,
        None,
        {"entries": "BLORP"},
        {"entries": [{"text": 5}]},
        {"title": 5, "entries": []},
        {"entries": [{"text": "BLORP", "centre": "yes"}]},
        {"entries": [{"text": "BLORP", "aside": 1}]},
        {"entries": [{"text": "BLORP", "centre": True}, {"text": "ZAF", "centre": True}]},
    ],
    ids=[
        "theme not an object",
        "theme null",
        "entries not a list",
        "text not a string",
        "title not a string",
        "centre not a boolean",
        "aside not a boolean",
        "two centres",
    ],
)
def test_a_set_theme_report_refuses_is_refused_as_theme_placed_refuses_it(grid_file, out, theme):
    path = grid_file({**document_of(), "theme": theme})
    assert_refused_as_placed_refuses(path, out, "INVALID_THEME")


@pytest.mark.parametrize("size", ["15", 15.0, True, None], ids=["text", "a float", "a boolean", "null"])
def test_a_size_that_is_no_integer_is_an_invalid_grid(grid_file, out, size):
    assert_refused(list_file(grid_file({**document_of(), "size": size}), out), "INVALID_GRID")
    assert not out.exists()


# ``theme placed`` gives a missing size INVALID_THEME with a grid and INVALID_GRID without one, and a size out of
# range INVALID_THEME. A command that reads no grid cannot tell the first two apart, so the code is not pinned.
def assert_refused_with_either_code(result, out):
    exit_code, answer = result
    assert (exit_code, answer["success"]) == (1, False)
    assert set(answer) == {"success", "code", "error"}
    assert answer["code"] in ("INVALID_GRID", "INVALID_THEME")
    assert not out.exists()


@pytest.mark.parametrize("keep_grid", [True, False], ids=["with a grid", "without a grid"])
def test_a_document_without_a_size_is_refused(grid_file, out, keep_grid):
    document = document_of()
    del document["size"]
    if not keep_grid:
        del document["grid"]
    assert_refused_with_either_code(list_file(grid_file(document), out), out)


def test_a_size_no_grid_file_can_have_is_refused(grid_file, out):
    assert_refused_with_either_code(list_file(grid_file({**document_of(), "size": 30}), out), out)
