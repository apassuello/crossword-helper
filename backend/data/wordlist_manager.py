"""
Wordlist management and search utilities.

This module handles loading, caching, and searching local wordlist files
for pattern matching and word validation operations. Enhanced to support
categories, metadata, and advanced operations.
"""

import json
import logging
import os
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.core.wordlist_reader import line_key, read_wordlist_words_ordered

logger = logging.getLogger(__name__)


def _written_line(text: str) -> str:
    """``text`` uppercased, unless that would change its key (``"ß".upper()`` is
    ``"SS"``): then as given, so a skipped line stays skipped (spec 0.2.14 4.1)."""
    upper = text.upper()
    return upper if line_key(upper) == line_key(text) else text


class WordListManager:
    """Enhanced wordlist manager with metadata and category support."""

    def __init__(self, wordlist_dir: str = "data/wordlists"):
        """
        Initialize word list manager.

        Args:
            wordlist_dir: Root directory containing wordlist categories
        """
        self.wordlist_dir = Path(wordlist_dir)
        self._cache: Dict[str, List[str]] = {}
        self._metadata: Optional[Dict[str, Any]] = None
        self._load_metadata()

    def _load_metadata(self) -> None:
        """Load metadata.json file."""
        metadata_path = self.wordlist_dir / "metadata.json"
        if metadata_path.exists():
            with open(metadata_path, "r") as f:
                self._metadata = json.load(f)
        else:
            self._metadata = {"wordlists": {}, "categories": {}, "tags": {}}

    def save_metadata(self) -> None:
        """Save metadata back to file."""
        metadata_path = self.wordlist_dir / "metadata.json"
        with open(metadata_path, "w") as f:
            json.dump(self._metadata, f, indent=2)

    def path_for(self, name: str) -> Path:
        """The file ``name`` names, inside ``wordlist_dir``; ValueError if it cannot be one.

        The one suffix rule: a name ending in ``.txt`` is used as given; any
        other name gets ``.txt`` appended, unless the file it names as given
        already exists. So ``custom/x`` and ``custom/x.txt`` are one file, and
        ``custom/my.list`` (how ``list_all`` lists ``custom/my.list.txt``) is
        that file for every route, not only for ``load`` (Greptile on PR 156:
        DELETE and PUT took ``.list`` for the suffix and missed it).
        Refuses a non-string or empty name, a NUL byte, an absolute path
        (``wordlist_dir / "/abs"`` drops the directory silently) and a ``..``
        segment, then checks the joined path lexically: with those refused it
        cannot leave the directory, and then checks it again with symlinks
        resolved, so a link inside the directory cannot carry a read or a write
        outside it (audit S4-13: S4-1 had dropped the resolved check the write
        routes made before it, found by the home reviewer on MR !3).
        Before audit S4 (ledger S4-1, S4-2, S4-6) each caller built the path
        its own way, so GET read any file and POST, PUT and DELETE each
        disagreed with load() about ``.txt``.
        """
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Name and category must be non-empty strings")
        if "\x00" in name:
            raise ValueError("Invalid path")
        normalised = name.replace("\\", "/")
        if os.path.isabs(name) or normalised.startswith("/") or (len(name) > 1 and name[1] == ":"):
            raise ValueError("Absolute paths are not allowed")
        if ".." in normalised.split("/"):
            raise ValueError("'..' segments are not allowed")
        filepath = self.wordlist_dir / name
        if filepath.suffix != ".txt" and not filepath.is_file():
            filepath = filepath.with_name(filepath.name + ".txt")
        root = os.path.normpath(os.path.abspath(self.wordlist_dir))
        target = os.path.normpath(os.path.abspath(filepath))
        if os.path.commonpath([root, target]) != root or target == root:
            raise ValueError("Path escapes the word-list directory")
        real_root = os.path.realpath(self.wordlist_dir)
        real_target = os.path.realpath(filepath)
        if os.path.commonpath([real_root, real_target]) != real_root or real_target == real_root:
            raise ValueError("Path escapes the word-list directory")
        return filepath

    def load(self, name: str) -> List[str]:
        """
        Load word list from file (with caching).
        Supports category paths like 'core/common_3_letter'.

        Args:
            name: Wordlist name (can include category path)

        Lines are read by the solver's parser (novice-readiness spec 0.2.12
        section 4, P5): accents fold, ``WORD;N`` and ``word,N`` lose the score,
        and a word the solver rejects is skipped. File order, each word once.

        Returns:
            List of words (uppercase, folded)

        Raises:
            ValueError: If ``name`` cannot name a file inside the directory (``path_for``)
            FileNotFoundError: If wordlist doesn't exist
            OSError, UnicodeDecodeError: If it cannot be read whole (nothing is cached)
        """
        # Return cached version if available
        if name in self._cache:
            return self._cache[name]

        filepath = self.path_for(name)

        # Also try legacy flat structure for backward compatibility
        if not filepath.exists():
            filepath = self.path_for(f"{name}.txt")

        if not filepath.exists():
            raise FileNotFoundError(f"Wordlist '{name}' not found at {filepath}")

        words = read_wordlist_words_ordered(filepath, strict=True)

        self._cache[name] = words
        return words

    def list_all(self, category: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        List all available wordlists with metadata.

        Args:
            category: Optional category filter

        Returns:
            List of wordlist info dictionaries
        """
        wordlists = []

        # Walk through directory structure
        for root, dirs, files in os.walk(self.wordlist_dir):
            # Skip archive, external and raw (unfiltered) directories
            dirs[:] = [d for d in dirs if d not in ("archive", "external", "raw")]
            root_path = Path(root)

            txt_files = [f for f in files if f.endswith(".txt")]

            for filename in txt_files:
                # Get relative path from wordlist_dir
                rel_path = root_path.relative_to(self.wordlist_dir)

                # Construct wordlist key
                if rel_path == Path("."):
                    wordlist_key = filename[:-4]
                else:
                    wordlist_key = str(rel_path / filename[:-4])

                # Normalize path separators
                wordlist_key = wordlist_key.replace("\\", "/")

                # A list path_for refuses (a symlink out of the directory,
                # audit S4-13) is not listed: every route would refuse it, and
                # search over all lists used to answer 500 on it (2026-12-12
                # review of PR 161).
                try:
                    self.path_for(wordlist_key)
                except ValueError:
                    continue

                # Get metadata if available, with defaults for missing fields
                default_metadata = {
                    "name": filename[:-4].replace("_", " ").title(),
                    "category": (str(rel_path) if rel_path != Path(".") else "uncategorized"),
                    "description": "No description available",
                }
                actual_metadata = self._metadata["wordlists"].get(wordlist_key, {})
                # Merge defaults with actual metadata (actual takes precedence)
                metadata = {**default_metadata, **actual_metadata}

                # Apply category filter if specified
                if category and metadata.get("category") != category:
                    continue

                # Add file info
                filepath = root_path / filename
                metadata["key"] = wordlist_key
                metadata["filepath"] = str(filepath)
                metadata["word_count"] = len(self.load(wordlist_key)) if wordlist_key in self._cache else None

                wordlists.append(metadata)

        return wordlists

    def list_available(self) -> List[str]:
        """
        List all available wordlist keys (backward compatibility).

        Returns:
            List of wordlist keys
        """
        return [wl["key"] for wl in self.list_all()]

    def get_categories(self) -> Dict[str, Any]:
        """Get all category definitions."""
        return self._metadata.get("categories", {})

    def get_tags(self) -> Dict[str, Any]:
        """Get all tag definitions."""
        return self._metadata.get("tags", {})

    def get_wordlist_info(self, name: str) -> Dict[str, Any]:
        """Get metadata for a specific wordlist (a copy; ``_metadata`` is never changed)."""
        info = dict(self._metadata["wordlists"].get(name, {}))
        info["key"] = name
        info["word_count"] = len(self.load(name))

        # Ensure 'name' field exists (generate from key if missing)
        if "name" not in info:
            # Generate human-readable name from key
            # e.g., "top_200k" -> "Top 200k", "core/standard" -> "Standard"
            display_name = name.split("/")[-1]  # Remove path prefix
            display_name = display_name.replace("_", " ").title()
            info["name"] = display_name

        return info

    def analyze_words(self, name: str) -> Dict[str, Any]:
        """
        Analyze a wordlist for statistics.

        Args:
            name: Wordlist name

        Returns:
            Dictionary with word statistics
        """
        words = self.load(name)

        # Length distribution
        length_dist = Counter(len(word) for word in words)

        # Letter frequency
        letter_freq = Counter()
        for word in words:
            letter_freq.update(word)

        # Common starting/ending letters
        start_letters = Counter(word[0] for word in words if word)
        end_letters = Counter(word[-1] for word in words if word)

        return {
            "total_words": len(words),
            "length_distribution": dict(length_dist),
            "letter_frequency": dict(letter_freq.most_common(26)),
            "most_common_starts": dict(start_letters.most_common(10)),
            "most_common_ends": dict(end_letters.most_common(10)),
            "average_length": sum(len(w) for w in words) / len(words) if words else 0,
            "unique_letters": len(letter_freq),
        }

    def search_pattern(self, pattern: str, wordlists: Optional[List[str]] = None) -> List[Tuple[str, str]]:
        """
        Search for words matching a pattern across wordlists.

        Args:
            pattern: Pattern with ? for wildcards
            wordlists: List of wordlist names to search (None = all)

        Returns:
            List of (word, source_wordlist) tuples

        A list that is missing, or that ``path_for`` refuses, is skipped. So is
        a list that ``load`` cannot read, decode or parse (``OSError`` or
        ``ValueError``, which covers ``UnicodeDecodeError``), but with a warning
        naming it: one bad custom list must not turn a search over all lists
        into a 500, and must not vanish from it without a trace.
        """
        if wordlists is None:
            wordlists = self.list_available()

        results = []
        pattern_upper = pattern.upper()
        pattern_len = len(pattern)

        for wordlist_name in wordlists:
            try:
                self.path_for(wordlist_name)
            except ValueError:
                continue  # a name path_for refuses names no list
            try:
                words = self.load(wordlist_name)
            except FileNotFoundError:
                continue
            except (OSError, ValueError) as exc:
                logger.warning("Skipping wordlist %r in search: %s", wordlist_name, exc)
                continue
            for word in words:
                if len(word) != pattern_len:
                    continue

                # Check pattern match
                if all(p == "?" or p == w for p, w in zip(pattern_upper, word)):
                    results.append((word, wordlist_name))

        return results

    def add_words(self, name: str, words: List[str], create: bool = False) -> None:
        """
        Add words to a wordlist.

        Args:
            name: Wordlist name
            words: Words to add; an entry may carry a score as ``WORD;N``
            create: Create wordlist if it doesn't exist
        """
        filepath = self.path_for(name)

        if not filepath.exists() and not create:
            raise FileNotFoundError(f"Wordlist '{name}' not found")

        # Ensure directory exists
        filepath.parent.mkdir(parents=True, exist_ok=True)

        # Existing lines keyed by the folded word the list shows (novice-readiness
        # spec 0.2.14 section 4 item 1), so stored ;N scores survive a rewrite;
        # of several lines with one key the one the list shows stays: the first
        # parse_line accepts, or the first if none does
        from cli.src.fill.word_list import WordList

        lines: Dict[str, str] = {}
        kept_rejected = set()
        if filepath.exists():
            with open(filepath, "r", encoding="utf-8") as f:
                for raw in f:
                    raw = raw.strip()
                    if raw and not raw.startswith("#"):
                        key = line_key(raw)
                        if key not in lines:
                            lines[key] = _written_line(raw)
                            if not WordList.parse_line(raw):
                                kept_rejected.add(key)
                        elif key in kept_rejected and WordList.parse_line(raw):
                            lines[key] = _written_line(raw)
                            kept_rejected.discard(key)

        # New entries: "WORD" or canonical "WORD;N". A scored entry replaces
        # the stored line; a bare entry never erases a stored score.
        for entry in words:
            entry = entry.strip()
            if not entry:
                continue
            word = line_key(entry)
            entry = _written_line(entry)
            if ";" not in entry and word in lines:
                continue
            lines[word] = entry

        # Write back
        with open(filepath, "w", encoding="utf-8") as f:
            for word in sorted(lines):
                f.write(f"{lines[word]}\n")

        # Drop the cache: the next load() reads the file through the solver's
        # parser, so the cached value is never raw WORD;N lines. All of it, as
        # the routes' replace and delete do: load() caches under whatever
        # spelling the caller used (`custom/x`, `custom/x.txt`, another case on
        # macOS), and evicting only `name` left the others stale (audit S4-5).
        self._cache.clear()

        # Update metadata
        if name not in self._metadata["wordlists"]:
            self._metadata["wordlists"][name] = {
                "name": name.split("/")[-1].replace("_", " ").title(),
                "category": str(filepath.parent.relative_to(self.wordlist_dir)),
                "description": "User-created wordlist",
                "created": str(Path(filepath).stat().st_mtime if filepath.exists() else "now"),
            }
        self._metadata["wordlists"][name]["last_modified"] = "now"
        self.save_metadata()

    def remove_words(self, name: str, words: List[str]) -> None:
        """
        Remove words from a wordlist, leaving every other line (and its
        stored ``;N`` score) exactly as written.

        Raises:
            FileNotFoundError: If the wordlist doesn't exist
        """
        filepath = self.path_for(name)
        if not filepath.exists():
            raise FileNotFoundError(f"Wordlist '{name}' not found")

        # Keyed as add_words keys (novice-readiness spec 0.2.14 section 4 item 1):
        # a removal drops every stored line whose key is a requested word's key
        doomed = {line_key(w) for w in words}
        kept: List[str] = []
        with open(filepath, "r", encoding="utf-8") as f:
            for raw in f:
                stripped = raw.strip()
                if stripped and not stripped.startswith("#"):
                    if line_key(stripped) in doomed:
                        continue
                kept.append(stripped)

        with open(filepath, "w", encoding="utf-8") as f:
            for line in kept:
                f.write(f"{line}\n")

        self._cache.clear()  # every spelling, as in add_words (audit S4-5)
