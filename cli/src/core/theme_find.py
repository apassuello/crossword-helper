"""The theme search: what ``theme find`` says about the entries of word lists, and what it refuses.

Implements Decisions 12, 13, 27, 28 and 32 (theme-assistant spec, section 3). There is no Click here:
``cli.py``'s ``theme find`` passes the option values on and prints what ``find`` returns or raises.

A refusal is a ``ThemeFindError``. Its ``code`` is ``INVALID_WORD``, ``INVALID_OPTION`` or
``INVALID_WORDLIST``.
"""

from typing import Any, Dict, List, Optional, Sequence, Tuple

from ..fill.word_list import is_never, merge_lists
from .conventions import ConventionHelper

INVALID_WORD = "INVALID_WORD"
INVALID_OPTION = "INVALID_OPTION"
INVALID_WORDLIST = "INVALID_WORDLIST"

AT_VALUES = ("start", "end", "any")

MIN_WORD_LENGTH = 2
MIN_ENTRY_LENGTH = 3
MAX_ENTRY_LENGTH = 21
DEFAULT_MAX_RESULTS = 100

# Longer than any count of rows, so a number of more digits than Python parses is still "above 0".
_HUGE = 10**30
_MAX_PARSED_DIGITS = 30

_LABEL_RANK = {"exact": 0, "word": 1, "letters": 2}

_HELPER = ConventionHelper()


class ThemeFindError(ValueError):
    """A refusal of ``theme find``. The message is shown to the user; ``code`` is the printed ``code``."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def grid_form(text: str) -> str:
    """The grid form of ``text``: the first value of ``ConventionHelper.normalize``."""
    return _HELPER.normalize(text)[0]


def _pieces(text: str) -> List[str]:
    """Decision 12 (theme-assistant spec, section 3): the grid forms of the pieces cut at spaces and hyphens."""
    forms = (grid_form(piece) for piece in text.replace("-", " ").split(" "))
    return [form for form in forms if form]


def _ascii_digits(text: str) -> bool:
    """True when ``text`` is one or more of the digits 0 to 9 and nothing else; ``int()`` alone accepts ``+6``."""
    return text.isascii() and text.isdigit()


def _whole_number(text: str) -> Optional[int]:
    """An option's whole number, or None. A number of more digits than Python parses is still huge."""
    if not _ascii_digits(text):
        return None
    stripped = text.lstrip("0")
    if len(stripped) > _MAX_PARSED_DIGITS:
        return _HUGE
    return int(stripped) if stripped else 0


def parse_line(line: str) -> Optional[Tuple[str, Optional[int]]]:
    """
    Decision 28 (theme-assistant spec, section 3): the reader of one list line, which is not
    ``WordList.parse_line``. Returns ``(text, score)``, or None when the line is skipped by
    rules 1 to 3 of section 3.1. Rule 7 (the length of the grid form) is applied by the caller.

    A score of digits after a minus sign is returned below 0, not skipped: ``find`` reads it as
    "never" (Decision 5 (milestone-3 design)) and shows no row of it.
    """
    line = line.strip()
    if not line or line.startswith("#"):
        return None
    cut = max(line.rfind(","), line.rfind(";"))
    score: Optional[int] = None
    if cut >= 0:
        tail = line[cut + 1 :].strip()
        number = tail.removeprefix("-")
        if not _ascii_digits(number):
            return None
        digits = number.lstrip("0")
        if len(digits) > 4000:
            return None
        score = int(digits) if digits else 0
        if number != tail:
            score = -score
        line = line[:cut].strip()
    if len(line) >= 2 and line[0] == '"' and line[-1] == '"':
        line = line[1:-1].replace('""', '"').strip()
    return line, score


def read_list(path: str) -> List[Tuple[str, str, Optional[int]]]:
    """
    Decision 28 (theme-assistant spec, section 3): the kept entries of one list file as
    ``(text, grid form, score)``, in file order.

    Raises:
        ThemeFindError: ``INVALID_WORDLIST`` when the file is missing, cannot be read or is not UTF-8.
    """
    try:
        # As the fill loader opens a file, so a line ends at LF, CRLF or a lone CR and at nothing else;
        # "utf-8-sig" drops a byte-order mark at the start of the file.
        with open(path, "r", encoding="utf-8-sig") as f:
            lines = list(f)
    except (OSError, ValueError) as e:
        raise ThemeFindError(INVALID_WORDLIST, f"Cannot read word list {path}: {e}") from None
    entries = []
    for line in lines:
        parsed = parse_line(line)
        if parsed is None:
            continue
        text, score = parsed
        form = grid_form(text)
        if MIN_ENTRY_LENGTH <= len(form) <= MAX_ENTRY_LENGTH:
            entries.append((text, form, score))
    return entries


def _label(text: str, form: str, word_form: str, word_pieces: List[str], at: str) -> str:
    """Decision 12 (theme-assistant spec, section 3): ``exact``, ``word`` or ``letters``."""
    if form == word_form:
        return "exact"
    pieces = _pieces(text)
    n = len(word_pieces)
    if at == "start":
        if pieces[:n] == word_pieces:
            return "word"
    elif at == "end":
        if pieces[len(pieces) - n :] == word_pieces:
            return "word"
    elif any(pieces[i : i + n] == word_pieces for i in range(len(pieces) - n + 1)):
        return "word"
    return "letters"


