"""
Unit tests for ThemePlacer.
"""

from backend.core.placement_validation import validate_placement
from backend.core.theme_placer import ThemePlacer


class TestThemePlacer:
    """Test suite for theme word placement suggester."""

    def test_initialization(self):
        """Test ThemePlacer initialization."""
        placer = ThemePlacer(15)
        assert placer.grid_size == 15
        assert len(placer.grid) == 15
        assert len(placer.grid[0]) == 15
        assert placer.placed_words == []

    def test_validate_theme_words(self):
        """Test theme word validation."""
        placer = ThemePlacer(15)

        # Valid words
        result = placer.validate_theme_words(["HELLO", "WORLD"])
        assert result["valid"] is True
        assert len(result["errors"]) == 0

        # Too long word
        result = placer.validate_theme_words(["THISWORDISTOOLONGFORTHEGRID"])
        assert result["valid"] is False
        assert len(result["errors"]) == 1
        assert "Too long" in result["errors"][0]

        # Too short word
        result = placer.validate_theme_words(["HI"])
        assert result["valid"] is False
        assert "Too short" in result["errors"][0]

        # Non-alphabetic
        result = placer.validate_theme_words(["HELLO123"])
        assert result["valid"] is False
        assert "non-alphabetic" in result["errors"][0]

    def test_validate_theme_words_warns_above_four_fifths_of_the_grid(self):
        """A word longer than 0.8 of the grid is valid but warned about; one of exactly 0.8 is not."""
        placer = ThemePlacer(10)

        result = placer.validate_theme_words(["ABCDEFGHI"])
        assert result["valid"] is True
        assert result["errors"] == []
        assert result["warnings"] == ["ABCDEFGHI: Very long (9 letters), may be hard to place"]

        result = placer.validate_theme_words(["ABCDEFGH"])
        assert result["valid"] is True
        assert result["errors"] == []
        assert result["warnings"] == []

    def test_single_word_placement(self):
        """Test placement suggestions for a single word."""
        placer = ThemePlacer(15)
        results = placer.suggest_placements(["HELLO"])

        assert len(results) == 1
        assert results[0]["word"] == "HELLO"
        assert results[0]["length"] == 5

        # Should have suggestions
        suggestions = results[0]["suggestions"]
        assert len(suggestions) > 0
        assert suggestions[0]["word"] == "HELLO"
        assert "row" in suggestions[0]
        assert "col" in suggestions[0]
        assert suggestions[0]["direction"] in ["across", "down"]
        assert suggestions[0]["score"] > 0
        assert suggestions[0]["reasoning"] != ""

    def test_multiple_word_placement_no_overlaps(self):
        """Test that multiple words get different placement suggestions."""
        placer = ThemePlacer(21)  # Larger grid for more options

        # Use words of different lengths to ensure variety
        words = ["CELEBRATION", "HAPPINESS", "FAMILY", "JOY"]
        results = placer.suggest_placements(words)

        assert len(results) == len(words)

        # Collect top placements
        placements = []
        for result in results:
            if result["suggestions"]:
                top = result["suggestions"][0]
                assert "WARNING" not in top["reasoning"]
                placements.append((top["row"], top["col"], top["direction"]))

        # Every word is listed with a plan placement on a 21x21 grid
        assert len(placements) == len(words), "Every word should be listed with a suggestion"

        # Check that positions are diverse (not all in same row/col)
        rows = [p[0] for p in placements]
        cols = [p[1] for p in placements]

        # At least 2 different rows and columns should be used
        assert len(set(rows)) >= 2, "Placements should use different rows"
        assert len(set(cols)) >= 2, "Placements should use different columns"

    def test_placement_with_existing_grid(self):
        """Test placement suggestions with existing grid content."""
        placer = ThemePlacer(15)

        # Create a grid with a single existing letter, positioned so it
        # intersects APPLE's 2nd letter ('P') at the grid's standard
        # horizontally-centered slot (row 7, col 5): every suggestion is now
        # gated through the applier's own validator (issue #15), so the
        # fixture must give the suggester a genuinely valid, well-scoring
        # intersection rather than relying on a placement that only *looks*
        # symmetric. Row 7, not 6 or 8: there the black squares at the ends are
        # each other's mirror, so the place leaves no short entry.
        existing_grid = [["." for _ in range(15)] for _ in range(15)]
        existing_grid[7][6] = "P"

        results = placer.suggest_placements(["APPLE"], existing_grid=existing_grid)

        assert len(results) == 1
        suggestions = results[0]["suggestions"]
        assert len(suggestions) > 0

        # Check if intersection is detected when APPLE is placed across at
        # (7, 5), intersecting the existing 'P' at (7, 6)
        found_intersection = False
        for sugg in suggestions:
            if "Intersects" in sugg["reasoning"]:
                found_intersection = True
                break

        # Should find at least one placement that intersects with existing word
        assert found_intersection, "Should detect possible intersections with existing content"

    def test_apply_placement(self):
        """Test applying a placement to the internal grid."""
        placer = ThemePlacer(15)

        placement = {"word": "HELLO", "row": 7, "col": 5, "direction": "across"}

        placer.apply_placement(placement)

        # Check that word was placed in grid
        assert placer.grid[7][5] == "H"
        assert placer.grid[7][6] == "E"
        assert placer.grid[7][7] == "L"
        assert placer.grid[7][8] == "L"
        assert placer.grid[7][9] == "O"

        # Check that placement was tracked
        assert len(placer.placed_words) == 1
        assert placer.placed_words[0] == placement

    def test_scoring_prefers_centered_placements(self):
        """Test that centered placements get higher scores."""
        placer = ThemePlacer(15)

        # Create two placements: one centered, one at edge
        centered = {"row": 7, "col": 5, "direction": "across", "word": "HELLO"}
        edge = {"row": 0, "col": 0, "direction": "across", "word": "HELLO"}

        score_centered = placer._score_placement(centered, "HELLO")
        score_edge = placer._score_placement(edge, "HELLO")

        assert score_centered > score_edge, "Centered placement should score higher"

    def test_diversity_in_large_grid(self):
        """Test that many theme words spread across a large grid."""
        placer = ThemePlacer(21)

        # 15 theme words as mentioned in the problem
        theme_words = [
            "ANNIVERSARY",
            "HAPPINESS",
            "CELEBRATION",
            "MEMORIES",
            "TOGETHER",
            "FAMILY",
            "FRIENDS",
            "JOURNEY",
            "BLESSING",
            "GRATITUDE",
            "CHERISH",
            "FOREVER",
            "JOYFUL",
            "SPECIAL",
            "MILESTONE",
        ]

        results = placer.suggest_placements(theme_words)

        # Count successful placements (without overlaps)
        placed_count = 0
        positions = []

        for result in results:
            if result["suggestions"]:
                top = result["suggestions"][0]
                assert "WARNING" not in top["reasoning"]
                placed_count += 1
                positions.append((top["row"], top["col"]))

        # Should place at least 10 words successfully
        assert placed_count >= 10, f"Should place at least 10 words, got {placed_count}"

        # Check for reasonable distribution
        if placed_count >= 10:
            rows = [p[0] for p in positions]
            cols = [p[1] for p in positions]

            # Should use a good spread of the grid
            assert max(rows) - min(rows) > 5, "Words should spread vertically"
            assert max(cols) - min(cols) > 5, "Words should spread horizontally"

    def test_overlap_detection(self):
        """Test that placer avoids overlapping with existing placements."""
        placer = ThemePlacer(15)

        # Place first word
        placement1 = {"word": "HELLO", "row": 7, "col": 5, "direction": "across"}
        placer.apply_placement(placement1)

        # Get suggestions for second word
        results = placer.suggest_placements(["WORLD"])
        suggestions = results[0]["suggestions"]

        # Suggestions are checked against the grid as it is (HELLO included):
        # none may conflict with it, and none may carry a WARNING (TH4 removed
        # the "WARNING: Overlaps" fallback).
        assert suggestions
        for sugg in suggestions:
            assert "WARNING" not in sugg["reasoning"]
            assert validate_placement(placer.grid, {**sugg, "word": "WORLD"}) == []

    def test_intersection_scoring(self):
        """Test that intersections are detected and contribute to scoring."""
        placer = ThemePlacer(15)

        # Place "HELLO" horizontally at row 7, columns 5-9
        # H(7,5), E(7,6), L(7,7), L(7,8), O(7,9)
        placement1 = {"word": "HELLO", "row": 7, "col": 5, "direction": "across"}
        placer.apply_placement(placement1)

        # Check that intersection count works
        # Place "BELL" vertically through the 'L' at column 7
        # If we place at (5,7), we get: B(5,7), E(6,7), L(7,7), L(8,7)
        # This should intersect with HELLO's L at (7,7)
        placement_with_intersection = {
            "row": 5,
            "col": 7,
            "direction": "down",
            "word": "BELL",
        }

        # Place at column 2 should have no intersection
        placement_no_intersection = {
            "row": 5,
            "col": 2,
            "direction": "down",
            "word": "BELL",
        }

        intersections_good = placer._count_intersections(placement_with_intersection, "BELL")
        intersections_bad = placer._count_intersections(placement_no_intersection, "BELL")

        # Should detect the 'L' intersection at (7,7)
        assert intersections_good == 1, f"Should detect one intersection, got {intersections_good}"
        assert intersections_bad == 0, "Should detect no intersections"


