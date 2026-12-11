"""Clue map: validation, key order, derived status, and the carry of the document's carried keys.

Implements Decision 2 (clue-authoring spec 0.1.4, section 1): a clue belongs
to its entry's start cell and direction and records the letters it was
written for, so changed letters make it stale and a destroyed entry makes it
orphaned.

Implements Decision 6 (clue-authoring spec 0.1.4, section 1): the CLI owns the
clue model, its validation and the authoritative status. The rules are spec
sections 3.1, 3.2 and 3.4.
"""

import re
from typing import Any, Dict, Tuple

from .grid import Grid

# Spec 3.1: the Unicode White_Space set, written out. str.strip() is not used:
# it also strips U+001C-U+001F, which this set excludes.
_WHITESPACE = frozenset(
    [
        # C0 controls, then the rest in code point order.
        "\u0009",
        "\u000a",
        "\u000b",
        "\u000c",
        "\u000d",
        "\u0020",
        "\u0085",
        "\u00a0",
        "\u1680",
        "\u2000",
        "\u2001",
        "\u2002",
        "\u2003",
        "\u2004",
        "\u2005",
        "\u2006",
        "\u2007",
        "\u2008",
        "\u2009",
        "\u200a",
        "\u2028",
        "\u2029",
        "\u202f",
        "\u205f",
        "\u3000",
    ]
)

# [0-9], not \d: \d matches other Unicode digits. fullmatch, not `$`: `$`
# matches before a trailing newline.
_KEY_RE = re.compile(r"(0|[1-9][0-9]*),(0|[1-9][0-9]*),(across|down)")
_ANSWER_RE = re.compile(r"[A-Z?]{2,}")

_MAX_TEXT = 200


class CluesError(ValueError):
    """A clue map failed validation; str(e) is the exact spec 3.4 message."""


def _invalid(key: str, reason: str) -> CluesError:
    return CluesError('Invalid clue "{}": {}.'.format(key, reason))


def _below(digits: str, size: int) -> bool:
    """True if the canonical decimal string `digits` is < size.

    Compares lengths first so int() never sees an over-long string: Python 3.11+
    (and 3.9.14+/3.10.7+) raise ValueError past 4300 digits, older 3.9 does not.
    """
    return size > 0 and len(digits) <= len(str(size)) and int(digits) < size


def clue_key_sort(key: str) -> Tuple[int, int, int]:
    """Sort key for a valid clue key: row, column, then across before down."""
    row, col, direction = key.split(",")
    return (int(row), int(col), 0 if direction == "across" else 1)


def validate_clues(clues: object, size: int) -> None:
    """Validate a clue map against spec 3.4; raise CluesError on the first failure."""
    if not isinstance(clues, dict):
        raise CluesError("Invalid clues: must be an object.")

    key_reason = 'key must be "row,col,across" or "row,col,down" inside the grid'
    for key in sorted(clues):
        match = _KEY_RE.fullmatch(key) if isinstance(key, str) else None
        if match is None or not (_below(match.group(1), size) and _below(match.group(2), size)):
            raise _invalid(str(key), key_reason)

    for key in sorted(clues, key=clue_key_sort):
        value = clues[key]
        if not isinstance(value, dict) or not isinstance(value.get("text"), str) or not isinstance(value.get("answer"), str):
            raise _invalid(key, "must have text and answer strings")
        text = value["text"]
        if text and (text[0] in _WHITESPACE or text[-1] in _WHITESPACE):
            raise _invalid(key, "text must not start or end with whitespace")
        if not 1 <= len(text) <= _MAX_TEXT:
            raise _invalid(key, "text must be 1 to 200 characters")
        if _ANSWER_RE.fullmatch(value["answer"]) is None:
            raise _invalid(key, "answer must be 2 or more of A-Z or ?")


def clue_statuses(grid: Grid, clues: Dict[str, Dict[str, str]]) -> Dict[str, str]:
    """Status (ok, stale, orphaned) of each clue key; `clues` must be validated.

    Entries come from get_word_slots(min_length=2) with `.` read as `?`
    (spec 3.2). get_clue_positions is not used. It hid 2-letter entries until
    audit S3 (ledger row S3-5), and it carries no pattern, which this needs.
    """
    entries = {(s["row"], s["col"], s["direction"]): s["pattern"].replace(".", "?") for s in grid.get_word_slots(min_length=2)}
    statuses = {}
    for key, clue in clues.items():
        row, col, direction = key.split(",")
        pattern = entries.get((int(row), int(col), direction))
        if pattern is None:
            statuses[key] = "orphaned"
        elif pattern != clue["answer"]:
            statuses[key] = "stale"
        else:
            statuses[key] = "ok"
    return statuses


# Decision 2 (milestone-1 spec, section 3): the keys of a grid document that `fill` carries
# unchanged and never inspects, and that a pause state keeps. Every carry site walks this
# tuple (the `fill` writes, both pause saves, both resume commands, the engine's pause), so a
# later field is carried by adding its name here and nowhere else. `import-grid` and `export`
# are not carry sites: they validate each key and fix the exported key order, so they name
# `clues` and `theme` themselves.
CARRIED_KEYS: Tuple[str, ...] = ("clues", "theme")


def carry_clues(source: Dict[str, Any], target: Dict[str, Any]) -> Dict[str, Any]:
    """Copy every `CARRIED_KEYS` key that source has to target, unchecked; return target.

    Decision 2 (milestone-1 spec, section 3), after Decision 6 (clue-authoring spec 0.1.4,
    section 1), section 3.5: a key source lacks stays absent from target, and a key holding
    null stays null. The name is the one the carry had when `clues` was its only key.
    """
    for key in CARRIED_KEYS:
        if key in source:
            target[key] = source[key]
    return target


# Decision 6 (clue-authoring spec 0.1.4, section 1), section 3.5, and Decision 2 (milestone-1
# spec, section 3): `fill` carries the input's carried keys unchanged, so "key absent" and "key
# present with value null" stay distinct. An engine holds each carried value in
# `carried_fields`, where None means "no key"; this sentinel stands for a key that is present
# and holds null.
NULL_CLUES: Any = object()


def engine_clues(carry: Dict[str, Any], key: str = "clues") -> Any:
    """The engine's value for one carried key of a carry dict from `carry_clues`.

    None for an absent key, `NULL_CLUES` for a key holding null, else the value itself.
    """
    if key not in carry:
        return None
    return NULL_CLUES if carry[key] is None else carry[key]


def store_carried_clues(metadata: Dict[str, Any], carried: Any, key: str = "clues") -> None:
    """Write an engine's value for one carried key into pause-state metadata; None writes no key."""
    if carried is None:
        return
    metadata[key] = None if carried is NULL_CLUES else carried


def engine_carry(carry: Dict[str, Any]) -> Dict[str, Any]:
    """What an engine holds in `carried_fields` for a carry dict from `carry_clues`.

    Decision 2 (milestone-1 spec, section 3): one `engine_clues` value per `CARRIED_KEYS` key.
    """
    return {key: engine_clues(carry, key) for key in CARRIED_KEYS}


def store_carried(metadata: Dict[str, Any], carried: Dict[str, Any]) -> None:
    """Write an engine's `carried_fields` into pause-state metadata; an absent key writes nothing."""
    for key in CARRIED_KEYS:
        store_carried_clues(metadata, carried.get(key), key)
