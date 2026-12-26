"""What the model can ask for: a check of entries, a search of the word lists, places for the theme words and a try of
them, a look at the grid, a search of an area, a note (theme-assistant spec, section 4.6)."""

import logging
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from backend.core.cli_adapter import get_adapter
from backend.core.wordlist_resolver import name_lists

logger = logging.getLogger(__name__)

MAX_CANDIDATES = 40
MAX_ROWS = 60
MAX_PLACES = 5

# The statuses of a report's entry that can go on the grid, as ``theme fit`` counts them.
_COUNTED = ("orphan", "paired", "centre")


def _read_notes() -> Dict[str, Dict[str, str]]:
    """The notes by name, each with ``when`` to read it and its ``text``, in the order of their names."""
    notes = {}
    for path in sorted((Path(__file__).parent / "notes").glob("*.md")):
        _, header, text = path.read_text(encoding="utf-8").split("---\n", 2)
        fields = dict(line.split(": ", 1) for line in header.splitlines())
        notes[fields["name"]] = {"when": fields["when"], "text": text.strip()}
    return notes


NOTES = _read_notes()


def _definition(name: str, description: str, properties: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "name": name,
        "description": description,
        "strict": True,
        "input_schema": {
            "type": "object",
            "properties": properties,
            "required": list(properties),
            "additionalProperties": False,
        },
    }


_SQUARE = {
    "type": "object",
    "properties": {
        "row": {"type": "integer", "description": "The row, counted from 1 at the top."},
        "col": {"type": "integer", "description": "The column, counted from 1 at the left."},
    },
    "required": ["row", "col"],
    "additionalProperties": False,
}

