"""The theme report: what ``theme report`` says about a theme set, and what it refuses.

Implements Decisions 8 to 13 (milestone-1 spec, section 4) and Decision 29 (milestone-1 spec, section 6),
which adds the ``aside`` mark, status and entry field. The report reads two keys of a parsed
grid file, ``size`` and ``theme``, and no other (Decision 8), so a file that holds only those two is
valid input. There is no Click here: ``cli.py``'s ``theme report`` reads the file and prints what
this module returns or raises.

A refusal is a ``ThemeReportError``. Its ``code`` is ``None`` for rows 4 to 6 of Decision 13 and
``INVALID_THEME_CODE`` for rows 7 to 11, which is the difference the printed object carries. The
messages of rows 4, 6 and 7 are ``grid_file``'s, shared and not retyped.
"""

from typing import Any, Dict, List, Optional

from .conventions import ConventionHelper
from .grid_file import GridFileError, check_document_object, check_size, check_theme

# Decision 13 (milestone-1 spec, section 4): the ``code`` printed with a refusal of rows 7 to 11.
INVALID_THEME_CODE = "INVALID_THEME"

# Decision 10 (milestone-1 spec, section 4): the length below which the grid has no slot.
MIN_ENTRY_LENGTH = 3


class ThemeReportError(ValueError):
    """A file the report refuses. The message is shown to the user; ``code`` is None or ``INVALID_THEME``."""

    def __init__(self, message: str, code: Optional[str] = None):
        super().__init__(message)
        self.code = code


def _invalid_theme(message: str) -> ThemeReportError:
    return ThemeReportError(message, INVALID_THEME_CODE)


_ENTRIES_BAD = 'Invalid theme: "entries" must be a list of objects that each hold a string "text"'


def check_document(data: Any) -> Dict[str, Any]:
    """
    Decision 13, rows 4 to 11 (milestone-1 spec, section 4): the file's parsed JSON, or a refusal.
    Decision 29 (milestone-1 spec, section 6) adds a fourth check to row 10, after ``revealer``: an
    entry's ``aside``, when present, is ``true`` or ``false``. It does not change row 11: an entry
    that is set aside and marked ``centre`` still counts toward the one allowed ``centre``.

    Returns ``{"size", "title", "entries"}``: the checked ``size``, the ``theme``'s ``title`` (None
    when absent) and its ``entries`` (``[]`` when ``theme`` or ``entries`` is absent). The checks run
    in the spec's order and the first fault decides.

    Raises:
        ThemeReportError: with code None for rows 4 to 6, ``INVALID_THEME`` for rows 7 to 11.
    """
    try:
        check_document_object(data)
    except GridFileError as e:
        raise ThemeReportError(str(e)) from None
    if "size" not in data:
        raise ThemeReportError('Invalid grid data: missing "size"')
    size = data["size"]
    try:
        check_size(size)
    except GridFileError as e:
        raise ThemeReportError(str(e)) from None

    title = None
    entries: List[Dict[str, Any]] = []
    if "theme" in data:
        theme = data["theme"]
        try:
            check_theme(theme)
        except GridFileError as e:
            raise _invalid_theme(str(e)) from None
        if "title" in theme:
            if not isinstance(theme["title"], str):
                raise _invalid_theme('Invalid theme: "title" must be a string')
            title = theme["title"]
        if "entries" in theme:
            raw = theme["entries"]
            if not isinstance(raw, list):
                raise _invalid_theme(_ENTRIES_BAD)
            for element in raw:
                if not isinstance(element, dict) or not isinstance(element.get("text"), str):
                    raise _invalid_theme(_ENTRIES_BAD)
                # isinstance, not `in (True, False)`: 1 == True and 0 == False in Python.
                if "centre" in element and not isinstance(element["centre"], bool):
                    raise _invalid_theme('Invalid theme: "centre" must be true or false')
                if "revealer" in element and not isinstance(element["revealer"], bool):
                    raise _invalid_theme('Invalid theme: "revealer" must be true or false')
                if "aside" in element and not isinstance(element["aside"], bool):
                    raise _invalid_theme('Invalid theme: "aside" must be true or false')
            entries = raw
            if sum(1 for element in entries if element.get("centre") is True) > 1:
                raise _invalid_theme('Invalid theme: more than one entry is marked "centre"')
    return {"size": size, "title": title, "entries": entries}


