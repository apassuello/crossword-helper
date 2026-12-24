"""
The web app's grid file (#114): ``read_grid_document``, ``write_grid_document`` and the
``import-grid`` and ``export --format json`` commands.

The import rules are the ones ``docs/user-guide/reference/file-formats.md`` states for
the Import tool, which the browser enforced before #114 moved them here. Each refusal
row is a file that ``Grid.from_dict`` alone would accept or crash on, or a rule it does
not have, so the rows pin what this module adds.

``theme`` (milestone-1 spec, section 3, Decision 3): ``import-grid`` puts an object ``theme``
in its output and refuses ``null`` or a non-object; ``export --format json`` writes an object
``theme`` after ``clues`` and refuses the others; neither adds the key when the file has none.

``theme_cells`` (novice-readiness spec, section 3.10): the squares with a theme mark. Import and
both export formats refuse the same values; the JSON writers sort them and keep each square once.
"""

import json
import subprocess
import sys
from pathlib import Path

import pytest
from click.testing import CliRunner
from src.cli import cli
from src.core.clues import CluesError
from src.core.grid import Grid
from src.core.grid_file import IMPORT_MAX_SIZE, IMPORT_MIN_SIZE, GridFileError, read_grid_document, write_grid_document


def _grid(size, cell="."):
    return [[cell] * size for _ in range(size)]


CAT = {"size": 3, "grid": [["C", "A", "T"], ["", "#", "."], [".", ".", "."]]}

# The theme set the interface writes (milestone-1 spec, section 3, Decision 1).
THEME = {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}
THEME_REFUSAL = 'Invalid grid data: "theme" must be an object'
# The values the table calls refused: null, and the non-objects `[]`, `"x"` and `3`.
NOT_A_THEME_OBJECT = [None, [], "x", 3]
NOT_A_THEME_OBJECT_IDS = ["null", "empty-list", "string", "number"]

# Theme marks (novice-readiness spec, section 3.10). The black square (1, 2) and the empty square
# (2, 1) are each other with row and column swapped, so a swapped pair gives another message.
MARKABLE = {"size": 3, "grid": [["C", "A", "T"], ["O", "", "#"], ["W", ".", "."]]}
# Unsorted, one square twice, and two letters unmarked. Sorting by column first gives another order.
MARKS = [[1, 0], [0, 2], [0, 1], [0, 2]]
SORTED_MARKS = [[0, 1], [0, 2], [1, 0]]


def _not_pairs(value):
    return value, 'Invalid grid data: "theme_cells" must be a list of [row, col] pairs'


def _bad_square(value, row, col, reason):
    return value, f"Invalid theme mark at ({row}, {col}): {reason}"


# A true or a 1.0 read as 1 would name a square that holds a letter, and so would -3 read from the end.
BAD_THEME_CELLS = {
    "null": _not_pairs(None),
    "empty-map": _not_pairs({}),
    "empty-string": _not_pairs(""),
    "number": _not_pairs(3),
    "true": _not_pairs(True),
    "flat-list": _not_pairs([1, 0]),
    "string-item": _not_pairs(["10"]),
    "map-item": _not_pairs([{"row": 1, "col": 0}]),
    "null-item": _not_pairs([None]),
    "item-of-none": _not_pairs([[]]),
    "item-of-one": _not_pairs([[1]]),
    "item-of-three": _not_pairs([[1, 0, 0]]),
    "bad-item-after-a-good-one": _not_pairs([[1, 0], [0]]),
    "true-row": _not_pairs([[True, 0]]),
    "true-col": _not_pairs([[0, True]]),
    "float-row": _not_pairs([[1.0, 0]]),
    "float-col": _not_pairs([[0, 1.0]]),
    "string-coordinates": _not_pairs([["1", "0"]]),
    "null-coordinate": _not_pairs([[1, None]]),
    "negative-row": _bad_square([[-3, 0]], -3, 0, "the square is outside the grid"),
    "negative-col": _bad_square([[0, -3]], 0, -3, "the square is outside the grid"),
    "row-equal-to-size": _bad_square([[3, 0]], 3, 0, "the square is outside the grid"),
    "col-equal-to-size": _bad_square([[0, 3]], 0, 3, "the square is outside the grid"),
    "black": _bad_square([[1, 2]], 1, 2, "the square is black"),
    "black-after-a-good-one": _bad_square([[1, 0], [1, 2]], 1, 2, "the square is black"),
    "empty-written-as-empty-string": _bad_square([[1, 1]], 1, 1, "the square is empty"),
    "empty-written-as-dot": _bad_square([[2, 1]], 2, 1, "the square is empty"),
}


