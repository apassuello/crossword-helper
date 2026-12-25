"""
A newer area search of the editor ends the one before it, on real subprocesses.

The command is a stand-in script: it records its pid and arguments, then waits for the test to release it. A search
is named by the first square of its grid, which reaches the command through the adapter and through the route alike.
"""

import json
import os
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/fill/search-area"
CELLS = [[0, 1], [0, 2]]
WAIT = 6  # seconds; well under the stand-in's own limit of 20, so a search nobody ended is still running
REPLACED = {"error": {"code": "SEARCH_REPLACED", "message": "A newer area search replaced this one"}}

STUB = """#!{python} -S
import json, os, signal, sys, time

HERE = {here!r}
args = sys.argv[1:]
grid_path = next(arg for arg in args if arg.endswith(".json"))
with open(grid_path, encoding="utf-8") as f:
    document = json.load(f)
name = document["grid"][0][0]
lists = [args[i + 1] for i, arg in enumerate(args) if arg == "-w"]
answer = json.dumps({{"success": True, "search": name, "lists": lists}})


def here(file):
    return os.path.join(HERE, file)


def answer_and_leave(*_):
    print(answer, flush=True)
    sys.exit(0)


if document.get("answers_when_ended"):
    signal.signal(signal.SIGTERM, answer_and_leave)
with open(here(name + ".tmp"), "w", encoding="utf-8") as f:
    json.dump({{"pid": os.getpid(), "argv": args, "grid_path": grid_path}}, f)
os.replace(here(name + ".tmp"), here(name + ".started"))
deadline = time.monotonic() + 20
while not (os.path.exists(here(name + ".release")) or os.path.exists(here("release-all"))):
    if time.monotonic() > deadline:
        sys.exit("the stand-in was never released")
    time.sleep(0.01)
sys.stderr.write(" ".join(lists) + "\\n")
print(answer)
sys.exit(1 if document.get("fails") else 0)
"""


def _grid(name, **more):
    return {"size": 3, "grid": [[name, ".", "."], [".", ".", "."], [".", ".", "."]], **more}


class Call:
    """``function`` run in a thread of its own, its answer or its exception kept."""

    def __init__(self, function):
        self.result = None
        self.error = None
        self.thread = threading.Thread(target=self._run, args=(function,), daemon=True)
        self.thread.start()

    def _run(self, function):
        try:
            self.result = function()
        except BaseException as e:
            self.error = e

    @property
    def done(self):
        return not self.thread.is_alive()

    def finish(self):
        self.thread.join(WAIT)
        assert self.done, f"the call was still running after {WAIT} seconds"
        return self


def _alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def _assert_gone(pid):
    deadline = time.monotonic() + 2
    while _alive(pid):
        assert time.monotonic() < deadline, f"process {pid} is still there"
        time.sleep(0.01)


class Commands:
    def __init__(self, folder):
        self.folder = folder
        self.path = folder / "crossword"
        self.path.write_text(STUB.format(python=sys.executable, here=str(folder)), encoding="utf-8")
        self.path.chmod(0o755)
        self.adapter = CLIAdapter(cli_path=str(self.path))
        self.calls = []

    def call(self, function):
        self.calls.append(Call(function))
        return self.calls[-1]

    def search(self, name, more=None, **options):
        return self.call(lambda: self.adapter.search_area(_grid(name, **(more or {})), [], CELLS, **options))

    def started(self, name, call):
        """What the command of search ``name`` recorded, once it runs."""
        record = self.folder / f"{name}.started"
        deadline = time.monotonic() + WAIT
        while not record.exists():
            if call.done and not record.exists():
                pytest.fail(f"search {name} ended before its command ran: {call.error!r}, {call.result!r}")
            assert time.monotonic() < deadline, f"the command of search {name} did not start"
            time.sleep(0.01)
        return json.loads(record.read_text(encoding="utf-8"))

    def running(self, name, more=None, **options):
        """A search whose command is running, as ``(call, record)``."""
        call = self.search(name, more, **options)
        return call, self.started(name, call)

    def release(self, name):
        (self.folder / f"{name}.release").touch()

    def pids(self):
        return [json.loads(record.read_text(encoding="utf-8"))["pid"] for record in self.folder.glob("*.started")]

    def close(self):
        (self.folder / "release-all").touch()
        for call in self.calls:
            call.thread.join(WAIT)
        if any(not call.done for call in self.calls):
            for pid in self.pids():
                if _alive(pid):
                    os.kill(pid, signal.SIGKILL)
            for call in self.calls:
                call.thread.join(WAIT)


