"""
Unit tests for HTML exporter.

Regression tests for the template-interpolation bug where the page header
was never .format()-ed, leaving literal '{title}' and invalid '{{...}}' CSS
in the exported HTML.
"""

import json
import re

import pytest
from click.testing import CliRunner
from src.core.grid import Grid
from src.core.numbering import GridNumbering
from src.export.html_exporter import HTMLExporter, clue_warnings

from cli.src.cli import cli

CLUES = {"0,0,across": {"text": "Feline", "answer": "CAT"}, "0,0,down": {"text": "Letter <3> & on", "answer": "C??????????"}}


@pytest.fixture
def grid():
    """A simple 11x11 grid with some letters and black squares."""
    g = Grid(11)
    g.set_black_square(0, 3)  # symmetric partner (10, 7) added automatically
    g.set_letter(0, 0, "C")
    g.set_letter(0, 1, "A")
    g.set_letter(0, 2, "T")
    return g


class TestHTMLExporterTemplate:
    """Test that the HTML template is fully interpolated."""

    def test_title_is_interpolated(self, grid):
        """The --title value must appear in <title> and <h1>."""
        html = HTMLExporter.export(grid, title="My Puzzle")

        assert "<title>My Puzzle</title>" in html
        assert "<h1>My Puzzle</h1>" in html

    def test_no_literal_placeholders_remain(self, grid):
        """Regression: output must not contain un-formatted placeholders."""
        html = HTMLExporter.export(grid, title="My Puzzle")

        assert "{title}" not in html
        assert "{grid.size}" not in html
        assert "{{" not in html
        assert "}}" not in html

    def test_css_uses_grid_size(self, grid):
        """The CSS grid template must use the actual grid size."""
        html = HTMLExporter.export(grid, title="My Puzzle")

        assert "repeat(11, " in html

    def test_default_title(self, grid):
        """Default title is used when none is given."""
        html = HTMLExporter.export(grid)

        assert "<title>Crossword Puzzle</title>" in html

    def test_title_is_html_escaped(self, grid):
        """HTML-special characters in the title must be escaped."""
        html = HTMLExporter.export(grid, title="Cats & <Dogs>")

        assert "Cats &amp; &lt;Dogs&gt;" in html
        assert "<Dogs>" not in html


class TestHTMLExporterContent:
    """Test that grid content still renders correctly."""

    def test_black_cells_rendered(self, grid):
        """Black squares appear as .cell.black divs."""
        html = HTMLExporter.export(grid)

        assert html.count('<div class="cell black"></div>') == 2  # (0,3) + (10,7)

    def test_solution_shows_the_letters(self, grid):
        html = HTMLExporter.export(grid, solution=True)

        assert re.findall(r'class="letter">(.)<', html) == ["C", "A", "T"]

    def test_puzzle_page_holds_no_letter(self, grid):
        html = HTMLExporter.export(grid, clues=CLUES)

        assert 'class="letter"' not in html
        assert "CAT" not in html

    @pytest.mark.parametrize("solution", [False, True])
    def test_each_square_holds_its_own_number(self, grid, solution):
        cells = re.findall(r'<div class="cell(?: black)?">(.*?)</div>', HTMLExporter.export(grid, solution=solution))
        printed = {}
        for i, cell in enumerate(cells):
            number = re.search(r'class="number">(\d+)<', cell)
            if number:
                printed[divmod(i, 11)] = int(number.group(1))

        assert len(cells) == 121
        assert printed == GridNumbering.auto_number(grid)

    def test_export_to_file(self, grid, tmp_path):
        """export_to_file writes the same interpolated HTML."""
        out = tmp_path / "puzzle.html"
        HTMLExporter.export_to_file(grid, str(out), title="File Test")

        content = out.read_text(encoding="utf-8")
        assert "<title>File Test</title>" in content
        assert "{title}" not in content
        assert "{{" not in content


def _printed(html):
    """{heading: [(number, text), ...]} as the page lists its clues."""
    found = {}
    for heading, body in re.findall(r"<h2>(\w+)</h2>(.*?)</section>", html, re.S):
        found[heading] = [(int(n), t) for n, t in re.findall(r'<p class="clue"><b>(\d+)</b> ?(.*?)</p>', body)]
    return found


