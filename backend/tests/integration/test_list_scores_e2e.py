"""
The seam of plan 1 of milestone 3: ``GET /api/wordlists`` says of each list how many of its words have a score
of their own, and asks ``crossword list-scores`` for it through ``CLIAdapter.list_scores``.

The route runs on a word-list folder of the test's own. The real command runs in a subprocess, except in the
argv contract test, which feeds the adapter's argv to the real click parser in-process.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import os
import subprocess
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.wordlist_routes as wordlist_routes
from backend.core.cli_adapter import CLIAdapter
from backend.data.wordlist_manager import WordListManager

# Two words with a score of their own of three; none of two.
SCORED = "CAT;80\ndog,35\nEEL\n"
PLAIN = "CAT\nDOG\n"


@pytest.fixture(autouse=True)
def own_index_dir(tmp_path, monkeypatch):
    """No test reads or writes the shared index folder; the command's subprocess inherits this."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))


@pytest.fixture
def lists(tmp_path, monkeypatch):
    """A word-list folder of the test's own, which the route is pointed at."""
    (tmp_path / "custom").mkdir()
    (tmp_path / "custom" / "scored.txt").write_text(SCORED)
    (tmp_path / "custom" / "plain.txt").write_text(PLAIN)
    monkeypatch.setattr(wordlist_routes, "wordlist_manager", WordListManager(wordlist_dir=str(tmp_path)))
    return tmp_path


@pytest.fixture
def asked(monkeypatch):
    """The argv of every ``list-scores`` the adapter runs; the command itself still runs."""
    calls = []
    real = CLIAdapter._run_command

    def spy(self, args, *rest, **options):
        if args[0] == "list-scores":
            calls.append(list(args))
        return real(self, args, *rest, **options)

    monkeypatch.setattr(CLIAdapter, "_run_command", spy)
    return calls


def scored_by_key(client):
    response = client.get("/api/wordlists")
    assert response.status_code == 200, response.data
    found = response.get_json()["wordlists"]
    unsaid = [wordlist["key"] for wordlist in found if "scored" not in wordlist]
    assert not unsaid, f"no 'scored' key on the lists {unsaid}"
    return {wordlist["key"]: wordlist["scored"] for wordlist in found}


# plan 1, point 11: the arguments, read by the real parser
def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(SCORED)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    adapter = CLIAdapter()
    assert hasattr(adapter, "list_scores"), "CLIAdapter has no list_scores"
    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        adapter.list_scores(str(words))

    assert seen["argv"][0] == "list-scores"
    assert str(words) in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output


# plan 1, point 11: the real command through the subprocess
def test_each_list_says_how_many_words_have_a_score_of_their_own(client, lists):
    assert scored_by_key(client) == {"custom/scored": 2, "custom/plain": 0}


# plan 1, point 11
def test_the_route_asks_through_the_adapters_list_scores(client, lists, monkeypatch):
    assert hasattr(CLIAdapter, "list_scores"), "CLIAdapter has no list_scores"
    paths = []
    real = CLIAdapter.list_scores

    def spy(self, *args, **options):
        paths.append(os.path.realpath(args[0] if args else options["path"]))
        return real(self, *args, **options)

    monkeypatch.setattr(CLIAdapter, "list_scores", spy)
    scored_by_key(client)
    assert sorted(paths) == sorted(os.path.realpath(lists / "custom" / name) for name in ("plain.txt", "scored.txt"))


# plan 1, point 11: "so that opening the tab a second time reads no list again"
def test_a_second_opening_of_the_tab_asks_nothing(client, lists, asked):
    first = scored_by_key(client)
    assert len(asked) == 2, asked
    assert scored_by_key(client) == first
    assert len(asked) == 2, asked


# plan 1, point 11: a state is the path, the size and the modification time; here only the size differs
def test_a_list_of_another_size_is_asked_again(client, lists, asked):
    path = lists / "custom" / "plain.txt"
    before = os.stat(path)
    assert scored_by_key(client)["custom/plain"] == 0

    path.write_text("CAT;80\nDOG;35\n")
    os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns))

    assert scored_by_key(client)["custom/plain"] == 2
    assert len(asked) == 3, asked


# plan 1, point 11: here only the modification time differs
def test_a_list_written_again_at_the_same_size_is_asked_again(client, lists, asked):
    path = lists / "custom" / "plain.txt"
    path.write_text("CATTLE\n")
    before = os.stat(path)
    assert scored_by_key(client)["custom/plain"] == 0

    path.write_text("CAT;80\n")
    assert os.stat(path).st_size == before.st_size
    os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns + 10_000_000_000))

    assert scored_by_key(client)["custom/plain"] == 1
    assert len(asked) == 3, asked


# plan 1, point 11: here only the path differs
def test_two_lists_of_one_size_and_time_are_each_asked(client, lists):
    one, two = lists / "custom" / "plain.txt", lists / "custom" / "scored.txt"
    one.write_text("CATTLE\n")
    two.write_text("CAT;80\n")
    stamp = os.stat(one).st_mtime_ns
    os.utime(two, ns=(stamp, stamp))

    assert scored_by_key(client) == {"custom/plain": 0, "custom/scored": 1}


# plan 1, point 11: null when the command failed
def test_a_list_the_command_cannot_read_is_null(client, lists):
    (lists / "custom" / "broken.txt").write_bytes(b"CAT;80\n\xff\xfe\n")
    assert scored_by_key(client) == {"custom/scored": 2, "custom/plain": 0, "custom/broken": None}


# plan 1, point 11: a command that runs out of time has failed too
def test_a_command_out_of_time_is_null_and_the_lists_are_still_listed(client, lists, monkeypatch):
    def out_of_time(self, args, timeout=None, check_success=True):
        raise subprocess.TimeoutExpired(args, timeout)

    monkeypatch.setattr(CLIAdapter, "_run_command", out_of_time)
    assert scored_by_key(client) == {"custom/scored": None, "custom/plain": None}