def _sort_key(label: str, list_index: int, score: Optional[int], text: str):
    """Decision 13 (theme-assistant spec, section 3): label, list order, score high to low, then text."""
    return (
        _LABEL_RANK[label],
        list_index,
        (1, 0) if score is None else (0, -score),
        text.casefold(),
        text,
    )


def check_options(
    word: str, at: str, lengths: Sequence[str], max_results: str, wordlists: Sequence[str]
) -> Tuple[str, List[int], int, List[str]]:
    """
    Section 3.4 (theme-assistant spec): the refusals, the first row that applies deciding. Returns the
    grid form of ``word``, the ``--length`` values as numbers, the ``--max-results`` number and the
    ``-w`` values with a repeated value kept once, at its first place.
    """
    word_form = grid_form(word)
    if not MIN_WORD_LENGTH <= len(word_form) <= MAX_ENTRY_LENGTH:
        raise ThemeFindError(INVALID_WORD, f"WORD must have from {MIN_WORD_LENGTH} to {MAX_ENTRY_LENGTH} letters")
    if at not in AT_VALUES:
        raise ThemeFindError(INVALID_OPTION, "--at must be start, end or any")
    numbers = []
    for text in lengths:
        number = _whole_number(text)
        if number is None or not MIN_ENTRY_LENGTH <= number <= MAX_ENTRY_LENGTH:
            raise ThemeFindError(
                INVALID_OPTION, f"--length must be a whole number from {MIN_ENTRY_LENGTH} to {MAX_ENTRY_LENGTH}"
            )
        numbers.append(number)
    limit = _whole_number(max_results)
    if limit is None or limit < 1:
        raise ThemeFindError(INVALID_OPTION, "--max-results must be a whole number above 0")
    if not wordlists:
        raise ThemeFindError(INVALID_WORDLIST, "At least one word list is required (-w)")
    return word_form, numbers, limit, list(dict.fromkeys(wordlists))


def find(
    word: str,
    wordlists: Sequence[str],
    at: str = "any",
    lengths: Sequence[str] = (),
    max_results: str = str(DEFAULT_MAX_RESULTS),
) -> Dict[str, Any]:
    """
    Decisions 12, 13 and 32 (theme-assistant spec, section 3): the object ``theme find`` prints.

    Decision 27: the search is over the lists and does not read a theme set. Decision 32: the object
    holds no count per label. ``at``, ``lengths`` and ``max_results`` arrive as the text the user typed
    and are checked here.

    Decision 5 (milestone-3 design): a "never" word is in no row and not in ``total``. Its score is the
    one ``merge_lists`` gives, each list's being that of its first line for the grid form.

    Raises:
        ThemeFindError: ``INVALID_WORD``, ``INVALID_OPTION`` or ``INVALID_WORDLIST``.
    """
    word_form, wanted, limit, paths = check_options(word, at, lengths, max_results, wordlists)
    word_pieces = _pieces(word)

    contents = [read_list(path) for path in paths]

    # Decision 13: matches with the same grid form fold into one row.
    folded: Dict[str, Dict[str, Any]] = {}
    for list_index, entries in enumerate(contents):
        for text, form, score in entries:
            # A line under 0 gives no row; it still counts for "never" below.
            if score is not None and score < 0:
                continue
            if at == "start":
                matches = form.startswith(word_form)
            elif at == "end":
                matches = form.endswith(word_form)
            else:
                matches = word_form in form
            if not matches or (wanted and len(form) not in wanted):
                continue
            label = _label(text, form, word_form, word_pieces, at)
            key = _sort_key(label, list_index, score, text)
            slot = folded.get(form)
            if slot is None:
                folded[form] = {"key": key, "row": (text, form, score, list_index, label), "lists": {list_index}}
                continue
            slot["lists"].add(list_index)
            if key < slot["key"]:
                slot["key"] = key
                slot["row"] = (text, form, score, list_index, label)

    # Of a form written twice in one list the first line holds, so the later ones are read first.
    scores = merge_lists({form: score for _, form, score in reversed(entries) if form in folded} for entries in contents)
    for form, score in scores:
        if is_never(score):
            del folded[form]

    ordered = sorted(folded.values(), key=lambda slot: slot["key"])
    results = []
    for slot in ordered[:limit]:
        text, form, score, list_index, label = slot["row"]
        results.append(
            {
                "text": text,
                "normalized": form,
                "length": len(form),
                "score": score,
                "list": paths[list_index],
                "lists": [paths[i] for i in sorted(slot["lists"])],
                "match": label,
            }
        )
    return {
        "success": True,
        "word": word,
        "normalized": word_form,
        "at": at,
        "lengths": wanted,
        "total": len(ordered),
        "truncated": len(ordered) > limit,
        "results": results,
    }
