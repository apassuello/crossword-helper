"""
Where the words of a theme could go: ``crossword theme suggest``.

Each word's places are ranked on the grid as it is, and one place per word is chosen so that they go in together.
"""

from typing import Any, Dict, List, Optional, Tuple

from .fill_check import FillCheckError
from .grid import Grid, mirror_square
from .theme_fit import listed_entries
from .theme_place import (
    _cell_state,
    apply_checked_placement,
    closeness_to_parallel_entries,
    is_placeable,
    short_entries_left,
)
from .theme_report import INVALID_THEME_CODE

# Joint plan (spec 0.2.16 section 4 item 4): each word contributes its best K
# candidates, and after each word only the best _PLAN_WIDTH partial plans are
# kept, so the cost is bounded whatever the grid and word count. K leaves room
# to spread parallel entries: a word's best few places are neighbouring rows.
PLAN_CANDIDATES_PER_WORD = 60
_PLAN_WIDTH = 100

# Largest theme list the suggester accepts (spec 0.2.17 section 4 item 4).
# The plan search and the ranking both grow with every word: a list of this many
# long words on a 21x21 grid already takes seconds.
MAX_THEME_WORDS = 50


def suggest(document: Dict[str, Any], grid: Grid, max_suggestions: int = 3) -> List[Dict[str, Any]]:
    """
    Places for each entry of ``document``'s theme set that can go on ``grid``, at most ``max_suggestions`` each.

    The entries are those ``theme fit`` lists: one set aside, repeated, under three letters or longer than the grid
    is left out. An entry that is on the grid already is in the list too, its own place first. One with a letter
    outside A to Z is in the list with no place. The set's centre entry gets the centre place first where the grid
    leaves it open and no entry is given up for it.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses, and for more than
    ``MAX_THEME_WORDS`` entries.
    """
    entries = listed_entries(document, grid.size)
    words = [entry["normalized"] for entry in entries]
    if len(words) > MAX_THEME_WORDS:
        message = f"Invalid theme words: Too many theme words: {len(words)} (maximum {MAX_THEME_WORDS})"
        raise FillCheckError(INVALID_THEME_CODE, message)
    centre = next((entry["normalized"] for entry in entries if entry["status"] == "centre"), None)
    return ThemePlacer(grid.size).suggest_placements(words, grid.to_dict()["grid"], max_suggestions, centre=centre)


def _facing_place(size: int, placement: Dict) -> Tuple[int, int, str]:
    """The place, (row, col, direction), that a half turn of the grid puts ``placement`` on."""
    down, last = placement["direction"] == "down", len(placement["word"]) - 1
    row, col = mirror_square(size, placement["row"] + last * down, placement["col"] + last * (not down))
    return row, col, placement["direction"]


def _place(placement: Dict) -> Tuple[int, int, str]:
    return placement["row"], placement["col"], placement["direction"]


class ThemePlacementSuggestion:
    """A single placement suggestion for a theme word."""

    def __init__(
        self,
        word: str,
        row: int,
        col: int,
        direction: str,
        score: float,
        reasoning: str,
        added_black_squares: List[List[int]],
    ):
        self.word = word
        self.row = row
        self.col = col
        self.direction = direction
        self.score = score
        self.reasoning = reasoning
        self.added_black_squares = added_black_squares

    def to_dict(self):
        return {
            "word": self.word,
            "row": self.row,
            "col": self.col,
            "direction": self.direction,
            "score": self.score,
            "reasoning": self.reasoning,
            "added_black_squares": self.added_black_squares,
        }