@pytest.fixture
def grid_files(tmp_path, monkeypatch):
    """The folder the adapter's temporary grid files go to in this test."""
    folder = tmp_path / "temp"
    folder.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(folder))
    return folder


@pytest.fixture
def commands(tmp_path, grid_files):
    folder = tmp_path / "commands"
    folder.mkdir()
    made = Commands(folder)
    yield made
    made.close()


def _assert_replaced(call):
    from backend.core.cli_adapter import SearchReplaced

    call.finish()
    assert type(call.error) is SearchReplaced, f"error {call.error!r}, result {call.result!r}"


def _assert_answered(call, name):
    call.finish()
    assert call.error is None, repr(call.error)
    assert call.result["search"] == name


# S1: the newer search ends the older one's process


@pytest.mark.parametrize("ways_out", [False, True], ids=["fills", "ways-out"])
def test_a_newer_search_ends_the_older_ones_process_and_gets_its_own_answer(commands, ways_out):
    older, first = commands.running("A", replaces_previous=True, ways_out=ways_out)
    newer, second = commands.running("B", replaces_previous=True, ways_out=ways_out)

    older.finish()
    _assert_gone(first["pid"])
    assert _alive(second["pid"])
    commands.release("B")
    _assert_answered(newer, "B")


# S2: what the replaced call gets


def test_the_replaced_call_raises_search_replaced_and_removes_its_grid_file(commands, grid_files):
    older, first = commands.running("A", replaces_previous=True)
    assert Path(first["grid_path"]).parent == grid_files and Path(first["grid_path"]).exists()

    commands.running("B", replaces_previous=True)

    _assert_replaced(older)
    assert not Path(first["grid_path"]).exists()


def test_search_replaced_is_not_a_value_error():
    from backend.core.cli_adapter import SearchReplaced

    assert issubclass(SearchReplaced, Exception)
    assert not issubclass(SearchReplaced, ValueError)


def test_a_replaced_search_that_answers_on_its_way_out_raises_search_replaced(commands):
    older, _ = commands.running("A", {"answers_when_ended": True}, replaces_previous=True)

    commands.running("B", replaces_previous=True)

    _assert_replaced(older)


# S3: three or more in quick succession


def test_of_searches_one_after_another_only_the_last_answers(commands, grid_files):
    started = [commands.running(name, replaces_previous=True) for name in "ABCD"]

    for call, record in started[:-1]:
        _assert_replaced(call)
        _assert_gone(record["pid"])
    commands.release("D")
    _assert_answered(started[-1][0], "D")
    _assert_gone(started[-1][1]["pid"])
    assert list(grid_files.iterdir()) == []


def test_of_searches_started_at_once_only_one_answers(commands, grid_files):
    names = "ABCDEF"
    together = threading.Barrier(len(names))

    def search(name):
        together.wait(WAIT)
        return commands.adapter.search_area(_grid(name), [], CELLS, replaces_previous=True)

    calls = {name: commands.call(lambda name=name: search(name)) for name in names}
    deadline = time.monotonic() + WAIT
    while sum(call.done for call in calls.values()) < len(names) - 1:
        running = [name for name, call in calls.items() if not call.done]
        assert time.monotonic() < deadline, f"searches still running side by side: {running}"
        time.sleep(0.01)

    running = [name for name, call in calls.items() if not call.done]
    assert len(running) == 1, [repr(call.error or call.result) for call in calls.values()]
    (last,) = running
    commands.started(last, calls[last])
    for name, call in calls.items():
        if name != last:
            _assert_replaced(call)
    commands.release(last)
    _assert_answered(calls[last], last)
    for pid in commands.pids():
        _assert_gone(pid)
    assert list(grid_files.iterdir()) == []


# S4: a search that does not ask to replace, and other commands


def test_a_plain_search_does_not_end_a_replacing_one(commands):
    replacing, _ = commands.running("A", replaces_previous=True)
    plain, _ = commands.running("B")

    commands.release("A")
    _assert_answered(replacing, "A")
    commands.release("B")
    _assert_answered(plain, "B")


def test_a_replacing_search_does_not_end_a_plain_one(commands):
    plain, _ = commands.running("A")
    replacing, _ = commands.running("B", replaces_previous=True)

    commands.release("A")
    _assert_answered(plain, "A")
    commands.release("B")
    _assert_answered(replacing, "B")


