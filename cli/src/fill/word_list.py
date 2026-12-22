"""
Word list management with crossword-ability scoring.

Manages word lists, scores words based on letter frequency and commonality,
and provides efficient lookup operations for autofill.
"""

import pickle
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple, Union

# Letter frequency scoring (based on common crossword usage)
COMMON_LETTERS = set("EARIOTNS")  # Very common, good for crosswords
REGULAR_LETTERS = set("DHCLUMPFGYBWKV")  # Regular usage
UNCOMMON_LETTERS = set("JQXZ")  # Difficult letters


# Layout of the .pkl written by WordList.to_cache. Bump it whenever what a load
# produces changes; from_cache refuses any other value. "1.0" was the pre-fold layout;
# 2 pickled ScoredWord instances, which tied a cache to the import root that wrote it
# (#43); 3 holds builtins only; 4 keeps the "never" words apart from the words.
CACHE_VERSION = 4


class _BuiltinsOnlyUnpickler(pickle.Unpickler):
    """Unpickler that resolves no global, so a cache can name no class or callable.

    #43: pickle records a class by module path, and the CLI runs under two roots
    (``src`` from ``cli/crossword``, ``cli.src`` from ``python -m cli.src.cli``), so a
    cache holding ``ScoredWord`` instances loaded only under the root that wrote it.
    to_cache now writes tuples, dicts and strings; refusing every global here keeps it
    that way and also means loading a cache can run no code.
    """

    def find_class(self, module, name):
        raise pickle.UnpicklingError(f"cache names {module}.{name}; a word-list cache holds builtins only")


def fold_letters(text: str) -> str:
    """
    Fold letters towards A-Z: Unicode NFKD decomposition, then drop combining marks.

    novice-readiness spec 0.2.12 section 4 (L11): CAFÉ -> CAFE, NAÏVE -> NAIVE,
    fullwidth ＣＡＴ -> CAT. Case is preserved (this never calls upper()), the
    function is idempotent, and text with nothing to fold is returned equal.
    Letters with no NFKD decomposition (ß, Æ, Ø, Greek, ...) are left as they
    are; WordList._is_valid_word then rejects them.
    """
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


@dataclass
class ScoredWord:
    """Word with crossword-ability score."""

    text: str
    score: int
    length: int


def merge_lists(lists: Iterable[Dict[str, Optional[int]]]) -> List[Tuple[str, Optional[int]]]:
    """
    The words of several lists, each with the score it takes: the one rule for every command that
    reads more than one list.

    Decision 1 (milestone-3 design): a word's score is the one it has in the first list, in the
    order given, that carries a score of its own for it. A word no list scores keeps None, which
    ``WordList`` turns into the letter formula's figure. A word is in play when any list holds it,
    unless the score it takes here makes it "never" (``is_never``).
    Decision 2 (milestone-3 design): this function is the rule's one home.

    Args:
        lists: ``WordList.read_entries`` of each list file, in the order given.

    Returns:
        (word, score) pairs, each word once, in the order the lists first hold them; what
        ``WordList`` takes.
    """
    merged: Dict[str, Optional[int]] = {}
    for entries in lists:
        for word, score in entries.items():
            if merged.get(word) is None:
                merged[word] = score
    return list(merged.items())


def is_never(score: Optional[int]) -> bool:
    """
    Decision 5 (milestone-3 design): a word whose score under ``merge_lists``' rule is 0 or less is
    "never": no command counts it, lists it, searches with it or proposes it.

    Asked of the score the rule gives, not of one list's line: an earlier list can score the word higher.
    A word no list scores has the letter formula's figure, which is at least 1.
    """
    return score is not None and score <= 0


