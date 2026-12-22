"""
Wordlist Path Resolution Utility

Provides shared logic for resolving wordlist names to absolute file paths.
Eliminates code duplication across route handlers.
"""

import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.core.verdicts import VERDICTS_NAME

logger = logging.getLogger(__name__)


def resolve_wordlist_paths(wordlist_names: List[str], data_dir: Path = None) -> List[str]:
    """
    Resolve wordlist names to absolute file paths.

    Supports:
    - Simple names: "comprehensive" → "data/wordlists/comprehensive.txt"
    - Names with extension: "comprehensive.txt" → "data/wordlists/comprehensive.txt"
    - Category paths: "core/common_3_letter" → "data/wordlists/core/common_3_letter.txt"

    A name is a client value, so it must resolve inside ``data_dir``: an
    absolute path, a ``..`` segment or a path relative to the working
    directory is unresolved (audit S4-3). Before, all three were handed to
    the CLI as ``-w``, and the 400 told a caller whether the file existed.

    Unresolvable names are dropped (with a warning). Use
    resolve_wordlist_paths_strict() when the caller needs to report unknown
    names to the client instead of silently continuing.

    Args:
        wordlist_names: List of wordlist names or paths
        data_dir: Base directory for wordlists (defaults to project data/wordlists/)

    Returns:
        List of absolute paths to existing wordlist files

    Example:
        >>> resolve_wordlist_paths(["comprehensive", "core/standard"])
        ['/path/to/data/wordlists/comprehensive.txt',
         '/path/to/data/wordlists/core/standard.txt']
    """
    paths, missing = resolve_wordlist_paths_strict(wordlist_names, data_dir)
    for name in missing:
        logger.warning(f"Wordlist not found: {name}")
    return paths


def resolve_wordlist_paths_strict(wordlist_names: List[str], data_dir: Path = None) -> Tuple[List[str], List[str]]:
    """
    Resolve wordlist names, reporting the ones that could not be resolved.

    Args:
        wordlist_names: List of wordlist names or paths
        data_dir: Base directory for wordlists (defaults to project data/wordlists/)

    Returns:
        Tuple of (resolved_paths, unresolved_names)
    """
    if data_dir is None:
        # Default to project data/wordlists directory
        backend_dir = Path(__file__).parent.parent.parent
        data_dir = backend_dir / "data" / "wordlists"

    wordlist_paths = []
    missing = []

    for wordlist_name in wordlist_names:
        resolved_path = _resolve_single_wordlist(wordlist_name, data_dir)
        if resolved_path:
            wordlist_paths.append(str(resolved_path))
        else:
            missing.append(wordlist_name)

    return wordlist_paths, missing


def theme_search_lists(wordlist_names: List[str], data_dir: Path = None) -> Tuple[Dict[str, str], List[str]]:
    """
    The lists a theme search reads, each path with the name its results are shown under.

    Decisions 21 and 43 (theme-assistant spec, sections 3.5 and 4.3): the named lists in the
    order given, then the phrase list ``external/broda.owl`` when it is there, named ``broda``
    (Decision 42). It is added here because no name resolves to it: names lead to ``.txt``
    files only. A file that two names lead to is searched once, under the first.

    Args:
        wordlist_names: List of wordlist names or paths
        data_dir: Base directory for wordlists (defaults to project data/wordlists/)

    Returns:
        Tuple of ({resolved_path: name} in search order, unresolved_names)
    """
    if data_dir is None:
        data_dir = Path(__file__).parent.parent.parent / "data" / "wordlists"

    paths, missing = resolve_wordlist_paths_strict(wordlist_names, data_dir)
    resolved_names = [name for name in wordlist_names if name not in missing]
    lists: Dict[str, str] = {}
    for path, name in zip(paths, resolved_names):
        lists.setdefault(path, name)

    phrase_list = _checked_file(data_dir / "external" / "broda.owl", data_dir)
    if phrase_list:
        lists.setdefault(str(phrase_list), "broda")
    return lists, missing


