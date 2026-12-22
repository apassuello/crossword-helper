"""
Letter-bitset pattern index over a WordList.

Stores, per word length, a (position, letter, word-chunk) bitset so a pattern
lookup becomes a handful of bitwise ANDs over uint64 rows instead of a trie
walk or a regex rescan. Word order within a length is canonical_words'
(src.domain.wordorder) order: a word's id is its position in that tuple, ids
are grouped into 64-wide chunks, and bit b of chunk w encodes word id
64*w + b at that position/letter.

find/count_matches/has_matches are matcher-compatible with
src.fill.trie_pattern_matcher.TriePatternMatcher on the same WordList: same
normalisation (pattern.upper().replace(".", "?")), same min_score semantics
(scores[L] is non-increasing, so min_score is a searchsorted prefix bound
with side="right" -- a word scoring exactly min_score is kept), and the same
set of (text, score) results when the trie side is queried with
max_results=None. max_results here is true top-N, which TriePatternMatcher's
capped path is not: WordTrie._search_trie exits early in dict-insertion
traversal order and find_pattern only sorts and slices afterwards. See the
differential tests in cli/tests/unit/test_letter_bitset.py for the
equivalence contract this claims.

A "never" word of the WordList (Decision 5 (milestone-3 design)) has no id:
no mask, count or find holds it. The index keeps it with its score in
``never``, for score_of and has_own_score to answer about a word a grid
already has written.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import AbstractSet, Mapping, Optional

import numpy as np

from ..fill.word_list import ScoredWord, WordList
from .wordorder import canonical_key, canonical_words

_CHUNK_BITS = 64
_FULL_CHUNK_MASK = np.uint64(0xFFFFFFFFFFFFFFFF)

# Scores are stored as int32 in the index.
LOWEST_SCORE = int(np.iinfo(np.int32).min)


class LetterBitsetIndex:
    """Per-(length, position, letter) bitset index over a WordList's words, for pattern lookup."""

    alphabet: tuple[str, ...]
    letter_index: dict[str, int]

    def __init__(
        self,
        alphabet: tuple[str, ...],
        letter_index: dict[str, int],
        words: dict[int, tuple[ScoredWord, ...]],
        scores: dict[int, np.ndarray],
        bits: dict[int, np.ndarray],
        own: Optional[dict[int, np.ndarray]] = None,
        never: Optional[dict[str, int]] = None,
    ) -> None:
        self._own = own or {}
        self.never = never or {}
        self.alphabet = alphabet
        self.letter_index = letter_index
        self._words = words
        self._scores = scores
        self._bits = bits

    @classmethod
    def from_word_list(cls, word_list: WordList, own_scored: Optional[AbstractSet[str]] = None) -> "LetterBitsetIndex":
        """
        Build the index from a WordList.

        Length bounds (3-21) and de-duplication are WordList's own
        validation and are not re-checked here; this only groups, orders and
        bit-packs what WordList already accepted.

        own_scored, if given, is the words whose score is a list's own and not
        the letter formula's figure; the two can be equal, so a score does not
        tell them apart. has_own_score answers from it.

        Raises:
            ValueError: if the words collectively use more than 64 distinct
                letters. The cap comes from the domain-capability family's
                spec (docs/superpowers/specs/2026-09-07-domain-capabilities-
                design.md, "Constraints that bind every capability"): the
                spec calls it "an implementation decision, not a research
                finding", not something derived from this class's own
                storage layout.
        """
        words_by_length = canonical_words(word_list)

        alphabet = tuple(sorted({letter for words in words_by_length.values() for word in words for letter in word.text}))
        if len(alphabet) > 64:
            raise ValueError(f"alphabet has {len(alphabet)} letters; the index supports at most 64")
        letter_index = {letter: position for position, letter in enumerate(alphabet)}

        scores: dict[int, np.ndarray] = {}
        bits: dict[int, np.ndarray] = {}
        for length, words in words_by_length.items():
            scores[length] = np.array([word.score for word in words], dtype=np.int32)
            bits[length] = _pack_bits(words, length, letter_index)

        own: dict[int, np.ndarray] = {}
        if own_scored is not None:
            for length, words in words_by_length.items():
                own[length] = np.array([word.text in own_scored for word in words], dtype=bool)

        return cls(alphabet, letter_index, words_by_length, scores, bits, own, dict(word_list.never))

    def with_first_list(self, entries: Mapping[str, Optional[int]]) -> "LetterBitsetIndex":
        """
        What a build of all the lists gives, when this index is of the lists that follow ``entries``
        (``WordList.read_entries`` of the first list given). This index is not changed, and must be one
        built with own_scored.

        A score of ``entries`` beats the other lists' (``merge_lists``), and one of 0 or less makes the word
        "never". A word without a score keeps what the other lists give it, "never" included; new to
        them, it gets the letter formula's figure. Only the lengths concerned are unpacked and packed
        again, which takes far less than a build of a large list.
        """
        by_length: dict[int, dict[str, Optional[int]]] = defaultdict(dict)
        for word, score in entries.items():
            by_length[len(word)][word] = score

        never = dict(self.never)
        changes: dict[int, tuple[list[int], list[ScoredWord], set[str]]] = {}
        for length, listed in by_length.items():
            ids = {word.text: i for i, word in enumerate(self._words.get(length, ())) if word.text in listed}
            new = {w: s for w, s in listed.items() if s is not None or (w not in ids and w not in self.never)}
            for word in new:
                never.pop(word, None)
            added = WordList(list(new.items()))
            never.update(added.never)
            dropped = [ids[word] for word in new if word in ids]
            if dropped or added.words:
                changes[length] = (dropped, added.words, {w for w, s in new.items() if s is not None})

        letters = {letter for _, added_words, _ in changes.values() for word in added_words for letter in word.text}
        alphabet = tuple(sorted(letters | set(self.alphabet)))
        letter_index = {letter: position for position, letter in enumerate(alphabet)}
        words, scores, own = dict(self._words), dict(self._scores), dict(self._own)
        bits = dict(self._bits)
        if alphabet != self.alphabet:
            kept_rows = [letter_index[letter] for letter in self.alphabet]
            for length, old in self._bits.items():
                bits[length] = np.zeros((length, len(alphabet), old.shape[-1]), dtype=np.uint64)
                bits[length][:, kept_rows, :] = old

        for length, (dropped, added_words, scored) in changes.items():
            held = words.get(length, ())
            keep = np.ones(len(held), dtype=bool)
            keep[dropped] = False
            merged = [word for word, kept in zip(held, keep) if kept] + added_words
            if not merged:
                for arrays in (words, scores, bits, own):
                    arrays.pop(length, None)
                continue
            order = sorted(range(len(merged)), key=lambda i: canonical_key(merged[i]))
            added_bits = _unpack_bits(_pack_bits(tuple(added_words), length, letter_index), len(added_words))
            flat = added_bits
            own_flags = np.array([word.text in scored for word in added_words], dtype=bool)
            if held:
                flat = np.concatenate([_unpack_bits(bits[length], len(held))[:, :, keep], added_bits], axis=-1)
                own_flags = np.concatenate([own[length][keep], own_flags])
            words[length] = tuple(merged[i] for i in order)
            scores[length] = np.array([word.score for word in words[length]], dtype=np.int32)
            bits[length] = _repack_bits(flat[:, :, order])
            own[length] = own_flags[order]

        # A build's alphabet has the letters of the words it holds and no other.
        used = np.zeros(len(alphabet), dtype=bool)
        for packed in bits.values():
            used |= packed.any(axis=(0, 2))
        if not used.all():
            alphabet = tuple(letter for letter, in_use in zip(alphabet, used) if in_use)
            letter_index = {letter: position for position, letter in enumerate(alphabet)}
            bits = {length: np.ascontiguousarray(packed[:, used, :]) for length, packed in bits.items()}

        return type(self)(alphabet, letter_index, words, scores, bits, own, never)

    def find(self, pattern: str, min_score: int = 30, max_results: int | None = None) -> list[tuple[str, int]]:
        """
        Find words matching pattern, sorted by (-score, text).

        Normalises pattern the same way TriePatternMatcher does: upper-cased
        with '.' converted to '?'. Degrades silently to [] -- never raises --
        for a pattern of a length with no words, an empty pattern, or a
        pattern containing a letter outside this index's alphabet.

        max_results, if given, is true top-N over the full (-score, text)
        order: unlike TriePatternMatcher.find with a cap, this never returns
        a different set of words depending on whether a cap was applied.
        """
        pattern = _normalise(pattern)
        resolved = self._eligible_mask(pattern, min_score)
        if resolved is None:
            return []
        length, mask = resolved

        words = self._words[length]
        scores = self._scores[length]
        results = [(words[word_id].text, int(scores[word_id])) for word_id in _ids_from_mask(mask)]
        if max_results is not None:
            results = results[:max_results]
        return results

    def count_matches(self, pattern: str, min_score: int = 30) -> int:
        """Count words matching pattern; equal to len(find(pattern, min_score, max_results=None))."""
        pattern = _normalise(pattern)
        resolved = self._eligible_mask(pattern, min_score)
        if resolved is None:
            return 0
        _, mask = resolved
        return _popcount(mask)

    def has_matches(self, pattern: str, min_score: int = 30) -> bool:
        """True if any word matches pattern; equal to count_matches(pattern, min_score) > 0."""
        pattern = _normalise(pattern)
        resolved = self._eligible_mask(pattern, min_score)
        if resolved is None:
            return False
        _, mask = resolved
        return bool(np.any(mask))

    def score_of(self, word: str) -> Optional[int]:
        """
        The score the lists give word, a "never" word's included, or None when none holds it.

        Decision 1 (milestone-3 design): the score of the first list given that carries one of its own for
        the word, else the letter formula's figure. word is upper-case and has no wildcard.
        """
        ids = _ids_from_mask(self.mask(word, LOWEST_SCORE))
        return int(self._scores[len(word)][ids[0]]) if ids else self.never.get(word)

    def has_own_score(self, word: str) -> bool:
        """
        True when word's score is a list's own; False when it is the letter formula's figure, and
        for a word the index does not hold.

        Only an index built with from_word_list's own_scored can answer for a word it holds. A "never"
        word's score is always a list's own.
        """
        if word in self.never:
            return True
        ids = _ids_from_mask(self.mask(word, LOWEST_SCORE))
        return bool(ids) and bool(self._own[len(word)][ids[0]])

    def mask(self, pattern: str, min_score: int = 0) -> np.ndarray:
        """
        Resolve an already-canonical pattern to its uint64 eligibility mask.

        Unlike find, this does not normalise: pattern must already be
        upper-case with '?' for a wildcard and every other character a
        letter of the alphabet. Degrades to an all-zero array of shape
        (ceil(N_L/64),) -- never an exception -- for the same inputs find
        degrades to [] for: a length with no words, an empty pattern, or a
        letter outside the alphabet. min_score defaults to 0, not find's 30,
        because a propagator seeds a domain before any score floor applies.
        """
        resolved = self._eligible_mask(pattern, min_score)
        if resolved is not None:
            return resolved[1]
        length = len(pattern)
        num_chunks = self._bits[length].shape[-1] if length in self._bits else 0
        return np.zeros(num_chunks, dtype=np.uint64)

    def letters_at(self, length: int, pos: int, mask: np.ndarray) -> int:
        """
        Alphabet bitmask of letters occurring at pos among the word ids mask selects.

        Bit a is set iff any(bits[length][pos][a] & mask). An all-zero mask
        (including one mask() returned for a length this index holds no
        words for) never indexes per-length storage and returns 0.
        """
        if not np.any(mask):
            return 0
        hits = np.any(self._bits[length][pos] & mask, axis=-1)
        letters = 0
        for a, hit in enumerate(hits):
            if hit:
                letters |= 1 << a
        return letters

    def restrict(self, length: int, pos: int, letters: int, mask: np.ndarray) -> np.ndarray:
        """
        Narrow mask to the word ids whose letter at pos is one of letters.

        Equal to mask & OR(bits[length][pos][a] for a in letters), letters
        an alphabet bitmask. An empty letters set empties the mask; an
        all-zero mask never indexes per-length storage and is returned as
        is (a copy).
        """
        if not np.any(mask):
            return mask.copy()
        bits = self._bits[length]
        allowed = np.zeros_like(mask)
        for a in range(len(self.alphabet)):
            if letters & (1 << a):
                allowed |= bits[pos, a, :]
        return mask & allowed

    def words(self, length: int, mask: np.ndarray) -> list[tuple[str, int]]:
        """(text, score) pairs, in canonical order, for the word ids mask selects."""
        if not np.any(mask):
            return []
        words = self._words[length]
        scores = self._scores[length]
        return [(words[word_id].text, int(scores[word_id])) for word_id in _ids_from_mask(mask)]

    def count(self, mask: np.ndarray) -> int:
        """Popcount of mask: the number of word ids it selects."""
        return _popcount(mask)

    def stats(self) -> dict:
        """
        Summary of this index's size: total words, the lengths present, the alphabet, and a byte footprint.

        bytes is the summed nbytes of the arrays this index holds in memory
        (the per-length bits and scores arrays, and the own-score flags when it
        has them) -- not a prediction of a
        saved file's size, which also carries word text. Its exact value is
        not part of the contract; only that it is positive whenever the
        index holds any words.
        """
        lengths = tuple(sorted(self._bits))
        words = sum(len(self._words[length]) for length in lengths)
        alphabet = "".join(self.alphabet)
        num_bytes = sum(self._bits[length].nbytes + self._scores[length].nbytes for length in lengths)
        num_bytes += sum(own.nbytes for own in self._own.values())
        return {"words": words, "lengths": lengths, "alphabet": alphabet, "bytes": num_bytes}

    def save(self, path: Path) -> None:
        """
        Persist this index to path as a NumPy .npz archive of flat arrays only.

        Writes, per length L present, bits_{L} (uint64), scores_{L}
        (int32), and texts_{L} (a NumPy U array of that length's words in
        canonical order), plus a single alphabet array. An index built with
        own_scored also writes own_{L} (bool, in the same order). "never" words, when
        there are any, are never_texts and never_scores. No pickled Python
        objects: letter_index is recoverable from alphabet the same way
        from_word_list derives it, and each length L is recoverable from
        the key names themselves, so neither is stored as its own array.

        Opens path itself and hands np.savez the open file, not the path,
        so np.savez cannot append its own .npz suffix and write somewhere
        other than the path given.
        """
        arrays: dict[str, np.ndarray] = {"alphabet": np.array(self.alphabet, dtype="U1")}
        for length in self._bits:
            arrays[f"bits_{length}"] = self._bits[length]
            arrays[f"scores_{length}"] = self._scores[length]
            arrays[f"texts_{length}"] = np.array([word.text for word in self._words[length]], dtype=f"U{length}")
            if length in self._own:
                arrays[f"own_{length}"] = self._own[length]
        if self.never:
            arrays["never_texts"] = np.array(list(self.never), dtype="U21")
            arrays["never_scores"] = np.array(list(self.never.values()), dtype=np.int64)

        with open(path, "wb") as handle:
            np.savez(handle, **arrays)

    @classmethod
    def load(cls, path: Path) -> "LetterBitsetIndex":
        """
        Rebuild an index from a file written by save.

        Reconstructs words[L] by zipping texts_L with scores_L; letter_index
        is re-derived from alphabet the same way from_word_list builds it,
        and the set of lengths present is read off which bits_{L} keys the
        archive has, not a separately stored list. The round trip is exact:
        every find, mask, count, letters_at and words result the saved
        index gave is reproduced by the loaded one, "never" words included.
        """
        with np.load(path) as data:
            alphabet = tuple(data["alphabet"].tolist())
            letter_index = {letter: position for position, letter in enumerate(alphabet)}

            lengths = sorted(int(key[len("bits_") :]) for key in data.files if key.startswith("bits_"))
            words: dict[int, tuple[ScoredWord, ...]] = {}
            scores: dict[int, np.ndarray] = {}
            bits: dict[int, np.ndarray] = {}
            own: dict[int, np.ndarray] = {}
            for length in lengths:
                if f"own_{length}" in data.files:
                    own[length] = data[f"own_{length}"]
                bits[length] = data[f"bits_{length}"]
                scores[length] = data[f"scores_{length}"]
                texts = data[f"texts_{length}"].tolist()
                words[length] = tuple(
                    ScoredWord(text=text, score=int(score), length=length)
                    for text, score in zip(texts, scores[length].tolist())
                )
            never: dict[str, int] = {}
            if "never_texts" in data.files:
                never = dict(zip(data["never_texts"].tolist(), data["never_scores"].tolist()))

        return cls(alphabet, letter_index, words, scores, bits, own, never)

    def _eligible_mask(self, pattern: str, min_score: int) -> tuple[int, np.ndarray] | None:
        """
        Resolve a normalised pattern to (length, mask) of matching, score-eligible word ids.

        Returns None for every silent-degrade case: empty pattern, a length
        with no words, or a letter outside the alphabet. mask is a uint64
        array shaped like bits[length]'s last axis; bit b of chunk w set
        means word id 64*w + b matches pattern and scores >= min_score.
        """
        length = len(pattern)
        if length == 0 or length not in self._bits:
            return None
        for letter in pattern:
            if letter != "?" and letter not in self.letter_index:
                return None

        scores = self._scores[length]
        bits = self._bits[length]

        n_eligible = int(np.searchsorted(-scores, -min_score, side="right"))
        if n_eligible == 0:
            return None

        mask = _prefix_mask(n_eligible, bits.shape[-1])
        for position, letter in enumerate(pattern):
            if letter == "?":
                continue
            mask &= bits[position, self.letter_index[letter], :]

        return length, mask


