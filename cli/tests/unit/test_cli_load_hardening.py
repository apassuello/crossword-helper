"""Regression tests for CLI loading and error handling: #39, #59, #67, #68, #69.

Each test names the issue it pins. The CLI cases run in-process through
Click's CliRunner; the import-nyt cases build on test_nyt_parser's fixture.
"""

import json

import pytest
from click.testing import CliRunner

import cli.src.cli as cli_module
from cli.src.core.grid import Grid
from cli.tests.unit.test_nyt_parser import _make_nyt_3x3

L6_LINES = "CAT;50\nORE;50\nWED;50\nCOW;50\nARE;50\nTED;50\n"


def _invoke(args):
    return CliRunner().invoke(cli_module.cli, args)


def _last_json(stdout):
    for line in reversed(stdout.strip().splitlines()):
        if line.strip().startswith("{"):
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
    return None


# --- #67: Grid.from_dict raises ValueError on bad cells ----------------------


@pytest.mark.parametrize("bad", [1, None, True, 2.5, {"letter": "A"}, "AB", "##", "É", "ß", "ﬀ"])
def test_from_dict_rejects_bad_cell_with_value_error_naming_the_cell(bad):
    data = {"size": 3, "grid": [[".", ".", "."], [".", bad, "."], [".", ".", "."]]}
    with pytest.raises(ValueError, match=r"\(1, 1\)"):
        Grid.from_dict(data, strict_size=False)


def test_from_dict_still_accepts_every_documented_cell_form():
    data = {"size": 3, "grid": [["a", "B", "#"], [".", "", "z"], ["#", ".", "Q"]]}
    grid = Grid.from_dict(data, strict_size=False)
    assert grid.to_dict()["grid"][0][:2] == ["A", "B"]


# --- #68: _load_grid_or_exit exits cleanly on unreadable/malformed files ------


@pytest.mark.parametrize("json_output", [False, True])
@pytest.mark.parametrize(
    "content, fragment",
    [
        ("{not json", "not valid JSON"),
        ("[1, 2, 3]", "JSON object"),
        (json.dumps({"size": 3, "grid": [[".", 7, "."], ["."] * 3, ["."] * 3]}), "(0, 1)"),
    ],
)
def test_validate_on_malformed_grid_file_is_a_clean_error(tmp_path, content, fragment, json_output):
    path = tmp_path / "bad.json"
    path.write_text(content)
    args = ["number", str(path), "--allow-nonstandard"] + (["--json-output"] if json_output else [])
    result = _invoke(args)
    assert result.exit_code == 1, (result.output, result.exception)
    assert not isinstance(result.exception, (AttributeError, TypeError, json.JSONDecodeError))
    if json_output:
        payload = _last_json(result.output)
        assert payload["success"] is False and fragment in payload["error"]
    else:
        assert fragment in result.output


def test_unreadable_grid_file_is_a_clean_error(tmp_path):
    # A directory passes click.Path(exists=True) but open() raises an OSError.
    result = _invoke(["validate", str(tmp_path), "--allow-nonstandard"])
    assert result.exit_code == 1, (result.output, result.exception)
    assert "Cannot read" in result.output


# --- #69: import-nyt fails when its own verification fails -------------------


def _nyt_file_failing_verification(tmp_path):
    data = _make_nyt_3x3()
    # Corrupt one answer so the rebuilt grid disagrees with the NYT grid.
    data["answers"]["across"][0] = "CZT"
    path = tmp_path / "bad_nyt.json"
    path.write_text(json.dumps(data))
    return path


def test_import_nyt_failed_verification_json_is_failure_and_writes_nothing(tmp_path):
    nyt = _nyt_file_failing_verification(tmp_path)
    out = tmp_path / "out.json"
    result = _invoke(["import-nyt", str(nyt), "-o", str(out), "--json-output"])
    assert result.exit_code == 1, result.output
    payload = json.loads(result.output)
    assert payload["success"] is False
    assert payload["verification"]["success"] is False
    assert not out.exists()


def test_import_nyt_failed_verification_text_exits_1_and_writes_nothing(tmp_path):
    nyt = _nyt_file_failing_verification(tmp_path)
    out = tmp_path / "out.json"
    result = _invoke(["import-nyt", str(nyt), "-o", str(out)])
    assert result.exit_code == 1, result.output
    assert "FAILED" in result.output
    assert not out.exists()


def test_import_nyt_no_verify_keeps_writing(tmp_path):
    nyt = _nyt_file_failing_verification(tmp_path)
    out = tmp_path / "out.json"
    result = _invoke(["import-nyt", str(nyt), "-o", str(out), "--no-verify"])
    assert result.exit_code == 0, result.output
    assert out.exists()


def test_import_nyt_passing_verification_is_success(tmp_path):
    nyt = tmp_path / "ok.json"
    nyt.write_text(json.dumps(_make_nyt_3x3()))
    result = _invoke(["import-nyt", str(nyt), "--json-output"])
    assert result.exit_code == 0, result.output
    assert json.loads(result.output)["success"] is True


# --- #39: human-mode fill reaches the DD6 guard when the engine returns None --


def test_fill_human_mode_none_result_takes_paused_path(tmp_path, monkeypatch):
    import cli.src.fill.iterative_repair as repair_module

    class _NoneRepair:
        def __init__(self, grid, *args, **kwargs):
            self.grid = grid

        def fill(self, timeout=None):
            return None

    monkeypatch.setattr(repair_module, "IterativeRepair", _NoneRepair)

    grid_path = tmp_path / "g33.json"
    grid_path.write_text(json.dumps({"size": 3, "grid": [["."] * 3 for _ in range(3)]}))
    words = tmp_path / "l6.txt"
    words.write_text(L6_LINES)
    state_dir = tmp_path / "state"
    pause_dir = tmp_path / "pause"

    result = _invoke(
        [
            "fill",
            str(grid_path),
            "-w",
            str(words),
            "--allow-nonstandard",
            "--task-id",
            "t39",
            "--state-dir",
            str(state_dir),
            "--pause-flag-dir",
            str(pause_dir),
        ]
    )
    assert not isinstance(result.exception, AttributeError), result.output
    assert result.exit_code == 0, (result.output, result.exception)
    # DD6 saved a resumable state for the paused-before-work outcome.
    assert list(state_dir.iterdir()), result.output


# --- #59: repair time_elapsed covers the whole run, not the last restart -----


def test_repair_time_elapsed_spans_all_restarts(monkeypatch):
    import cli.src.fill.iterative_repair as repair_module
    from cli.src.fill.autofill import FillResult

    clock = {"t": 1000.0}
    monkeypatch.setattr(repair_module.time, "time", lambda: clock["t"])

    def fake_attempt(self, all_slots, total_slots, timeout, randomize=False, restart_num=0):
        self.start_time = clock["t"]
        clock["t"] += 15.0
        return FillResult(
            success=False,
            grid=self.grid,
            time_elapsed=clock["t"] - self.start_time,
            slots_filled=0,
            total_slots=total_slots,
            problematic_slots=["x"],
            iterations=1,
        )

    monkeypatch.setattr(repair_module.IterativeRepair, "_region_fill_attempt", fake_attempt)

    repair = repair_module.IterativeRepair(Grid(3, validate_size=False), word_list=None, pattern_matcher=None)

    result = repair.fill(timeout=60)  # max_restarts = 4, 15s each on the fake clock
    assert result.time_elapsed == pytest.approx(60.0)
