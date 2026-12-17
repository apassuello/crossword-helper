"""
The lists a theme search reads, and their names in its answer (theme-assistant spec, the fifth and
ninth bullets of section 3's ``[?]`` block, sections 4.3 and 4.6; Decisions 21, 42 and 43).

``theme_search_lists`` gives ``{path: name}`` in search order and the names it could not resolve;
``name_lists`` puts those names in the command's answer. The route and the chat's tool share both.
Reached through the module, so each test fails on its own while a function does not exist.
"""

from pathlib import Path

import pytest

import backend.core.wordlist_resolver as resolver


@pytest.fixture
def data_dir(tmp_path):
    """A word-list folder with two named lists and the phrase list."""
    root = Path(tmp_path).resolve() / "wordlists"
    for rel in ("comprehensive.txt", "custom/mine.txt", "external/broda.owl"):
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("cat nap,80\n")
    return root


class TestThemeSearchLists:
    def test_named_lists_in_the_order_given_then_broda(self, data_dir):
        lists, missing = resolver.theme_search_lists(["mine", "comprehensive"], data_dir)
        assert list(lists.items()) == [
            (str(data_dir / "custom" / "mine.txt"), "mine"),
            (str(data_dir / "comprehensive.txt"), "comprehensive"),
            (str(data_dir / "external" / "broda.owl"), "broda"),
        ]
        assert missing == []

    def test_without_the_phrase_list_the_named_lists_alone(self, data_dir):
        (data_dir / "external" / "broda.owl").unlink()
        lists, missing = resolver.theme_search_lists(["comprehensive"], data_dir)
        assert list(lists.values()) == ["comprehensive"]
        assert missing == []

    @pytest.mark.parametrize("names", [["mine", "custom/mine.txt"], ["custom/mine.txt", "mine"], ["mine", "mine"]])
    def test_two_names_of_one_file_search_it_once_under_the_first(self, data_dir, names):
        lists, _ = resolver.theme_search_lists(names, data_dir)
        assert list(lists.values()) == [names[0], "broda"]

    def test_a_name_that_leads_to_the_phrase_list_keeps_that_name(self, data_dir):
        (data_dir / "custom" / "phrases.txt").symlink_to(data_dir / "external" / "broda.owl")
        lists, _ = resolver.theme_search_lists(["phrases", "mine"], data_dir)
        assert list(lists.values()) == ["phrases", "mine"]

    def test_unknown_names_are_reported_and_the_others_keep_their_own_path(self, data_dir):
        lists, missing = resolver.theme_search_lists(["nope", "mine", "../comprehensive"], data_dir)
        assert missing == ["nope", "../comprehensive"]
        assert lists[str(data_dir / "custom" / "mine.txt")] == "mine"

    def test_the_default_folder_is_the_projects(self):
        lists, missing = resolver.theme_search_lists(["comprehensive"])
        assert list(lists.values()) == ["comprehensive", "broda"]
        assert [Path(p).is_file() for p in lists] == [True, True]
        assert missing == []


class TestNameLists:
    LISTS = {"/w/one.txt": "one", "/w/external/broda.owl": "broda"}

    def test_every_path_becomes_its_name_and_searched_is_added(self):
        row = {"text": "cat nap", "normalized": "CATNAP", "length": 6, "score": 80, "match": "word"}
        answer = {
            "success": True,
            "word": "cat",
            "normalized": "CAT",
            "at": "any",
            "lengths": [],
            "total": 7,
            "truncated": True,
            "results": [
                {**row, "list": "/w/one.txt", "lists": ["/w/one.txt", "/w/external/broda.owl"]},
                {**row, "list": "/w/external/broda.owl", "lists": ["/w/external/broda.owl"]},
            ],
        }
        assert resolver.name_lists(answer, self.LISTS) == {
            "success": True,
            "word": "cat",
            "normalized": "CAT",
            "at": "any",
            "lengths": [],
            "total": 7,
            "truncated": True,
            "results": [
                {**row, "list": "one", "lists": ["one", "broda"]},
                {**row, "list": "broda", "lists": ["broda"]},
            ],
            "searched": ["one", "broda"],
        }

    def test_searched_names_every_list_also_when_nothing_matched(self):
        answer = {"success": True, "total": 0, "truncated": False, "results": []}
        assert resolver.name_lists(answer, self.LISTS)["searched"] == ["one", "broda"]

    def test_a_refusal_names_the_list_and_not_its_path(self):
        """The CLI's message holds the path twice when the system's own error names the file."""
        answer = {
            "success": False,
            "code": "INVALID_WORDLIST",
            "error": "Cannot read word list /w/one.txt: [Errno 13] Permission denied: '/w/one.txt'",
        }
        assert resolver.name_lists(answer, self.LISTS) == {
            "success": False,
            "code": "INVALID_WORDLIST",
            "error": "Cannot read word list one: [Errno 13] Permission denied: 'one'",
        }