# ---------------------------------------------------------------------------
# TH4 (novice-readiness spec 0.2.16 section 4 item 4): suggestions are found on
# the user's grid as it is, independently per word, and the first suggestions
# form a joint plan checked with the apply step's own conflict check + blacks.
# ---------------------------------------------------------------------------

import json  # noqa: E402
from pathlib import Path  # noqa: E402

import pytest  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_11 = ["OBSERVATION", "MIRRORIMAGE", "PERFORMANCE"]


@pytest.fixture
def client():
    from backend.app import app

    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


def _example_11_grid():
    return json.loads((REPO_ROOT / "data" / "grids" / "example_11x11.json").read_text())["grid"]


def _suggest_via_route(client, words, grid):
    resp = client.post(
        "/api/theme/suggest-placements",
        json={"theme_words": words, "grid_size": len(grid), "existing_grid": grid},
    )
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()["suggestions"]


def _apply_firsts_in_order(client, grid, results):
    """Apply each listed word's suggestions[0] through the apply route, in
    response order, feeding each reply's grid forward. Returns [(word, ok)]."""
    outcome = []
    current = grid
    for entry in results:
        s = entry["suggestions"][0]
        resp = client.post(
            "/api/theme/apply-placement",
            json={
                "grid": current,
                "placement": {"word": entry["word"], "row": s["row"], "col": s["col"], "direction": s["direction"]},
            },
        )
        ok = resp.status_code == 200
        if ok:
            current = resp.get_json()["grid"]
        outcome.append((entry["word"], ok))
    return outcome