TOOLS = [
    _definition(
        "theme_report",
        "Check theme entries. Runs the report on the constructor's set with the candidates added after it, and returns "
        "each entry's length and status, the entries grouped by length, and the theme's size, candidates counted in, beside "
        "what guides say for the grid's width. Once the black squares are in, and while no dead end is found, a candidate "
        'also has "places_in_grid": in how many places of the grid as it stands it fits without a dead end. '
        "Call it for every entry you propose: the constructor sees each candidate as a row and can add it from there.",
        {
            "candidates": {
                "type": "array",
                "items": {"type": "string"},
                "description": f"The entries to check, one line of text each, at most {MAX_CANDIDATES}. "
                "Empty reports on the set alone.",
            }
        },
    ),
    _definition(
        "theme_find",
        "Search the constructor's word lists and the phrase list broda for entries that hold a word. Returns at most "
        f"{MAX_ROWS} rows, the total before that cap, and whether rows were cut.",
        {
            "word": {"type": "string", "description": "The word or phrase to look for."},
            "at": {"type": "string", "enum": ["start", "end", "any"], "description": "Where in the entry it stands."},
            "lengths": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "Keep only entries with these numbers of letters. Empty keeps every length.",
            },
        },
    ),
    _definition(
        "theme_places",
        "List where the theme words that are not on the grid could go in the grid as it is now: the open entries of a "
        f"word's length whose letters agree with it, at most {MAX_PLACES} for each word, the best first. No black square is "
        'added, so before the black squares are in most words have no place here. "total" is how many places the word has and '
        '"dead_ends" how many of them the check calls a dead end. "room" is the fewest words any crossing entry keeps with '
        'the word in; "finishes" names the crossing entries the word would complete as no word counted, "in_lists" true for '
        'one that is a word under the minimum score, and left out when that was not looked up. "dead_end" null means that the '
        'time ran out before the place was tried, "dead_end_any" null that it did before words of any score were counted. '
        'A place with "not_judged" crosses that many entries that still run from edge to edge: it has no figure, and that '
        "says nothing against it.",
        {},
    ),
    _definition(
        "try_places",
        "Try theme words at places you choose, all together on one copy of the grid as it is now, each with the black "
        "squares its ends need and their mirror squares. Returns for each word the black squares it adds and every crossing "
        'entry with its words left, the words tried being in: "count" at the constructor\'s minimum score, "count_any" at any '
        'score, null where the check found a dead end at that score. "finished" true means that the word completes the '
        'entry, and a count of 0 there that it reads no word counted. "dead_end" is the check on the grid with the words in, '
        '"dead_entry" where the words run out, "dead_end_any" the check at any score, and "before" the same three without the '
        'words. The first three are null while "edge_to_edge" of a place is above 0: that many entries it crosses still run '
        "from edge to edge, and nothing is judged yet. If one place is refused, none is tried, and the reasons of each are "
        "given. The constructor's grid does not change: the app shows each place of your last try as a card, with one button "
        "that writes them all.",
        {
            "places": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "word": {"type": "string", "description": "The theme word."},
                        "row": {"type": "integer", "description": "The row of its first letter, counted from 1."},
                        "col": {"type": "integer", "description": "The column of that letter, counted from 1."},
                        "direction": {"type": "string", "enum": ["across", "down"], "description": "Which way it runs."},
                    },
                    "required": ["word", "row", "col", "direction"],
                    "additionalProperties": False,
                },
                "description": "One place for each word, a word once. Empty tries nothing and takes the cards away.",
            }
        },
    ),
    _definition(
        "grid_report",
        "Look at the constructor's grid as it is now. Returns the grid row by row, every entry with its number, start, "
        "length and letters, the counts against the usual limits of the size, the entries under three letters, and "
        "whether a dead end was found. Given squares, it first blacks them out, each with its mirror square, in the "
        "report alone: the constructor's grid does not change. Given squares to open, it first makes those black "
        "squares empty ones, each with its mirror square, then blacks out the squares given to black: the two lists "
        "together try a move. Given a swap, it first writes two theme words of the grid into each other's squares, in "
        'the report alone and by the app\'s own rules. "swap" then says whether that was "done"; if not, the report is that '
        'of the grid as it is, "why" gives the reason and "blocked" the entries in the way. A swap is tried by itself, '
        "without squares.",
        {
            "squares": {
                "type": "array",
                "items": _SQUARE,
                "description": "Black squares to try, one of each pair. Empty blacks none.",
            },
            "open": {
                "type": "array",
                "items": _SQUARE,
                "description": "Black squares of the grid to try open, one of each pair. Empty opens none.",
            },
            "swap": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "row": {"type": "integer", "description": "The row of the word's first square, counted from 1."},
                        "col": {"type": "integer", "description": "The column of that square, counted from 1."},
                        "direction": {"type": "string", "enum": ["across", "down"], "description": "Which way it runs."},
                    },
                    "required": ["row", "col", "direction"],
                    "additionalProperties": False,
                },
                "description": "The two theme words to try in each other's place, exactly two. Empty swaps none.",
            },
        },
    ),
    _definition(
        "search_area",
        "Search the constructor's word lists for fills of one rectangle of the grid as it is now. Every entry through an "
        "empty square of the rectangle gets a whole word, to its end, so a fill can write letters outside it. Returns at "
        'most three fills, each with the word and score of every entry it finishes, and "outcome", which says how the '
        'search ended and what that proves. The fills differ in the longest open entry, "differ_in", as long as it has '
        "another word that works, and then in any other: two can be one short word apart. No fill holds a word outside "
        "the lists but one you keep, a word twice, or a dead end the fill check can see. It stops after ten "
        "seconds. When every word was tried and no fill exists, it goes on by itself, for up to a minute in all, and "
        '"ways_out" holds what frees the area: each change was tried alone, and one in "found" has a "fill" of the area '
        'found after it. "take_back" is a finished word that crosses the area, "black_squares" a square of the area with its '
        'mirror, neither holding a letter, "minimum" a lower minimum score, five less at a time and 0 (every word) last, or '
        'every word in entries of up to 3 or 4 letters, and "take_back_theme" a theme word, tried only when neither of the '
        "first two found a way. Words and squares farther out are not tried. "
        "The constructor's grid does not change: the app shows each fill of "
        "your last search that found any as a card, with a button that writes it, and each way out of your last search "
        "that found one as a card too.",
        {
            "top_left": {**_SQUARE, "description": "The rectangle's top left square."},
            "bottom_right": {**_SQUARE, "description": "Its bottom right square. Both are part of it."},
            "keep": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "row": {"type": "integer", "description": "The row of the entry's first square, counted from 1."},
                        "col": {"type": "integer", "description": "The column of that square, counted from 1."},
                        "direction": {"type": "string", "enum": ["across", "down"], "description": "Which way it runs."},
                        "word": {"type": "string", "description": "The word."},
                    },
                    "required": ["row", "col", "direction", "word"],
                    "additionalProperties": False,
                },
                "description": "Words every fill must have, each in an entry through the rectangle: words of an earlier "
                "result or the constructor's own, which may be in no list. Empty keeps none.",
            },
            "without": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Words no fill may use. Empty leaves none out.",
            },
        },
    ),
    _definition(
        "read_note",
        "Read one of the notes on the craft of crosswords. The system prompt says when each is worth reading.",
        {"name": {"type": "string", "enum": list(NOTES), "description": "The note's name."}},
    ),
]
_SCHEMAS = {tool["name"]: tool["input_schema"] for tool in TOOLS}


