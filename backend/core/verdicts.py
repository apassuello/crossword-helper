"""
``My verdicts``: the user's own list of words rejected for good, approved or rescored, one ``WORD;N`` a line.

Decision 5 (milestone-3 design): a score of 0 means "never", a rule the CLI holds (``is_never``). Here is only
the file: where it is, that it is the first list of every command run with lists, its rewriting, and its
name in what is sent to the browser.
"""

import json
import os
import shutil
import tempfile
import threading
from pathlib import Path
from typing import Iterable, List, Optional

from backend.core.wordlist_reader import line_key

VERDICTS_NAME = "my_verdicts"

_DEFAULT_PATH = Path(__file__).resolve().parents[2] / "data" / "wordlists" / "custom" / f"{VERDICTS_NAME}.txt"
_write_lock = threading.Lock()


class VerdictsUnreadable(Exception):
    """The file is there and cannot be read. The message is for the browser and holds no path."""


def verdicts_path() -> str:
    """$CROSSWORD_VERDICTS_FILE when set and not empty, else the checkout's own file; absolute. It may not exist."""
    return os.path.abspath(os.environ.get("CROSSWORD_VERDICTS_FILE") or _DEFAULT_PATH)


def with_verdicts(wordlist_paths: Iterable[str]) -> List[str]:
    """
    The lists a command is run with: the verdicts file first, when it exists, then ``wordlist_paths``.

    The first list that scores a word decides its score (``merge_lists``), so a verdict beats every list. A
    file already among the paths is moved to the front. No path gives none: a command that needs a list still
    refuses, and one that runs without does not search the verdicts alone.
    """
    paths = list(wordlist_paths)
    verdicts = verdicts_path()
    if not paths or not os.path.isfile(verdicts):
        return paths
    return [verdicts, *(path for path in paths if os.path.realpath(path) != os.path.realpath(verdicts))]


def is_verdicts(path) -> bool:
    """True when ``path`` leads to the verdicts file, or would once written."""
    verdicts = verdicts_path()
    try:
        return os.path.samefile(path, verdicts)
    except OSError:  # one of the two is not there yet; a disk may not tell capitals apart
        return os.path.realpath(path).casefold() == os.path.realpath(verdicts).casefold()


def hide_verdicts_path(text: str) -> str:
    """``text`` with the file's path, as given or with links resolved, read as its name."""
    verdicts = verdicts_path()
    spellings = {verdicts, os.path.realpath(verdicts)}
    # A command prints JSON, which writes a letter outside ASCII as an escape.
    spellings |= {json.dumps(path)[1:-1] for path in spellings}
    # The longer first: one can be a part of another.
    for spelling in sorted(spellings, key=len, reverse=True):
        text = text.replace(spelling, VERDICTS_NAME)
    return text


def read_verdicts(path: str) -> List[str]:
    """
    The lines of the verdicts file at ``path``, each with its line end; none when there is no file.

    Asked before the file is shown or changed: ``parse-wordlist`` only skips a line that is not UTF-8 text.

    Raises:
        VerdictsUnreadable: If the file is there and cannot be read as UTF-8 text
    """
    try:
        # newline="": the reader's own line ends, each kept as it is.
        with open(path, "r", encoding="utf-8", newline="") as f:
            return f.readlines()
    except FileNotFoundError:
        return []
    except UnicodeDecodeError as e:
        raise VerdictsUnreadable(f"{VERDICTS_NAME} could not be read: it is not UTF-8 text") from e
    except OSError as e:
        raise VerdictsUnreadable(f"{VERDICTS_NAME} could not be read") from e


def write_verdict(word: str, line: Optional[str]) -> None:
    """
    Put ``line`` where the first line of ``word`` is, or last, and drop its other lines; ``None`` drops them all.

    Every other line stays as written. The file is written whole through a temp file and a rename, under a
    lock, so that two requests close together lose nothing. Nothing to change writes nothing.

    Raises:
        VerdictsUnreadable: If the file cannot be read; nothing is written then
        OSError: If it cannot be written
    """
    with _write_lock:
        path = os.path.realpath(verdicts_path())
        old = read_verdicts(path)

        new: List[str] = []
        placed = False
        for raw in old:
            if raw.lstrip().startswith("#") or line_key(raw) != word:
                new.append(raw)
            elif line is not None and not placed:
                end = len(raw.rstrip("\r\n"))
                new.append(line + raw[end:])
                placed = True
        if line is not None and not placed:
            if new and not new[-1].endswith(("\n", "\r")):
                new[-1] += "\n"
            new.append(f"{line}\n")
        if new == old:
            return

        os.makedirs(os.path.dirname(path), exist_ok=True)
        handle, temp_name = tempfile.mkstemp(dir=os.path.dirname(path), prefix=f"{VERDICTS_NAME}-", suffix=".tmp")
        try:
            with open(handle, "w", encoding="utf-8", newline="") as f:
                f.writelines(new)
            if old:
                shutil.copymode(path, temp_name)
            os.replace(temp_name, path)
        except BaseException:
            Path(temp_name).unlink(missing_ok=True)
            raise