class TestTH4JointPlan:
    def test_row1_every_word_lists_a_suggestion(self, client):
        results = _suggest_via_route(client, EXAMPLE_11, _example_11_grid())
        assert [r["word"] for r in results if not r["suggestions"]] == []

    def test_row2_apply_all_places_two_and_third_is_rejected(self, client):
        grid = _example_11_grid()
        results = _suggest_via_route(client, EXAMPLE_11, grid)
        outcome = _apply_firsts_in_order(client, grid, [r for r in results if r["suggestions"]])
        assert [ok for _, ok in outcome] == [True, True, False], outcome

    def test_row3_reversed_input_still_places_two(self, client):
        grid = _example_11_grid()
        results = _suggest_via_route(client, list(reversed(EXAMPLE_11)), grid)
        assert [r["word"] for r in results if not r["suggestions"]] == []
        outcome = _apply_firsts_in_order(client, grid, results)
        assert [ok for _, ok in outcome] == [True, True, False], outcome

    def test_row4_plan_honours_blacks_the_apply_step_writes(self, client):
        # 7x7, every cell black except: row 1 "C . . . E . #" and col 5 rows 0-3,
        # plus a row-6 slot for OWL and a 'Z' at (5,6).
        # CRANE's only placement is row 1 cols 0-4; its right boundary (1,5) is
        # empty, so applying it writes a black at (1,5). DOGS's only placement
        # is down col 5 rows 0-3 and needs (1,5) as a letter. A placer that
        # commits letters only (the pre-fix behaviour) lists CRANE, DOGS, OWL
        # in length order, so apply-in-order places CRANE, rejects DOGS and
        # places OWL; the plan must instead list the rejected word last.
        g = [["#"] * 7 for _ in range(7)]
        for c in (1, 2, 3, 5):
            g[1][c] = "."
        g[1][0], g[1][4] = "C", "E"
        for r in (0, 2, 3):
            g[r][5] = "."
        for c in (0, 1, 2):
            g[6][c] = "."
        g[5][6] = "Z"
        results = _suggest_via_route(client, ["CRANE", "DOGS", "OWL"], g)
        assert [r["word"] for r in results if not r["suggestions"]] == []
        outcome = _apply_firsts_in_order(client, g, results)
        assert [ok for _, ok in outcome] == [True, True, False], outcome
        assert {w for w, ok in outcome if not ok} <= {"CRANE", "DOGS"}

    def test_row5_word_that_fits_nowhere_gets_no_suggestions_and_no_warning(self, client):
        g = [["#"] * 5 for _ in range(5)]
        for c in (0, 1, 2):
            g[2][c] = "."
        results = _suggest_via_route(client, ["ZEBRA", "CAT"], g)
        by_word = {r["word"]: r["suggestions"] for r in results}
        assert by_word["ZEBRA"] == []
        assert len(by_word["CAT"]) >= 1
        assert "WARNING" not in json.dumps(results)

    def test_row5_dict_format_grid_is_read_like_string_format(self, client):
        g = [[{"letter": "", "isBlack": True} for _ in range(5)] for _ in range(5)]
        for c in (0, 1, 2):
            g[2][c] = {"letter": "", "isBlack": False}
        results = _suggest_via_route(client, ["ZEBRA", "CAT"], g)
        by_word = {r["word"]: r["suggestions"] for r in results}
        assert by_word["ZEBRA"] == []
        assert len(by_word["CAT"]) >= 1
        assert "WARNING" not in json.dumps(results)

    def test_scores_stay_clamped_and_no_duplicate_placements(self, client):
        results = _suggest_via_route(client, EXAMPLE_11, _example_11_grid())
        for r in results:
            keys = [(s["row"], s["col"], s["direction"]) for s in r["suggestions"]]
            assert len(keys) == len(set(keys))
            assert all(0 <= s["score"] <= 100 for s in r["suggestions"])

    def test_plan_search_is_bounded_and_deterministic(self):
        import time

        grid = json.loads((REPO_ROOT / "data" / "grids" / "example_15x15.json").read_text())["grid"]
        words = ["HOUSE", "MOUSE", "LEMON", "RIVER", "CLOUD"]
        t0 = time.perf_counter()
        first = ThemePlacer(15).suggest_placements(words, existing_grid=grid)
        elapsed = time.perf_counter() - t0
        # Catches a search that explodes, not a slow machine: CI runs this under coverage, several times
        # slower. TestPlanWidth pins the work itself.
        assert elapsed < 10.0, elapsed
        assert ThemePlacer(15).suggest_placements(words, existing_grid=grid) == first