class TestClues:
    def test_each_clue_is_under_its_heading_and_number(self, grid):
        printed = _printed(HTMLExporter.export(grid, clues=CLUES))

        assert (1, "Feline") in printed["Across"]
        assert (1, "Letter &lt;3&gt; &amp; on") in printed["Down"]

    def test_every_entry_is_listed_in_number_order_with_or_without_a_clue(self, grid):
        printed = _printed(HTMLExporter.export(grid, clues=CLUES))
        slots = grid.get_word_slots(min_length=2)

        for heading in ("Across", "Down"):
            numbers = [n for n, _ in printed[heading]]
            assert numbers == sorted(numbers)
            assert len(numbers) == sum(s["direction"] == heading.lower() for s in slots)
        assert printed["Across"][1][1] == ""

    def test_a_stale_clue_is_printed_as_written(self, grid):
        clues = {"0,0,across": {"text": "Farm animal", "answer": "COW"}}

        assert (1, "Farm animal") in _printed(HTMLExporter.export(grid, clues=clues))["Across"]

    def test_an_orphaned_clue_is_not_printed(self, grid):
        clues = {"0,1,across": {"text": "Nowhere", "answer": "AT"}}

        assert "Nowhere" not in HTMLExporter.export(grid, clues=clues)

    def test_the_solution_page_lists_no_clues(self, grid):
        html = HTMLExporter.export(grid, clues=CLUES, solution=True)

        assert _printed(html) == {}
        assert "Feline" not in html

    def test_the_page_is_ascii_so_no_output_encoding_can_damage_it(self, grid):
        clues = {"0,0,across": {"text": "Caf\u00e9 \u201ccat\u201d", "answer": "CAT"}}
        html = HTMLExporter.export(grid, title="No\u00ebl", clues=clues)

        assert html.isascii()
        assert "Caf&#233; &#8220;cat&#8221;" in html

    def test_black_squares_ask_to_be_printed(self, grid):
        rule = re.search(r"\.black \{([^}]*)\}", HTMLExporter.export(grid)).group(1)

        assert re.search(r"(?<!-)print-color-adjust: exact", rule)
        assert "-webkit-print-color-adjust: exact" in rule


class TestClueWarnings:
    @pytest.fixture
    def small(self):
        return Grid.from_dict({"size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]}, strict_size=False)

    def test_no_warning_when_every_entry_has_a_current_clue(self, small):
        clues = {
            "0,0,across": {"text": "a", "answer": "CAT"},
            "2,0,across": {"text": "b", "answer": "???"},
            "0,0,down": {"text": "c", "answer": "C??"},
            "0,2,down": {"text": "d", "answer": "T??"},
        }

        assert clue_warnings(small, clues) == []

    def test_each_kind_names_its_entries(self, small):
        clues = {
            "0,0,across": {"text": "a", "answer": "COW"},
            "0,0,down": {"text": "c", "answer": "C??"},
            "0,1,down": {"text": "d", "answer": "AXE"},
        }

        assert clue_warnings(small, clues) == [
            "No clue: 3 Across, 2 Down.",
            "Clue written for other letters: 1 Across.",
            "Not printed, its entry is gone: the clue for AXE.",
        ]


class TestContainsAnswerWarning:
    """Plan 2026-12-22-clue-checks, point 5."""

    # CAT / O#O / WEB: 1 Across CAT, 3 Across WEB, 1 Down COW, 2 Down TOB.
    ROWS = [["C", "A", "T"], ["O", "#", "O"], ["W", "E", "B"]]
    CLEAN = {
        "0,0,across": {"text": "Feline", "answer": "CAT"},
        "2,0,across": {"text": "Spider home", "answer": "WEB"},
        "0,0,down": {"text": "Farm animal", "answer": "COW"},
        "0,2,down": {"text": "Short bus", "answer": "TOB"},
    }

    @pytest.fixture
    def full(self):
        return Grid.from_dict({"size": 3, "grid": self.ROWS}, strict_size=False)

    def test_the_flagged_entries_are_named_across_first_in_number_order(self, full):
        flagged = {
            "0,2,down": {"text": "A tob", "answer": "TOB"},
            "2,0,across": {"text": "Web page", "answer": "WEB"},
            "0,0,across": {"text": "A cat", "answer": "CAT"},
        }

        assert clue_warnings(full, {**self.CLEAN, **flagged}) == ["Clue contains its answer: 1 Across, 3 Across, 2 Down."]

    def test_no_sentence_until_a_clue_contains_its_answer(self, full):
        assert clue_warnings(full, self.CLEAN) == []

        flagged = {**self.CLEAN, "0,0,down": {"text": "One cow", "answer": "COW"}}

        assert clue_warnings(full, flagged) == ["Clue contains its answer: 1 Down."]

    def test_it_comes_after_other_letters_and_before_gone_entries(self, full):
        clues = {
            "0,1,down": {"text": "Axe", "answer": "AXE"},
            "2,0,across": {"text": "Web page", "answer": "WEB"},
            "0,0,across": {"text": "A cat", "answer": "COW"},
            "0,0,down": {"text": "Farm animal", "answer": "COW"},
        }

        assert clue_warnings(full, clues) == [
            "No clue: 2 Down.",
            "Clue written for other letters: 1 Across.",
            "Clue contains its answer: 1 Across, 3 Across.",
            "Not printed, its entry is gone: the clue for AXE.",
        ]

    def test_the_command_prints_it_for_the_puzzle_page_and_not_for_the_solution(self, tmp_path):
        path = tmp_path / "in.json"
        flagged = {**self.CLEAN, "0,0,across": {"text": "A cat", "answer": "CAT"}}
        path.write_text(json.dumps({"size": 3, "grid": self.ROWS, "clues": flagged}))
        args = ["export", str(path), "--allow-nonstandard", "-o"]

        puzzle = CliRunner().invoke(cli, [*args, str(tmp_path / "puzzle.html")])
        solution = CliRunner().invoke(cli, [*args, str(tmp_path / "solution.html"), "--solution"])

        assert (puzzle.exit_code, solution.exit_code) == (0, 0), puzzle.output + solution.output
        assert "Warning: Clue contains its answer: 1 Across." in puzzle.output
        assert "contains its answer" not in solution.output
        assert "contains its answer" not in (tmp_path / "solution.html").read_text()