class InputError(ValueError):
    """A tool was asked for with an input its definition does not allow. The message is for the model."""


def _check(value: Any, schema: Dict[str, Any], what: str) -> None:
    """Raise InputError unless ``value`` is as ``schema`` says. Knows what the definitions above use, no more."""
    kind = {"object": dict, "array": list, "string": str, "integer": int}[schema["type"]]
    if not isinstance(value, kind) or isinstance(value, bool):
        raise InputError(f"{what} must be of type {schema['type']}")
    if kind is dict:
        if set(value) != set(schema["properties"]):
            raise InputError(f"{what} must hold these fields and no other: {', '.join(schema['properties'])}")
        for name, field in schema["properties"].items():
            _check(value[name], field, f"'{name}'")
    elif kind is list:
        for item in value:
            _check(item, schema["items"], f"each of {what}")
    elif value not in schema.get("enum", [value]):
        raise InputError(f"{what} must be one of: {', '.join(schema['enum'])}")


class Tools:
    """
    The tools of one turn: they read the grid, the theme set and the lists it was sent with.

    ``lists`` are those a theme search reads, each path with its name; ``fill_lists`` the paths among them
    whose words a fill may use, which leaves out the phrase list added to every search. ``min_score`` is the
    turn's: the look at the grid counts the words of that score or more (``None``: every word), except in an
    entry of ``any_score_up_to`` letters or fewer, which counts every word. ``locked`` is the squares marked as theme
    words, counted from 0, which a swap goes by. The turn sets ``counts_places`` when the
    places of a proposed entry can be counted: with the black squares in and no dead end in the grid.
    """

    def __init__(
        self,
        size: int,
        theme: Dict[str, Any],
        lists: Dict[str, str],
        grid: List[Any],
        fill_lists: List[str],
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        locked: Optional[List[List[int]]] = None,
    ):
        self._size = size
        self._locked = locked or []
        self._min_score = min_score
        self._any_score_up_to = any_score_up_to
        self._theme = theme
        self._lists = lists
        self._grid = grid
        self._fill_lists = fill_lists
        self.counts_places = False

    def run(self, name: str, arguments: Any, on_search: Callable[[], None] = lambda: None) -> Dict[str, Any]:
        """
        Run a tool; the ``tool`` event of section 4.4, whose ``result`` is also the model's. ``on_search`` is called
        when the search of an area starts, its input found good: the one tool that can take a minute.

        Raises:
            InputError: If there is no such tool or the input is not as defined. Nothing was run.
        """
        if name not in _SCHEMAS:
            raise InputError(f"There is no tool '{name}'")
        _check(arguments, _SCHEMAS[name], "the input")
        if name == "theme_report":
            result, summary = self._report(**arguments)
        elif name == "theme_find":
            result, summary = self._find(**arguments)
        elif name == "theme_places":
            result, summary = self._places()
        elif name == "try_places":
            result, summary = self._try(**arguments)
        elif name == "grid_report":
            result, summary = self._look(arguments["squares"], arguments["open"], arguments["swap"])
        elif name == "search_area":
            result, summary = self._search(on_search, **arguments)
        else:
            note = NOTES[arguments["name"]]
            result, summary = {"name": arguments["name"], "text": note["text"]}, f"Read the note: {arguments['name']}"
        failed = result.get("success") is False
        return {
            "type": "tool",
            "name": name,
            "summary": result["error"] if failed else summary,
            "result": result,
            "failed": failed,
        }

    def _report(self, candidates: List[str]):
        if len(candidates) > MAX_CANDIDATES:
            raise InputError(f"'candidates' must hold at most {MAX_CANDIDATES} entries")
        # "Add to set" adds one entry for each line of a text.
        if any(len(text.splitlines()) > 1 for text in candidates):
            raise InputError("each of 'candidates' must be one line of text")
        entries = self._theme.get("entries", [])
        if isinstance(entries, list):
            entries = [*entries, *({"text": text} for text in candidates)]
        theme = {**self._theme, "entries": entries}
        result = _asked(lambda: get_adapter().theme_report({"size": self._size, "theme": theme}), "The theme report")
        count = len(candidates)
        if count and self.counts_places and result.get("success") is not False:
            result = {**result, "entries": self._with_places(result["entries"], candidates)}
        checked = f"Checked {count} {'entry' if count == 1 else 'entries'} with your set" if count else "Checked your set"
        return result, checked

    def _with_places(self, entries: List[Dict[str, Any]], candidates: List[str]) -> List[Dict[str, Any]]:
        """A report's ``entries``, the candidates last, those with ``places_in_grid`` whose places could all be judged."""
        fit = self._fit({"entries": [{"text": text} for text in candidates]})
        if fit.get("success") is not True:
            return entries
        places = {entry["index"]: entry["places"] for entry in fit["entries"]}
        first = len(entries) - len(candidates)

        def counted(at: int, entry: Dict[str, Any]) -> Dict[str, Any]:
            found = places.get(at - first)
            if entry["status"] not in _COUNTED or found is None:
                return entry
            if any(place["edge_to_edge"] or place["dead_end"] is None for place in found):
                return entry
            return {**entry, "places_in_grid": sum(not place["dead_end"] for place in found)}

        return [counted(at, entry) for at, entry in enumerate(entries)]

    def _fit(self, theme: Dict[str, Any]) -> Dict[str, Any]:
        """``theme fit`` for the entries of ``theme`` on the turn's grid."""
        return _asked(
            lambda: get_adapter().theme_fit(
                {"size": self._size, "grid": self._grid, "theme": theme},
                self._fill_lists,
                min_score=self._min_score,
                any_score_up_to=self._any_score_up_to,
            ),
            "The look for places",
        )

    def _places(self):
        found = self._fit(self._theme)
        if found.get("success") is not True:
            return name_lists(found, self._lists), ""
        words = [_word_places(entry) for entry in _from_one(found["entries"])]
        if words:
            line = f"{len(words)} theme word{'' if len(words) == 1 else 's'} not on the grid"
        else:
            line = "every theme word is on the grid" if found["on_grid"] else "no theme word"
        return (
            {
                "words": words,
                "timed_out": found["timed_out"],
                "refuted": found["refuted"],
                "dead_entry": _without_keys(_from_one(found["dead_entry"]), ("cells",)),
                "counted": counted_words(self._min_score, self._any_score_up_to),
            },
            f"Looked for places: {line}",
        )

    def _try(self, places: List[Dict[str, Any]]):
        self._check_places(places)
        if not places:
            return {"places": []}, "Tried no place"
        result = _asked(
            lambda: get_adapter().theme_try(
                {"size": self._size, "grid": self._grid, "theme": self._theme},
                self._fill_lists,
                [[place["row"] - 1, place["col"] - 1, place["direction"], place["word"]] for place in places],
                min_score=self._min_score,
                any_score_up_to=self._any_score_up_to,
            ),
            "The try of the places",
        )
        if result.get("success") is not True:
            return _from_one(name_lists(result, self._lists)), ""
        named = ", ".join(f"{place['word']} at {_label(place)}" for place in result["places"])
        several = f"{len(places)} words: " if len(places) > 1 else ""
        counted = counted_words(self._min_score, self._any_score_up_to)
        return {**_from_one(result), "counted": counted}, f"Tried {several}{named}"

    def _find(self, word: str, at: str, lengths: List[int]):
        result = _asked(
            lambda: get_adapter().theme_find(word, list(self._lists), at=at, lengths=lengths, max_results=MAX_ROWS),
            "The search of the word lists",
        )
        result = name_lists(result, self._lists)
        if result.get("success") is not True:
            return result, ""
        where = "" if at == "any" else f" at the {at}"
        if lengths:
            where += f", {' or '.join(map(str, lengths))} letters"
        found = f"{result['total'] or 'none'} found"
        if result["truncated"]:
            found += f", first {len(result['results'])} listed"
        return result, f"Searched for “{word}”{where}: {found}"

    def _look(self, squares: List[Dict[str, int]], opened: List[Dict[str, int]], swap: List[Dict[str, Any]]):
        self._check_places([*squares, *opened, *swap])
        if swap and len(swap) != 2:
            raise InputError("'swap' must hold two theme words, or none")
        if swap and (squares or opened):
            raise InputError("'swap' is tried by itself: give no 'squares' and no 'open' with it")
        document = {"size": self._size, "grid": self._grid, "theme": self._theme}
        asked_swap = {}
        if swap:
            document["locked"] = self._locked
            asked_swap = {"swap": [[word["row"] - 1, word["col"] - 1, word["direction"]] for word in swap]}
        add, remove = ([[square["row"] - 1, square["col"] - 1] for square in asked] for asked in (squares, opened))
        result = _asked(
            lambda: get_adapter().grid_report(
                document,
                self._fill_lists,
                squares=add or None,
                remove=remove or None,
                min_score=self._min_score,
                any_score_up_to=self._any_score_up_to,
                **asked_swap,
            ),
            "The look at the grid",
        )
        if result.get("success") is not True:
            return name_lists(result, self._lists), ""
        report = {**_from_one(result), "counted": counted_words(self._min_score, self._any_score_up_to)}
        if swap:
            return report, _tried_swap(report["swap"])
        if not squares and not opened:
            return report, "Looked at the grid"
        return report, _tried(len(result["removed"]), len(result["added"]), bool(opened))

    def _check_places(self, places: List[Dict[str, Any]]) -> None:
        if not all(1 <= place[name] <= self._size for place in places for name in ("row", "col")):
            raise InputError(f"rows and columns run from 1 to {self._size}")

    def _search(
        self,
        on_search: Callable[[], None],
        top_left: Dict[str, int],
        bottom_right: Dict[str, int],
        keep: List[Dict[str, Any]],
        without: List[str],
    ):
        self._check_places([top_left, bottom_right, *keep])
        top, left, bottom, right = top_left["row"], top_left["col"], bottom_right["row"], bottom_right["col"]
        if top > bottom or left > right:
            raise InputError("'top_left' must be above and left of 'bottom_right', or the same square")
        on_search()
        result = _asked(
            lambda: get_adapter().search_area(
                {"size": self._size, "grid": self._grid, "theme": self._theme},
                self._fill_lists,
                [[row - 1, col - 1] for row in range(top, bottom + 1) for col in range(left, right + 1)],
                keep=[[word["row"] - 1, word["col"] - 1, word["direction"], word["word"]] for word in keep],
                without=without,
                min_score=self._min_score,
                any_score_up_to=self._any_score_up_to,
                ways_out=True,
            ),
            "The search of the area",
        )
        if result.get("success") is not True:
            return name_lists(result, self._lists), ""
        counted = counted_words(self._min_score, self._any_score_up_to)
        result = _from_one(result)
        outcome = _outcome(result, counted, [word["word"] for word in keep], without)
        # The words say every letter and every square already, and a result is sent again with each later message.
        found = _without_keys(result, ("cells", "letters", *PAGE_KEYS))
        return (
            {**found, "outcome": outcome, "counted": counted},
            f"Searched {rectangle_in_words(top, left, bottom, right)}: {outcome}",
        )


