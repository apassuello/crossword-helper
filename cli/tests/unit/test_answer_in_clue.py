"""``answer_in_clue(answer, text)`` (plan 2026-12-22-clue-checks, "When a clue contains its answer").

Every expected list is written by hand: from the plan's own examples, then from the rule's wording.
"""

import pytest


def answer_in_clue(answer, text):
    from src.core.clues import answer_in_clue

    return answer_in_clue(answer, text)


def row(answer, text, named, why):
    return pytest.param(answer, text, named, id=f"{why}-{answer}")


# The plan's table, left column then right column.
PLAN_TABLE = [
    row("ROSE", "A rose by any other name", ["rose"], "table"),
    row("ONE", "One of two", ["One"], "table"),
    row("CAFE", "Café stop", ["Café"], "table"),
    row("AND", "Salt and pepper link", ["and"], "table"),
    row("ICECREAM", "Ice-cream cone filler", ["Ice-cream"], "table"),
    row("DRIVERSLICENSE", "Driver's license, e.g.", ["Driver's license"], "table"),
    row("CAT", "Cats, singly", ["Cats"], "table"),
    row("RUNS", "Running total", ["Running"], "table"),
    row("CITY", "Paris or Rome, among cities", ["cities"], "table"),
    row("REDROSE", "Rose for a valentine", ["Rose"], "table"),
    row("REDROSES", "Rose bouquet", ["Rose"], "table"),
    row("EVERYONE", "Every person", ["Every"], "table"),
    row("ROSE", "Primrose, for one", ["Primrose"], "table"),
    row("BAKERY", "Baker's shop", ["Baker's"], "table"),
    row("BAKED", "Like bread, after baking", ["baking"], "table"),
    row("THERE", "Not here", ["here"], "table"),
    row("ROSE", "Prose writer's bloom", ["Prose"], "table"),
    row("SEED", "See 17-Across", ["See"], "table"),
]

PLAN_NOTHING = [
    row("INA", "Chef in a hat", [], "nothing"),
    row("STREET", "Tree-lined way", [], "nothing"),
    row("OFFERS", "Takes off", [], "nothing"),
    row("ICEAGE", "Age of mammoths", [], "nothing"),
    row("PAINTTHETOWNRED", "Go to town", [], "nothing"),
    row("GEESE", "More than one goose", [], "nothing"),
    row("RAN", "Did run", [], "nothing"),
]

WORDS = [
    row("NEIL", "O'Neil", ["O'Neil"], "straight-apostrophe-stays-inside-the-word"),
    row("NEIL", "O’Neil", ["O’Neil"], "curly-apostrophe-stays-inside-the-word"),
    row("ONEIL", "O'Neil", ["O'Neil"], "read-without-its-straight-apostrophe"),
    row("ONEIL", "O’Neil", ["O’Neil"], "read-without-its-curly-apostrophe"),
    row("ROSE", "'Rose'", ["Rose"], "quotes-around-a-word-are-not-part-of-it"),
    row("DOG", "Dogs' bark", ["Dogs"], "trailing-straight-apostrophe-is-not-part"),
    row("DOG", "Dogs’ bark", ["Dogs"], "trailing-curly-apostrophe-is-not-part"),
    row("TEA", "tea-pot", ["tea"], "a-hyphen-separates"),
    row("DOG", "Cat5dog", ["dog"], "a-digit-between-letters-separates"),
    row("ROSE", "4rose", ["rose"], "a-leading-digit-separates"),
    row("TEA", "tea_pot", ["tea"], "an-underscore-separates"),
    row("IT", "It's late", ["It's"], "second-reading-without-s"),
    row("ITS", "It's late", ["It's"], "first-reading-with-s"),
    row("IT", "its", [], "no-second-reading-without-an-apostrophe"),
    row("IT", "IT’S LATE", ["IT’S"], "second-reading-curly-and-capital"),
    row("GROSS", "groß", ["groß"], "sharp-s-reads-ss"),
    row("NAIVE", "Nai\u0308ve", ["Nai\u0308ve"], "a-combining-accent-belongs-to-its-letter"),
    row("NAIVE", "Naïve", ["Naïve"], "folded-to-a-to-z"),
    row("CAT", "Ｃａｔ", ["Ｃａｔ"], "fullwidth-letters-fold-and-are-named-as-typed"),
    row("ROSE", "Roseø", [], "a-letter-outside-a-to-z-is-not-dropped"),
    row("RSTED", "Ørsted", [], "a-letter-outside-a-to-z-does-not-separate"),
    row("ROSE", "Roseø rose", ["rose"], "the-other-words-still-count"),
]

