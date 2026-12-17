#!/usr/bin/env python3
"""
Start the backend with a stand-in for the Anthropic API, to try the theme assistant without a key or a bill.

The replies are canned, a word at a time; the tools they call are the real ones. A message that holds
"note" has a note opened, one that holds "entries" has the word lists searched and two entries proposed,
and any other is repeated. Needs requirements-assistant.txt. PORT overrides 5000, for this script and for
the dev server alike.

Usage:
    python scripts/assistant_stand_in.py        # then, in another terminal: npm run dev
"""

import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.app import create_app  # noqa: E402
from backend.assistant import loop  # noqa: E402
from backend.tests.assistant_stand_in import StandIn, reply  # noqa: E402

SECONDS_PER_WORD = 0.25


TURNS = {
    "note": [
        (["Let me open the note on that."], [("read_note", {"name": "expand"})]),
        (["This is the stand-in, not Claude. The note is open above."], []),
    ],
    "entries": [
        (["Let me search the lists."], [("theme_find", {"word": "moon", "at": "start", "lengths": [9]})]),
        (["Now I check two of them."], [("theme_report", {"candidates": ["Moon Rocks", "Moonlit Walk"]})]),
        (["This is the stand-in, not Claude. Add the ones you like."], []),
    ],
}


def answer(body):
    """The reply to a request: the next one of the turn that the constructor's last message begins."""
    messages = body["messages"]
    asked_at = max(i for i, m in enumerate(messages) if m["role"] == "user" and m["content"][0]["type"] == "text")
    asked = messages[asked_at]["content"][0]["text"]
    echo = f"This is the stand-in, not Claude.\n\nYou wrote: {asked}\nMessages in this conversation: {len(messages)}."
    turn = next((turn for word, turn in TURNS.items() if word in asked.lower()), [([echo], [])])
    (text,), tools = turn[(len(messages) - 1 - asked_at) // 2]
    return reply(*re.findall(r"\S+\s*", text), tools=tools, pause=SECONDS_PER_WORD)


def main():
    os.environ["ANTHROPIC_API_KEY"] = "stand-in"
    loop.open_client = StandIn(answer).client
    create_app().run(host="localhost", port=int(os.environ.get("PORT") or "5000"))


if __name__ == "__main__":
    main()