# What ``search-area`` answers for the list of words on the page only: the fills hold it all.
PAGE_KEYS = ("differ_in_words", "differ_in_complete", "shared_letters")


def rectangle_in_words(top: int, left: int, bottom: int, right: int) -> str:
    """A rectangle of squares, counted from 1, its edges included."""
    rows = f"row {top}" if top == bottom else f"rows {top} to {bottom}"
    return f"{rows}, {f'column {left}' if left == right else f'columns {left} to {right}'}"


def _outcome(result: Dict[str, Any], counted: str, keep: List[str], without: List[str]) -> str:
    """
    How a search of an area ended and what that proves, the same words for the model and the page.

    Only a search that tried every word proves that there is no fill, or no other, for these words and with
    those kept or left out; one that ran out of time proves nothing. The ways out it then tried follow.
    """
    ended, dropped, count = result["ended"], result["dropped"], len(result["fills"])
    steered = [f"{what} {' and '.join(words)}" for what, words in (("keeping", keep), ("leaving out", without)) if words]
    steps = [f"counting {counted}", *steered]
    under = ", ".join(steps[:-1]) + " and " + steps[-1] if len(steps) > 1 else steps[0]
    if ended == "no_word":
        entries = " or ".join(_label(entry) for entry in result["no_word"])
        return f"not searched, because no word fits {entries}, {under}"
    if ended == "dead_end":
        return f"not searched, because the grid is a dead end already, at {_label(result['dead_entry'])}"
    if ended == "kept_dead_end":
        entry = _label(result["dead_entry"])
        return f"not searched, because {steered[0]} leaves a dead end, at {entry}. The grid itself is not one"
    fills = f"{count or 'no'} fill{'' if count == 1 else 's'} found"
    if ended == "found":
        return f"{fills}, the most one search gives. There may be others"
    if ended == "timed_out":
        proves = "There may be others" if count else "That proves nothing: there may be one"
        passed = " that the fill check passes" if dropped and not count else ""
        said = f"{fills if count else 'no fill found'}{passed} before the time ran out. {proves}"
    else:
        said = f"{fills}, and no other exists" if count else "no fill exists"
        said += f", {under}: every word was tried"
    if dropped:
        left_out = f"{dropped}{' more' if count else ''} fill{'' if dropped == 1 else 's'} {'was' if dropped == 1 else 'were'}"
        said += f". {left_out} left out, because the fill check found a dead end after {'it' if dropped == 1 else 'each'}"
    ways = _ways_in_words(result["ways_out"])
    return " ".join([f"{said}.", *ways]) if ways else said