def _each_bad_theme_cells():
    return pytest.mark.parametrize("value,message", list(BAD_THEME_CELLS.values()), ids=list(BAD_THEME_CELLS))


class TestReadGridDocument:
    def test_a_valid_file_comes_back_with_empty_cells_as_dots(self):
        assert read_grid_document(CAT) == {
            "size": 3,
            "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]],
        }

    def test_numbering_and_other_keys_are_not_carried(self):
        doc = read_grid_document({**CAT, "numbering": {"0,0": 1}, "black_squares": 1})
        assert set(doc) == {"size", "grid"}

    @pytest.mark.parametrize("clues", [{"0,0,across": {"text": "Feline", "answer": "CAT"}}, {}, None, "junk"])
    def test_clues_are_carried_unchecked_exactly_when_the_key_is_present(self, clues):
        """Spec 3.5: the key's presence (null included) decides the later clue check."""
        assert read_grid_document({**CAT, "clues": clues})["clues"] == clues

    def test_no_clues_key_gives_no_clues_key(self):
        assert "clues" not in read_grid_document(CAT)

    @pytest.mark.parametrize("theme", [THEME, {}], ids=["theme-set", "empty-map"])
    def test_an_object_theme_is_carried_unchanged(self, theme):
        doc = read_grid_document({**CAT, "theme": theme})
        assert "theme" in doc
        assert doc["theme"] == theme

    def test_no_theme_key_gives_no_theme_key(self):
        assert "theme" not in read_grid_document(CAT)

    @pytest.mark.parametrize("theme", NOT_A_THEME_OBJECT, ids=NOT_A_THEME_OBJECT_IDS)
    def test_a_theme_that_is_not_an_object_is_refused(self, theme):
        with pytest.raises(GridFileError) as ei:
            read_grid_document({**CAT, "theme": theme})
        assert THEME_REFUSAL in str(ei.value)

    def test_theme_cells_come_back_sorted_each_square_once(self):
        doc = read_grid_document({**MARKABLE, "theme_cells": MARKS})
        assert "theme_cells" in doc
        assert [list(pair) for pair in doc["theme_cells"]] == SORTED_MARKS

    def test_no_theme_cells_key_gives_no_theme_cells_key(self):
        assert "theme_cells" not in read_grid_document(MARKABLE)

    def test_an_empty_list_of_theme_cells_is_not_refused(self):
        assert read_grid_document({**MARKABLE, "theme_cells": []})["size"] == 3

    @_each_bad_theme_cells()
    def test_bad_theme_cells_are_refused_with_the_message(self, value, message):
        with pytest.raises(GridFileError) as ei:
            read_grid_document({**MARKABLE, "theme_cells": value})
        assert str(ei.value) == message

    @pytest.mark.parametrize("size", [IMPORT_MIN_SIZE, 11, 13, IMPORT_MAX_SIZE])
    def test_every_size_in_the_range_is_accepted(self, size):
        assert read_grid_document({"size": size, "grid": _grid(size)})["size"] == size

    @pytest.mark.parametrize(
        "data,message",
        [
            ([1, 2], "must hold a JSON object, got list"),
            ({"grid": _grid(3)}, 'missing "size" or "grid"'),
            ({"size": 3}, 'missing "size" or "grid"'),
            ({"size": IMPORT_MIN_SIZE - 1, "grid": _grid(2)}, "Invalid grid size: 2"),
            ({"size": IMPORT_MAX_SIZE + 1, "grid": _grid(26)}, "Invalid grid size: 26"),
            ({"size": "3", "grid": _grid(3)}, "Invalid grid size: '3'"),
            ({"size": 3.0, "grid": _grid(3)}, "Invalid grid size: 3.0"),
            ({"size": True, "grid": _grid(3)}, "Invalid grid size: True"),
            ({"size": 3, "grid": 5}, '"grid" must be an array'),
            ({"size": 3, "grid": None}, '"grid" must be an array'),
            ({"size": 3, "grid": _grid(2)}, "Grid must be 3×3, got 2 rows"),
            ({"size": 3, "grid": [["."] * 3, ["."] * 2, ["."] * 3]}, "Grid row 1 must have 3 columns, got 2"),
            ({"size": 3, "grid": [["."] * 3, ".", ["."] * 3]}, "Grid row 1 must have 3 columns"),
            ({"size": 3, "grid": [[".", 7, "."], ["."] * 3, ["."] * 3]}, "Grid cell (0, 1) must be a string"),
            ({"size": 3, "grid": [[".", "AB", "."], ["."] * 3, ["."] * 3]}, "Grid cell (0, 1) must be a single letter"),
            # Grid.from_dict accepts these two; the importer does not.
            ({"size": 3, "grid": [[".", ".", "c"], ["."] * 3, ["."] * 3]}, "Invalid cell value at (0, 2): 'c'"),
            ({"size": 3, "grid": [["."] * 3, ["?", ".", "."], ["."] * 3]}, "Invalid cell value at (1, 0): '?'"),
        ],
    )
    def test_refusals_name_the_rule(self, data, message):
        with pytest.raises(GridFileError) as ei:
            read_grid_document(data)
        assert message in str(ei.value)

    def test_a_refusal_is_a_value_error(self):
        """GridFileError subclasses ValueError, so a caller catching ValueError still catches it."""
        assert issubclass(GridFileError, ValueError)


