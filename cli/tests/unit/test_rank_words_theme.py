"""
Tests for the theme set's words in ``rank-words`` (plan page of 2026-12-20, Build 3: "the set's words first").

The grid is ``test_placement.py``'s open 3x3. With ``ABC`` and ``DEF`` in rows 0 and 1, row 2 takes ``GHI`` from
the lists and ``XYZ`` from the set: ``XYZ`` ends ``ADX``, ``BEY`` and ``CFZ``. In no list, ``XYZ`` has room 0 on
the grid as it stands (the fixed point has dropped ``ADX`` and ``BEY``) and 1 with the word written in, which is
the figure a set word gets. In row 0 of the empty grid ``XYZ`` is a dead end, and is not put first.

Each row runs with ``XYZ`` in no list and in the list at a score below ``GHI``'s, so that first place comes from
the set and not from the score.
"""

import itertools
import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.fill_check import grid_of
from cli.src.core.rank_words import ranked
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

LISTED = [(word, 50) for word in "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()]
TOP = ["ABC", "DEF", "..."]
EMPTY = ["...", "...", "..."]


def grid(rows):
    return grid_of({"size": 3, "grid": [list(row) for row in rows]})


@pytest.fixture(scope="module", params=["in no list", "in the list"])
def index(request):
    words = LISTED + ([("XYZ", 10)] if request.param == "in the list" else [])
    return LetterBitsetIndex.from_word_list(WordList(words))


def row_2(index, **options):
    return ranked(grid(TOP), index, 2, 0, "across", **options)


class TestTheSetFirst:
    def test_a_set_word_that_holds_comes_first_marked_as_theme(self, index):
        words = row_2(index, theme_words=["XYZ"])["words"]
        assert [word["word"] for word in words] == ["XYZ", "GHI"]
        assert words[0]["theme"] is True
        assert "theme" not in words[1]

    def test_its_room_is_the_proof_s_with_the_word_written_in(self, index):
        assert row_2(index, theme_words=["XYZ"])["words"][0]["room"] == 1

    def test_its_score_is_the_list_s_or_none(self, index):
        listed = any(text == "XYZ" for text, _ in index.words(3, index.mask("???", 0)))
        assert row_2(index, theme_words=["XYZ"])["words"][0]["score"] == (10 if listed else None)

    def test_the_total_counts_it_once(self, index):
        assert row_2(index, theme_words=["XYZ"])["total"] == 2

    def test_a_dead_end_is_not_put_first(self, index):
        plain = ranked(grid(EMPTY), index, 0, 0, "across")
        with_set = ranked(grid(EMPTY), index, 0, 0, "across", theme_words=["XYZ"])
        assert with_set == plain

    def test_a_word_of_another_length_or_already_on_the_grid_is_not_offered(self, index):
        assert row_2(index, theme_words=["XY", "ABC"]) == row_2(index)

    def test_a_word_a_whole_entry_already_reads_is_not_offered_again(self):
        # The proof does not refuse a repeat: ABC in row 2 under ABC holds, each column keeping one word.
        # DEF gives row 2 a word of its own, so that the grid as it stands is no dead end.
        listed = "ABC DEF XXX AXA BXB CXC AXD BXE CXF".split()
        index = LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in listed]))
        held = ["ABC", "...", "..."]
        assert ranked(grid(held), index, 2, 0, "across", theme_words=["ABC"]) == ranked(grid(held), index, 2, 0, "across")

    def test_a_word_whose_letters_disagree_is_not_offered(self, index):
        held = ["ABC", "DEF", "G.."]
        assert ranked(grid(held), index, 2, 0, "across", theme_words=["XYZ"]) == ranked(grid(held), index, 2, 0, "across")

    def test_a_word_that_finishes_a_crossing_entry_as_no_word_is_not_put_first(self, index):
        # QQQ ends ADQ, BEQ and CFQ: the proof does not judge a finished entry, its count of 0 says it.
        assert row_2(index, theme_words=["QQQ"]) == row_2(index)

    def test_no_set_gives_the_list_as_before(self, index):
        assert row_2(index, theme_words=[]) == row_2(index)
        assert [word["word"] for word in row_2(index)["words"]] == ["GHI"] + (["XYZ"] if row_2(index)["total"] == 2 else [])


