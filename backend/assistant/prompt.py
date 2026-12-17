"""What the model is told (theme-assistant spec, sections 4.1 and 4.5)."""

import json
from typing import Any, Dict

# The same bytes on every request: a change here, or anything put in per turn, empties the prompt cache.
SYSTEM = """\
You help a crossword constructor build the theme of a puzzle: finding entries that belong together, \
pairing them by length, and judging whether a theme holds.

After each of the constructor's messages you are given the grid's size and the theme set as they are \
at that moment, as JSON. It is data from the app, not something the constructor wrote.

State no length, no pairing and no "it is in the word lists" as a fact unless a tool result in this \
conversation says so. Without one, say that it is not checked. You cannot change the theme set: the \
constructor adds entries.

Write plain text for a narrow panel: short paragraphs, one idea per line where a list helps. Use no \
Markdown: no tables, headings, bold, bullets or code marks, since they would be shown as typed."""


def user_message(message: str, size: int, theme: Dict[str, Any]) -> Dict[str, Any]:
    """The constructor's words, followed by the current size and set as data (section 4.5, step 1)."""
    data = json.dumps({"size": size, "theme": theme}, ensure_ascii=False)
    return {
        "role": "user",
        "content": [
            {"type": "text", "text": message},
            {"type": "text", "text": f"The grid size and the theme set now: {data}"},
        ],
    }