CAPPED_WORDS = ["MYNBIQP", "MZJPLSG", "QEJEYDT", "ZIRWZTE", "JDXCVKP", "RDLNKTU", "GRPOQIB", "ZRACXMW", "ZVUATPK", "HXKWCGS"]


class TestPlanWidth:
    def test_a_narrow_plan_search_still_returns_a_valid_plan_and_suggests_every_fitting_word(self, monkeypatch):
        """Spec 0.2.16 section 4 item 4: the search is bounded, and what it keeps is a plan that applies."""
        import backend.core.theme_placer as theme_placer

        calls = {"n": 0}
        real = theme_placer.apply_checked_placement

        def spy(grid, placement):
            calls["n"] += 1
            return real(grid, placement)

        monkeypatch.setattr(theme_placer, "apply_checked_placement", spy)

        # (i) the width bounds the work: one partial plan kept per word costs at
        # most that word's candidates.
        ThemePlacer(7).suggest_placements(CAPPED_WORDS)
        wider_calls = calls["n"]
        monkeypatch.setattr(theme_placer, "_PLAN_WIDTH", 1)
        calls["n"] = 0
        results = ThemePlacer(7).suggest_placements(CAPPED_WORDS)
        assert calls["n"] <= len(CAPPED_WORDS) * theme_placer.PLAN_CANDIDATES_PER_WORD
        assert calls["n"] < wider_calls, (calls["n"], wider_calls)

        # (iii) every word fits somewhere on an empty 7x7, so every word is suggested.
        assert [r["word"] for r in results if not r["suggestions"]] == []

        # (ii) plan members come first; their first suggestions apply in turn
        # with no conflicts. The plan is non-trivial: several words, not none.
        grid = [[""] * 7 for _ in range(7)]
        applied = 0
        for entry in results:
            s = entry["suggestions"][0]
            conflicts, _ = real(grid, {"word": entry["word"], "row": s["row"], "col": s["col"], "direction": s["direction"]})
            if conflicts:
                break
            applied += 1
        assert applied >= 4, applied


# ---------------------------------------------------------------------------
# Spec 0.2.17 section 4 item 4: a theme list over MAX_THEME_WORDS is refused.
# The plan search recurses one frame per word, so an unbounded list raised
# RecursionError (HTTP 500) on the suggest route.
# ---------------------------------------------------------------------------


