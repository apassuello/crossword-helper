"""
Flask API routes for wordlist management.

This module provides endpoints for listing, viewing, creating, updating,
and analyzing wordlists, and for ``My verdicts``, which is changed through its own routes alone.
"""

import logging
import os
import re
import subprocess
import tempfile
import threading
from typing import Dict, Optional, Tuple

from flask import Blueprint, jsonify, request

from backend.core.cli_adapter import get_adapter
from backend.core.verdicts import (
    VERDICTS_NAME,
    VerdictsUnreadable,
    is_verdicts,
    read_verdicts,
    verdicts_path,
    write_verdict,
)
from backend.data.wordlist_manager import WordListManager

wordlist_api = Blueprint("wordlist_api", __name__)

logger = logging.getLogger(__name__)

# (path, size, modification time) of a list file -> its words with a score of their own. The lock keeps
# requests that arrive together from each reading the same list.
_scored_counts: Dict[Tuple[str, int, int], int] = {}
_scored_counts_lock = threading.Lock()

# Initialize wordlist manager
wordlist_manager = WordListManager()

# Categories whose lists were created by users and may be freely edited or
# deleted. Everything else (core, themed, external, root-level shipped lists
# like comprehensive) is a built-in list and is protected from destructive
# operations — there is no undo for rewriting a shipped wordlist.
EDITABLE_CATEGORIES = {"custom", "imports"}


def _get_category(name: str) -> str:
    """Category for a wordlist: metadata first, then its directory prefix."""
    metadata = wordlist_manager._metadata.get("wordlists", {}).get(name, {})
    category = metadata.get("category")
    if category:
        return category
    if "/" in name:
        return name.split("/")[0]
    # Root-level lists without metadata (comprehensive, ...) are
    # shipped data files.
    return "builtin"


def _is_builtin(name: str) -> bool:
    """True when the wordlist is a shipped/built-in list (not user-editable).

    Decided from the name alone: the first path segment is the directory the
    file lives in, and only ``custom/`` and ``imports/`` are editable. A name
    with no ``/`` is a root-level shipped list. Metadata is deliberately not
    consulted: it is writable through a metadata-only PUT, so trusting its
    ``category`` let a caller reclassify a shipped list as editable and then
    overwrite or delete it (#65). ``_get_category`` still reads metadata, for
    display only.
    """
    if "/" not in name:
        return True
    return name.split("/")[0] not in EDITABLE_CATEGORIES


def _bad_path(error: str):
    """400 response for a name or category that could escape the word-list directory."""
    return jsonify({"error": error}), 400


def _path_problem(name):
    """Why ``name`` cannot be a word-list path, or None when it is acceptable.

    ``WordListManager.path_for`` decides (non-strings, NUL bytes, absolute
    paths, ``..`` segments, anything resolving outside the word-list
    directory). Runs before anything is written.
    """
    try:
        wordlist_manager.path_for(name)
    except ValueError as e:
        return str(e)
    return None


def _names_file(key, filepath) -> bool:
    """True when metadata ``key`` is a name ``path_for`` maps to ``filepath``."""
    try:
        return wordlist_manager.path_for(key) == filepath
    except ValueError:
        return False


def _builtin_refusal(name: str, operation: str):
    """403 response for destructive operations on built-in lists."""
    return (
        jsonify(
            {
                "error": (
                    f'Wordlist "{name}" is a built-in list and cannot be {operation}. '
                    "Built-in lists are read-only; create or import a custom list instead."
                ),
                "category": _get_category(name),
                "builtin": True,
            }
        ),
        403,
    )


def _verdicts_refusal(name: str):
    """400 response when the list ``name`` leads to is ``My verdicts``, else None."""
    if is_verdicts(wordlist_manager.path_for(name)):
        return _bad_path(f'"{VERDICTS_NAME}" is not a word list; change it through /api/wordlists/verdicts')
    return None