def _ways_in_words(ways: Optional[Dict[str, Any]]) -> List[str]:
    """
    What each part of ``ways_out`` found, places counted from 1; nothing for a part that had nothing to try.

    Where none frees the area, the sentence names the changes that were tried, which are not all there are, and only a
    part tried to its end has it. Of a part the clock cut, the sentence says no more than that none was found.
    """
    if ways is None:
        return []

    def words(found):
        return " or ".join(way["entry"]["pattern"] for way in found)

    def places(found):
        return " or at ".join("row {}, column {}".format(*way["squares"][0]) for way in found)

    def lower(way):
        at = (
            f"at {way['min_score']}"
            if "min_score" in way
            else f"with any word in entries of up to {way['any_score_up_to']} letters"
        )
        return f"It fills {at}."

    kinds = {
        "take_back": (
            lambda found: [f"Taking back {words(found)} frees it."],
            "No word crossing the area, theme words aside, frees it when taken back.",
            "word taken back",
        ),
        "black_squares": (
            lambda found: [f"A black square at {places(found)} frees it."],
            "No black square inside the area frees it without erasing a letter.",
            "black square",
        ),
        "minimum": (
            lambda found: [lower(way) for way in found],
            "No lower minimum frees it.",
            "lower minimum",
        ),
        "take_back_theme": (
            lambda found: [f"Taking back the theme word {words(found)} frees it."],
            "No theme word crossing the area frees it when taken back.",
            "theme word taken back",
        ),
    }
    said: List[str] = []
    for name, (in_words, none_does, kind) in kinds.items():
        part = ways[name]
        if part is None:
            continue
        if part["found"]:
            said += in_words(part["found"])
        elif part["timed_out"]:
            said.append(f"No {kind} was found that frees it: not every way was tried.")
        elif part["tried"]:
            said.append(none_does)
    return said