def _distinct_words(n):
    import itertools
    import string

    return ["".join(t) for t in itertools.islice(itertools.product(string.ascii_uppercase, repeat=3), n)]


class TestMaxThemeWords:
    def test_over_the_cap_is_invalid_and_names_both_numbers(self):
        from backend.core.theme_placer import MAX_THEME_WORDS

        words = _distinct_words(1100)
        result = ThemePlacer(7).validate_theme_words(words)
        assert result["valid"] is False
        assert f"Too many theme words: 1100 (maximum {MAX_THEME_WORDS})" in result["errors"]

    def test_exactly_the_cap_is_valid_and_gets_suggestions(self):
        from backend.core.theme_placer import MAX_THEME_WORDS

        words = _distinct_words(MAX_THEME_WORDS)
        placer = ThemePlacer(7)
        assert placer.validate_theme_words(words)["valid"] is True
        results = placer.suggest_placements(words)
        assert len(results) == MAX_THEME_WORDS

    def test_one_over_the_cap_is_invalid(self):
        from backend.core.theme_placer import MAX_THEME_WORDS

        result = ThemePlacer(7).validate_theme_words(_distinct_words(MAX_THEME_WORDS + 1))
        assert result["valid"] is False

    def test_suggest_route_returns_400_with_the_cap_error_not_500(self, client):
        resp = client.post("/api/theme/suggest-placements", json={"theme_words": _distinct_words(1100), "grid_size": 7})
        assert resp.status_code == 400, resp.get_data(as_text=True)[:200]
        assert any("Too many theme words" in e for e in resp.get_json()["validation"]["errors"])

    def test_suggest_route_message_ends_with_the_first_reason_only(self, client):
        # 51 entries of which one is too short: two reasons, so "the first" is told apart from "all"
        words = _distinct_words(50) + ["AB"]
        resp = client.post("/api/theme/suggest-placements", json={"theme_words": words, "grid_size": 7})
        assert resp.status_code == 400, resp.get_data(as_text=True)[:200]
        body = resp.get_json()
        assert body["error"] == "Invalid theme words: Too many theme words: 51 (maximum 50)"
        assert body["validation"]["errors"] == [
            "Too many theme words: 51 (maximum 50)",
            "AB: Too short (minimum 3 letters)",
        ]

    def test_suggest_route_message_for_one_short_entry_gives_its_own_reason(self, client):
        resp = client.post("/api/theme/suggest-placements", json={"theme_words": ["CAT", "AB"], "grid_size": 7})
        assert resp.status_code == 400, resp.get_data(as_text=True)[:200]
        body = resp.get_json()
        assert body["error"] == "Invalid theme words: AB: Too short (minimum 3 letters)"
        assert body["validation"]["errors"] == ["AB: Too short (minimum 3 letters)"]

    def test_validate_route_reports_the_cap_error(self, client):
        resp = client.post("/api/theme/validate", json={"theme_words": _distinct_words(1100), "grid_size": 7})
        assert resp.status_code == 200
        body = resp.get_json()
        assert body["valid"] is False
        assert any("Too many theme words" in e for e in body["errors"])


def test_suggestions_never_abut_an_existing_letter():
    """Regression: a letter next to a word was treated like a black square, so
    CAT was suggested at row 3 cols 0-2 against an S at col 3 (reads CATS...)."""
    from backend.core.theme_placer import ThemePlacer

    grid = [["." for _ in range(7)] for _ in range(7)]
    grid[3][3] = "S"
    results = ThemePlacer(7).suggest_placements(["CAT"], existing_grid=grid, max_suggestions_per_word=500)
    cells = {
        (s["row"], s["col"] + 3) if s["direction"] == "across" else (s["row"] + 3, s["col"]) for s in results[0]["suggestions"]
    }
    before = {
        (s["row"], s["col"] - 1) if s["direction"] == "across" else (s["row"] - 1, s["col"]) for s in results[0]["suggestions"]
    }
    assert results[0]["suggestions"]
    assert (3, 3) not in cells | before


# ---------------------------------------------------------------------------
# Theme placement after the dry run of 2026-12-18 (part C of
# docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md, owner's
# rulings of 2026-12-19): positions that leave entries under three letters rank
# last, the edge costs nothing, and the joint plan keeps parallel entries apart
# when they fit.
# ---------------------------------------------------------------------------

DRY_RUN_THEME = ["HAPPYBIRTHDAY", "CANDLELIGHT", "GIFTWRAPPED", "MAKEAWISH", "PARTYHATS"]


