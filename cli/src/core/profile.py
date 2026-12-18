"""
One set of grid limits per size.

Decision 15 (milestone-1 spec, section 5): the table below is the only place the numbers are
written. The CLI's standards check (``GridValidator.limit_warnings``) and the backend's grid check
both read it; neither holds a number of its own.

Decision 16 (milestone-1 spec, section 5): going over a limit is a warning line, never an error.
``limit_lines`` builds the lines, so the CLI and the backend say the same words.
"""

from dataclasses import dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class SizeLimits:
    """Decision 15 (milestone-1 spec, section 5): the limits of one grid size; ``None`` is "none"."""

    word_ceiling: Optional[int]
    black_limit: Optional[int]
    three_letter_words: Optional[int]


_LIMITS: Dict[int, SizeLimits] = {
    11: SizeLimits(word_ceiling=None, black_limit=20, three_letter_words=None),
    15: SizeLimits(word_ceiling=78, black_limit=38, three_letter_words=20),
    21: SizeLimits(word_ceiling=140, black_limit=74, three_letter_words=None),
}


def limits_for(size: int) -> Optional[SizeLimits]:
    """Decision 15 (milestone-1 spec, section 5): the set for ``size``, or ``None`` for a size with none."""
    return _LIMITS.get(size)


def limits_summary(size: int) -> Optional[str]:
    """
    One line naming the limits ``size`` has, for a report that shows a grid's counts: "Usual maximums
    for 15x15: 78 words, 38 black squares, 20 three-letter words". A limit that is "none" is left out,
    and a size with no set, or with none of the three, gives ``None``.
    """
    limits = limits_for(size)
    if limits is None:
        return None
    parts = [
        f"{number} {name}"
        for number, name in (
            (limits.word_ceiling, "words"),
            (limits.black_limit, "black squares"),
            (limits.three_letter_words, "three-letter words"),
        )
        if number is not None
    ]
    return f"Usual maximums for {size}x{size}: {', '.join(parts)}" if parts else None


def limit_lines(size: int, words: int, black_squares: int, three_letter_words: int) -> List[str]:
    """
    Decision 16 (milestone-1 spec, section 5): the warning lines for counts above the limits of ``size``.

    A line appears when a count is above its number, not at it. A size with no set gives no line,
    and neither does a limit that is "none". Order: words, black squares, three-letter words.
    """
    limits = limits_for(size)
    if limits is None:
        return []

    lines = []
    if limits.word_ceiling is not None and words > limits.word_ceiling:
        lines.append(f"{words} words: the usual maximum for {size}x{size} is {limits.word_ceiling}.")
    if limits.black_limit is not None and black_squares > limits.black_limit:
        lines.append(f"{black_squares} black squares: the usual maximum for {size}x{size} is {limits.black_limit}.")
    if limits.three_letter_words is not None and three_letter_words > limits.three_letter_words:
        lines.append(
            f"{three_letter_words} three-letter words: more than {limits.three_letter_words} is a lot for {size}x{size}."
        )
    return lines
