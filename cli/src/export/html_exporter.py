"""
Printable HTML pages for a crossword: the puzzle (empty grid and clues) and its solution.

Sub-project 2 of the clue-authoring spec (section 0), "Export with clues (HTML first)".
"""

from html import escape
from typing import Dict, List, Optional, Tuple

from ..core.clues import clue_checks, clue_statuses
from ..core.grid import Grid
from ..core.numbering import GridNumbering

ClueMap = Dict[str, Dict[str, str]]

DEFAULT_TITLE = "Crossword Puzzle"

# The grid is drawn with borders and real text, so only the black squares need a background
# to print; browsers drop backgrounds by default, and print-color-adjust keeps these.
_STYLE = """
        @page { margin: 12mm; }
        body { max-width: 186mm; margin: 8mm auto; font-family: Georgia, "Times New Roman", serif; color: #000; }
        h1 { margin: 0 0 4mm; text-align: center; font-size: 16pt; }
        .grid {
            display: grid; grid-template-columns: repeat(SIZE, CELL); width: max-content; margin: 0 auto 5mm;
            border: solid #000; border-width: 1.5px 0.5px 0.5px 1.5px;
        }
        .cell { box-sizing: border-box; position: relative; height: CELL; border: solid #000; border-width: 0 1px 1px 0; }
        .black { background: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .number { position: absolute; top: 0.3mm; left: 0.5mm; font: 6pt/1 Arial, sans-serif; }
        .letter { display: block; padding-top: 1.4mm; text-align: center; font: bold 12pt/LINE Arial, sans-serif; }
        .clues { column-count: 3; column-gap: 5mm; font-size: 9pt; line-height: 1.2; }
        section + section { margin-top: 2mm; }
        h2 { margin: 0 0 1mm; font-size: 10.5pt; break-after: avoid; }
        .clue { margin: 0 0 0.6mm; padding-left: 6mm; text-indent: -6mm; break-inside: avoid; overflow-wrap: anywhere; }
        .clue b { display: inline-block; min-width: 5mm; margin-right: 1mm; text-indent: 0; }
        @media print { body { margin: 0; } }
"""


def _entries(grid: Grid) -> List[Tuple[int, str, str]]:
    """(number, direction, clue key) of every entry, across first, each direction in number order."""
    numbering = GridNumbering.auto_number(grid)
    entries = [
        (numbering[(s["row"], s["col"])], s["direction"], f'{s["row"]},{s["col"]},{s["direction"]}')
        for s in grid.get_word_slots(min_length=2)
    ]
    return sorted(entries, key=lambda e: (e[1], e[0]))


def clue_warnings(grid: Grid, clues: ClueMap) -> List[str]:
    """
    One sentence per kind of clue problem on the puzzle page, naming the entries.

    The page is printed all the same (Arthur, 2026-12-19): an entry without a clue keeps its
    number, a clue written for other letters or containing its answer (plan
    2026-12-22-clue-checks, point 5) is printed as it is, and a clue whose entry is gone is
    left out. `clues` must be validated.
    """
    statuses = clue_statuses(grid, clues)
    flagged = clue_checks(grid, clues)["contains_answer"]
    entries = _entries(grid)

    def names(wanted: Optional[str]) -> str:
        return ", ".join(f"{n} {direction.capitalize()}" for n, direction, key in entries if statuses.get(key) == wanted)

    containing = ", ".join(f"{n} {direction.capitalize()}" for n, direction, key in entries if key in flagged)
    gone = ", ".join(clues[key]["answer"] for key in clues if statuses[key] == "orphaned")
    found = [
        ("No clue: {}.", names(None)),
        ("Clue written for other letters: {}.", names("stale")),
        ("Clue contains its answer: {}.", containing),
        ("Not printed, its entry is gone: the clue for {}.", gone),
    ]
    return [sentence.format(which) for sentence, which in found if which]


class HTMLExporter:
    """Export crossword grids to HTML format."""

    @staticmethod
    def export(grid: Grid, title: str = DEFAULT_TITLE, clues: Optional[ClueMap] = None, solution: bool = False) -> str:
        """
        One printable page.

        Args:
            grid: Grid to export
            title: Puzzle title
            clues: Validated clue map, for the puzzle page
            solution: True for the solution page: the letters, and no clues

        Returns:
            HTML string, ASCII only: every other character is written as a reference, so
            the encoding of a file or a pipe cannot change it
        """
        numbering = GridNumbering.auto_number(grid)
        heading = escape(f"{title}: solution" if solution else title)
        cell_mm = min(7.5, 160 / grid.size)
        style = _STYLE.replace("SIZE", str(int(grid.size))).replace("CELL", f"{cell_mm:.2f}mm")
        style = style.replace("LINE", f"{cell_mm - 1.4:.2f}mm")

        lines = [
            "<!DOCTYPE html>",
            '<html lang="en">',
            "<head>",
            '    <meta charset="UTF-8">',
            '    <meta name="viewport" content="width=device-width, initial-scale=1.0">',
            f"    <title>{heading}</title>",
            f"    <style>{style}    </style>",
            "</head>",
            "<body>",
            f"    <h1>{heading}</h1>",
            '    <div class="grid">',
        ]
        for row in range(grid.size):
            for col in range(grid.size):
                if grid.is_black(row, col):
                    lines.append('        <div class="cell black"></div>')
                    continue
                number = numbering.get((row, col))
                letter = grid.get_cell(row, col)
                inside = f'<span class="number">{number}</span>' if number else ""
                if solution and letter != ".":
                    inside += f'<span class="letter">{letter}</span>'
                lines.append(f'        <div class="cell">{inside}</div>')
        lines.append("    </div>")

        if not solution:
            entries = _entries(grid)
            lines.append('    <div class="clues">')
            for direction in ("across", "down"):
                lines.append(f"        <section><h2>{direction.capitalize()}</h2>")
                for number, entry_direction, key in entries:
                    if entry_direction == direction:
                        text = escape((clues or {}).get(key, {}).get("text", ""))
                        lines.append(f'            <p class="clue"><b>{number}</b> {text}</p>')
                lines.append("        </section>")
            lines.append("    </div>")

        lines += ["</body>", "</html>", ""]
        return "\n".join(lines).encode("ascii", "xmlcharrefreplace").decode("ascii")

    @staticmethod
    def export_to_file(
        grid: Grid, filepath: str, title: str = DEFAULT_TITLE, clues: Optional[ClueMap] = None, solution: bool = False
    ) -> None:
        """Write `export`'s page to `filepath`."""
        with open(filepath, "w", encoding="utf-8") as f:
            f.write(HTMLExporter.export(grid, title, clues, solution))