def _is_black(cell):
    return cell.get("isBlack", False) if isinstance(cell, dict) else cell == "#"


def _short_runs(grid):
    """Count the white runs of one or two squares in every row and column."""
    count = 0
    for line in list(grid) + [list(col) for col in zip(*grid)]:
        picture = "".join("#" if _is_black(c) else "." for c in line)
        count += sum(1 for run in picture.split("#") if 0 < len(run) < 3)
    return count


def _cells_of(word, s):
    return {(s["row"], s["col"] + i) if s["direction"] == "across" else (s["row"] + i, s["col"]) for i in range(len(word))}


def _side_by_side(a, b):
    """True when two parallel entries on neighbouring lines share a stretch of two squares or more."""
    (word_a, s_a), (word_b, s_b) = a, b
    if s_a["direction"] != s_b["direction"]:
        return False
    dr, dc = (1, 0) if s_a["direction"] == "across" else (0, 1)
    cells_a, cells_b = _cells_of(word_a, s_a), _cells_of(word_b, s_b)
    return any(len({(r + sign * dr, c + sign * dc) for r, c in cells_a} & cells_b) >= 2 for sign in (1, -1))


def _applied(client, grid, word, s):
    resp = client.post(
        "/api/theme/apply-placement",
        json={"grid": grid, "placement": {"word": word, "row": s["row"], "col": s["col"], "direction": s["direction"]}},
    )
    return resp.get_json()["grid"] if resp.status_code == 200 else None


class TestSuggestionsNameTheBlackSquaresTheyAdd:
    """The panel draws a suggestion on the grid before it is applied, from `added_black_squares`."""

    def _by_place(self, client, grid):
        # 500: every position, so each one below is in the list whatever its rank.
        resp = client.post(
            "/api/theme/suggest-placements",
            json={"theme_words": ["CAT"], "grid_size": 5, "existing_grid": grid, "max_suggestions": 500},
        )
        assert resp.status_code == 200, resp.get_json()
        return {(s["row"], s["col"], s["direction"]): s for s in resp.get_json()["suggestions"][0]["suggestions"]}

    def test_the_open_ends_and_their_mirror_squares(self, client):
        by_place = self._by_place(client, [["."] * 5 for _ in range(5)])
        assert sorted(by_place[(0, 1, "across")]["added_black_squares"]) == [[0, 0], [0, 4], [4, 0], [4, 4]]
        assert sorted(by_place[(0, 0, "across")]["added_black_squares"]) == [[0, 3], [4, 1]]
        assert sorted(by_place[(0, 0, "down")]["added_black_squares"]) == [[1, 4], [3, 0]]

    def test_a_square_that_is_already_black_is_not_added(self, client):
        grid = [["."] * 5 for _ in range(5)]
        grid[4][1] = "#"
        assert self._by_place(client, grid)[(0, 0, "across")]["added_black_squares"] == [[0, 3]]

    @pytest.mark.parametrize("black", [None, (4, 1)])
    def test_they_are_the_squares_the_apply_route_then_adds(self, client, black):
        grid = [["."] * 5 for _ in range(5)]
        if black:
            grid[black[0]][black[1]] = "#"
        for (row, col, direction), s in self._by_place(client, grid).items():
            reply = client.post(
                "/api/theme/apply-placement",
                json={"grid": grid, "placement": {"word": "CAT", "row": row, "col": col, "direction": direction}},
            ).get_json()
            assert s["added_black_squares"] == reply["added_black_squares"], (row, col, direction)


