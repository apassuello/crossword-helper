"""
The theme list file: the words of a grid's theme set as a word list, ``crossword theme list-file``.

The set stays in the grid document and the file follows it (Decisions 1 and 2, theme list file design, 2026-12-26):
nothing reads the file back into the set.
"""

from pathlib import Path
from typing import Any, Dict, List, Optional

from ..fill.state_manager import StateManager
from ..fill.word_list import WordList
from .fill_check import FillCheckError
from .theme_fit import listed_entries

# A file is the app's when its first line holds this, so changing it disowns every file already written.
_MARK = "Written by the app from the theme set"

# Decision 5 (theme list file design): the constructor chose the word, so no minimum score leaves it out.
_SCORE = 100


def theme_list_words(document: Dict[str, Any], size: int) -> List[str]:
    """
    The words of the file for ``document``'s theme set on a grid of side ``size``, in the set's order.

    Decision 3 (theme list file design): the grid forms of the entries that can go on the grid, without those the
    list reader refuses. Each is there once, as ``listed_entries`` leaves a repeated entry out.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    words = (entry["normalized"] for entry in listed_entries(document, size))
    return [word for word in words if WordList._is_valid_word(word)]


def theme_list_text(title: Optional[str], words: List[str]) -> str:
    """The whole text of the file: its first line, which names the set by ``title`` if it has one, then the words."""
    name = " ".join((title or "").split())
    of_title = f' of "{name}"' if name else ""
    first = f"# Theme list{of_title}. {_MARK}: change it in the Theme tool, a change made here is lost."
    return "\n".join([first, *(f"{word};{_SCORE}" for word in words)]) + "\n"


def write_theme_list(path: Path, text: str) -> None:
    """
    Write ``text`` to ``path`` whole, over a file the app wrote or where there is none.

    Raises:
        FillCheckError: ``NOT_A_THEME_LIST`` for a file the app did not write, which is left as it is (Decision 8,
            theme list file design); ``CANNOT_WRITE`` when the file cannot be read or written.
    """
    try:
        try:
            with open(path, "rb") as f:
                ours = _MARK.encode("utf-8") in f.readline()
        except FileNotFoundError:
            ours = True
        if not ours:
            raise FillCheckError("NOT_A_THEME_LIST", f"{path} is not a theme list file: it is left as it is")
        StateManager._atomic_write(path, text, compress=False)
    except OSError as e:
        raise FillCheckError("CANNOT_WRITE", f"Cannot write {path}: {e.strerror or e}") from None
    except UnicodeEncodeError:  # half of a surrogate pair in the title, which JSON can hold and UTF-8 cannot
        raise FillCheckError("CANNOT_WRITE", f"Cannot write {path}: the title holds a broken character") from None
