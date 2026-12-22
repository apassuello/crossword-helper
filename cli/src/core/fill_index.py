"""
The saved index of ``check-fill``: the lists, prepared once and read back on every later check.

Milestone 2 core plan (``docs/superpowers/plans/2026-12-17-milestone-2-core.md``, "Big lists"):
reading a large list and building its ``LetterBitsetIndex`` takes seconds, and the editor checks
after every edit. The index is saved the first time a set of lists is used and built again when one
of them changes.

- **Format:** ``LetterBitsetIndex.save``'s ``.npz`` of flat arrays. It holds no pickled object and
  ``load`` reads it with NumPy's default ``allow_pickle=False``, so reading a file from this folder
  cannot run code, whoever wrote it.
- **One index per set of lists, in their order.** Two saved indexes cannot be joined: a word's id is
  its place in the merged order. The order counts because, of the lists that carry a score of their
  own for a word, the first decides its score (``merge_lists``, Decision 1 (milestone-3 design)).
- **Key:** each list's real path, size and modification time, and ``INDEX_VERSION``. The file name
  is ``<lists>-<state>.npz``: ``<lists>`` from the paths alone, ``<state>`` from all of it, so a
  changed list finds no file under its new name, is built again, and its old file is removed.
  A short first list is not among these lists: the command applies it to the saved index of the
  others in memory (``LetterBitsetIndex.with_first_list``).
- **Never half-written:** the index is written to a temp file in the same folder and renamed over
  the final name, which the file system does in one step. Two first uses at once each write a whole
  file and the last rename wins.
- **Never in the way:** a saved index that cannot be read is treated as absent, and a folder that
  cannot be written leaves the check without a saved index, not without an answer.
- **Bounded:** the folder keeps ``MAX_SAVED_INDEXES``, the most recently used. Only files this
  module names are ever removed.
"""

import hashlib
import json
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Callable, Optional, Sequence

from ..domain.letter_bitset import LetterBitsetIndex

# Part of every key. Raise it when what a build returns changes for unchanged list files: the line
# reader (``WordList.parse_line``, ``WordList``'s own validation and scoring), the rule across lists
# (``merge_lists``, ``is_never``) or the index layout.
INDEX_VERSION = 3

DEFAULT_INDEX_DIR = Path("/tmp/crossword_fill_index")

# The folder's cap. An index of a list of some 400,000 words is about 30 MB.
MAX_SAVED_INDEXES = 6

_TEMP_PREFIX = "fill-index-"
_STALE_TEMP_SECONDS = 600
_SAVED_NAME = re.compile(r"^[0-9a-f]{16}-[0-9a-f]{16}\.npz$")


def default_index_dir() -> Path:
    """$CROSSWORD_INDEX_DIR, else DEFAULT_INDEX_DIR. An empty variable counts as unset, as it does
    for the state folders."""
    return Path(os.environ.get("CROSSWORD_INDEX_DIR") or DEFAULT_INDEX_DIR)


def saved_index(
    wordlist_files: Sequence[str],
    build: Callable[[], LetterBitsetIndex],
    index_dir: Optional[Path] = None,
) -> LetterBitsetIndex:
    """
    The index of ``wordlist_files``: read from ``index_dir`` when a current one is saved there, else
    ``build()``, saved for the next check.

    ``build`` is called at most once, and its exceptions pass through: a list that cannot be read is
    the build's to refuse. Nothing else here raises.
    """
    folder = Path(index_dir) if index_dir is not None else default_index_dir()
    try:
        path = folder / _file_name(wordlist_files)
    except OSError:  # a list that is not there: no key, and the build says why
        return build()

    try:
        index = LetterBitsetIndex.load(path)
    except Exception:
        # Deliberately broad: absent, cut short, not an archive, an archive missing an array.
        # Whatever the reason, the index is built again and this file replaced.
        index = None
    if index is not None and index.stats()["words"] == 0:
        # An archive holding the alphabet and no length loads without an error, as an index of no
        # words, and would leave every entry of every grid without one. A list that really has no
        # word costs one read of it per check.
        index = None
    if index is not None:
        _mark_used(path)
        return index

    index = build()
    _save(index, path)
    return index


def _file_name(wordlist_files: Sequence[str]) -> str:
    """``<lists>-<state>.npz`` for these files as they are now. Raises OSError for an absent file."""
    paths = [os.path.realpath(wordlist_file) for wordlist_file in wordlist_files]
    state = [INDEX_VERSION]
    for path in paths:
        stat = os.stat(path)
        state.append([path, stat.st_size, stat.st_mtime_ns])
    return f"{_digest(paths)}-{_digest(state)}.npz"


def _digest(value) -> str:
    return hashlib.sha256(json.dumps(value).encode("utf-8")).hexdigest()[:16]


def _mark_used(path: Path) -> None:
    """Set the file's date to now, so the cap removes the index unused the longest."""
    try:
        os.utime(path)
    except OSError:
        pass


def _save(index: LetterBitsetIndex, path: Path) -> None:
    """Write ``index`` to ``path`` through a temp file and one rename; on any OSError, save nothing."""
    try:
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        handle, temp_name = tempfile.mkstemp(dir=path.parent, prefix=_TEMP_PREFIX, suffix=".tmp")
        os.close(handle)
        try:
            index.save(Path(temp_name))
            os.replace(temp_name, path)
        except BaseException:
            Path(temp_name).unlink(missing_ok=True)
            raise
        _prune(path)
    except OSError:
        pass


def _prune(kept: Path) -> None:
    """
    After ``kept`` was written: remove the older states of the same lists, the indexes beyond the
    cap (least recently used first) and the temp files a killed run left. A file whose name is not
    one this module gives is never touched; a temp file younger than ``_STALE_TEMP_SECONDS`` may be
    another run's, being written now.
    """
    same_lists = kept.name.split("-")[0] + "-"
    now = time.time()
    others = []
    for entry in kept.parent.iterdir():
        try:
            if entry.name.startswith(_TEMP_PREFIX) and entry.suffix == ".tmp":
                if now - entry.stat().st_mtime > _STALE_TEMP_SECONDS:
                    entry.unlink(missing_ok=True)
            elif _SAVED_NAME.match(entry.name) and entry.name != kept.name:
                if entry.name.startswith(same_lists):
                    entry.unlink(missing_ok=True)
                else:
                    others.append((entry.stat().st_mtime, entry))
        except OSError:
            continue  # gone already: another run pruned it
    others.sort(key=lambda dated: dated[0], reverse=True)
    for _, entry in others[max(MAX_SAVED_INDEXES - 1, 0) :]:
        entry.unlink(missing_ok=True)