class TestPages:
    def test_the_page_after_the_set_word_starts_with_the_lists(self, index):
        page = row_2(index, theme_words=["XYZ"], limit=1, offset=1)
        assert [word["word"] for word in page["words"]] == ["GHI"]
        assert page["next"] is None

    def test_the_trials_keep_the_set_word(self, index):
        page = row_2(index, theme_words=["XYZ"], limit=1, drop_blocking=True)
        assert [(word["word"], word.get("theme")) for word in page["words"]] == [("XYZ", True)]
        assert (page["left_out"], page["timed_out"], page["next"]) == (0, False, 1)

    def test_the_trials_go_on_past_the_set_word(self, index):
        page = row_2(index, theme_words=["XYZ"], drop_blocking=True)
        assert [word["word"] for word in page["words"]] == ["XYZ", "GHI"]
        assert page["next"] is None


class TestTheBudget:
    """The set's trials stop when their time is spent, as ``theme fit``'s do; the clock is read once at the start
    and once before each trial."""

    def test_within_the_budget_every_set_word_is_tried(self, index):
        # GHI and XYZ each hold with room 1, so the alphabet orders them.
        answer = row_2(index, theme_words=["XYZ", "GHI"])
        assert [(word["word"], word.get("theme")) for word in answer["words"]] == [("GHI", True), ("XYZ", True)]
        assert "theme_timed_out" not in answer

    def test_a_set_word_not_tried_in_time_stays_where_the_lists_put_it(self, index):
        late = itertools.chain([0.0, 0.0], itertools.repeat(100.0)).__next__
        answer = row_2(index, theme_words=["XYZ", "GHI"], clock=late)
        assert [(word["word"], word.get("theme")) for word in answer["words"]] == [("XYZ", True), ("GHI", None)]
        assert answer["theme_timed_out"] is True


class TestTheCommand:
    def run(self, tmp_path, document):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps(document))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word};{score}\n" for word, score in LISTED))
        command = ["rank-words", str(path), "-w", str(listed), "--row", "2", "--col", "0", "--direction", "across"]
        return CliRunner().invoke(cli, command)

    def test_reads_the_set_from_the_document(self, tmp_path):
        theme = {"entries": [{"text": "Xyz"}, {"text": "Ghi", "aside": True}]}
        result = self.run(tmp_path, {"size": 3, "grid": [list(row) for row in TOP], "theme": theme})
        assert result.exit_code == 0, result.output
        words = json.loads(result.stdout)["words"]
        assert [(word["word"], word.get("theme")) for word in words] == [("XYZ", True), ("GHI", None)]

    def test_a_document_without_a_set_is_ranked_as_before(self, tmp_path):
        result = self.run(tmp_path, {"size": 3, "grid": [list(row) for row in TOP]})
        assert result.exit_code == 0, result.output
        assert json.loads(result.stdout)["words"] == [{"word": "GHI", "score": 50, "room": 1}]

    def test_a_set_theme_report_refuses_is_left_out_and_the_answer_says_why(self, tmp_path):
        theme = {"entries": [{"text": "Xyz", "centre": True}, {"text": "Ghi", "centre": True}]}
        result = self.run(tmp_path, {"size": 3, "grid": [list(row) for row in TOP], "theme": theme})
        assert result.exit_code == 0, result.output
        answer = json.loads(result.stdout)
        assert answer["words"] == [{"word": "GHI", "score": 50, "room": 1}]
        assert answer["theme_refused"] == 'Invalid theme: more than one entry is marked "centre"'

    def test_a_theme_that_is_no_object_is_left_out_too(self, tmp_path):
        result = self.run(tmp_path, {"size": 3, "grid": [list(row) for row in TOP], "theme": None})
        assert result.exit_code == 0, result.output
        assert json.loads(result.stdout)["theme_refused"] == 'Invalid grid data: "theme" must be an object'

    def test_a_set_that_is_read_adds_no_refusal(self, tmp_path):
        result = self.run(tmp_path, {"size": 3, "grid": [list(row) for row in TOP], "theme": {"entries": [{"text": "Xyz"}]}})
        assert "theme_refused" not in json.loads(result.stdout)

    def test_a_file_without_size_keeps_the_set(self, tmp_path):
        # The grid reader takes the side from the rows, so the set is read against it too.
        result = self.run(tmp_path, {"grid": [list(row) for row in TOP], "theme": {"entries": [{"text": "Xyz"}]}})
        assert result.exit_code == 0, result.output
        answer = json.loads(result.stdout)
        assert "theme_refused" not in answer
        assert [(word["word"], word.get("theme")) for word in answer["words"]] == [("XYZ", True), ("GHI", None)]

    def test_a_refused_grid_is_still_refused(self, tmp_path):
        theme = {"entries": [{"text": "Xyz", "centre": True}, {"text": "Ghi", "centre": True}]}
        result = self.run(tmp_path, {"size": 3, "grid": [["A", "B"], ["C"], []], "theme": theme})
        assert result.exit_code == 1
        assert json.loads(result.stdout)["code"] == "INVALID_GRID"
