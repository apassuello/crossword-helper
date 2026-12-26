#!/usr/bin/env python3
"""
Start the backend with a stand-in for the Anthropic API, to try the theme assistant without a key or a bill.

The replies are canned, a word at a time; the tools they call are the real ones. A message that holds
"move" has the grid looked at and its first black square moved one square to the right in a try, one that
holds "black squares" has the grid looked at and three squares of its first rows tried, one that holds "area"
has the area chosen on the grid searched for fills (its first three rows and four columns with none chosen),
one that holds "place" has the theme words off the grid looked for and the best place of the first two tried,
one that holds "note" has a note opened, one that holds "entries" has the word lists searched and two entries
proposed, one that holds "slow" gets an answer that falls silent, to be stopped or to be ended by the app, one
that holds "fail" gets the API's "overloaded", and any other is repeated. The turn of Black squares holds "black
squares", that of Fill this area "area" and that of any other command button "note". A reply that follows a
look-up comes as the API's did (chat plan, "Found by step 4"): its thinking, a silence, then its whole text at once. When the
app ends a reply early, the time is printed. Needs requirements-assistant.txt. PORT overrides 5000, for this
script and for the dev server alike.

Usage:
    python scripts/assistant_stand_in.py        # then, in another terminal: npm run dev
"""

import json
import os
import re
import sys
import threading
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.app import create_app  # noqa: E402
from backend.assistant import loop  # noqa: E402
from backend.tests.assistant_stand_in import HOLD, StandIn, reply  # noqa: E402

SECONDS_PER_WORD = 0.25
SECONDS_BEFORE_A_WHOLE_REPLY = 6
# One block, shown until the text's first word: six seconds after a look-up.
THINKING = [["This is the stand-in's thinking, ", "and it is as canned as the answer."]]


def _move(looked):
    """The try of the turn "move": the first black square of the grid looked at is opened, the square after it blacked."""
    for row, line in enumerate(looked["rows"], start=1):
        col = line.find("#") + 1
        if col:
            after = [{"row": row, "col": col + 1}] if col < len(line) else []
            return [("grid_report", {"squares": after, "open": [{"row": row, "col": col}], "swap": []})]
    return [("grid_report", {"squares": [], "open": [], "swap": []})]


def _fill(state):
    """The search of the turn "area": the rectangle the grid's state names, sent with the message."""
    chosen = re.search(r"Area chosen on the grid: rows? (\d+)(?: to (\d+))?, columns? (\d+)(?: to (\d+))?", str(state))
    top, bottom, left, right = chosen.groups() if chosen else (1, 3, 1, 4)
    corners = {
        "top_left": {"row": int(top), "col": int(left)},
        "bottom_right": {"row": int(bottom or top), "col": int(right or left)},
    }
    return [("search_area", {**corners, "keep": [], "without": []})]


def _place(found):
    """The try of the turn "place": the best place of each of the first two words that have one."""
    placed = [(word["text"], word["places"][0]) for word in found.get("words", []) if word["places"]][:2]
    where = [{"word": text, **{key: place[key] for key in ("row", "col", "direction")}} for text, place in placed]
    return [("try_places", {"places": where})]


# A turn is the rounds of one answer: the text of each and its tool calls, or a function that makes the calls
# from the result of the round before, or in the first round from the grid's state.
TURNS = {
    "move": [
        (["Let me look at your grid."], [("grid_report", {"squares": [], "open": [], "swap": []})]),
        (["Now I move its first black square one square to the right."], _move),
        (["This is the stand-in, not Claude. The move it tried is below."], []),
    ],
    "black squares": [
        (["Let me look at your grid."], [("grid_report", {"squares": [], "open": [], "swap": []})]),
        (
            ["Now I try three squares."],
            [("grid_report", {"squares": [{"row": row, "col": 5} for row in (1, 2, 3)], "open": [], "swap": []})],
        ),
        (["This is the stand-in, not Claude. The squares it tried are below."], []),
    ],
    "place": [
        (["Let me look for places."], [("theme_places", {})]),
        (["Now I try the best of them."], _place),
        (["This is the stand-in, not Claude. The places it tried are below."], []),
    ],
    "area": [
        (["Let me search that area."], _fill),
        (["This is the stand-in, not Claude. The fills it found are below."], []),
    ],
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
    if "fail" in asked.lower():
        return 529, {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}}
    if "slow" in asked.lower():
        return [*reply("This is the stand-in, ", "not Claude. ", "Stop me.", pause=SECONDS_PER_WORD)[:-3], HOLD]
    echo = f"This is the stand-in, not Claude.\n\nYou wrote: {asked}\nMessages in this conversation: {len(messages)}."
    turn = next((turn for word, turn in TURNS.items() if word in asked.lower()), [([echo], [])])
    rounds_before = (len(messages) - 1 - asked_at) // 2
    (text,), tools = turn[rounds_before]
    if callable(tools):
        given = messages[-1]["content"][-1]
        tools = tools(json.loads(given["content"]) if rounds_before else given["text"])
    if rounds_before:
        return reply(text, tools=tools, pause=SECONDS_BEFORE_A_WHOLE_REPLY, thinking=THINKING)
    return reply(*re.findall(r"\S+\s*", text), tools=tools, pause=SECONDS_PER_WORD, thinking=THINKING)


def say_when_a_reply_is_ended(stand_in):
    while stand_in.client_left.wait():
        stand_in.client_left.clear()
        print(f"{datetime.now():%H:%M:%S.%f} the app ended the model's reply", flush=True)


def main():
    os.environ["ANTHROPIC_API_KEY"] = "stand-in"
    stand_in = StandIn(answer)
    threading.Thread(target=say_when_a_reply_is_ended, args=(stand_in,), daemon=True).start()
    loop.open_client = stand_in.client
    create_app().run(host="localhost", port=int(os.environ.get("PORT") or "5000"))


if __name__ == "__main__":
    main()
