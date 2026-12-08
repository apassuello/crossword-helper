"""cli/src/core/stranding.py: the shared stranded-run rule (#109, #110)."""

from cli.src.core.stranding import stranded_runs


def _fns(rows):
    return (
        lambda r, c: rows[r][c] == "#",
        lambda r, c: rows[r][c] not in ".#",
    )


def test_letter_in_two_cell_stub_is_stranded():
    rows = ["A....", ".....", ".....", ".....", "....."]
    is_black, has_letter = _fns(rows)
    assert stranded_runs(5, {(0, 2)}, is_black, has_letter) == [((0, 2), [(0, 1), (0, 0)])]


def test_empty_stub_is_allowed():
    rows = ["." * 5] * 5
    is_black, has_letter = _fns(rows)
    assert stranded_runs(5, {(0, 2)}, is_black, has_letter) == []


def test_three_cell_piece_is_fine():
    rows = ["AAA..", ".....", ".....", ".....", "....."]
    is_black, has_letter = _fns(rows)
    # black at (0,3): left piece is 3 cells, right piece (0,4) is an empty 1-cell stub
    assert stranded_runs(5, {(0, 3)}, is_black, has_letter) == []


def test_other_new_blacks_end_the_run():
    rows = [".A...", ".....", ".....", ".....", "....."]
    is_black, has_letter = _fns(rows)
    # (0,0) and (0,2) together leave (0,1) as a 1-cell run holding A
    found = stranded_runs(5, {(0, 0), (0, 2)}, is_black, has_letter)
    assert ((0, 0), [(0, 1)]) in found and ((0, 2), [(0, 1)]) in found


def test_existing_black_ends_the_run_and_crossing_direction_counts():
    rows = ["..#..", "..A..", ".....", ".....", "....."]
    is_black, has_letter = _fns(rows)
    # black at (2,2): the run up is (1,2) only (stopped by (0,2)), and it holds A
    assert stranded_runs(5, {(2, 2)}, is_black, has_letter) == [((2, 2), [(1, 2)])]


def test_empty_short_entries_dedupes_and_skips_lettered():
    from cli.src.core.stranding import empty_short_entries

    rows = [".....", ".....", ".....", ".....", "B...."]
    is_black, has_letter = _fns(rows)
    # (0,1) and (0,3) leave (0,2) between them (reported from both sides, listed once),
    # (0,0) and (0,4) as 1-cell runs; (3,0)'s down run (4,0) holds B, so it is not listed
    out = empty_short_entries(5, {(0, 1), (0, 3), (3, 0)}, is_black, has_letter)
    assert out == [[(0, 0)], [(0, 2)], [(0, 4)]]