def test_a_plain_search_between_two_replacing_ones_is_left_alone(commands):
    older, first = commands.running("A", replaces_previous=True)
    plain, _ = commands.running("B")
    newer, _ = commands.running("C", replaces_previous=True)

    _assert_replaced(older)
    _assert_gone(first["pid"])
    commands.release("B")
    _assert_answered(plain, "B")
    commands.release("C")
    _assert_answered(newer, "C")


def test_another_command_is_neither_ended_nor_ends_a_search(commands):
    def check_fill(name):
        call = commands.call(lambda: commands.adapter.check_fill(_grid(name), []))
        commands.started(name, call)
        return call

    before = check_fill("A")
    commands.running("B", replaces_previous=True)
    newer, _ = commands.running("C", replaces_previous=True)
    after = check_fill("D")

    for name, call in (("A", before), ("C", newer), ("D", after)):
        commands.release(name)
        _assert_answered(call, name)


def _check(commands, name, **options):
    """A check of the grid whose command is running, as ``(call, record)``."""
    call = commands.call(lambda: commands.adapter.check_fill(_grid(name), [], **options))
    return call, commands.started(name, call)


# The check of the corners (docs/superpowers/plans/2026-12-25-corner-check.md, point 7)


def test_a_newer_check_of_the_corners_ends_the_older_ones_process(commands, grid_files):
    older, first = _check(commands, "A", corners=True)
    assert "--corners" in first["argv"]
    newer, second = _check(commands, "B", corners=True)

    _assert_replaced(older)
    _assert_gone(first["pid"])
    assert not Path(first["grid_path"]).exists()
    assert _alive(second["pid"])
    commands.release("B")
    _assert_answered(newer, "B")


def test_of_checks_of_the_corners_one_after_another_only_the_last_answers(commands, grid_files):
    started = [_check(commands, name, corners=True) for name in "ABC"]

    for call, record in started[:-1]:
        _assert_replaced(call)
        _assert_gone(record["pid"])
    commands.release("C")
    _assert_answered(started[-1][0], "C")
    assert list(grid_files.iterdir()) == []


def test_a_check_without_corners_ends_nothing_and_is_ended_by_nothing(commands):
    before, first = _check(commands, "A")
    older, second = _check(commands, "B", corners=True)
    between, _ = _check(commands, "C")
    assert _alive(first["pid"]) and _alive(second["pid"])

    newer, _ = _check(commands, "D", corners=True)

    _assert_replaced(older)
    for name, call in (("A", before), ("C", between), ("D", newer)):
        commands.release(name)
        _assert_answered(call, name)


# What runs, in the order started. Each of the first two is ended by the newer one of its kind, past the other kind.
INTERLEAVED = [["check", "search", "check", "search"], ["search", "check", "search", "check"]]


@pytest.mark.parametrize("kinds", INTERLEAVED, ids=["a check first", "a search first"])
def test_a_check_of_the_corners_and_a_search_of_the_editor_never_end_each_other(commands, kinds):
    def start(name, kind):
        if kind == "check":
            return _check(commands, name, corners=True)
        return commands.running(name, replaces_previous=True)

    started = [start(name, kind) for name, kind in zip("ABCD", kinds)]

    for call, record in started[:2]:
        _assert_replaced(call)
        _assert_gone(record["pid"])
    for name, (call, _) in zip("CD", started[2:]):
        commands.release(name)
        _assert_answered(call, name)


# S5: a search that had finished


def test_a_search_that_had_finished_is_not_affected(commands):
    for name in "ABC":
        call, _ = commands.running(name, replaces_previous=True)
        commands.release(name)
        _assert_answered(call, name)


# S6: a replacing search keeps what other commands have


def test_a_replacing_search_still_times_out_and_the_next_one_works(commands, monkeypatch):
    real = CLIAdapter._run_command

    def in_two_seconds(self, args, timeout=None, **options):
        return real(self, args, timeout=2, **options)

    with monkeypatch.context() as patch:
        patch.setattr(CLIAdapter, "_run_command", in_two_seconds)
        slow, record = commands.running("A", replaces_previous=True)
        slow.finish()

    assert type(slow.error) is subprocess.TimeoutExpired, f"error {slow.error!r}, result {slow.result!r}"
    _assert_gone(record["pid"])
    following, _ = commands.running("B", replaces_previous=True)
    commands.release("B")
    _assert_answered(following, "B")


@pytest.fixture
def verdicts(tmp_path, monkeypatch):
    path = tmp_path / "my_verdicts.txt"
    path.write_text("ARONI;0\n", encoding="utf-8")
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return str(path)


