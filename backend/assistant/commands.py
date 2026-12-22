"""The preset commands of the theme assistant (theme-assistant spec, section 4.6, Decision 22).

A command is a message kept here, beside the notes: the view sends its id, and the turn puts its text
before the constructor's own words. ``needs`` is what must be there for it to be sent: ``text`` in
the message, a theme ``set`` that is not empty, an entry that is set aside not being in it, a ``grid``
with a letter or a black square in it, or an ``area`` chosen on the grid. Each text sends the model to the
note of its name, which the turn puts in the message unless the conversation already holds it.
Decision 35: the text of Expand sets no limit on what the model may propose.
"""

from typing import Dict

COMMANDS: Dict[str, Dict[str, str]] = {
    "expand": {
        "label": "Expand",
        "needs": "text",
        "text": (
            "Expand the theme from the word or the category in the next lines: propose entries that belong "
            "with it. Follow the note expand."
        ),
    },
    "repair": {
        "label": "Repair",
        "needs": "set",
        "text": (
            "Repair the lengths of the theme set: say which entries need another entry of their length, and "
            "what would give them one. Follow the note repair."
        ),
    },
    "check": {
        "label": "Check",
        "needs": "set",
        "text": (
            "Check the theme set for consistency: say which entries break the rule the others follow, and "
            "how. Follow the note check."
        ),
    },
    "prune": {
        "label": "Prune",
        "needs": "set",
        "text": "Help me choose which entries of the theme set to keep. Follow the note prune.",
    },
    "placing-theme": {
        "label": "Place theme",
        "needs": "set",
        "text": (
            "Say where the entries of the theme set go in the grid and why, entry by entry, and how to put them "
            "there in the app. Follow the note placing-theme."
        ),
    },
    "black-squares": {
        "label": "Black squares",
        "needs": "grid",
        "text": (
            "Look at the grid as it is now and propose the next few black squares, with the reason for each. If "
            "nothing fits any more, say what to change first. Follow the note black-squares."
        ),
    },
    "fill-area": {
        "label": "Fill this area",
        "needs": "area",
        "text": (
            "Search the area chosen on the grid for fills, and say which one you would take and why, or what stands "
            "in the way. Follow the note fill-area."
        ),
    },
}
