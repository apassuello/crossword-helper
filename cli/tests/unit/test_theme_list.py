"""
The theme list file's two functions: the words of a theme set, and the text of the file.

The requirement page is docs/superpowers/plans/2026-12-26-theme-list-file.md; the rulings it cites are
Decisions 1 to 9 of docs/superpowers/specs/2026-12-26-theme-list-file-design.md.
"""

import copy

import pytest

MARK = "Written by the app from the theme set"
TAIL = f" {MARK}: change it in the Theme tool, a change made here is lost."
UNTITLED = "# Theme list." + TAIL


def titled(title):
    return f'# Theme list of "{title}".' + TAIL


def words_of(entries, size=15):
    from cli.src.core.theme_list import theme_list_words

    listed = [e if isinstance(e, dict) else {"text": e} for e in entries]
    return theme_list_words({"size": size, "theme": {"entries": listed}}, size)


def text_of(title, words):
    from cli.src.core.theme_list import theme_list_text

    return theme_list_text(title, words)


def test_the_plans_example_gives_its_two_words():
    entries = [
        "Tina Fey",
        {"text": "Kenneth", "centre": True},
        {"text": "Amy Poehler", "aside": True},
        "TV",
        "kenneth",
    ]
    assert words_of(entries) == ["TINAFEY", "KENNETH"]


def test_the_words_are_in_the_order_of_the_set():
    assert words_of(["ZAF", "BLORPFEN", "MIRK"]) == ["ZAF", "BLORPFEN", "MIRK"]


@pytest.mark.parametrize(
    "text, word",
    [
        ("Tina Fey", "TINAFEY"),
        ("AMY-POEHLER", "AMYPOEHLER"),
        ("Pl'im Dronk", "PLIMDRONK"),
        ("30 Rock", "ROCK"),
        ("Café Olé", "CAFEOLE"),
        ("Straße", "STRASSE"),
    ],
    ids=["blank", "hyphen", "apostrophe", "digits", "accents", "sharp s"],
)
def test_an_entry_is_written_in_its_grid_form(text, word):
    assert words_of([text]) == [word]


@pytest.mark.parametrize("mark", ["centre", "revealer"])
def test_a_marked_entry_is_a_word_like_any_other(mark):
    assert words_of([{"text": "BLORP", mark: True}]) == ["BLORP"]


# ZAF stands beside each entry that is left out, so an answer that is always empty fails.
@pytest.mark.parametrize("text", ["TV", "30", "!!"], ids=["two letters", "digits only", "no letter"])
def test_an_entry_under_three_letters_is_not_a_word_of_the_file(text):
    assert words_of([text, "ZAF"]) == ["ZAF"]


def test_an_entry_longer_than_the_grid_is_not_a_word_of_the_file():
    assert words_of(["BLORPFEN", "BLORPFE"], size=7) == ["BLORPFE"]


def test_an_entry_set_aside_is_not_a_word_of_the_file():
    assert words_of([{"text": "BLORP", "aside": True}, "ZAF"]) == ["ZAF"]


def test_two_entries_with_the_same_grid_form_give_one_word_where_the_first_stands():
    assert words_of(["Blorp Fen", "ZAF", "blorp-fen"]) == ["BLORPFEN", "ZAF"]


def test_an_entry_set_aside_does_not_keep_a_later_one_out():
    assert words_of([{"text": "Blorp", "aside": True}, "BLORP"]) == ["BLORP"]


# Letters with no decomposition into A to Z, which the list reader refuses.
@pytest.mark.parametrize("text", ["Smørrebrød", "Æsop", "Ωmega"])
def test_an_entry_with_a_letter_outside_a_to_z_is_not_a_word_of_the_file(text):
    assert words_of([text, "ZAF"]) == ["ZAF"]


def test_an_entry_over_21_letters_is_not_a_word_of_the_file_on_a_wider_grid():
    longest, over = "ABCDEFGHIJKLMNOPQRSTU", "ABCDEFGHIJKLMNOPQRSTUV"
    assert (len(longest), len(over)) == (21, 22)
    assert words_of([over, longest], size=23) == [longest]


@pytest.mark.parametrize(
    "document",
    [{"size": 15}, {"size": 15, "theme": {}}, {"size": 15, "theme": {"entries": []}}],
    ids=["no theme", "no entries key", "no entries"],
)
def test_without_a_theme_or_an_entry_there_is_no_word(document):
    from cli.src.core.theme_list import theme_list_words

    assert theme_list_words(document, 15) == []


def test_the_size_is_the_one_passed_in():
    from cli.src.core.theme_list import theme_list_words

    assert theme_list_words({"theme": {"entries": [{"text": "BLORP"}]}}, 7) == ["BLORP"]


def test_the_document_is_not_changed():
    from cli.src.core.theme_list import theme_list_words

    document = {
        "size": 7,
        "theme": {"title": " Thirty  Rock ", "entries": [{"text": "Tina Fey"}, {"text": "TV", "aside": True}]},
    }
    before = copy.deepcopy(document)
    theme_list_words(document, 7)
    assert document == before


def test_the_text_with_a_title_is_the_first_line_and_a_line_per_word():
    assert text_of("Thirty Rock", ["TINAFEY", "KENNETH"]) == titled("Thirty Rock") + "\nTINAFEY;100\nKENNETH;100\n"


def test_the_words_of_the_text_keep_the_order_they_are_given_in():
    assert text_of(None, ["ZAF", "BLORP", "MIRK"]) == UNTITLED + "\nZAF;100\nBLORP;100\nMIRK;100\n"


@pytest.mark.parametrize(
    "title",
    ["  Thirty   Rock  ", "Thirty\tRock", "Thirty\nRock", "Thirty \r\n\t Rock\n"],
    ids=["spaces", "tab", "newline", "mixed"],
)
def test_each_run_of_blanks_in_the_title_is_one_space_and_the_ends_are_trimmed(title):
    assert text_of(title, ["ZAF"]) == titled("Thirty Rock") + "\nZAF;100\n"


@pytest.mark.parametrize("title", [None, "", "   ", " \t\n "], ids=["none", "empty", "spaces", "mixed blanks"])
def test_without_a_title_the_first_line_names_none(title):
    assert text_of(title, ["ZAF"]) == UNTITLED + "\nZAF;100\n"


@pytest.mark.parametrize(
    "title, first",
    [("Thirty Rock", titled("Thirty Rock")), (None, UNTITLED)],
    ids=["titled", "untitled"],
)
def test_with_no_word_the_text_is_the_first_line_alone(title, first):
    assert text_of(title, []) == first + "\n"


def test_a_title_with_non_ascii_letters_is_kept_as_typed():
    assert text_of("Crème brûlée Ω", []) == titled("Crème brûlée Ω") + "\n"