class WordList:
    """
    Manages word lists with scoring for crossword fill.

    Scores words based on:
    - Letter frequency (common letters score higher)
    - Word length (longer words score higher)
    - Letter diversity (repeated letters score lower)

    ``words`` and its indices hold the words in play. A "never" word (``is_never``) is kept apart in
    ``never``, with its score: a grid can already hold it.
    """

    def __init__(self, words: List[Union[str, Tuple[str, Optional[int]]]] = None, progress_callback=None):
        """
        Initialize word list.

        Args:
            words: List of words to include (folded to A-Z, uppercased and validated).
                Entries may be plain strings or (word, score) tuples; a tuple's
                score (e.g. from a scored wordlist file) overrides the computed
                letter-frequency score. A word given a score of 0 or less goes to
                ``never``, not to ``words``.
            progress_callback: Optional callback(current, total) for progress updates
        """
        self.words: List[ScoredWord] = []
        self.never: Dict[str, int] = {}
        self._length_index: Dict[int, List[ScoredWord]] = {}
        self._first_letter_index: Dict[str, List[ScoredWord]] = {}

        if words:
            self.add_words(words, progress_callback)

    def add_words(self, words: List[Union[str, Tuple[str, Optional[int]]]], progress_callback=None) -> None:
        """
        Add words to list with automatic scoring.

        Args:
            words: Words to add (folded to A-Z, uppercased and validated). Entries may
                be plain strings or (word, score) tuples; a tuple's score (e.g.
                from a scored wordlist file) overrides the computed score.
            progress_callback: Optional callback(current, total) for progress updates
        """
        total = len(words)
        # Start with existing words to prevent duplicates
        seen = {sw.text for sw in self.words} | set(self.never)

        for idx, item in enumerate(words):
            if isinstance(item, tuple):
                word, file_score = item
            else:
                word, file_score = item, None
            word = self.canonical_word(word)

            # Validate word
            if not self._is_valid_word(word):
                continue

            # Skip if already exists (O(1) with set)
            if word in seen:
                continue
            seen.add(word)

            if is_never(file_score):
                self.never[word] = file_score
                continue

            # Score and add (file-supplied score wins over computed score)
            score = file_score if file_score is not None else self._score_word(word)
            scored_word = ScoredWord(text=word, score=score, length=len(word))

            self.words.append(scored_word)

            # Update indices
            length = len(word)
            if length not in self._length_index:
                self._length_index[length] = []
            self._length_index[length].append(scored_word)

            first_letter = word[0]
            if first_letter not in self._first_letter_index:
                self._first_letter_index[first_letter] = []
            self._first_letter_index[first_letter].append(scored_word)

            # Report progress every 5000 words
            if progress_callback and idx > 0 and idx % 5000 == 0:
                progress_callback(idx, total)

        # Final progress update
        if progress_callback:
            progress_callback(total, total)

        # Sort indices by score (descending)
        for words in self._length_index.values():
            words.sort(key=lambda w: w.score, reverse=True)
        for words in self._first_letter_index.values():
            words.sort(key=lambda w: w.score, reverse=True)

    def get_by_length(self, length: int, min_score: int = 0) -> List[ScoredWord]:
        """
        Get all words of specific length.

        Args:
            length: Word length
            min_score: Minimum crossword-ability score

        Returns:
            Words of specified length, sorted by score descending
        """
        words = self._length_index.get(length, [])
        if min_score > 0:
            words = [w for w in words if w.score >= min_score]
        return words

    def get_all(self, min_score: int = 0) -> List[ScoredWord]:
        """
        Get all words.

        Args:
            min_score: Minimum crossword-ability score

        Returns:
            All words, sorted by score descending
        """
        words = self.words.copy()
        if min_score > 0:
            words = [w for w in words if w.score >= min_score]
        return sorted(words, key=lambda w: w.score, reverse=True)

    @staticmethod
    def canonical_word(text: str) -> str:
        """
        Fold, strip, and uppercase a word, in that order, uppercasing only ASCII.

        novice-readiness spec 0.2.12 section 4 (L11). A character that is still
        non-ASCII after the fold must reach _is_valid_word unchanged:
        "ß".upper() is "SS", so uppercasing first would accept a letter the
        spec says is skipped.
        """
        folded = fold_letters(text).strip()
        return folded.upper() if folded.isascii() else folded

    @staticmethod
    def _is_valid_word(word: str) -> bool:
        """
        Validate word for crossword use.

        novice-readiness spec 0.2.12 section 4 (L11): 3-21 characters, all
        ASCII A-Z. Tightened from isalpha() plus isupper(), which accept
        non-ASCII letters; callers fold first (canonical_word).

        Args:
            word: Word to validate (already canonical)

        Returns:
            True if valid crossword word
        """
        # Must be 3-21 letters
        if len(word) < 3 or len(word) > 21:
            return False

        # Must be ASCII A-Z only
        return all("A" <= ch <= "Z" for ch in word)

    def _score_word(self, word: str) -> int:
        """
        Score word for crossword-ability.

        Scoring formula:
        - Common letters: +10 each
        - Regular letters: +5 each
        - Uncommon letters: -15 each
        - Length bonus: +2 per letter
        - Repeated letter penalty: -10 per repetition
        - Adjacent repeat penalty: -20 per instance (penalizes TT, SS, etc.)

        Final score clamped to 1-150.

        Args:
            word: Word to score (must be uppercase)

        Returns:
            Score from 1-150
        """
        score = 0

        # Letter frequency scoring
        common_count = sum(1 for c in word if c in COMMON_LETTERS)
        regular_count = sum(1 for c in word if c in REGULAR_LETTERS)
        uncommon_count = sum(1 for c in word if c in UNCOMMON_LETTERS)

        score += common_count * 10
        score += regular_count * 5
        score -= uncommon_count * 15

        # Length bonus (longer words are generally better for crosswords)
        score += len(word) * 2

        # Repeated letter penalty (diverse letters are better)
        unique_letters = len(set(word))
        repetitions = len(word) - unique_letters
        score -= repetitions * 10

        # Heavy penalty for adjacent repeated letters
        # Words like AIRMATTRESS (has TT, SS) are constraining for crossings
        adjacent_repeats = sum(1 for i in range(len(word) - 1) if word[i] == word[i + 1])
        score -= adjacent_repeats * 20  # Each double letter: -20 points

        score = max(1, min(150, score))

        return score

    def __len__(self) -> int:
        """Get number of words in list."""
        return len(self.words)

    def __repr__(self) -> str:
        """String representation."""
        return f"WordList(words={len(self.words)})"

    @staticmethod
    def parse_line(line: str) -> Optional[Tuple[str, Optional[int]]]:
        """
        Parse a single wordlist line.

        Supported formats:
        - Plain: "WORD"
        - Semicolon-scored: "WORD;50" (raw/comprehensive_scored.txt, *.dict files)
        - Comma-scored: "word,50" (broda.owl style CSV)

        The word part is folded with fold_letters (novice-readiness spec 0.2.12
        section 4, L11); case is kept and the score is parsed as before.

        Args:
            line: Stripped, non-empty, non-comment line

        Returns:
            (word, score) tuple where score is None for plain lines, or
            None if the line is malformed (e.g. a "word,score" CSV header,
            a scored line with a non-numeric score, or a score that is
            infinite or NaN).
        """
        for sep in (";", ","):
            if sep in line:
                parts = line.split(sep)
                word = fold_letters(parts[0].strip())
                try:
                    score = int(float(parts[1].strip()))
                except (ValueError, IndexError, OverflowError):
                    # Malformed scored line (e.g. CSV header "word,score", or a
                    # score such as "1e999" that float() reads as infinity) - skip
                    return None
                return (word, score)
        return (fold_letters(line), None)

    @classmethod
    def from_file(cls, filepath: str, progress_callback=None, use_cache=True) -> "WordList":
        """
        Load word list from file, using cache if available.

        Supports plain wordlists (one word per line), semicolon-scored
        ("WORD;50"), and comma-scored ("word,50") formats. Scores from
        scored files are kept and override the computed letter score.

        Args:
            filepath: Path to text file with one word per line
            progress_callback: Optional callback(current, total) for progress updates
            use_cache: If True, check for .pkl cache file first (default: True)

        Returns:
            WordList loaded from file or cache

        Raises:
            ValueError: If filepath is invalid or inaccessible
            FileNotFoundError: If file does not exist
        """
        try:
            resolved_path = cls._list_path(filepath)

            # Check for cache file (.pkl)
            if use_cache:
                cache_path = resolved_path.with_suffix(".pkl")

                if cache_path.exists():
                    # Strict (spec O2, #42): an equal mtime reads the source file
                    source_mtime = resolved_path.stat().st_mtime
                    cache_mtime = cache_path.stat().st_mtime

                    if cache_mtime > source_mtime:
                        # Cache is up-to-date, use it
                        try:
                            return cls.from_cache(str(cache_path))
                        except Exception as e:
                            # Any failure (stale pickle naming a missing module,
                            # truncated file, ...) falls through to text loading
                            import sys

                            print(
                                f"Warning: Cache {cache_path} could not be loaded, reading the text list instead: {e}",
                                file=sys.stderr,
                            )
        except (OSError, IOError) as e:
            raise ValueError(f"Failed to read word list from {filepath}: {e}")

        # No cache or cache disabled - load from text file
        return cls(list(cls.read_file(filepath).items()), progress_callback)

    @classmethod
    def read_file(cls, filepath: str) -> Dict[str, Optional[int]]:
        """
        ``read_entries`` of the list file at ``filepath``, always from its text.

        A ``.pkl`` beside it is not read: a cache does not say whether a score is the file's own,
        which ``merge_lists`` needs.

        Raises:
            ValueError: If the file is absent, is not a regular file, is over 100MB or cannot be
                read as UTF-8
        """
        try:
            resolved_path = cls._list_path(filepath)

            # Check file size (prevent loading huge files)
            file_size = resolved_path.stat().st_size
            if file_size > 100 * 1024 * 1024:  # 100MB limit
                raise ValueError(f"Word list file too large (max 100MB): {file_size / 1024 / 1024:.1f}MB")

            with open(resolved_path, "r", encoding="utf-8") as f:
                return cls.read_entries(f)

        except (OSError, IOError) as e:
            raise ValueError(f"Failed to read word list from {filepath}: {e}")

    @classmethod
    def read_entries(cls, lines: Iterable[str]) -> Dict[str, Optional[int]]:
        """
        The words one list file holds: each word once, folded and uppercased, with the score its
        line carries, or None for a line without one.

        Blank, ``#``, malformed and header lines give no word, nor does a word ``_is_valid_word``
        refuses. Of a word written twice the first line is kept, with its score or without one.
        """
        entries: Dict[str, Optional[int]] = {}
        for line in lines:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parsed = cls.parse_line(line)
            if parsed is None:
                continue
            word = cls.canonical_word(parsed[0])
            if cls._is_valid_word(word):
                entries.setdefault(word, parsed[1])
        return entries

    @staticmethod
    def _list_path(filepath: str) -> Path:
        """``filepath`` resolved, once it is known to be a regular file."""
        # Sanitize filepath to prevent path traversal
        resolved_path = Path(filepath).resolve()

        if not resolved_path.exists():
            raise FileNotFoundError(f"Word list file not found: {filepath}")

        if not resolved_path.is_file():
            raise ValueError(f"Path is not a regular file: {filepath}")

        return resolved_path

    def to_cache(self, cache_path: str) -> None:
        """
        Save word list to binary cache file for fast loading.

        Args:
            cache_path: Path to save cache file (.pkl)

        Raises:
            IOError: If cache file cannot be written
        """
        cache_path = Path(cache_path)

        # Create parent directory if needed
        cache_path.parent.mkdir(parents=True, exist_ok=True)

        # Builtins only (#43): (text, score) pairs in self.words order, and each index
        # as positions into that list, so from_cache rebuilds the same ScoredWord
        # objects shared by the indexes, in the same order, under either import root.
        position = {id(w): i for i, w in enumerate(self.words)}
        cache_data = {
            "words": [(w.text, w.score) for w in self.words],
            "never": dict(self.never),
            "length_index": {k: [position[id(w)] for w in ws] for k, ws in self._length_index.items()},
            "first_letter_index": {k: [position[id(w)] for w in ws] for k, ws in self._first_letter_index.items()},
            "version": CACHE_VERSION,
        }

        try:
            with open(cache_path, "wb") as f:
                pickle.dump(cache_data, f, protocol=pickle.HIGHEST_PROTOCOL)
        except (OSError, IOError) as e:
            raise IOError(f"Failed to write cache to {cache_path}: {e}")

    @classmethod
    def from_cache(cls, cache_path: str) -> "WordList":
        """
        Load word list from binary cache file.

        Args:
            cache_path: Path to cache file (.pkl)

        Returns:
            WordList loaded from cache

        Raises:
            FileNotFoundError: If cache file does not exist
            ValueError: If cache file is invalid or corrupt
        """
        cache_path = Path(cache_path)

        if not cache_path.exists():
            raise FileNotFoundError(f"Cache file not found: {cache_path}")

        if not cache_path.is_file():
            raise ValueError(f"Cache path is not a file: {cache_path}")

        try:
            with open(cache_path, "rb") as f:
                cache_data = _BuiltinsOnlyUnpickler(f).load()

            # Validate cache structure
            if not isinstance(cache_data, dict):
                raise ValueError("Invalid cache format")

            # novice-readiness spec 0.2.12 section 4 (L11): a cache written before the
            # fold ("version": "1.0") can hold unfolded words; refuse it so from_file
            # falls back to the text list.
            if cache_data.get("version") != CACHE_VERSION:
                raise ValueError(
                    f"Cache layout {cache_data.get('version')!r} is not {CACHE_VERSION!r} "
                    "(written before the accent fold); rebuild it with build-cache"
                )

            required_keys = {"words", "length_index", "first_letter_index"}
            if not required_keys.issubset(cache_data.keys()):
                raise ValueError(f"Cache missing required keys: {required_keys - cache_data.keys()}")

            # Create instance and restore state
            instance = cls()
            instance.words = [ScoredWord(text=t, score=s, length=len(t)) for t, s in cache_data["words"]]
            instance.never = dict(cache_data.get("never", {}))
            instance._length_index = {k: [instance.words[i] for i in ids] for k, ids in cache_data["length_index"].items()}
            instance._first_letter_index = {
                k: [instance.words[i] for i in ids] for k, ids in cache_data["first_letter_index"].items()
            }

            return instance

        except (OSError, IOError) as e:
            raise ValueError(f"Failed to read cache from {cache_path}: {e}")
        except pickle.UnpicklingError as e:
            raise ValueError(f"Cache file is corrupt: {e}")
        except (TypeError, IndexError, AttributeError) as e:
            raise ValueError(f"Cache file has an unexpected layout: {e}")