class TestWriteGridDocument:
    def _grid(self):
        return Grid.from_dict({"size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]}, strict_size=False)

    def test_keys_are_in_the_browser_exports_order(self):
        assert list(write_grid_document(self._grid(), {})) == ["size", "grid", "numbering", "clues"]

    def test_numbering_is_keyed_row_comma_col_with_auto_number_values(self):
        assert write_grid_document(self._grid(), {})["numbering"] == {"0,0": 1, "0,2": 2, "2,0": 3}

    def test_grid_and_size(self):
        doc = write_grid_document(self._grid(), {})
        assert (doc["size"], doc["grid"]) == (3, [["C", "A", "T"], [".", "#", "."], [".", ".", "."]])

    @pytest.mark.parametrize("given,written", [(None, {}), ({}, {})])
    def test_no_clues_are_written_as_an_empty_map(self, given, written):
        """Spec 3.5 browser export: the file always carries `clues`, {} when there are none."""
        assert write_grid_document(self._grid(), given)["clues"] == written

    def test_clues_are_written_unchanged_stale_ones_included(self):
        clues = {"0,0,across": {"text": "Feline", "answer": "COT"}}
        assert write_grid_document(self._grid(), clues)["clues"] == clues

    def test_an_invalid_clue_map_is_refused(self):
        with pytest.raises(CluesError):
            write_grid_document(self._grid(), {"9,9,across": {"text": "x", "answer": "Y"}})


class TestImportGridCommand:
    def _run(self, tmp_path, text):
        path = tmp_path / "in.json"
        path.write_text(text, encoding="utf-8")
        result = CliRunner().invoke(cli, ["import-grid", str(path)])
        return result.exit_code, json.loads(result.output)

    def test_success_prints_one_json_object_and_exits_zero(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({**CAT, "clues": None}))
        assert (code, out) == (
            0,
            {"success": True, "size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]], "clues": None},
        )

    def test_an_object_theme_is_in_the_output_unchanged(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({**CAT, "theme": THEME}))
        assert (code, out["success"]) == (0, True)
        assert "theme" in out
        assert out["theme"] == THEME

    def test_an_empty_object_theme_is_in_the_output(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({**CAT, "theme": {}}))
        assert (code, out["success"]) == (0, True)
        assert "theme" in out
        assert out["theme"] == {}

    def test_no_theme_key_gives_no_theme_key_in_the_output(self, tmp_path):
        # Passes before the carry exists; fails if import-grid emits a theme key of its own.
        code, out = self._run(tmp_path, json.dumps(CAT))
        assert (code, out["success"]) == (0, True)
        assert "theme" not in out

    @pytest.mark.parametrize("theme", NOT_A_THEME_OBJECT, ids=NOT_A_THEME_OBJECT_IDS)
    def test_a_theme_that_is_not_an_object_is_refused_with_the_message(self, tmp_path, theme):
        code, out = self._run(tmp_path, json.dumps({**CAT, "theme": theme}))
        assert code == 1
        assert out == {"success": False, "error": THEME_REFUSAL}

    def test_theme_cells_are_in_the_output_sorted_each_once(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({**MARKABLE, "theme_cells": MARKS}))
        assert (code, out["success"]) == (0, True)
        assert "theme_cells" in out
        assert out["theme_cells"] == SORTED_MARKS

    def test_no_theme_cells_key_gives_none_in_the_output(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps(MARKABLE))
        assert (code, out["success"]) == (0, True)
        assert "theme_cells" not in out

    @_each_bad_theme_cells()
    def test_bad_theme_cells_are_refused_by_import_grid(self, tmp_path, value, message):
        code, out = self._run(tmp_path, json.dumps({**MARKABLE, "theme_cells": value}))
        assert (code, out) == (1, {"success": False, "error": message})

    def test_a_refused_file_exits_one_with_the_message(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({"size": 2, "grid": _grid(2)}))
        assert (code, out["success"]) == (1, False)
        assert out["error"].startswith("Invalid grid size: 2")

    def test_malformed_json_exits_one(self, tmp_path):
        code, out = self._run(tmp_path, "{oops")
        assert (code, out["success"]) == (1, False)
        assert out["error"].startswith("Invalid JSON: ")

    @pytest.mark.parametrize(
        "text,reason",
        [
            ('{"size": ' + "9" * 5000 + ', "grid": []}', "an integer of 5000 digits is too long"),
            ('{"size": 3, "grid": ' + "[" * 100_000 + "]" * 100_000 + "}", "arrays or objects are nested too deeply"),
            ('{"size": NaN, "grid": []}', "NaN is not a JSON value"),
            ('{"size": Infinity, "grid": []}', "Infinity is not a JSON value"),
            ('{"size": -Infinity, "grid": []}', "-Infinity is not a JSON value"),
            ('{"size": 1e400, "grid": []}', "the number 1e400 is out of range"),
        ],
        ids=["5000-digit-integer", "nested-100000-deep", "nan", "infinity", "minus-infinity", "float-overflow"],
    )
    def test_json_python_refuses_or_only_python_accepts_is_invalid_json(self, tmp_path, text, reason):
        # #165: these crashed with a traceback (the first two) or reached the size check (the rest).
        code, out = self._run(tmp_path, text)
        assert (code, out) == (1, {"success": False, "error": f"Invalid JSON: {reason}"})

    def test_a_float_that_overflows_is_not_printed_as_infinity(self, tmp_path):
        # #165: a theme is printed unchanged, so 1e400 came back as the non-JSON token Infinity.
        path = tmp_path / "in.json"
        path.write_text(json.dumps({**CAT, "theme": {"x": 0}}).replace('"x": 0', '"x": 1e400'), encoding="utf-8")
        result = CliRunner().invoke(cli, ["import-grid", str(path)])
        assert result.exit_code == 1
        assert "Infinity" not in result.output
        assert json.loads(result.output) == {"success": False, "error": "Invalid JSON: the number 1e400 is out of range"}

    def test_a_long_overflowing_float_is_quoted_cut_short(self, tmp_path):
        # A float has no digit limit, so the refused text can be as long as the file; the message is not.
        code, out = self._run(tmp_path, '{"size": ' + "9" * 5000 + '.0, "grid": []}')
        assert (code, out) == (1, {"success": False, "error": "Invalid JSON: the number " + "9" * 20 + "... is out of range"})

    def test_finite_numbers_still_read(self, tmp_path):
        code, out = self._run(tmp_path, json.dumps({**CAT, "theme": {"x": 1.5e300, "y": -7}}))
        assert (code, out["theme"]) == (0, {"x": 1.5e300, "y": -7})

    def test_a_file_that_is_not_utf8_exits_one(self, tmp_path):
        path = tmp_path / "in.json"
        path.write_bytes(b"\xff\xfe{")
        result = CliRunner().invoke(cli, ["import-grid", str(path)])
        out = json.loads(result.output)
        assert (result.exit_code, out["success"]) == (1, False)
        assert out["error"].startswith("Cannot read ")


class TestExportJsonCommand:
    def _input(self, tmp_path, doc):
        path = tmp_path / "in.json"
        path.write_text(json.dumps(doc))
        return str(path)

    def test_stdout_holds_only_the_document(self, tmp_path):
        src = self._input(tmp_path, {**CAT, "clues": {"0,0,across": {"text": "Feline", "answer": "CAT"}}})
        result = CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", "-", "--allow-nonstandard"])
        assert result.exit_code == 0, result.output
        assert json.loads(result.output) == {
            "size": 3,
            "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]],
            "numbering": {"0,0": 1, "0,2": 2, "2,0": 3},
            "clues": {"0,0,across": {"text": "Feline", "answer": "CAT"}},
        }

    def test_an_input_with_no_clues_exports_an_empty_map(self, tmp_path):
        src = self._input(tmp_path, CAT)
        result = CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", "-", "--allow-nonstandard"])
        assert json.loads(result.output)["clues"] == {}

    def test_writes_a_file_with_o(self, tmp_path):
        src = self._input(tmp_path, CAT)
        out = tmp_path / "out.json"
        result = CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", str(out), "--allow-nonstandard"])
        assert result.exit_code == 0, result.output
        assert json.loads(out.read_text())["size"] == 3
        assert "Exported to JSON" in result.output

    def test_the_written_file_imports_back_unchanged(self, tmp_path):
        """Round trip: what export writes, import-grid accepts with the same size, grid and clues."""
        clues = {"0,0,across": {"text": "Feline", "answer": "CAT"}}
        src = self._input(tmp_path, {**CAT, "clues": clues})
        exported = CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", "-", "--allow-nonstandard"]).output
        doc = read_grid_document(json.loads(exported))
        assert doc == {"size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]], "clues": clues}

    def test_an_invalid_clue_map_exits_one_with_the_message_on_stderr(self, tmp_path):
        # A real subprocess, not CliRunner: stdout and stderr must be read apart, and
        # CliRunner's way of splitting them differs across Click 8.1 and 8.2.
        src = self._input(tmp_path, {**CAT, "clues": {"9,9,across": {"text": "x", "answer": "Y"}}})
        cli_dir = Path(__file__).resolve().parents[2]
        result = subprocess.run(
            [sys.executable, str(cli_dir / "crossword"), "export", src, "--format", "json", "-o", "-", "--allow-nonstandard"],
            capture_output=True,
            text=True,
            cwd=cli_dir,
        )
        assert result.returncode == 1
        assert result.stdout == ""
        assert result.stderr.startswith('Error: Invalid clue "9,9,across"')

    def test_an_invalid_clue_map_exits_one_in_process(self, tmp_path):
        """The same refusal through CliRunner, so the branch is measured in-process too."""
        src = self._input(tmp_path, {**CAT, "clues": {"9,9,across": {"text": "x", "answer": "Y"}}})
        result = CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", "-", "--allow-nonstandard"])
        assert result.exit_code == 1
        assert 'Invalid clue "9,9,across"' in result.output

    def _export(self, tmp_path, doc):
        src = self._input(tmp_path, doc)
        return CliRunner().invoke(cli, ["export", src, "--format", "json", "-o", "-", "--allow-nonstandard"])

    def test_an_object_theme_is_written_last_and_unchanged(self, tmp_path):
        result = self._export(tmp_path, {**CAT, "theme": THEME})
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert "theme" in doc
        assert list(doc.keys()) == ["size", "grid", "numbering", "clues", "theme"]
        assert doc["theme"] == THEME

    def test_an_empty_object_theme_is_written_last(self, tmp_path):
        result = self._export(tmp_path, {**CAT, "theme": {}})
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert "theme" in doc
        assert list(doc.keys())[-1] == "theme"
        assert doc["theme"] == {}

    def test_theme_follows_the_clues_the_input_holds(self, tmp_path):
        clues = {"0,0,across": {"text": "Feline", "answer": "CAT"}}
        result = self._export(tmp_path, {**CAT, "clues": clues, "theme": THEME})
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert "theme" in doc
        assert list(doc.keys()) == ["size", "grid", "numbering", "clues", "theme"]
        assert doc["clues"] == clues
        assert doc["theme"] == THEME

    def test_an_input_with_no_theme_exports_no_theme_key(self, tmp_path):
        # Passes before the carry exists; fails if export emits a theme key of its own.
        result = self._export(tmp_path, CAT)
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert "theme" not in doc
        assert list(doc.keys()) == ["size", "grid", "numbering", "clues"]

    def test_a_theme_object_survives_export_then_import_grid(self, tmp_path):
        exported = self._export(tmp_path, {**CAT, "theme": THEME}).output
        doc = read_grid_document(json.loads(exported))
        assert "theme" in doc
        assert doc["theme"] == THEME

    @pytest.mark.parametrize("theme", NOT_A_THEME_OBJECT, ids=NOT_A_THEME_OBJECT_IDS)
    def test_a_theme_that_is_not_an_object_exits_one_with_the_message_on_stderr(self, tmp_path, theme):
        # A real subprocess, as for the invalid clue map: stdout and stderr must be read apart.
        src = self._input(tmp_path, {**CAT, "theme": theme})
        cli_dir = Path(__file__).resolve().parents[2]
        result = subprocess.run(
            [sys.executable, str(cli_dir / "crossword"), "export", src, "--format", "json", "-o", "-", "--allow-nonstandard"],
            capture_output=True,
            text=True,
            cwd=cli_dir,
        )
        assert result.returncode == 1, result.stdout
        assert THEME_REFUSAL in result.stderr
        assert result.stdout == ""

    @pytest.mark.parametrize("theme", NOT_A_THEME_OBJECT, ids=NOT_A_THEME_OBJECT_IDS)
    def test_a_theme_that_is_not_an_object_exits_one_in_process(self, tmp_path, theme):
        result = self._export(tmp_path, {**CAT, "theme": theme})
        assert result.exit_code == 1
        assert THEME_REFUSAL in result.output

    def test_theme_cells_are_written_last_sorted_each_once(self, tmp_path):
        result = self._export(tmp_path, {"theme_cells": MARKS, **MARKABLE, "theme": THEME})
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert list(doc) == ["size", "grid", "numbering", "clues", "theme", "theme_cells"]
        assert doc["theme_cells"] == SORTED_MARKS
        assert doc["theme"] == THEME

    def test_theme_cells_follow_the_clues_when_there_is_no_theme(self, tmp_path):
        result = self._export(tmp_path, {"theme_cells": MARKS, **MARKABLE})
        assert result.exit_code == 0, result.output
        doc = json.loads(result.output)
        assert list(doc) == ["size", "grid", "numbering", "clues", "theme_cells"]
        assert doc["theme_cells"] == SORTED_MARKS

    def test_an_input_with_no_theme_cells_exports_no_theme_cells_key(self, tmp_path):
        result = self._export(tmp_path, MARKABLE)
        assert result.exit_code == 0, result.output
        assert "theme_cells" not in json.loads(result.output)

    def test_exported_theme_cells_import_back_the_same(self, tmp_path):
        exported = self._export(tmp_path, {**MARKABLE, "theme_cells": MARKS})
        assert exported.exit_code == 0, exported.output
        doc = read_grid_document(json.loads(exported.output))
        assert "theme_cells" in doc
        assert [list(pair) for pair in doc["theme_cells"]] == SORTED_MARKS

    @pytest.mark.parametrize("file_format", ["json", "html"])
    @pytest.mark.parametrize("value", [MARKS, []], ids=["marks", "empty-list"])
    def test_theme_cells_that_break_no_rule_are_not_refused(self, tmp_path, file_format, value):
        src = self._input(tmp_path, {**MARKABLE, "theme_cells": value})
        out = tmp_path / "out"
        result = CliRunner().invoke(cli, ["export", src, "-f", file_format, "-o", str(out), "--allow-nonstandard"])
        assert result.exit_code == 0, result.output
        assert out.exists()

    @pytest.mark.parametrize("file_format", ["json", "html"])
    @_each_bad_theme_cells()
    def test_bad_theme_cells_are_refused_by_both_export_formats(self, tmp_path, file_format, value, message):
        src = self._input(tmp_path, {**MARKABLE, "theme_cells": value})
        out = tmp_path / "out"
        result = CliRunner().invoke(cli, ["export", src, "-f", file_format, "-o", str(out), "--allow-nonstandard"])
        assert result.exit_code == 1, result.output
        assert result.output.strip() == f"Error: {message}"
        assert not out.exists()

    @pytest.mark.parametrize("file_format", ["json", "html"])
    def test_a_theme_cells_refusal_is_on_stderr_alone(self, tmp_path, file_format):
        # A real subprocess: stdout and stderr must be read apart.
        value, message = BAD_THEME_CELLS["black"]
        src = self._input(tmp_path, {**MARKABLE, "theme_cells": value})
        cli_dir = Path(__file__).resolve().parents[2]
        result = subprocess.run(
            [sys.executable, str(cli_dir / "crossword"), "export", src, "-f", file_format, "-o", "-", "--allow-nonstandard"],
            capture_output=True,
            text=True,
            cwd=cli_dir,
        )
        assert result.returncode == 1, result.stdout
        assert result.stderr.strip() == f"Error: {message}"
        assert result.stdout == ""

    def test_html_is_still_the_default_format(self, tmp_path):
        src = self._input(tmp_path, CAT)
        out = tmp_path / "out.html"
        result = CliRunner().invoke(cli, ["export", src, "-o", str(out), "--allow-nonstandard"])
        assert result.exit_code == 0, result.output
        assert "Exported to HTML" in result.output
        assert out.read_text().lstrip().lower().startswith("<!doctype html")


class TestExportHtmlCommand:
    """The puzzle page and the solution page (printing plan of 2026-12-19)."""

    CLUES = {"0,0,across": {"text": "Feline", "answer": "CAT"}, "0,0,down": {"text": "Old one", "answer": "COW"}}
    WARNINGS = ["Warning: No clue: 3 Across, 2 Down.", "Warning: Clue written for other letters: 1 Down."]

    def _run(self, tmp_path, doc, *options):
        """A real subprocess: stdout and stderr read apart under any Click version."""
        path = tmp_path / "in.json"
        path.write_text(json.dumps(doc))
        cli_dir = Path(__file__).resolve().parents[2]
        return subprocess.run(
            [sys.executable, str(cli_dir / "crossword"), "export", str(path), "--allow-nonstandard", *options],
            capture_output=True,
            text=True,
            cwd=cli_dir,
        )

    def test_the_puzzle_page_goes_to_stdout_and_the_warnings_to_stderr(self, tmp_path):
        result = self._run(tmp_path, {**CAT, "clues": self.CLUES}, "-f", "html", "-o", "-")
        assert result.returncode == 0, result.stderr
        assert result.stdout.startswith("<!DOCTYPE html>")
        assert result.stdout.rstrip().endswith("</html>")
        assert "Feline" in result.stdout and "Old one" in result.stdout
        assert 'class="letter"' not in result.stdout
        assert result.stderr.splitlines() == self.WARNINGS

    def test_the_solution_page_has_the_letters_and_no_warning(self, tmp_path):
        result = self._run(tmp_path, {**CAT, "clues": self.CLUES}, "--solution", "-o", "-")
        assert result.returncode == 0, result.stderr
        assert result.stdout.count('class="letter"') == 3
        assert "Feline" not in result.stdout
        assert result.stderr == ""

    def _page(self, tmp_path, doc, *options):
        src = tmp_path / "in.json"
        src.write_text(json.dumps(doc))
        result = CliRunner().invoke(
            cli, ["export", str(src), "-o", str(tmp_path / "out.html"), "--allow-nonstandard", *options]
        )
        assert result.exit_code == 0, result.output
        return (tmp_path / "out.html").read_text()

    @pytest.mark.parametrize(
        "theme,options,heading",
        [
            ({"title": "Night Out", "entries": []}, [], "Night Out"),
            ({"title": "Night Out", "entries": []}, ["--title", "Mine"], "Mine"),
            ({"title": "  ", "entries": []}, [], "Crossword Puzzle"),
            ({"title": 7, "entries": []}, [], "Crossword Puzzle"),
            ({"entries": []}, [], "Crossword Puzzle"),
        ],
        ids=["theme-title", "option-wins", "blank", "not-text", "no-title"],
    )
    def test_the_heading(self, tmp_path, theme, options, heading):
        assert f"<h1>{heading}</h1>" in self._page(tmp_path, {**CAT, "theme": theme}, *options)

    def test_the_heading_without_a_theme(self, tmp_path):
        assert "<h1>Crossword Puzzle</h1>" in self._page(tmp_path, CAT)

    @pytest.mark.parametrize(
        "extra,message",
        [
            ({"clues": {"9,9,across": {"text": "x", "answer": "Y"}}}, 'Invalid clue "9,9,across"'),
            ({"theme": []}, THEME_REFUSAL),
        ],
        ids=["clues", "theme"],
    )
    def test_what_json_refuses_html_refuses(self, tmp_path, extra, message):
        src = tmp_path / "in.json"
        src.write_text(json.dumps({**CAT, **extra}))
        out = tmp_path / "out.html"
        result = CliRunner().invoke(cli, ["export", str(src), "-o", str(out), "--allow-nonstandard"])
        assert result.exit_code == 1
        assert message in result.output
        assert not out.exists()

    def test_solution_is_refused_with_json(self, tmp_path):
        src = tmp_path / "in.json"
        src.write_text(json.dumps(CAT))
        result = CliRunner().invoke(cli, ["export", str(src), "-f", "json", "--solution", "-o", "-", "--allow-nonstandard"])
        assert result.exit_code == 2
        assert "--solution is only for html" in result.output