def name_lists(answer: Dict[str, Any], lists: Dict[str, str]) -> Dict[str, Any]:
    """
    ``theme find``'s answer with every list path replaced by its name, so none leaves the backend.

    Theme-assistant spec, section 4.6. A search also gets ``searched``, the names of the lists
    searched. A refusal can hold paths in its message.

    The adapter puts ``My verdicts`` before the lists and gives its path as its name, which a row or a
    message therefore already holds; it is not among ``searched``.

    Args:
        answer: The object ``CLIAdapter.theme_find`` returned
        lists: What ``theme_search_lists`` gave for that search
    """
    names = {**lists, VERDICTS_NAME: VERDICTS_NAME}
    if answer.get("success") is not True:
        error = str(answer.get("error", ""))
        for path, name in lists.items():
            error = error.replace(path, name)
        return {**answer, "error": error}

    results = []
    for row in answer["results"]:
        results.append({**row, "list": names[row["list"]], "lists": [names[path] for path in row["lists"]]})
    return {**answer, "results": results, "searched": list(lists.values())}


def _resolve_single_wordlist(wordlist_name: str, data_dir: Path) -> Path:
    """
    Resolve a single wordlist name to an absolute path.

    Names are accepted with or without a .txt extension
    ("comprehensive" and "comprehensive.txt" resolve to the same file).

    Args:
        wordlist_name: Wordlist name or path
        data_dir: Base wordlist directory

    Returns:
        Absolute path to wordlist file, symlinks resolved (``_checked_file``),
        or None if not found
    """
    # A client value: nothing outside data_dir (audit S4-3).
    if not isinstance(wordlist_name, str) or not wordlist_name or "\x00" in wordlist_name:
        return None
    normalised = wordlist_name.replace("\\", "/")
    if Path(wordlist_name).is_absolute() or normalised.startswith("/") or ".." in normalised.split("/"):
        return None

    # Accept names with or without the .txt extension: "comprehensive.txt"
    # used to miss every lookup (data_dir/"comprehensive.txt.txt") and
    # silently fall back to a tiny builtin list downstream.
    base_name = wordlist_name[:-4] if wordlist_name.lower().endswith(".txt") else wordlist_name

    # Handle paths with category (e.g., "core/standard")
    if "/" in base_name or "\\" in base_name:
        # Treat as relative path from data_dir
        return _checked_file(data_dir / f"{base_name}.txt", data_dir)

    # Simple name without category
    # Try in root first
    checked = _checked_file(data_dir / f"{base_name}.txt", data_dir)
    if checked:
        return checked

    # Try in common locations (core/, themed/, etc.)
    common_categories = ["core", "themed", "external", "custom"]
    for category in common_categories:
        checked = _checked_file(data_dir / category / f"{base_name}.txt", data_dir)
        if checked:
            return checked

    # Not found
    return None


def _checked_file(path: Path, data_dir: Path) -> Optional[Path]:
    """The file ``path`` names, symlinks resolved, when it is an existing file
    inside ``data_dir``; otherwise None.

    Resolved, not lexical: a symlink inside the directory must not hand the CLI
    a file outside it (audit S4-13, found by the home reviewer on MR !3). A
    link that stays inside is followed, and the resolved path is what callers
    get, so a link re-pointed after this check cannot change the file the CLI
    reads. A link that leads outside is refused like a missing list, and logged
    with its target (2026-12-12 review of PR 161).
    """
    if not path.is_file():
        return None
    root = os.path.realpath(data_dir)
    target = os.path.realpath(path)
    try:
        inside = target != root and os.path.commonpath([root, target]) == root
    except ValueError:
        # No common path: on Windows, a target on another drive.
        inside = False
    if not inside:
        logger.warning(f"Wordlist {path} resolves to {target}, outside {root}: refused")
        return None
    return Path(target)


def get_default_wordlist_paths(data_dir: Path = None) -> List[str]:
    """
    Get paths to default wordlists (comprehensive.txt).

    Args:
        data_dir: Base directory for wordlists

    Returns:
        List containing path to comprehensive.txt, or empty list if not found
    """
    return resolve_wordlist_paths(["comprehensive"], data_dir)
