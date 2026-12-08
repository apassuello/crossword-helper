"""Audit S6-3, S6-5 (docs/dev/audit/ledger.md): the integration helpers report
what the process or stream actually sent.

The helpers are test infrastructure, so a defect in them reads as a defect in
the code under test, or hides one.
"""

import json
import sys

import pytest

from backend.tests.integration.conftest import parse_sse_messages, run_cli_until_output

# Writes two lines in ONE flush, then stays alive: the second line is already
# in the pipe when the helper reads the first.
_TWO_LINES_THEN_WAIT = (
    "import sys, time; sys.stdout.write('Loading grid\\nLoaded 5 theme words\\n'); " "sys.stdout.flush(); time.sleep(30)"
)


def test_run_cli_until_output_sees_a_line_that_arrived_with_an_earlier_one():
    out = run_cli_until_output([sys.executable, "-c", _TWO_LINES_THEN_WAIT], "Loaded 5 theme words", timeout=5)
    assert "Loaded 5 theme words" in out


def test_run_cli_until_output_times_out_when_the_text_never_comes():
    with pytest.raises(TimeoutError):
        run_cli_until_output([sys.executable, "-c", _TWO_LINES_THEN_WAIT], "never printed", timeout=1)


def test_parse_sse_messages_reads_every_data_line():
    raw = b'data: {"status": "progress"}\n\ndata: {"status": "complete"}\n\n: heartbeat\n\n'
    assert parse_sse_messages(raw) == [{"status": "progress"}, {"status": "complete"}]


def test_parse_sse_messages_fails_on_a_data_line_that_is_not_json():
    raw = b"data: {\"status\": \"progress\"}\n\ndata: {'status': 'complete'}\n\n"
    with pytest.raises(json.JSONDecodeError):
        parse_sse_messages(raw)


def test_sse_parser_fixture_is_the_same_parser(sse_parser):
    assert sse_parser is parse_sse_messages


def test_parse_sse_messages_reads_a_data_line_without_the_optional_space():
    assert parse_sse_messages(b'data:{"status": "complete"}\n\n') == [{"status": "complete"}]


def test_parse_sse_messages_fails_on_a_non_json_line_without_the_space():
    with pytest.raises(json.JSONDecodeError):
        parse_sse_messages(b"data:not-json\n\n")
