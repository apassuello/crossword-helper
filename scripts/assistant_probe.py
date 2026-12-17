#!/usr/bin/env python3
"""
One real turn of the theme assistant against the Anthropic API, and a record of its shape.

Decision 33 (theme-assistant spec, section 6): the chat's stand-in for the model is built to this
record. Every run is billed. It needs Python 3.10 or later, requirements-assistant.txt and
ANTHROPIC_API_KEY, and sends at most MAX_REQUESTS requests.

Usage:
    ANTHROPIC_API_KEY=... python scripts/assistant_probe.py <record.json>
"""

import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.core.cli_adapter import get_adapter  # noqa: E402
from backend.core.wordlist_resolver import name_lists, theme_search_lists  # noqa: E402

MODEL = "claude-opus-5-5"
# This probe's values, not the chat's.
EFFORT = "medium"
MAX_TOKENS = 16000
MAX_REQUESTS = 4
DOLLARS_PER_MILLION = {"input_tokens": 4.0, "output_tokens": 20.0}

SIZE = 15
GIVEN = ["Solar Eclipse", "Moon River"]
MAX_CANDIDATES = 40
MAX_ROWS = 60

SYSTEM = (
    "You help a constructor build a crossword theme: state no length, pairing or word-list fact without a tool "
    "result behind it, and check every entry you propose with theme_report."
)
MESSAGE = (
    f"My grid is {SIZE}x{SIZE} and my theme set holds these two entries: {' and '.join(GIVEN)}. "
    "Find me two more phrases about the sky, one that could pair with each of them. "
    "Look in the word lists, and check both with the report before you answer."
)
TOOLS = [
    {
        "name": "theme_report",
        "description": (
            "Check theme entries. Runs the report on the constructor's set with the candidates added after it, and "
            "returns each entry's length and status, and the entries grouped by length. Call it for every entry you propose."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "candidates": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": f"The entries to check, at most {MAX_CANDIDATES}. Empty reports on the set alone.",
                }
            },
            "required": ["candidates"],
            "additionalProperties": False,
        },
    },
    {
        "name": "theme_find",
        "description": (
            "Search the constructor's word lists and the phrase list broda for entries that hold a word. Returns at "
            f"most {MAX_ROWS} rows, the total before that cap, and whether rows were cut."
        ),
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "word": {"type": "string", "description": "The word or phrase to look for."},
                "at": {"type": "string", "enum": ["start", "end", "any"], "description": "Where in the entry it stands."},
                "lengths": {
                    "type": "array",
                    "items": {"type": "integer"},
                    "description": "Keep only entries with these numbers of letters. Empty keeps every length.",
                },
            },
            "required": ["word", "at", "lengths"],
            "additionalProperties": False,
        },
    },
]

KEPT_STRINGS = {"type", "role", "name", "model", "stop_reason", "service_tier"}


def shape(value, key=None):
    """``value`` with every string replaced by its length, save the API's own words under KEPT_STRINGS."""
    if isinstance(value, dict):
        return {name: shape(item, name) for name, item in value.items()}
    if isinstance(value, list):
        return [shape(item) for item in value]
    if isinstance(value, str) and not (key in KEPT_STRINGS and re.fullmatch(r"[a-z0-9_.-]+", value)):
        return {"text_length": len(value)}
    return value


def event_name(event):
    """The event's type, with the type of the delta or block it carries after a dot."""
    part = event.get("delta") or event.get("content_block") or {}
    return f"{event['type']}.{part['type']}" if "type" in part else event["type"]


def run_tool(name, arguments):
    """The tool's answer, by the same calls as the routes. Section 4.6: no list path is in it."""
    if name == "theme_report":
        candidates = arguments["candidates"]
        if len(candidates) > MAX_CANDIDATES:
            return {"success": False, "error": f"At most {MAX_CANDIDATES} candidates"}
        entries = [{"text": text} for text in GIVEN + candidates]
        return get_adapter().theme_report({"size": SIZE, "theme": {"entries": entries}})
    lists, _ = theme_search_lists(["comprehensive"])
    answer = get_adapter().theme_find(
        arguments["word"], list(lists), at=arguments["at"], lengths=arguments["lengths"], max_results=MAX_ROWS
    )
    return name_lists(answer, lists)


def one_request(client, messages):
    """Send the conversation once. Returns the reply as plain JSON, and what the stream looked like."""
    events, first_of_each = [], {}
    with client.messages.stream(
        model=MODEL,
        max_tokens=MAX_TOKENS,
        output_config={"effort": EFFORT},
        system=SYSTEM,
        tools=TOOLS,
        messages=messages,
    ) as stream:
        for event in stream:
            seen = event.to_dict(mode="json")
            events.append(event_name(seen))
            first_of_each.setdefault(events[-1], shape(seen))
        reply = stream.get_final_message().to_dict(mode="json")
    return reply, {
        "events": events,
        "first_of_each_event": first_of_each,
        "blocks": [{"type": block["type"], "fields": sorted(block)} for block in reply["content"]],
        "stop_reason": reply["stop_reason"],
        "usage": shape(reply["usage"]),
    }


def run_turn(client, record_path):
    """One turn, its record written after every request so that a failure keeps what was paid for."""
    messages = [{"role": "user", "content": MESSAGE}]
    record = {"model": MODEL, "effort": EFFORT, "max_tokens": MAX_TOKENS, "requests": []}
    while len(record["requests"]) < MAX_REQUESTS:
        reply, seen = one_request(client, messages)
        record["requests"].append(seen)
        record_path.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")
        for block in reply["content"]:
            print(f"[{block['type']}]", block.get("text") or block.get("input") or "")
        if reply["stop_reason"] != "tool_use":
            break

        messages.append({"role": "assistant", "content": reply["content"]})
        results = []
        for block in reply["content"]:
            if block["type"] != "tool_use":
                continue
            answer = run_tool(block["name"], block["input"])
            print("    ->", json.dumps(answer, ensure_ascii=False)[:300])
            results.append(
                {
                    "type": "tool_result",
                    "tool_use_id": block["id"],
                    "content": json.dumps(answer, ensure_ascii=False),
                    "is_error": answer.get("success") is not True,
                }
            )
        messages.append({"role": "user", "content": results})
    return record


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python scripts/assistant_probe.py <record.json>")
    key = os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        sys.exit("ANTHROPIC_API_KEY is absent or empty: no request was sent.")

    import anthropic

    # No retries: each would be a request beyond MAX_REQUESTS.
    client = anthropic.Anthropic(api_key=key, max_retries=0)
    try:
        record = run_turn(client, Path(sys.argv[1]))
    except anthropic.APIStatusError as error:
        sys.exit(f"The API refused: {error.status_code} {error.type}: {error.message}")
    except anthropic.APIConnectionError:
        sys.exit("No connection to the API.")

    cost = 0.0
    for seen in record["requests"]:
        cost += sum(seen["usage"][name] * price for name, price in DOLLARS_PER_MILLION.items()) / 1_000_000
    print(f"{len(record['requests'])} requests, last stop {record['requests'][-1]['stop_reason']}, about ${cost:.4f}")


if __name__ == "__main__":
    main()