def _word_places(entry: Dict[str, Any]) -> Dict[str, Any]:
    """
    A theme word with its places as the model reads them, from an entry of ``theme fit``, the best places first.

    The places that cannot be judged go to just before the dead ends: ``theme fit`` calls most of them dead ends, which
    before the black squares are in says nothing (``docs/out-of-scope/theme-placements-left-out-by-the-fill-proof.md``).
    """
    places = [_place_found(place) for place in entry["places"]]
    # The order of the rest is that of theme fit: the sort is stable.
    places.sort(key=lambda place: 1 if "not_judged" in place else 2 if place["dead_end"] else 0)
    return {
        "text": entry["text"],
        "length": entry["length"],
        "places": places[:MAX_PLACES],
        "total": len(places),
        "dead_ends": sum(place.get("dead_end") is True for place in places),
        "not_judged": sum("not_judged" in place for place in places),
    }


def _place_found(place: Dict[str, Any]) -> Dict[str, Any]:
    where = {key: place[key] for key in ("row", "col", "direction")}
    if place["edge_to_edge"]:
        return {**where, "not_judged": place["edge_to_edge"]}
    return {
        **where,
        **{key: place[key] for key in ("dead_end", "dead_end_any", "room")},
        "finishes": [
            {
                **{key: crossing[key] for key in ("row", "col", "direction")},
                **({} if crossing["count_any"] is None else {"in_lists": crossing["count_any"] > 0}),
            }
            for crossing in place["crossings"]
            if crossing["finished"] and crossing["count"] == 0
        ],
    }