class ThemePlacer:
    """
    Suggests optimal placements for theme words in crossword grids.

    Strategy (spec 0.2.16 section 4 item 4):
    1. Sort words by length (longest first)
    2. Rank each word's placements on the grid as it is, independently of the
       other theme words: by what each costs the grid (_try), then by score
       (symmetry, intersections with letters already on the grid, position,
       diversity across the grid)
    3. Choose a joint plan, one placement per word, that places the most words
       when applied in turn, then has the centre entry in its place, then
       costs the grid least, two entries of one length that face each other
       counting for it, then scores highest (_plan_placements)
    """

    def __init__(self, grid_size: int):
        self.grid_size = grid_size
        self.grid = [["" for _ in range(grid_size)] for _ in range(grid_size)]
        self.placed_words = []

    def suggest_placements(
        self,
        theme_words: List[str],
        existing_grid: Optional[List[List]] = None,
        max_suggestions_per_word: int = 3,
        centre: Optional[str] = None,
    ) -> List[Dict]:
        """
        Suggest placements for all theme words.

        Args:
            theme_words: List of theme words to place
            existing_grid: Optional existing grid content (list of lists)
            max_suggestions_per_word: Number of suggestions to return per word
            centre: The word meant for the centre of the grid, if there is one. Its centre place, the one that
                faces itself across a half turn, ranks first whatever it costs (owner's ruling of 2026-12-22)

        Returns:
            List of dicts, one per word, each containing top suggestions.
            Plan members (see _plan_placements) come first, in plan order,
            each led by its plan placement; the words the plan leaves out
            follow with their independent best. Last come the words the apply
            step takes nowhere (is_placeable), with no suggestion.
        """
        # Initialize grid from existing if provided
        if existing_grid:
            # Normalize the grid: convert '.' to empty string for consistency
            self.grid = []
            for row in existing_grid:
                normalized_row = []
                for cell in row:
                    if cell == ".":
                        normalized_row.append("")
                    else:
                        normalized_row.append(cell)
                self.grid.append(normalized_row)

        refused = [w.upper() for w in theme_words if not is_placeable(w)]

        # Sort words by length (longest first)
        placeable = [(w.upper(), len(w)) for w in theme_words if is_placeable(w)]
        words_sorted = sorted(placeable, key=lambda x: x[1], reverse=True)

        # Every word is judged against the grid exactly as the user has it:
        # nothing is committed to self.grid between words. A candidate must
        # pass the apply step's own conflict check (issue #15); a word with no
        # surviving candidate gets no suggestions — no fallback is fabricated.
        ranked: List[List[Tuple[Dict, int]]] = []
        for idx, (word, _) in enumerate(words_sorted):
            scored = []
            for p in self._generate_placements(word):
                tried = self._try(self.grid, p)
                if tried is None:
                    continue
                _, cost, p["added_black_squares"] = tried
                p["short_entries"] = cost[1]
                p["on_grid"] = self._count_intersections(p, word) == len(word)
                p["at_centre"] = word == centre and _facing_place(self.grid_size, p) == _place(p)
                scored.append((cost, (p, self._score_placement_with_diversity(p, word, idx))))
            # stable: ties keep scan order
            scored.sort(key=lambda x: (not x[1][0]["at_centre"], x[0], -x[1][1]))
            ranked.append([item for _, item in scored])

        # Words already on the grid come first, then the centre entry, so that no other word takes a square
        # their places need.
        def held(i: int, mark: str) -> bool:
            return any(p[mark] for p, _ in ranked[i])

        plan_order = sorted(range(len(ranked)), key=lambda i: (not held(i, "on_grid"), not held(i, "at_centre")))
        plan = dict(zip(plan_order, self._plan_placements([ranked[i] for i in plan_order], centre)))
        self._name_partners([item[0] for item in plan.values() if item is not None], centre)

        members = [i for i in plan_order if plan[i] is not None]
        others = [i for i in range(len(words_sorted)) if plan[i] is None]

        results = []
        for i in members + others:
            word, word_len = words_sorted[i]
            chosen = [plan[i]] if plan[i] is not None else []
            rest = [item for item in ranked[i] if item[0] is not plan[i][0]] if plan[i] is not None else ranked[i]
            top = (chosen + rest)[:max_suggestions_per_word]

            suggestions = []
            for placement, score in top:
                suggestions.append(
                    ThemePlacementSuggestion(
                        word=word,
                        row=placement["row"],
                        col=placement["col"],
                        direction=placement["direction"],
                        # Reported scores stay in the documented 0-100
                        # range; raw ranking scores (see
                        # _score_placement_with_diversity) may exceed 100
                        # via diversity bonuses before this clamp.
                        score=max(0, min(100, score)),
                        reasoning=self._generate_reasoning(placement, score, word),
                        added_black_squares=placement["added_black_squares"],
                    ).to_dict()
                )
            results.append({"word": word, "length": word_len, "suggestions": suggestions})

        return results + [{"word": word, "length": len(word), "suggestions": []} for word in refused]

    def _facing_places(self, placement: Dict, others: List[Dict], centre: Optional[str]) -> Dict[Tuple[int, int, str], str]:
        """The places that face an entry of ``others`` with which ``placement``'s word can pair, each with that word.

        Two entries can pair when they have one length (Decision 11, milestone-1 spec, section 4); the
        centre entry needs no partner and is none.
        """
        word = placement["word"]
        if word == centre:
            return {}
        return {
            _facing_place(self.grid_size, other): other["word"]
            for other in others
            if other["word"] not in (centre, word) and len(other["word"]) == len(word)
        }

    def _name_partners(self, placements: List[Dict], centre: Optional[str]) -> None:
        """Give each of the plan's placements that faces another one ``mirrors``, the word it faces."""
        for placement in placements:
            placement["mirrors"] = self._facing_places(placement, placements, centre).get(_place(placement))

    def _plan_placements(
        self, ranked: List[List[Tuple[Dict, int]]], centre: Optional[str] = None
    ) -> List[Optional[Tuple[Dict, int]]]:
        """
        Choose one placement per word (or none) so the most words are placed
        when applied in turn; among those plans, the one with the centre entry
        in its place, then the one that costs the grid least, the pairs of
        entries that face each other coming after parallel entries on the next
        line and short entries, then the one with the highest total score. Only the best
        _PLAN_WIDTH partial plans are followed, so on a crowded grid a better
        plan can be missed.

        Each step is tried on the grid the earlier ones leave (_try), so a
        placement whose blacks or twins would block a later word, or leave a
        short entry beside one, is seen here. Candidates are each word's top
        PLAN_CANDIDATES_PER_WORD by rank and the places facing an entry it can
        pair with, which its rank knows nothing of, or only its own place when the
        word is already on the grid. The sort is stable, so the result is deterministic.
        """
        # A partial plan: its worth (words placed, centre entry in its place, then each cost negated with the
        # pairs among them, then score), grid and choices.
        plans: List[Tuple[Tuple, List[List], List[Optional[Tuple[Dict, int]]]]] = [((0,) * 8, self.grid, [])]
        for candidates in ranked:
            own_place = [c for c in candidates if c[0]["on_grid"]]
            best, by_place = candidates[:PLAN_CANDIDATES_PER_WORD], {_place(c[0]): c for c in candidates}
            extended = []
            for worth, grid, chosen in plans:
                before = len(extended)
                placed = [c[0] for c in chosen if c is not None]
                facing = self._facing_places(candidates[0][0], placed, centre) if candidates else {}
                partner_places = [by_place[f] for f in facing if f in by_place and by_place[f] not in best]
                for item in own_place or best + partner_places:
                    tried = self._try(grid, item[0])
                    if tried is None:
                        continue
                    trial, (touching, short, down, nearness), _ = tried
                    pair = int(_place(item[0]) in facing)
                    gain = (1, int(item[0]["at_centre"]), -touching, -short, pair, -down, -nearness, item[1])
                    extended.append((tuple(w + g for w, g in zip(worth, gain)), trial, chosen + [item]))
                # A word already on the grid is left out only where its place no longer fits: left out, it
                # would be offered another one, and "Apply All" would put it in twice.
                if not own_place or len(extended) == before:
                    extended.append((worth, grid, chosen + [None]))
            extended.sort(key=lambda p: p[0], reverse=True)
            plans = extended[:_PLAN_WIDTH]
        return plans[0][2]

    @staticmethod
    def _try(grid: List[List], placement: Dict) -> Optional[Tuple[List[List], Tuple[int, int, int, int], List[List[int]]]]:
        """The grid with `placement` applied, what that costs, and the black squares it adds; None when it conflicts.

        Applied with apply_checked_placement: the same conflict check and the same black squares as
        the apply route. The cost, worst first (owner's rulings of 2026-12-19): parallel entries on
        the very next line, entries left under three letters, running down (a theme runs across by
        custom; the builder's choice, not ruled), then how near the parallel entries are.
        """
        trial = [row[:] for row in grid]
        conflicts, blacks = apply_checked_placement(trial, placement)
        if conflicts:
            return None
        touching, nearness = closeness_to_parallel_entries(grid, placement)
        short = len(short_entries_left(trial, blacks))
        return trial, (touching, short, int(placement["direction"] == "down"), nearness), blacks

    def _generate_placements(self, word: str) -> List[Dict]:
        """Generate all valid placements for a word."""
        placements = []
        word_len = len(word)

        # Try all positions and directions
        for row in range(self.grid_size):
            for col in range(self.grid_size):
                # Across
                if col + word_len <= self.grid_size:
                    if self._fits(word, row, col, "across"):
                        placements.append(
                            {
                                "row": row,
                                "col": col,
                                "direction": "across",
                                "word": word,
                            }
                        )

                # Down
                if row + word_len <= self.grid_size:
                    if self._fits(word, row, col, "down"):
                        placements.append({"row": row, "col": col, "direction": "down", "word": word})

        return placements

    def _fits(self, word: str, row: int, col: int, direction: str) -> bool:
        """Check if word fits at position without letter or black-square conflicts."""
        for i in range(len(word)):
            r, c = (row, col + i) if direction == "across" else (row + i, col)
            state, letter = _cell_state(self.grid, r, c)
            if state == "black" or (state == "letter" and letter != word[i]):
                return False
        return True

    def _score_placement_with_diversity(self, placement: Dict, word: str, word_index: int) -> int:
        """
        Score a placement with diversity factor to spread words across the grid.

        Args:
            placement: The placement to score
            word: The word being placed
            word_index: Index of this word in the sorted list (0 = longest)
        """
        # Start with base scoring
        base_score = self._score_placement(placement, word)

        # Add diversity bonus based on word index and position
        diversity_score = 0
        row = placement["row"]
        col = placement["col"]
        direction = placement["direction"]

        # Divide grid into regions (quadrants + center)
        third = self.grid_size // 3

        # First word (longest) prefers center
        if word_index == 0:
            if third <= row < 2 * third and third <= col < 2 * third:
                diversity_score = 20
        # Second word prefers top/bottom thirds
        elif word_index == 1:
            if row < third or row >= 2 * third:
                diversity_score = 15
        # Third word prefers left/right thirds
        elif word_index == 2:
            if col < third or col >= 2 * third:
                diversity_score = 15
        # Subsequent words get bonus for being away from center
        else:
            distance_from_center = max(abs(row - self.grid_size // 2), abs(col - self.grid_size // 2))
            diversity_score = min(15, distance_from_center)

        # Alternate between horizontal and vertical preferences
        if word_index % 2 == 0 and direction == "across":
            diversity_score += 5
        elif word_index % 2 == 1 and direction == "down":
            diversity_score += 5

        # NOTE: this raw score is used for RANKING only and may exceed 100;
        # reported suggestion scores are clamped to 0-100 where suggestions
        # are built (suggest_placements).
        return base_score + diversity_score

    def _score_placement(self, placement: Dict, word: str) -> int:
        """
        Score a placement based on multiple factors.

        Not capped at 100: the centre row must rank above its neighbours. Reported
        scores are capped where suggestions are built (suggest_placements).
        """
        score = 50  # Base score

        row = placement["row"]
        col = placement["col"]
        direction = placement["direction"]
        word_len = len(word)

        # ===============================
        # FACTOR 1: Symmetry (0-20 points)
        # ===============================
        if self._is_centered(row, col, word_len, direction):
            score += 20

        # ===============================
        # FACTOR 2: Intersections (0-20 points)
        # ===============================
        intersections = self._count_intersections(placement, word)
        score += min(20, intersections * 10)

        # ===============================
        # FACTOR 3: Position Preference (0-15 points)
        # ===============================
        # Moderate preference for middle positions (not too strong)
        if direction == "across":
            # Prefer rows near middle but with gentler gradient
            distance_from_middle = abs(row - self.grid_size // 2)
            position_score = 15 - (distance_from_middle * 1.5)
            score += max(0, position_score)
        else:  # down
            # Prefer cols near middle but with gentler gradient
            distance_from_middle = abs(col - self.grid_size // 2)
            position_score = 15 - (distance_from_middle * 1.5)
            score += max(0, position_score)

        # ===============================
        # FACTOR 4: Length Consideration (0-10 points)
        # ===============================
        # Longer words get bonus for centered placement
        if word_len >= self.grid_size * 0.6:  # 60% of grid
            if self._is_centered(row, col, word_len, direction):
                score += 10

        # ===============================
        # FACTOR 5: Spacing from placed words (inert, constant +10)
        # ===============================
        # self.placed_words stays empty while suggesting, because every word is
        # ranked against the grid as it is (spec 0.2.16 section 4 item 4), so
        # the distance below is always 999 and this adds the same 10 points to
        # every placement. It does not affect ranking order; it is kept so
        # the reported scores do not shift.
        min_distance = self._min_distance_to_placed_words(placement)
        if min_distance > 4:
            score += 10
        elif min_distance > 2:
            score += 5

        return max(0, score)

    def _is_centered(self, row: int, col: int, word_len: int, direction: str) -> bool:
        """Check if placement is centered in the grid."""
        if direction == "across":
            # Horizontally centered
            expected_col = (self.grid_size - word_len) // 2
            expected_row = self.grid_size // 2
            return col == expected_col and abs(row - expected_row) <= 1
        else:  # down
            # Vertically centered
            expected_row = (self.grid_size - word_len) // 2
            expected_col = self.grid_size // 2
            return row == expected_row and abs(col - expected_col) <= 1

    def _count_intersections(self, placement: Dict, word: str) -> int:
        """Count how many letters intersect with placed words."""
        count = 0
        row = placement["row"]
        col = placement["col"]
        direction = placement["direction"]

        for i in range(len(word)):
            r, c = (row, col + i) if direction == "across" else (row + i, col)
            state, letter = _cell_state(self.grid, r, c)
            if state == "letter" and letter == word[i]:
                count += 1

        return count

    def _min_distance_to_placed_words(self, placement: Dict) -> int:
        """
        Minimum Manhattan distance to any word in self.placed_words.

        placed_words is filled only by apply_placement, which suggest_placements
        does not call, so during suggestion this returns 999.
        """
        if not self.placed_words:
            return 999  # No placed words yet

        min_dist = 999
        row = placement["row"]
        col = placement["col"]

        for placed in self.placed_words:
            # Calculate Manhattan distance
            dist = abs(row - placed["row"]) + abs(col - placed["col"])
            min_dist = min(min_dist, dist)

        return min_dist

    def _generate_reasoning(self, placement: Dict, score: int, word: str) -> str:
        """Generate human-readable reasoning for the suggestion."""
        reasons = []

        row = placement["row"]
        col = placement["col"]
        direction = placement["direction"]
        word_len = len(word)

        # Check what contributed to score
        if placement["at_centre"]:
            reasons.append("Centre entry")
        elif self._is_centered(row, col, word_len, direction):
            reasons.append("Centered placement (symmetric)")

        if placement.get("mirrors"):
            reasons.append(f"Mirrors {placement['mirrors']}")

        intersections = self._count_intersections(placement, word)
        if intersections > 0:
            reasons.append(f"Intersects {intersections} letters")

        if direction == "across":
            if abs(row - self.grid_size // 2) <= 2:
                reasons.append("Good horizontal position")
        else:
            if abs(col - self.grid_size // 2) <= 2:
                reasons.append("Good vertical position")

        if word_len >= self.grid_size * 0.6:
            reasons.append(f"Long word ({word_len} letters)")

        if not reasons:
            reasons.append("Valid placement")

        short = placement["short_entries"]
        if short:
            reasons.append(f"Leaves {short} {'entry' if short == 1 else 'entries'} shorter than 3 letters")

        return ", ".join(reasons)

    def apply_placement(self, placement: Dict):
        """Apply a placement to the internal grid (for multi-word analysis)."""
        word = placement["word"]
        row = placement["row"]
        col = placement["col"]
        direction = placement["direction"]

        # Place word in grid
        for i, letter in enumerate(word):
            if direction == "across":
                self.grid[row][col + i] = letter
            else:
                self.grid[row + i][col] = letter

        # Track placed word
        self.placed_words.append(placement)