def _normalise(pattern: str) -> str:
    """Match TriePatternMatcher's normalisation: upper-case, '.' as an alternate wildcard spelling."""
    return pattern.upper().replace(".", "?")


def _pack_bits(words: tuple[ScoredWord, ...], length: int, letter_index: dict[str, int]) -> np.ndarray:
    """Build the (length, alphabet size, ceil(len(words)/64)) uint64 bitset for one word length."""
    num_chunks = -(-len(words) // _CHUNK_BITS)  # ceil division
    bits = np.zeros((length, len(letter_index), num_chunks), dtype=np.uint64)
    for word_id, word in enumerate(words):
        chunk, bit = divmod(word_id, _CHUNK_BITS)
        bit_value = np.uint64(1) << np.uint64(bit)
        for position, letter in enumerate(word.text):
            bits[position, letter_index[letter], chunk] |= bit_value
    return bits


def _unpack_bits(bits: np.ndarray, num_words: int) -> np.ndarray:
    """_pack_bits's array as one 0 or 1 per (position, letter, word id)."""
    as_bytes = bits.astype("<u8", copy=False).view(np.uint8)
    return np.unpackbits(as_bytes, axis=-1, count=num_words, bitorder="little")


def _repack_bits(flat: np.ndarray) -> np.ndarray:
    """The reverse of _unpack_bits, the last chunk's spare bits zero as _pack_bits leaves them."""
    padded = np.pad(flat, ((0, 0), (0, 0), (0, -flat.shape[-1] % _CHUNK_BITS)))
    return np.packbits(padded, axis=-1, bitorder="little").view("<u8").astype(np.uint64)


def _prefix_mask(n_eligible: int, num_chunks: int) -> np.ndarray:
    """A mask with the low-order n_eligible bits set across num_chunks uint64 chunks (id = 64*chunk + bit)."""
    mask = np.zeros(num_chunks, dtype=np.uint64)
    full_chunks, remainder = divmod(n_eligible, _CHUNK_BITS)
    if full_chunks:
        mask[:full_chunks] = _FULL_CHUNK_MASK
    if remainder:
        mask[full_chunks] = (np.uint64(1) << np.uint64(remainder)) - np.uint64(1)
    return mask


def _popcount(mask: np.ndarray) -> int:
    """Total set bits across a chunked uint64 mask: the number of word ids it selects."""
    return sum(bin(int(chunk)).count("1") for chunk in mask)


def _ids_from_mask(mask: np.ndarray) -> list[int]:
    """Decode a chunked bitmask into ascending word ids (id = 64*chunk_index + bit_index)."""
    ids: list[int] = []
    for chunk_index, chunk in enumerate(mask):
        value = int(chunk)
        bit = 0
        while value:
            if value & 1:
                ids.append(chunk_index * _CHUNK_BITS + bit)
            value >>= 1
            bit += 1
    return ids