def _scored_words(filepath: str) -> Optional[int]:
    """How many words of the list file have a score of their own, or None when the count failed.

    Asked once for each state of the file; a failed count is not kept.
    """
    try:
        path = os.path.realpath(filepath)
        stat = os.stat(path)
        state = (path, stat.st_size, stat.st_mtime_ns)
        with _scored_counts_lock:
            if state not in _scored_counts:
                answer = get_adapter().list_scores(path)
                if not answer.get("success"):
                    logger.warning("list-scores failed for %s: %s", path, answer.get("error"))
                    return None
                _scored_counts[state] = answer["scored"]
            return _scored_counts[state]
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        logger.warning("list-scores failed for %s: %s", filepath, e)
        return None


@wordlist_api.route("/wordlists", methods=["GET"])
def list_wordlists():
    """
    GET /api/wordlists - List all available wordlists with metadata.

    Query params:
    - category: Filter by category (core, themed, custom, etc.)

    Returns:
    {
        "wordlists": [...],
        "categories": {...},
        "tags": {...}
    }

    Each list has "scored": how many of its words have a score of their own, or null
    when ``crossword list-scores`` failed. ``My verdicts`` is not listed: it is not a list to tick.
    """
    try:
        category = request.args.get("category")

        listed = wordlist_manager.list_all(category=category)
        wordlists = [wordlist for wordlist in listed if not is_verdicts(wordlist["filepath"])]
        for wordlist in wordlists:
            wordlist["scored"] = _scored_words(wordlist["filepath"])
        categories = wordlist_manager.get_categories()
        tags = wordlist_manager.get_tags()

        return (
            jsonify({"wordlists": wordlists, "categories": categories, "tags": tags}),
            200,
        )
    except Exception as e:
        return jsonify({"error": str(e)}), 500


def _verdict_refused(error: str, status: int = 400):
    return jsonify({"success": False, "error": error}), status


def _verdict_word(word) -> Optional[str]:
    """``word`` as ``crossword normalize`` writes it, or None when no list could hold it."""
    if not isinstance(word, str):
        return None
    try:
        normalized = get_adapter().normalize(word)["normalized"]
    except (OSError, ValueError):  # empty, or not a value a command line can carry
        return None
    return normalized if re.fullmatch("[A-Z]{3,21}", normalized) else None


def _verdicts_reply():
    """The file's lines as ``crossword parse-wordlist`` reads them; none when there is no file.

    Raises:
        VerdictsUnreadable: If the file is there and cannot be read
    """
    path = verdicts_path()
    words = get_adapter().parse_wordlist(path)["words"] if read_verdicts(path) else []
    return jsonify({"success": True, "verdicts": words}), 200


def _change_verdict(word: Optional[str], score: Optional[int]):
    """Write the word's line, or with no score remove it, and answer with the lines."""
    if word is None:
        return _verdict_refused("'word' must be a word of 3 to 21 letters, A to Z")
    try:
        write_verdict(word, None if score is None else f"{word};{score}")
        return _verdicts_reply()
    except VerdictsUnreadable as e:
        logger.warning("Changing %s refused: %s", VERDICTS_NAME, e.__cause__)
        return _verdict_refused(str(e), 500)
    except Exception:
        # The message of a failure holds the file's path.
        logger.exception("Changing %s failed", VERDICTS_NAME)
        return _verdict_refused(f"{VERDICTS_NAME} could not be changed", 500)


@wordlist_api.route("/wordlists/verdicts", methods=["GET"])
def get_verdicts():
    """GET /api/wordlists/verdicts - the lines of ``My verdicts``, in file order."""
    try:
        return _verdicts_reply()
    except VerdictsUnreadable as e:
        logger.warning("Reading %s refused: %s", VERDICTS_NAME, e.__cause__)
        return _verdict_refused(str(e), 500)
    except Exception:
        logger.exception("Reading %s failed", VERDICTS_NAME)
        return _verdict_refused(f"{VERDICTS_NAME} could not be read", 500)


@wordlist_api.route("/wordlists/verdicts", methods=["POST"])
def set_verdict():
    """
    POST /api/wordlists/verdicts - ``{"word": "aroni", "score": 0}`` writes ``ARONI;0``.

    The score is a whole number from 0 to 100, 0 meaning "never" (Decision 5 (milestone-3 design)). A line
    already there for the word is replaced; the answer is that of GET.
    """
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _verdict_refused("The body must be a JSON object")
    score = data.get("score")
    # bool is an int to Python and not a score.
    if type(score) is not int or not 0 <= score <= 100:
        return _verdict_refused("'score' must be a whole number from 0 to 100")
    return _change_verdict(_verdict_word(data.get("word")), score)


