"""Clue map: validation, key order, derived status, and the carry of the document's carried keys.

Implements Decision 2 (clue-authoring spec 0.1.4, section 1): a clue belongs
to its entry's start cell and direction and records the letters it was
written for, so changed letters make it stale and a destroyed entry makes it
orphaned.

Implements Decision 6 (clue-authoring spec 0.1.4, section 1): the CLI owns the
clue model, its validation and the authoritative status. The rules are spec
sections 3.1, 3.2 and 3.4.

Also the clue checks (plan 2026-12-22-clue-checks): the entries with no clue and
the clues that contain their answer.
"""

import re
import unicodedata
from typing import Any, Dict, List, Set, Tuple

from ..fill.word_list import fold_letters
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

_APOSTROPHES = ("'", "\u2019")
_SUFFIXES = ("S", "ES", "D", "ED", "ING")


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


def _word_spans(text: str) -> List[Tuple[int, int]]:
    """(start, end) of each word: letters, their combining accents, apostrophes between two letters."""
    spans = []
    start = None
    for i, ch in enumerate(text):
        if ch.isalpha():
            start = i if start is None else start
        elif start is not None and not unicodedata.combining(ch):
            if not (ch in _APOSTROPHES and text[i + 1 : i + 2].isalpha()):
                spans.append((start, i))
                start = None
    if start is not None:
        spans.append((start, len(text)))
    return spans


def _readings(word: str) -> List[str]:
    """The word folded, in capitals, without apostrophes; one ending in 's is also read without it."""
    folded = fold_letters(word).upper()
    readings = [folded]
    if len(folded) > 1 and folded[-2] in _APOSTROPHES and folded[-1] == "S":
        readings.append(folded[:-2])
    return [r.replace("'", "").replace("\u2019", "") for r in readings]


def _forms(word: str) -> Set[str]:
    """The forms of a word, itself included: "Forms of a word" (plan 2026-12-22-clue-checks)."""
    forms = {word}
    for suffix in _SUFFIXES:
        rest = word[: -len(suffix)]
        if not word.endswith(suffix) or len(rest) < 3:
            continue
        forms.add(rest)
        if suffix in ("ED", "ING"):
            forms.add(rest + "E")
            if len(rest) > 3 and rest[-1] == rest[-2]:
                forms.add(rest[:-1])
        if suffix in ("ES", "ED") and rest.endswith("I"):
            forms.add(rest[:-1] + "Y")
    return forms


def _gives_away(answer: str, reading: str) -> bool:
    """Rules 2 to 4 for one reading of a word: the same word, another form of it, or a shared part."""
    # Rules 3 and 4 need three letters each. A reading with a letter outside A to Z matches nothing.
    if not reading.isascii() or len(answer) < 3 or len(reading) < 3:
        return reading == answer
    for a in _forms(answer):
        for b in _forms(reading):
            short, long = sorted((a, b), key=len)
            if a == b or (len(short) >= 4 and (long.startswith(short) or long.endswith(short))):
                return True
    return False


def answer_in_clue(answer: str, text: str) -> List[str]:
    """What in the clue `text` gives away `answer` (capitals A to Z), as typed; [] for nothing.

    "When a clue contains its answer" (plan 2026-12-22-clue-checks): the first stretch of
    words that spells an answer of four letters or more; with none, every word that is the
    answer, another form of it or shares a part with it, in clue order.
    """
    spans = _word_spans(text)
    words = [text[start:end] for start, end in spans]
    readings = [_readings(word) for word in words]
    if len(answer) >= 4:
        for first in range(len(spans)):
            for last in range(first + 1, len(spans)):
                if "".join(r[0] for r in readings[first : last + 1]) == answer:
                    return [text[spans[first][0] : spans[last][1]]]
    return list(dict.fromkeys(word for word, both in zip(words, readings) if any(_gives_away(answer, r) for r in both)))


def clue_checks(grid: Grid, clues: Dict[str, Dict[str, str]]) -> Dict[str, Any]:
    """The entries with no clue, the flagged clues and the clues that wait for letters; `clues` validated.

    Points 1 to 4 (plan 2026-12-22-clue-checks): entries run across first, then down, each by
    row, then column, and a clue is compared with the letters in the grid now.
    """
    unclued: List[str] = []
    contains_answer: Dict[str, List[str]] = {}
    not_compared: List[str] = []
    for slot in sorted(grid.get_word_slots(min_length=2), key=lambda s: (s["direction"], s["row"], s["col"])):
        key = f'{slot["row"]},{slot["col"]},{slot["direction"]}'
        if key not in clues:
            unclued.append(key)
        elif "." in slot["pattern"]:
            not_compared.append(key)
        else:
            found = answer_in_clue(slot["pattern"], clues[key]["text"])
            if found:
                contains_answer[key] = found
    return {"unclued": unclued, "contains_answer": contains_answer, "not_compared": not_compared}


# Decision 2 (milestone-1 spec, section 3): the keys of a grid document that `fill` carries
# unchanged and never inspects, and that a pause state keeps. Every carry site walks this
# tuple (the `fill` writes, both pause saves, both resume commands, the engine's pause), so a
# later field is carried by adding its name here and nowhere else. `import-grid` and `export`
# are not carry sites: they validate each key and fix the exported key order, so they name
# each of these keys themselves.
CARRIED_KEYS: Tuple[str, ...] = ("clues", "theme", "theme_cells")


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