def _statuses(size: int, forms: List[str], centres: List[bool], asides: List[bool]) -> List[str]:
    """
    Decision 10 (milestone-1 spec, section 4): each entry's status, the first row that applies.
    Decision 29 (milestone-1 spec, section 6) adds the first row, ``aside``, for an entry marked
    ``"aside": true``, and limits ``duplicate`` to an earlier entry that is not set aside.

    Decision 11: ``orphan`` and ``paired`` are by length, among the entries no earlier row took.
    """
    statuses: List[Optional[str]] = []
    seen = set()
    for form, marked, set_aside in zip(forms, centres, asides):
        if set_aside:
            # Not counted for pairs, and not an earlier entry for `duplicate` (Decision 29).
            statuses.append("aside")
            continue
        if len(form) < MIN_ENTRY_LENGTH:
            status: Optional[str] = "too_short"
        elif len(form) > size:
            status = "too_long"
        elif form in seen:
            status = "duplicate"
        elif marked:
            status = "centre"
        else:
            status = None  # counted: orphan or paired, decided below
        seen.add(form)  # every earlier entry that is not set aside counts for `duplicate`, whatever its status
        statuses.append(status)

    per_length: Dict[int, int] = {}
    for form, status in zip(forms, statuses):
        if status is None:
            per_length[len(form)] = per_length.get(len(form), 0) + 1
    return [
        status if status is not None else ("paired" if per_length[len(form)] > 1 else "orphan")
        for form, status in zip(forms, statuses)
    ]


def build_report(data: Any) -> Dict[str, Any]:
    """
    Decisions 10 to 12 (milestone-1 spec, section 4): the report on a parsed grid file. Decision 29
    (milestone-1 spec, section 6): each entry also holds ``aside``, ``True`` only when the element
    holds ``"aside": true``.

    Returns the object ``theme report`` prints on success, ``success`` included. Decision 11: pairs are
    by length and the report assumes half-turn symmetry. Decision 12: ``centre`` is None when no entry
    is marked, else ``{"index", "fits"}``.

    Raises:
        ThemeReportError: the file is refused (Decision 13, rows 4 to 11).
    """
    checked = check_document(data)
    size = checked["size"]
    helper = ConventionHelper()
    forms = [helper.normalize(element["text"])[0] for element in checked["entries"]]
    centres = [element.get("centre") is True for element in checked["entries"]]
    asides = [element.get("aside") is True for element in checked["entries"]]
    statuses = _statuses(size, forms, centres, asides)

    entries = [
        {
            "index": index,
            "text": element["text"],
            "normalized": form,
            "length": len(form),
            "centre": marked,
            "revealer": element.get("revealer") is True,
            "aside": aside,
            "status": status,
        }
        for index, (element, form, marked, aside, status) in enumerate(
            zip(checked["entries"], forms, centres, asides, statuses)
        )
    ]

    by_length: Dict[int, List[int]] = {}
    orphans: List[int] = []
    for entry in entries:
        if entry["status"] in ("orphan", "paired"):
            by_length.setdefault(entry["length"], []).append(entry["index"])
        if entry["status"] == "orphan":
            orphans.append(entry["index"])

    centre = None
    for entry in entries:
        if entry["centre"]:
            fits = entry["status"] == "centre" and size % 2 == 1 and entry["length"] % 2 == 1
            centre = {"index": entry["index"], "fits": fits}

    return {
        "success": True,
        "size": size,
        "title": checked["title"],
        "entries": entries,
        "lengths": [{"length": n, "indexes": by_length[n]} for n in sorted(by_length)],
        "orphans": orphans,
        "centre": centre,
    }
