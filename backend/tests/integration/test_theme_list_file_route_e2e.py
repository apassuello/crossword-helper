"""
PUT /api/theme/list over the real ``crossword theme list-file``, run as a subprocess, and the file it writes
read back by the list manager and by ``Verify words``.

The theme list file design and plan of 2026-12-26. Every file is in the test's own folder.
"""

import functools
import os
from pathlib import Path

import pytest

import backend.api.routes as routes
import backend.api.theme_routes as theme_routes
import backend.api.wordlist_routes as wordlist_routes
from backend.core.cli_adapter import CLIAdapter
from backend.core.wordlist_resolver import resolve_wordlist_paths_strict
from backend.data.wordlist_manager import WordListManager

THEME = {
    "title": "Thirty Rock",
    "entries": [
        {"text": "Tina Fey"},
        {"text": "Kenneth", "centre": True},
        {"text": "Amy Poehler", "aside": True},
        {"text": "TV"},
        {"text": "kenneth"},
    ],
}
FIRST_LINE = (
    '# Theme list of "Thirty Rock". Written by the app from the theme set: '
    "change it in the Theme tool, a change made here is lost.\n"
)
UNTITLED_FIRST_LINE = (
    "# Theme list. Written by the app from the theme set: change it in the Theme tool, a change made here is lost.\n"
)
FILE = (FIRST_LINE + "TINAFEY;100\nKENNETH;100\n").encode()
FOREIGN = b"# my own words\nMIRK;40\n"
METADATA = b'{"wordlists": {}, "categories": {}, "tags": {}}\n'


@pytest.fixture(autouse=True)
def fence(tmp_path, monkeypatch):
    """A command told to write outside the test's folder is not run: no test can reach data/wordlists/."""
    run = CLIAdapter._run_command

    def fenced(self, args, *rest, **options):
        if "--out" in args:
            # The command runs in the CLI's folder, so that is where a relative path leads.
            out = os.path.realpath(self.cli_path.parent / args[args.index("--out") + 1])
            assert out.startswith(os.path.realpath(tmp_path) + os.sep), f"--out leaves the test folder: {out}"
        return run(self, args, *rest, **options)

    monkeypatch.setattr(CLIAdapter, "_run_command", fenced)


def _use(monkeypatch, manager):
    monkeypatch.setattr(theme_routes, "wordlist_manager", manager, raising=False)
    monkeypatch.setattr(wordlist_routes, "wordlist_manager", manager)
    return manager


@pytest.fixture
def root(tmp_path):
    folder = tmp_path / "wordlists"
    (folder / "custom").mkdir(parents=True)
    (folder / "core").mkdir()
    (folder / "metadata.json").write_bytes(METADATA)
    return folder


@pytest.fixture
def manager(root, monkeypatch):
    return _use(monkeypatch, WordListManager(wordlist_dir=str(root)))


@pytest.fixture
def client(manager):
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


def _put(client, theme=THEME, size=15, **extra):
    response = client.put("/api/theme/list", json={"size": size, "theme": theme, **extra})
    assert response.status_code == 200, response.get_data(as_text=True)
    return response.get_json()


def _custom(root):
    return sorted(path.name for path in (root / "custom").iterdir())


def _set(*words, **keys):
    return {"title": "Thirty Rock", "entries": [{"text": word} for word in words], **keys}


# --- the file ------------------------------------------------------------------


def test_the_set_is_written_to_the_file_byte_for_byte(client, root):
    answer = _put(client)
    assert answer == {"list": "custom/theme_thirty_rock"}
    assert (root / "custom" / "theme_thirty_rock.txt").read_bytes() == FILE
    assert _custom(root) == ["theme_thirty_rock.txt"]


def test_the_returned_name_sent_back_rewrites_the_same_file(client, root):
    name = _put(client)["list"]
    path = root / "custom" / "theme_thirty_rock.txt"
    path.write_bytes(path.read_bytes() + b"BYHAND;100\n")

    answer = _put(client, _set("Liz Lemon", list=name))

    assert answer["list"] == name
    assert path.read_bytes() == (FIRST_LINE + "LIZLEMON;100\n").encode()
    assert _custom(root) == ["theme_thirty_rock.txt"]


def test_a_second_set_of_the_same_title_uses_the_same_file(client, root):
    _put(client)
    answer = _put(client, _set("Liz Lemon"))
    assert answer["list"] == "custom/theme_thirty_rock"
    assert _custom(root) == ["theme_thirty_rock.txt"]


def test_a_set_with_no_word_left_to_write_leaves_the_first_line_alone(client, root):
    name = _put(client)["list"]
    entries = [{"text": "Tina Fey", "aside": True}, {"text": "TV"}]
    _put(client, {"title": "Thirty Rock", "entries": entries, "list": name})
    assert (root / "custom" / "theme_thirty_rock.txt").read_bytes() == FIRST_LINE.encode()


def test_a_set_with_no_title_is_named_from_the_save(client, root):
    answer = _put(client, {"entries": [{"text": "Tina Fey"}]}, save_name="Thirty Rock v2")
    assert answer["list"] == "custom/theme_thirty_rock_v2"
    written = (root / "custom" / "theme_thirty_rock_v2.txt").read_bytes()
    assert written == (UNTITLED_FIRST_LINE + "TINAFEY;100\n").encode()