def test_a_replacing_search_hides_the_verdicts_path(commands, tmp_path, verdicts):
    words = str(tmp_path / "words.txt")
    call = commands.call(lambda: commands.adapter.search_area(_grid("A"), [words], CELLS, replaces_previous=True))
    record = commands.started("A", call)
    assert verdicts in record["argv"]

    commands.release("A")
    call.finish()

    assert call.error is None, repr(call.error)
    assert call.result["lists"] == ["my_verdicts", words]


@pytest.mark.parametrize("fails", [False, True], ids=["exit-0", "exit-1"])
def test_a_replacing_command_hides_the_path_in_both_outputs_and_checks_its_exit(commands, tmp_path, verdicts, fails):
    grid = tmp_path / "grid.json"
    grid.write_text(json.dumps(_grid("A", fails=fails)), encoding="utf-8")
    args = ["search-area", str(grid), "--json-output", "-w", verdicts]
    commands.release("A")

    if fails:
        with pytest.raises(subprocess.CalledProcessError) as raised:
            commands.adapter._run_command(args, replaces_previous=True)
        assert raised.value.returncode == 1
        return
    stdout, stderr, returncode = commands.adapter._run_command(args, replaces_previous=True)

    assert (json.loads(stdout)["lists"], stderr, returncode) == (["my_verdicts"], "my_verdicts\n", 0)


# S7: the route replaces, the assistant does not


@pytest.fixture
def app():
    from backend.app import create_app

    return create_app(testing=True)


def _body(name):
    return {**_grid(name), "cells": CELLS}


def test_the_route_asks_to_replace(app, monkeypatch):
    asked = []

    def fake(self, args, timeout=None, check_success=True, replaces_previous=False):
        asked.append(replaces_previous)
        return json.dumps({"success": True}), "", 0

    monkeypatch.setattr(CLIAdapter, "_run_command", fake)

    resp = app.test_client().post(URL, json=_body("A"))

    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert asked == [True]


def test_a_second_request_ends_the_firsts_search_which_answers_409(app, commands, monkeypatch):
    from backend.api import fill_check_routes

    monkeypatch.setattr(fill_check_routes.cli_adapter, "cli_path", commands.path)

    def request(name):
        call = commands.call(lambda: app.test_client().post(URL, json=_body(name)))
        return call, commands.started(name, call)

    older, first = request("A")
    newer, _ = request("B")

    older.finish()
    assert older.error is None, repr(older.error)
    assert (older.result.status_code, older.result.get_json()) == (409, REPLACED)
    _assert_gone(first["pid"])
    commands.release("B")
    newer.finish()
    assert newer.error is None, repr(newer.error)
    assert (newer.result.status_code, newer.result.get_json()["search"]) == (200, "B")


def test_the_assistant_does_not_ask_to_replace(monkeypatch):
    from backend.assistant.tools import Tools

    asked = []

    class Adapter:
        def search_area(self, *args, **options):
            asked.append(options)
            return {"success": False, "code": "INVALID_AREA", "error": "No open entry in the area"}

    monkeypatch.setattr("backend.assistant.tools.get_adapter", Adapter)
    tools = Tools(3, {"title": "", "entries": []}, {}, _grid(".")["grid"], [])
    square = {"row": 1, "col": 1}

    tools.run("search_area", {"top_left": square, "bottom_right": square, "keep": [], "without": []})

    assert [options.get("replaces_previous", False) for options in asked] == [False]


def _requests(app, commands, monkeypatch):
    """``request(name, kind)``: a request whose command is running, as ``(call, record)``."""
    from backend.api import fill_check_routes

    monkeypatch.setattr(fill_check_routes.cli_adapter, "cli_path", commands.path)

    def request(name, kind):
        url, body = {
            "check": ("/api/grid/check-fill", {**_grid(name), "corners": True}),
            "plain check": ("/api/grid/check-fill", _grid(name)),
            "search": (URL, _body(name)),
        }[kind]
        call = commands.call(lambda: app.test_client().post(url, json=body))
        return call, commands.started(name, call)

    return request


def _assert_answers_409(call):
    call.finish()
    assert call.error is None, repr(call.error)
    assert (call.result.status_code, call.result.get_json()["error"]["code"]) == (409, "SEARCH_REPLACED")


def _assert_answers_200(call, name):
    call.finish()
    assert call.error is None, repr(call.error)
    assert (call.result.status_code, call.result.get_json()["search"]) == (200, name)