class TestShortEntriesRankLast:
    def test_the_dry_run_theme_gets_no_suggestion_that_leaves_a_short_entry(self, client):
        empty = [["."] * 15 for _ in range(15)]
        results = _suggest_via_route(client, DRY_RUN_THEME, empty)
        assert sorted(r["word"] for r in results) == sorted(DRY_RUN_THEME)
        for r in results:
            assert len(r["suggestions"]) == 3
            assert [_short_runs(_applied(client, empty, r["word"], s)) for s in r["suggestions"]] == [0, 0, 0], r

    def test_a_position_that_leaves_short_entries_is_kept_and_listed_after_those_that_leave_fewer(self, client):
        # On an empty 5x5 CAT leaves none in the middle of an outer row, two from a corner, four in the centre.
        empty = [["."] * 5 for _ in range(5)]
        suggestions = ThemePlacer(5).suggest_placements(["CAT"], existing_grid=empty, max_suggestions_per_word=500)[0][
            "suggestions"
        ]
        left = [_short_runs(_applied(client, empty, "CAT", s)) for s in suggestions]
        assert left == sorted(left)
        by_place = {(s["row"], s["col"], s["direction"]): n for s, n in zip(suggestions, left)}
        assert [by_place[p] for p in ((0, 1, "across"), (0, 0, "across"), (2, 1, "across"))] == [0, 2, 4]

    def test_the_reason_says_how_many_short_entries_a_position_leaves(self):
        empty = [["."] * 5 for _ in range(5)]
        suggestions = ThemePlacer(5).suggest_placements(["CAT"], existing_grid=empty, max_suggestions_per_word=500)[0][
            "suggestions"
        ]
        reasons = {(s["row"], s["col"], s["direction"]): s["reasoning"] for s in suggestions}
        assert "Leaves 4 entries shorter than 3 letters" in reasons[(2, 1, "across")]
        clean = ThemePlacer(15).suggest_placements(["MAKEAWISH"])[0]["suggestions"][0]
        assert "shorter than 3" not in clean["reasoning"]

    @pytest.mark.parametrize(
        "at_edge, inside",
        [
            ({"row": 3, "col": 0, "direction": "across"}, {"row": 3, "col": 1, "direction": "across"}),
            ({"row": 0, "col": 3, "direction": "down"}, {"row": 1, "col": 3, "direction": "down"}),
        ],
    )
    def test_a_long_word_scores_the_same_at_the_edge_as_one_square_in(self, at_edge, inside):
        placer = ThemePlacer(15)
        word = "MAKEAWISH"
        assert placer._score_placement({**at_edge, "word": word}, word) == placer._score_placement(
            {**inside, "word": word}, word
        )


class TestPlanKeepsParallelEntriesApart:
    def test_the_dry_run_theme_goes_in_whole_with_no_short_entry_and_none_side_by_side(self, client):
        grid = [["."] * 15 for _ in range(15)]
        placed = []
        for r in _suggest_via_route(client, DRY_RUN_THEME, grid):
            after = _applied(client, grid, r["word"], r["suggestions"][0])
            assert after is not None, r["word"]
            grid = after
            placed.append((r["word"], r["suggestions"][0]))
        assert len(placed) == 5
        assert _short_runs(grid) == 0
        assert [(a[0], b[0]) for i, a in enumerate(placed) for b in placed[i + 1 :] if _side_by_side(a, b)] == []

    @staticmethod
    def _open_rows(*rows):
        return [["."] * 5 if r in rows else ["#"] * 5 for r in range(5)]

    def test_neighbouring_rows_are_left_for_a_free_one(self, client):
        results = _suggest_via_route(client, ["ABCDE", "FGHIJ"], self._open_rows(1, 2, 4))
        rows = {r["suggestions"][0]["row"] for r in results}
        assert 4 in rows and len(rows) == 2

    def test_neighbouring_rows_are_used_when_nothing_else_fits(self, client):
        results = _suggest_via_route(client, ["ABCDE", "FGHIJ"], self._open_rows(1, 2))
        assert {r["suggestions"][0]["row"] for r in results} == {1, 2}

    def test_an_entry_already_on_the_grid_counts_too(self, client):
        grid = self._open_rows(1, 2, 4)
        grid[2] = list("KLMNO")
        assert _suggest_via_route(client, ["ABCDE"], grid)[0]["suggestions"][0]["row"] == 4

    def test_a_crossing_entry_is_not_side_by_side(self, client):
        # 7x7: ABDCEFG fits in row 0, clear of everything, or in row 3, the better place, through the C of
        # the down entry PCT, whose P and T are the only letters on the next rows.
        grid = [["."] * 7 if r in (0, 3) else ["#"] * 7 for r in range(7)]
        for r, letter in ((2, "P"), (3, "C"), (4, "T")):
            grid[r][3] = letter
        suggestions = _suggest_via_route(client, ["ABDCEFG"], grid)[0]["suggestions"]
        assert [(s["row"], s["direction"]) for s in suggestions] == [(3, "across"), (0, "across")]

    def test_three_full_width_entries_go_across_and_are_spread_over_the_grid(self, client):
        # The owner's own theme, 2026-12-19: three 15s went into the three middle rows. None leaves a short
        # entry, so only the distance tells the places apart. These three can cross, and did.
        grid = [["."] * 15 for _ in range(15)]
        results = _suggest_via_route(client, ["SCRATCHANDSNIFF", "PEERASSESSMENTS", "DOUBLEEXPOSURES"], grid)
        firsts = [r["suggestions"][0] for r in results]
        assert sorted((s["row"], s["direction"]) for s in firsts) == [(3, "across"), (7, "across"), (11, "across")]

    def test_a_word_that_fits_only_downwards_still_goes_in(self, client):
        # Row 0 and column 2 are open: ABCDE across puts its C where CXYZW starts downwards.
        grid = [["."] * 5] + [["#", "#", ".", "#", "#"] for _ in range(4)]
        results = _suggest_via_route(client, ["ABCDE", "CXYZW"], grid)
        assert {r["word"]: r["suggestions"][0]["direction"] for r in results} == {"ABCDE": "across", "CXYZW": "down"}

    def test_a_place_downwards_is_taken_before_one_against_a_parallel_entry(self, client):
        # ABCDE fits across row 2, against the entry in row 1, or down column 0 through its B.
        grid = self._open_rows(1, 2)
        grid[1] = list("BLMNO")
        for r in (0, 3, 4):
            grid[r][0] = "."
        first = _suggest_via_route(client, ["ABCDE"], grid)[0]["suggestions"][0]
        assert (first["row"], first["col"], first["direction"]) == (0, 0, "down")

    def test_every_suggestion_keeps_off_the_rows_beside_an_entry_on_the_grid(self, client):
        grid = [["."] * 15 for _ in range(15)]
        grid[7] = list("ABSOLUTEMONARCH")
        suggestions = _suggest_via_route(client, ["BEYONDTHEPALEST"], grid)[0]["suggestions"]
        across = [s["row"] for s in suggestions if s["direction"] == "across"]
        assert across and not {6, 8} & set(across)