def _label(entry: Dict[str, Any]) -> str:
    return f"{entry['number']} {entry['direction'].capitalize()}"


def _without_keys(value: Any, keys: Tuple[str, ...]) -> Any:
    if isinstance(value, list):
        return [_without_keys(item, keys) for item in value]
    if isinstance(value, dict):
        return {key: _without_keys(item, keys) for key, item in value.items() if key not in keys}
    return value


def counted_words(min_score: Optional[int], any_score_up_to: Optional[int]) -> str:
    """Which words a check with these settings counted, in the words the app has for it; 0 is as ``None``."""
    if not min_score:
        return "words of any score"
    cut_off = f" (any score in entries of up to {any_score_up_to} letters)" if any_score_up_to else ""
    return f"words of {min_score} or more{cut_off}"


def _tried(opened: int, blacked: int, asked_to_open: bool) -> str:
    """The line of a try: how many squares it opened and blacked, their mirror squares counted."""
    if not opened and not blacked:
        none = "squares in the grid: none could be changed" if asked_to_open else "black squares in the grid: none could go in"
        return f"Tried {none}"
    if not opened:
        did = f"{blacked} black square{'' if blacked == 1 else 's'}"
    else:
        did = f"opening {opened} black square{'' if opened == 1 else 's'}" + (f" and blacking {blacked}" if blacked else "")
    return f"Tried {did} in the grid, mirror squares included"


def _tried_swap(swap: Dict[str, Any]) -> str:
    """The line of a try of a swap, naming the two words when both are entries of the grid."""
    words = swap["words"]
    named = f" of {words[0]['pattern']} and {words[1]['pattern']}" if all(words) else ""
    return f"Tried a swap{named}{'' if swap['done'] else ': the app refuses it'}"


def _from_one(value: Any) -> Any:
    """A report with every place counted from 1, as the app shows them, where the CLI counts from 0: a ``row`` or a
    ``col``, and the ``[row, col]`` pairs of a way out or of a place tried."""
    if isinstance(value, list):
        return [_from_one(item) for item in value]
    if isinstance(value, dict):
        return {key: _place_from_one(key, item) for key, item in value.items()}
    return value


def _place_from_one(key: str, item: Any) -> Any:
    if key in ("row", "col"):
        return item + 1
    # A report's counts have a number under "black_squares".
    if key in ("cleared", "squares", "black_squares") and isinstance(item, list):
        return [[row + 1, col + 1] for row, col in item]
    return _from_one(item)


def _asked(command, what: str) -> Dict[str, Any]:
    """The CLI's answer, or a refusal in its shape when the command broke: a tool that fails does not end the turn."""
    try:
        return command()
    except subprocess.TimeoutExpired as error:
        fault, said = error, f"{what} took too long and was stopped"
    except Exception as error:
        fault, said = error, f"{what} failed"
    # The type alone: the message can hold paths of this machine.
    logger.error("Assistant tool failed: %s", type(fault).__name__)
    return {"success": False, "error": said}