@pytest.mark.parametrize("theme", [THEME, {**THEME, "list": "custom/theme_thirty_rock"}], ids=["made", "given"])
def test_a_file_the_app_did_not_write_is_left_and_the_next_name_is_written(client, root, theme):
    foreign = root / "custom" / "theme_thirty_rock.txt"
    foreign.write_bytes(FOREIGN)

    answer = _put(client, theme)

    assert answer["list"] == "custom/theme_thirty_rock_2"
    assert (root / "custom" / "theme_thirty_rock_2.txt").read_bytes() == FILE
    assert foreign.read_bytes() == FOREIGN
    assert _custom(root) == ["theme_thirty_rock.txt", "theme_thirty_rock_2.txt"]


def test_a_list_folder_given_as_a_relative_path_gets_the_file(tmp_path, root, monkeypatch):
    # The app's own manager holds "data/wordlists", and the command runs in another folder.
    from backend.app import create_app

    monkeypatch.chdir(tmp_path)
    _use(monkeypatch, WordListManager(wordlist_dir="wordlists"))
    with create_app(testing=True).test_client() as client:
        _put(client)
    assert (root / "custom" / "theme_thirty_rock.txt").read_bytes() == FILE


@pytest.mark.parametrize(
    "theme, message",
    [
        ({"title": 5, "entries": [{"text": "Tina Fey"}]}, 'Invalid theme: "title" must be a string'),
        (
            {"title": "Thirty Rock", "entries": "Tina Fey"},
            'Invalid theme: "entries" must be a list of objects that each hold a string "text"',
        ),
    ],
)
def test_a_set_the_command_refuses_is_a_400_and_writes_nothing(client, root, theme, message):
    response = client.put("/api/theme/list", json={"size": 15, "theme": theme})
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"] == {"code": "INVALID_THEME", "message": message}
    assert _custom(root) == []


# --- the list manager and its register -----------------------------------------


@pytest.mark.parametrize("spelling", ["custom/theme_thirty_rock", "custom/theme_thirty_rock.txt"])
def test_the_list_loaded_again_after_a_change_has_the_new_words(client, manager, spelling):
    _put(client)
    assert manager.load(spelling) == ["TINAFEY", "KENNETH"]

    _put(client, _set("Liz Lemon", list="custom/theme_thirty_rock"))

    assert manager.load(spelling) == ["LIZLEMON"]


def test_the_register_of_lists_is_not_changed_or_saved(client, root, monkeypatch):
    saved = []
    monkeypatch.setattr(WordListManager, "save_metadata", lambda self: saved.append(self))
    metadata = root / "metadata.json"
    before = metadata.stat().st_mtime_ns

    _put(client)

    assert (root / "custom" / "theme_thirty_rock.txt").is_file()
    assert saved == []
    assert metadata.read_bytes() == METADATA
    assert metadata.stat().st_mtime_ns == before


def test_no_register_of_lists_is_created(root, monkeypatch):
    from backend.app import create_app

    (root / "metadata.json").unlink()
    _use(monkeypatch, WordListManager(wordlist_dir=str(root)))
    with create_app(testing=True).test_client() as client:
        _put(client)
    assert (root / "custom" / "theme_thirty_rock.txt").is_file()
    assert not (root / "metadata.json").exists()


# --- Verify words --------------------------------------------------------------


@pytest.fixture
def verify(client, root, monkeypatch):
    """``Verify words`` over the test's list folder.

    The route resolves names against the repository's data/wordlists/, with no setting for another folder,
    so the resolver it calls is given ``data_dir``.
    """
    (root / "core" / "other.txt").write_text("MIRK\nZAF\n", encoding="utf-8")
    resolve = functools.partial(resolve_wordlist_paths_strict, data_dir=Path(root))
    monkeypatch.setattr(routes, "resolve_wordlist_paths_strict", resolve)

    def ask(rows, lists):
        grid = [list(row.ljust(15, "#")) for row in rows]
        grid += [["#"] * 15] if len(grid) % 2 else []
        grid += [["."] * 15 for _ in range(15 - len(grid))]
        response = client.post("/api/grid/verify-words", json={"grid": grid, "size": 15, "wordlists": lists})
        assert response.status_code == 200, response.get_data(as_text=True)
        return [(entry["word"], entry["status"]) for entry in response.get_json()["invalid_words"]]

    return ask


def test_verify_words_accepts_a_theme_word_from_the_written_list(client, verify):
    rows = ["TINAFEY", "#", "AMYPOEHLER"]
    name = _put(client)["list"]

    assert verify(rows, ["core/other"]) == [("TINAFEY", "invalid"), ("AMYPOEHLER", "invalid")]
    assert verify(rows, ["core/other", name]) == [("AMYPOEHLER", "invalid")]


def test_an_entry_only_a_theme_word_can_complete_is_not_unfillable(client, verify):
    rows = ["TINA..."]
    name = _put(client)["list"]

    assert verify(rows, ["core/other"]) == [("TINA???", "unfillable")]
    assert verify(rows, ["core/other", name]) == []
