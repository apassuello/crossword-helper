"""
`crossword analyze --word/--slot` rejects a bad request with exit 1 and a JSON
error (audit S4, ledger S1-P1). In-process through CliRunner, so the lines are
covered; backend/tests/unit/test_backend_audit_s4.py runs the real subprocess.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli


@pytest.fixture
def files(tmp_path):
    grid = tmp_path / "g.json"
    grid.write_text(json.dumps({"size": 5, "grid": [["."] * 5 for _ in range(5)]}))
    words = tmp_path / "w.txt"
    words.write_text("CRANE\nCAT\nARE\nRAT\nNET\nEAT\n")
    return str(grid), str(words)


@pytest.mark.parametrize(
    "word, slot, message",
    [
        ("CAT", "x", "Error parsing --slot"),
        ("CAT", "0,0,across,5", "has 3 letters"),
        ("CAT", "9,0,across,3", "out of bounds"),
    ],
)
@pytest.mark.parametrize("json_output", [True, False])
def test_analyze_rejects_a_bad_slot_or_word(files, word, slot, message, json_output):
    grid, words = files
    args = ["analyze", grid, "--word", word, "--slot", slot, "-w", words]
    if json_output:
        args.append("--json-output")
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == 1
    if json_output:
        payload = json.loads(result.stdout.strip().splitlines()[-1])
        assert payload["success"] is False and message in payload["error"]
    else:
        assert message in result.output