@wordlist_api.route("/wordlists/verdicts/<word>", methods=["DELETE"])
def remove_verdict(word):
    """DELETE /api/wordlists/verdicts/<word> - remove the word's line; none there is a success too."""
    return _change_verdict(_verdict_word(word), None)


@wordlist_api.route("/wordlists/<path:name>", methods=["GET"])
def get_wordlist(name):
    """
    GET /api/wordlists/<name> - Get specific wordlist content and metadata.

    Query params:
    - stats: Include word statistics (true/false)

    Returns:
    {
        "metadata": {...},
        "words": [...],
        "stats": {...}  // if requested
    }
    """
    try:
        include_stats = request.args.get("stats", "false").lower() == "true"

        # Audit S4-1: GET used to skip the path check POST, PUT and DELETE make.
        problem = _path_problem(name)
        if problem:
            return _bad_path(problem)

        # Load words
        words = wordlist_manager.load(name)

        # Get metadata
        metadata = wordlist_manager.get_wordlist_info(name)

        response = {"metadata": metadata, "words": words}

        # Add statistics if requested
        if include_stats:
            response["stats"] = wordlist_manager.analyze_words(name)

        return jsonify(response), 200

    except FileNotFoundError:
        return jsonify({"error": f'Wordlist "{name}" not found'}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@wordlist_api.route("/wordlists/<path:name>", methods=["POST"])
def create_wordlist(name):
    """
    POST /api/wordlists/<name> - Create new wordlist.

    Body:
    {
        "words": ["WORD1", "WORD2"],
        "metadata": {
            "description": "...",
            "tags": ["tag1", "tag2"],
            "difficulty": "easy|medium|hard"
        }
    }
    """
    try:
        data = request.json

        if not data or "words" not in data:
            return jsonify({"error": "Words array required"}), 400

        problem = _path_problem(name)
        if problem:
            return _bad_path(problem)

        # A name with no category prefix goes under custom/ so it stays
        # editable and deletable (spec O10) -- unless it names a shipped
        # root-level list, which stays protected.
        if "/" not in name:
            if wordlist_manager.path_for(name).exists() and _is_builtin(name):
                return _builtin_refusal(name, "overwritten")
            name = f"custom/{name}"
            # Checked again: `custom/<name>` can be a symlink out of the
            # directory, which path_for refuses (2026-12-12 review of PR 161).
            problem = _path_problem(name)
            if problem:
                return _bad_path(problem)

        # Refuse overwriting/merging into an existing built-in list. path_for,
        # not f"{name}.txt": `core/x.txt` used to be checked as `core/x.txt.txt`
        # and then written as `core/x.txt` (audit S4-2).
        existing = wordlist_manager.path_for(name)
        if existing.exists() and _is_builtin(name):
            return _builtin_refusal(name, "overwritten")

        refusal = _verdicts_refusal(name)
        if refusal:
            return refusal

        # Create wordlist
        wordlist_manager.add_words(name, data["words"], create=True)

        # Update metadata if provided
        if "metadata" in data:
            metadata = wordlist_manager._metadata
            metadata["wordlists"][name] = {
                **metadata["wordlists"].get(name, {}),
                **data["metadata"],
            }
            wordlist_manager.save_metadata()

        return (
            jsonify(
                {
                    "message": f'Wordlist "{name}" created successfully',
                    "name": name,
                    "word_count": len(data["words"]),
                }
            ),
            201,
        )

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@wordlist_api.route("/wordlists/<path:name>", methods=["PUT"])
def update_wordlist(name):
    """
    PUT /api/wordlists/<name> - Update existing wordlist.

    Body:
    {
        "words": ["WORD1", "WORD2"],  // Replace all words
        "add_words": ["WORD3"],        // Add specific words
        "remove_words": ["WORD4"],     // Remove specific words
        "metadata": {...}              // Update metadata
    }
    """
    try:
        data = request.json

        if not data:
            return jsonify({"error": "Request body required"}), 400

        problem = _path_problem(name)
        if problem:
            return _bad_path(problem)

        refusal = _verdicts_refusal(name)
        if refusal:
            return refusal

        # Word-level updates rewrite the underlying file — refuse for
        # built-in lists (metadata-only updates remain allowed).
        touches_words = any(key in data for key in ("words", "add_words", "remove_words"))
        if touches_words and _is_builtin(name):
            return _builtin_refusal(name, "modified")

        # Handle word updates
        if "words" in data:
            # Replace all words (path_for: `custom/x.txt` is that file, not
            # `custom/x.txt.txt`, audit S4-6)
            filepath = wordlist_manager.path_for(name)
            filepath.parent.mkdir(parents=True, exist_ok=True)

            # An entry may carry ``;N``; strip, uppercase, drop blanks
            entries = [w.strip().upper() for w in data["words"]]
            with open(filepath, "w", encoding="utf-8") as f:
                for entry in entries:
                    if entry:
                        f.write(f"{entry}\n")

            # Clear the whole cache, as delete_wordlist does: load() caches under
            # whatever spelling the caller used, so `custom/x` and `custom/x.txt`
            # are two keys for this one file, and evicting only `name` left the
            # other serving the old words.
            wordlist_manager._cache.clear()

        elif "add_words" in data or "remove_words" in data:
            # Both go through the manager so stored ;N scores survive
            # (FileNotFoundError -> 404 below when the list doesn't exist).
            if "add_words" in data:
                wordlist_manager.add_words(name, data["add_words"])

            if "remove_words" in data:
                wordlist_manager.remove_words(name, data["remove_words"])

        # Update metadata if provided
        if "metadata" in data:
            metadata = wordlist_manager._metadata
            if name not in metadata["wordlists"]:
                metadata["wordlists"][name] = {}
            metadata["wordlists"][name].update(data["metadata"])
            wordlist_manager.save_metadata()

        return jsonify({"message": f'Wordlist "{name}" updated successfully'}), 200

    except FileNotFoundError:
        return jsonify({"error": f'Wordlist "{name}" not found'}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@wordlist_api.route("/wordlists/<path:name>", methods=["DELETE"])
def delete_wordlist(name):
    """
    DELETE /api/wordlists/<name> - Delete wordlist.
    """
    try:
        problem = _path_problem(name)
        if problem:
            return _bad_path(problem)

        refusal = _verdicts_refusal(name)
        if refusal:
            return refusal

        filepath = wordlist_manager.path_for(name)

        if not filepath.exists():
            return jsonify({"error": f'Wordlist "{name}" not found'}), 404

        # Refuse deleting built-in lists
        if _is_builtin(name):
            return _builtin_refusal(name, "deleted")

        # Metadata keys that name this file, matched BEFORE the unlink:
        # path_for maps an extensionless legacy name (`custom/my.list`, a file
        # POST used to create) to the file only while it exists, and to
        # `custom/my.list.txt` once it is gone (Greptile on PR 156).
        entries = wordlist_manager._metadata["wordlists"]
        stale = [key for key in list(entries) if _names_file(key, filepath)]

        # Delete file
        filepath.unlink()

        # Clear, not evict per key: a per-key rule must reproduce load()'s
        # direct-path-then-.txt resolution, and a key whose file is gone can
        # resolve to a sibling (custom/mine.txt -> custom/mine.txt.txt). After
        # the unlink, so a concurrent GET cannot re-cache the present file (#98).
        wordlist_manager._cache.clear()

        # Remove from metadata under every key that names this file: `custom/x`
        # and `custom/x.txt` are one list (path_for), and an entry left under
        # the other spelling came back when the list was recreated.
        for key in stale:
            del entries[key]
        if stale:
            wordlist_manager.save_metadata()

        return jsonify({"message": f'Wordlist "{name}" deleted successfully'}), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@wordlist_api.route("/wordlists/search", methods=["POST"])
def search_wordlists():
    """
    POST /api/wordlists/search - Search for words across wordlists.

    Body:
    {
        "pattern": "?A?E",
        "wordlists": ["core/common_3_letter", "themed/slang"]  // optional
    }
    """
    try:
        data = request.json

        if not data or "pattern" not in data:
            return jsonify({"error": "Pattern required"}), 400

        # Audit S4-1: a listed name could be any file on the server.
        names = data.get("wordlists")
        if names is not None:
            if not isinstance(names, list):
                return jsonify({"error": "wordlists must be a list of names"}), 400
            for listed in names:
                problem = _path_problem(listed)
                if problem:
                    return _bad_path(problem)

        results = wordlist_manager.search_pattern(data["pattern"], data.get("wordlists"))

        # Group by word
        word_sources = {}
        for word, source in results:
            if word not in word_sources:
                word_sources[word] = []
            word_sources[word].append(source)

        return (
            jsonify(
                {
                    "pattern": data["pattern"],
                    "total_matches": len(word_sources),
                    "results": [{"word": word, "sources": sources} for word, sources in word_sources.items()],
                }
            ),
            200,
        )

    except Exception as e:
        return jsonify({"error": str(e)}), 500


def _parse_content(content: str) -> dict:
    """Parse uploaded text through the CLI (the one definition of a list line)."""
    fd, path = tempfile.mkstemp(suffix=".txt")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
        return get_adapter().parse_wordlist(path)
    finally:
        os.unlink(path)


@wordlist_api.route("/wordlists/import", methods=["POST"])
def import_wordlist():
    """
    POST /api/wordlists/import - Import wordlist from text or URL.

    Content is parsed by the CLI (``parse-wordlist``). Zero valid words gives
    400 ``{"error", "skipped", "reasons"}``; ``dry_run: true`` returns the parse
    result (200) and stores nothing. Otherwise one canonical line per word is
    stored and the metadata entry is merged, never replaced.

    Body:
    {
        "name": "imported_list",
        "content": "WORD1\nWORD2\n...",  // Direct text
        "url": "https://...",              // Or URL to fetch
        "category": "imports",
        "dry_run": false,                  // true: preview only
        "metadata": {...}
    }
    """
    try:
        data = request.json

        if not data or "name" not in data:
            return jsonify({"error": "Name required"}), 400

        if "content" not in data and "url" not in data:
            return jsonify({"error": "Either content or url required"}), 400

        if "content" not in data:
            # URL import would go here
            return jsonify({"error": "URL import not yet implemented"}), 501

        if not isinstance(data["content"], str):
            return jsonify({"error": "content must be a string"}), 400

        # Validate the destination before parsing or writing anything
        category = data.get("category", "imports")
        for part in (category, data["name"]):
            problem = _path_problem(part)
            if problem:
                return _bad_path(problem)
        name_with_category = f"{category}/{data['name']}"
        problem = _path_problem(name_with_category)
        if problem:
            return _bad_path(problem)
        if _is_builtin(name_with_category):
            return _builtin_refusal(name_with_category, "overwritten")
        refusal = _verdicts_refusal(name_with_category)
        if refusal:
            return refusal

        parsed = _parse_content(data["content"])
        words = parsed["words"]

        if not words:
            reasons: dict = {}
            for item in parsed["skipped"]:
                reasons[item["reason"]] = reasons.get(item["reason"], 0) + 1
            return (
                jsonify(
                    {
                        "error": "No valid words found",
                        "skipped": len(parsed["skipped"]),
                        "reasons": reasons,
                    }
                ),
                400,
            )

        # Preview: report the parse, store nothing (spec O6)
        if data.get("dry_run") is True:
            return jsonify(parsed), 200

        # Canonical lines (spec O5): WORD;N when a score was given, else WORD
        lines = [w["word"] if w["score"] is None else f"{w['word']};{w['score']}" for w in words]
        wordlist_manager.add_words(name_with_category, lines, create=True)

        # Merge into the stored entry: keep `name` and anything else already there
        supplied = data.get("metadata", {})
        entry = wordlist_manager._metadata["wordlists"].setdefault(name_with_category, {})
        entry.update(
            {
                "category": category,
                "description": supplied.get("description", entry.get("description", "Imported wordlist")),
                "tags": supplied.get("tags", entry.get("tags", ["imported"])),
                "source": data.get("url", "direct_import"),
            }
        )
        wordlist_manager.save_metadata()

        return (
            jsonify(
                {
                    "message": "Wordlist imported successfully",
                    "name": name_with_category,
                    "word_count": len(words),
                }
            ),
            201,
        )

    except Exception as e:
        return jsonify({"error": str(e)}), 500