LIMITS = [
    row("BUS", "Bud", [], "a-rest-of-two-letters-is-no-form"),
    row("BUS", "Buses", ["Buses"], "a-rest-of-three-letters-is-a-form"),
    row("ICE", "Icing", [], "a-rest-of-two-letters-takes-no-e"),
    row("CATS", "Cat", ["Cat"], "another-form-with-a-three-letter-reading"),
    row("GO", "goes", [], "two-letter-answer-has-no-other-form"),
    row("OX", "An ox", ["ox"], "two-letter-answer-same-word"),
    row("OX", "Oxen", [], "two-letter-answer-shares-no-part"),
    row("OX", "box", [], "two-letter-answer-at-an-end-of-a-word"),
    row("STAR", "Starfish", ["Starfish"], "four-shared-at-the-start-of-the-reading"),
    row("STARFISH", "Star", ["Star"], "four-shared-at-the-start-of-the-answer"),
    row("SUN", "Sunflower", [], "three-shared-is-too-few-answer-shorter"),
    row("SUNFLOWER", "Sun", [], "three-shared-is-too-few-reading-shorter"),
    row("SUNFLOWER", "Flower", ["Flower"], "shared-end-of-the-answer"),
    row("RAIN", "Trainer", [], "answer-in-the-middle-of-the-reading"),
    row("TRAINER", "rain", [], "reading-in-the-middle-of-the-answer"),
]

FORMS = [
    row("BOX", "Boxes", ["Boxes"], "es"),
    row("TIE", "Tied", ["Tied"], "d"),
    row("ADD", "Added", ["Added"], "ed"),
    row("ADD", "Adding", ["Adding"], "ing"),
    row("DIVE", "Diving", ["Diving"], "ing-with-an-e-added"),
    row("RUN", "Running", ["Running"], "ing-doubled-letter"),
    row("HOP", "Hopped", ["Hopped"], "ed-doubled-letter"),
    row("PUT", "Putts", [], "no-doubled-letter-rule-after-s"),
    row("CUBE", "Cubs", [], "no-added-e-after-s"),
    row("TRY", "Tries", ["Tries"], "es-i-to-y"),
    row("CRY", "Cried", ["Cried"], "ed-i-to-y"),
    row("SKY", "Skiing", [], "no-i-to-y-after-ing"),
    row("SKY", "Skid", [], "no-i-to-y-after-d"),
    row("CRIES", "Cry", ["Cry"], "forms-of-the-answer"),
    row("ADD", "Addings", [], "no-form-of-a-form"),
    row("ROSES", "Primrose", ["Primrose"], "shared-part-of-a-form-of-the-answer"),
    row("HOMEBAKE", "Baked", ["Baked"], "shared-part-of-a-form-of-the-reading"),
]

RUN_TOGETHER = [
    row("INTO", "in to", ["in to"], "four-letter-answer"),
    row("PAINTTHETOWN", "Paint the town red", ["Paint the town"], "three-words"),
    row("ICECREAM", "Try ice, cream", ["ice, cream"], "named-as-it-stands-comma"),
    row("TEAPOT", "tea 2 pot", ["tea 2 pot"], "named-as-it-stands-digit"),
    row("TEAPOT", "tea_pot", ["tea_pot"], "named-as-it-stands-underscore"),
    row("DRIVERSLICENSE", "Driver’s license", ["Driver’s license"], "named-as-it-stands-curly"),
    row("CAFEBAR", "café bar", ["café bar"], "folded-words"),
    row("ICECREAM", "Cream or ice cream", ["ice cream"], "comes-before-a-shared-part"),
    row("REDROSE", "Red rose, not a rose", ["Red rose"], "nothing-else-is-named"),
    row("ICECREAM", "Icecream, ice cream", ["ice cream"], "comes-before-the-same-word"),
    row("ICECREAM", "ice cream or Ice-cream", ["ice cream"], "first-stretch-only"),
    row("TATA", "ta ta ta", ["ta ta"], "first-of-two-overlapping-stretches"),
    row("DRIVERLICENSE", "Driver's license", ["Driver's", "license"], "joins-first-readings-only"),
    row("ICECREAM", "ice and cream", ["cream"], "words-not-in-a-row"),
]

NAMES = [
    row("ROSE", "rose, rose, Rose", ["rose", "Rose"], "once-per-spelling"),
    row("ROSE", "Rose, rose, Rose", ["Rose", "rose"], "once-per-spelling-capital-first"),
    row("NEIL", "O'Neil, O’Neil", ["O'Neil", "O’Neil"], "two-apostrophes-are-two-names"),
    row("ROSE", "Primrose or rose", ["Primrose", "rose"], "clue-order-shared-part-first"),
    row("ROSE", "rose or Primrose", ["rose", "Primrose"], "clue-order-same-word-first"),
    row("STARFISH", "star, not fish", ["star", "fish"], "clue-order-not-sorted"),
]


@pytest.mark.parametrize("answer, text, named", PLAN_TABLE + PLAN_NOTHING + WORDS + LIMITS + FORMS + RUN_TOGETHER + NAMES)
def test_answer_in_clue(answer, text, named):
    assert answer_in_clue(answer, text) == named
