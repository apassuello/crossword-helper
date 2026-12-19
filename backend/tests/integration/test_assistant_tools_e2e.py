"""The theme assistant's tools on the real command (theme-assistant spec, section 4.6)."""

import json

from backend.assistant.tools import Tools
from backend.core.wordlist_resolver import theme_search_lists


def _tools(*texts):
    lists, _ = theme_search_lists(["comprehensive"])
    return Tools(15, {"entries": [{"text": text} for text in texts]}, lists, [["."] * 15 for _ in range(15)], [])


def test_the_candidates_follow_the_set_in_the_report():
    run = _tools("Solar Eclipse", "Moon River").run("theme_report", {"candidates": ["Moon Rocks", "Star Trek"]})
    assert run["failed"] is False
    assert [(e["text"], e["length"], e["status"]) for e in run["result"]["entries"]] == [
        ("Solar Eclipse", 12, "orphan"),
        ("Moon River", 9, "paired"),
        ("Moon Rocks", 9, "paired"),
        ("Star Trek", 8, "orphan"),
    ]


def test_a_search_is_capped_counts_what_it_cut_and_names_its_lists():
    run = _tools().run("theme_find", {"word": "moon", "at": "any", "lengths": []})
    result = run["result"]
    assert (run["failed"], len(result["results"]), result["truncated"]) == (False, 60, True)
    assert result["total"] > 60
    assert result["searched"][0] == "comprehensive"
    assert "/" not in json.dumps([[row["list"], row["lists"]] for row in result["results"]])


def test_a_refusal_of_the_command_is_a_failed_run():
    run = _tools().run("theme_find", {"word": "moon", "at": "any", "lengths": [2]})
    assert (run["failed"], run["summary"]) == (True, "--length must be a whole number from 3 to 21")
