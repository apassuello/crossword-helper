#!/usr/bin/env python3
"""
Start the backend with a stand-in for the Anthropic API, to try the theme assistant without a key or a bill.

Each reply is the same few sentences, a word at a time. Needs requirements-assistant.txt. PORT
overrides 5000, for this script and for the dev server alike.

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


def answer(body):
    asked = body["messages"][-1]["content"][0]["text"]
    text = f"This is the stand-in, not Claude.\n\nYou wrote: {asked}\nMessages in this conversation: {len(body['messages'])}."
    return reply(*re.findall(r"\S+\s*", text), pause=SECONDS_PER_WORD)


def main():
    os.environ["ANTHROPIC_API_KEY"] = "stand-in"
    loop.open_client = StandIn(answer).client
    create_app().run(host="localhost", port=int(os.environ.get("PORT") or "5000"))


if __name__ == "__main__":
    main()
