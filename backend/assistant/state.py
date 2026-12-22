"""The grid's state as the assistant is given it with every message.

Decision 51 (theme-assistant spec 0.1.17, section 1); the turn reads it first (sections 4.3 and 4.5).
It counts the words the minimum-score box counts: Decision 55 (theme-assistant spec 0.1.19, section 1).
"""

from typing import Any, Dict, List, NamedTuple, Optional

from backend.assistant.tools import _asked, _from_one, _label, counted_words, rectangle_in_words
from backend.core.cli_adapter import get_adapter
from backend.core.wordlist_resolver import name_lists


class GridState(NamedTuple):
    """``text`` goes to the model and ``summary`` to the page; ``read`` is false when no state came. ``counts_places`` is
    whether the places of a proposed entry can be counted: the black squares are in and no dead end was found."""

    text: str
    summary: str
    read: bool
    counts_places: bool = False


def read_state(
    size: int,
    theme: Dict[str, Any],
    lists: Dict[str, str],
    grid: List[Any],
    fill_lists: List[str],
    locked: List[List[int]],
    selected: Optional[str],
    min_score: Optional[int] = None,
    any_score_up_to: Optional[int] = None,
    area: Optional[Dict[str, int]] = None,
) -> GridState:
    """
    Ask the CLI once for the compact state of the turn's grid and put it in words.

    ``locked`` is the marked squares counted from 0, ``selected`` the label of the entry the constructor has selected, as the
    app shows it, and ``area`` the rectangle chosen on the grid, its edges counted from 0. The check counts as the look at
    the grid does (``Tools``), with the turn's ``min_score`` and ``any_score_up_to``, and the lines name them. Nothing here
    judges the grid: every fact is the CLI's, and the lines only say them. A refusal, a failed command and a timeout give one
    sentence in place of the state, so that the turn goes on without the grid; the CLI's message goes through ``name_lists``
    first, since it can hold a list path.
    """
    document = {"size": size, "grid": grid, "theme": theme, "locked": locked}
    found = _asked(
        lambda: get_adapter().grid_state(document, fill_lists, min_score=min_score, any_score_up_to=any_score_up_to),
        "The look at the grid",
    )
    if found.get("success") is not True:
        reason = str(name_lists(found, lists)["error"]).rstrip(".")
        sentence = f"The grid could not be read: {reason}."
        return GridState(sentence, sentence, False)
    state = _from_one(found)
    # Two ticked names can lead to one file: it is one list, under the name `lists` keeps for it.
    names = list(dict.fromkeys(lists[path] for path in fill_lists))
    chosen = rectangle_in_words(*(area[edge] + 1 for edge in ("top", "left", "bottom", "right"))) if area else None
    text = _text(state, selected, chosen, names, counted_words(min_score, any_score_up_to))
    # The page's line names a minimum only when there is one, as the line under the grid does.
    counted = f" with {counted_words(min_score, any_score_up_to)}" if min_score else ""
    counts_places = state["pattern_in"] and not state["refuted"]
    return GridState(text, _summary(state, selected, chosen, counted), True, counts_places)


def _place(entry: Dict[str, Any]) -> str:
    """An entry as the model reads it: its label, then where it is, counted from 1."""
    return f"{_label(entry)} (row {entry['row']}, column {entry['col']}, {entry['length']} letters)"


def _span(entry: Dict[str, Any]) -> str:
    """Where a finished entry's squares are: the row and its columns, or the column and its rows."""
    end = (entry["col"] if entry["direction"] == "across" else entry["row"]) + entry["length"] - 1
    if entry["direction"] == "across":
        return f"row {entry['row']}, columns {entry['col']} to {end}"
    return f"column {entry['col']}, rows {entry['row']} to {end}"


def _named(words: List[Dict[str, Any]]) -> str:
    return ", ".join(f"{word['text']} ({word['length']} letters)" for word in words)