def test_a_second_check_of_the_corners_ends_the_firsts_which_answers_409(app, commands, monkeypatch):
    request = _requests(app, commands, monkeypatch)

    older, first = request("A", "check")
    assert "--corners" in first["argv"]
    newer, _ = request("B", "check")

    _assert_answers_409(older)
    _assert_gone(first["pid"])
    commands.release("B")
    _assert_answers_200(newer, "B")


def test_a_request_for_a_check_without_corners_ends_nothing_and_is_ended_by_nothing(app, commands, monkeypatch):
    request = _requests(app, commands, monkeypatch)

    before, first = request("A", "plain check")
    older, second = request("B", "check")
    between, _ = request("C", "plain check")
    assert _alive(first["pid"]) and _alive(second["pid"])

    newer, _ = request("D", "check")

    _assert_answers_409(older)
    for name, call in (("A", before), ("C", between), ("D", newer)):
        commands.release(name)
        _assert_answers_200(call, name)


@pytest.mark.parametrize("kinds", INTERLEAVED, ids=["a check first", "a search first"])
def test_requests_for_the_corners_and_for_an_area_never_end_each_other(app, commands, monkeypatch, kinds):
    request = _requests(app, commands, monkeypatch)

    started = [request(name, kind) for name, kind in zip("ABCD", kinds)]

    for call, record in started[:2]:
        _assert_answers_409(call)
        _assert_gone(record["pid"])
    for name, (call, _) in zip("CD", started[2:]):
        commands.release(name)
        _assert_answers_200(call, name)


# A search for a word (docs/superpowers/plans/2026-12-25-places-for-a-word.md, point 6)

FIT_URL = "/api/theme/fit"
WORD_REPLACED = {"error": {"code": "SEARCH_REPLACED", "message": "A newer search for a word replaced this one"}}


def _fit(commands, name, **options):
    """``theme fit`` on the grid, its command running, as ``(call, record)``; ``word=`` makes it a search for one."""
    call = commands.call(lambda: commands.adapter.theme_fit(_grid(name), [], **options))
    return call, commands.started(name, call)


def test_a_newer_search_for_a_word_ends_the_older_ones_process(commands, grid_files):
    older, first = _fit(commands, "A", word="XYZ")
    assert "--word" in first["argv"]
    newer, second = _fit(commands, "B", word="ABC")

    _assert_replaced(older)
    _assert_gone(first["pid"])
    assert not Path(first["grid_path"]).exists()
    assert _alive(second["pid"])
    commands.release("B")
    _assert_answered(newer, "B")


def test_the_list_of_the_whole_set_ends_no_search_and_is_ended_by_none(commands):
    before, first = _fit(commands, "A")
    older, second = _fit(commands, "B", word="XYZ")
    between, _ = _fit(commands, "C")
    assert _alive(first["pid"]) and _alive(second["pid"])

    newer, _ = _fit(commands, "D", word="XYZ")

    _assert_replaced(older)
    for name, call in (("A", before), ("C", between), ("D", newer)):
        commands.release(name)
        _assert_answered(call, name)


@pytest.mark.parametrize("kinds", INTERLEAVED, ids=["a check first", "an area search first"])
def test_a_search_for_a_word_and_the_other_replacing_commands_never_end_each_other(commands, kinds):
    other = "check" if kinds[0] == "check" else "search"

    def start(name, kind):
        if kind == kinds[0]:
            if other == "check":
                return _check(commands, name, corners=True)
            return commands.running(name, replaces_previous=True)
        return _fit(commands, name, word="XYZ")

    started = [start(name, kind) for name, kind in zip("ABCD", kinds)]

    for call, record in started[:2]:
        _assert_replaced(call)
        _assert_gone(record["pid"])
    for name, (call, _) in zip("CD", started[2:]):
        commands.release(name)
        _assert_answered(call, name)


def test_a_second_request_for_a_word_ends_the_firsts_which_answers_409(app, commands, monkeypatch):
    from backend.api import theme_routes

    monkeypatch.setattr(theme_routes.cli_adapter, "cli_path", commands.path)

    def request(name, **more):
        call = commands.call(lambda: app.test_client().post(FIT_URL, json={**_grid(name), **more}))
        return call, commands.started(name, call)

    whole_set, _ = request("A")
    older, first = request("B", word="XYZ")
    between, _ = request("C")
    newer, _ = request("D", word="XYZ")

    older.finish()
    assert older.error is None, repr(older.error)
    assert (older.result.status_code, older.result.get_json()) == (409, WORD_REPLACED)
    _assert_gone(first["pid"])
    for name, call in (("A", whole_set), ("C", between), ("D", newer)):
        commands.release(name)
        _assert_answers_200(call, name)