class TestAWordAlreadyOnTheGrid:
    @pytest.mark.parametrize("row, beside", [(0, None), (4, 5)])
    def test_its_own_place_comes_first_wherever_it_is(self, client, row, beside):
        """Otherwise Apply All would put the word in a second time, at a place that ranks better."""
        grid = [["."] * 15 for _ in range(15)]
        if beside is not None:
            grid[beside][:11] = list("CANDLELIGHT")
        grid[row][:10] = list("MAKEAWISH#")
        for words in (["MAKEAWISH"], ["MAKEAWISH", "PARTYHATS"]):
            by_word = {r["word"]: r["suggestions"][0] for r in _suggest_via_route(client, words, grid)}
            first = by_word["MAKEAWISH"]
            assert (first["row"], first["col"], first["direction"]) == (row, 0, "across")

    def test_it_keeps_its_place_when_longer_words_want_the_squares_around_it(self, client):
        # CCC is typed in the last row without black squares. The longer words are placed around it: the
        # plan once gave them the squares its ends need, and offered CCC a second place.
        grid = [["."] * 11 for _ in range(11)]
        grid[10][6:9] = list("CCC")
        words = ["ACEBDCBC", "EBCEAC", "DBC", "CCEADBDBA", "AAF", "CCC"]
        results = _suggest_via_route(client, words, grid)
        first = next(r["suggestions"][0] for r in results if r["word"] == "CCC")
        assert (first["row"], first["col"], first["direction"]) == (10, 6, "across")
        assert [ok for _, ok in _apply_firsts_in_order(client, grid, results)] == [True] * 6

    def test_it_is_not_given_up_for_another_word_that_needs_its_end_square(self, client):
        # CAT is typed down column 3 and ends at row 3, the only row ABCDEFG fits in: one of the two goes in.
        grid = [["#"] * 7 for _ in range(7)]
        for r, letter in enumerate("CAT"):
            grid[r][3] = letter
        grid[3] = ["."] * 7
        grid[6][:3] = ["."] * 3  # a second place for CAT
        results = _suggest_via_route(client, ["ABCDEFG", "CAT"], grid)
        first = next(r["suggestions"][0] for r in results if r["word"] == "CAT")
        assert (first["row"], first["col"], first["direction"]) == (0, 3, "down")
        assert _apply_firsts_in_order(client, grid, results) == [("CAT", True), ("ABCDEFG", False)]


def test_the_plan_counts_the_short_entries_each_word_leaves_beside_the_ones_before_it(client):
    # Each of these leaves none when placed alone on an empty 13x13; together they left two.
    grid = [["."] * 13 for _ in range(13)]
    for r in _suggest_via_route(client, ["AHCBBE", "EFGHDC", "CGDAAA"], grid):
        grid = _applied(client, grid, r["word"], r["suggestions"][0])
    assert _short_runs(grid) == 0