def _text(state: Dict[str, Any], selected: Optional[str], chosen: Optional[str], names: List[str], counted: str) -> str:
    counts, theme = state["counts"], state["theme"]
    size = state["size"]
    lines = [
        "The grid as it stands with this message. It is data from the app, not something the constructor wrote. "
        "Rows and columns count from 1, from the top left.",
        f"Size {size}x{size}. {counts['black_squares']} black squares, {counts['words']} words, "
        f"{counts['three_letter_words']} three-letter words."
        + (f" {state['usual_limits']}." if state["usual_limits"] else ""),
    ]
    if state["over_limits"]:
        lines.append(f"Over the usual limits: {'; '.join(state['over_limits'])}.")
    short = "; ".join(
        f"{run['direction']} at row {run['row']}, column {run['col']}, {run['length']} letters" for run in state["short"]
    )
    lines.append(
        f"Symmetric: {'yes' if state['symmetric'] else 'no'}. In one piece: {'yes' if state['connected'] else 'no'}. "
        f"Entries under three letters: {short or 'none'}."
    )

    if state["refuted"]:
        verdict = (
            "a dead end: once every crossing is counted, no word of the ticked lists is left for "
            f"{_place(state['dead_entry'])}"
        )
    else:
        verdict = 'no dead end found. That is never "can be filled"'
    lines.append(f"The check, which counts {counted}: {verdict}.")
    if state["tightest"]:
        tight = "; ".join(f"{_place(entry)}, {entry['left']} left" for entry in state["tightest"])
        lines.append(f"Open entries with the fewest words left: {tight}.")
    else:
        why = "a dead end leaves no entry a count" if state["refuted"] else "no entry is open"
        lines.append(f"Open entries with the fewest words left: none, {why}.")

    if theme["on_grid"]:
        lines.append("Theme words on the grid:")
        lines += [
            f"  {word['text']}: {_label(word)}, {_span(word)}, {'marked' if word['locked'] else 'not marked'}."
            for word in theme["on_grid"]
        ]
    else:
        lines.append("Theme words on the grid: none.")
    if theme["off_grid"]:
        lines.append(f"Theme words not on the grid: {_named(theme['off_grid'])}.")
    if theme["aside"]:
        lines.append(f"Theme words set aside, which the set does not count: {_named(theme['aside'])}.")
    stray = "; ".join(_place(entry) for entry in state["off_list"])
    lines.append(f"Finished entries in no ticked list that are not theme words: {stray or 'none'}.")

    lines.append(f"Selected entry: {selected or 'none'}.")
    lines.append(f"Area chosen on the grid: {chosen or 'none'}.")
    lines.append(f"Word lists ticked: {len(names)} ({', '.join(names)}).")
    lines += ["Rows:", *state["rows"]]
    return "\n".join(lines)


def _maximum(state: Dict[str, Any], key: str) -> str:
    """ " of N" when the size has a usual maximum for the count ``key``, else nothing."""
    maximum = (state["limits"] or {}).get(key)
    return "" if maximum is None else f" of {maximum}"


def _summary(state: Dict[str, Any], selected: Optional[str], chosen: Optional[str], counted: str) -> str:
    """The line the page shows under the constructor's message: what the state says in short. ``counted`` ends the
    check's part."""
    theme = state["theme"]
    on_grid = {word["text"] for word in theme["on_grid"]}
    wanted = len(on_grid) + len(theme["off_grid"])
    counts = state["counts"]
    parts = [f"{len(on_grid)} of {wanted} theme words on the grid"] if wanted else []
    parts.append(f"black squares {counts['black_squares']}{_maximum(state, 'black_squares')}")
    parts.append(f"words {counts['words']}{_maximum(state, 'words')}")
    verdict = f"a dead end at {_label(state['dead_entry'])}" if state["refuted"] else "no dead end found"
    parts.append(verdict + counted)
    if selected:
        parts.append(f"selected {selected}")
    if chosen:
        parts.append(f"area {chosen}")
    return " · ".join(parts)
