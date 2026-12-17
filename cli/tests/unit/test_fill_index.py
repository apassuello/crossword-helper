"""
Tests for ``cli.src.core.fill_index``: the saved index of ``check-fill`` (milestone 2 core plan,
``docs/superpowers/plans/2026-12-17-milestone-2-core.md``, "Big lists").

``saved_index`` is driven directly with a ``build`` that counts its calls, on list files and an index
folder in ``tmp_path``. What a build returns is a real ``LetterBitsetIndex``, and a loaded one is
compared through ``find``, the way a caller reads it.
"""

import os
import threading
import time

import numpy as np
import pytest

from cli.src.core import fill_index
from cli.src.core.fill_index import default_index_dir, saved_index
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList


class Builder:
    """A ``build`` for ``saved_index``: indexes ``words`` and counts how often it was asked."""

    def __init__(self, words=(("CAT", 50), ("DOG", 40), ("EAR", 30)), delay=0.0):
        self.words = list(words)
        self.calls = 0
        self.delay = delay

    def __call__(self):
        self.calls += 1
        time.sleep(self.delay)
        return LetterBitsetIndex.from_word_list(WordList(self.words))


def write_list(tmp_path, name="words.txt", text="CAT;50\nDOG;40\nEAR;30\n"):
    path = tmp_path / name
    path.write_text(text)
    return str(path)


def saved_files(folder):
    return sorted(p.name for p in folder.iterdir()) if folder.exists() else []


@pytest.fixture
def folder(tmp_path):
    return tmp_path / "index"


def test_the_first_use_builds_and_saves_and_the_second_reads_the_saved_index(tmp_path, folder):
    words = write_list(tmp_path)
    build = Builder()
    first = saved_index([words], build, folder)
    second = saved_index([words], build, folder)
    assert build.calls == 1
    assert len(saved_files(folder)) == 1 and saved_files(folder)[0].endswith(".npz")
    assert second.find("?A?", 0) == first.find("?A?", 0) == [("CAT", 50), ("EAR", 30)]


def test_a_list_whose_size_changed_is_built_again_and_its_old_index_is_removed(tmp_path, folder):
    words = write_list(tmp_path)
    saved_index([words], Builder(), folder)
    old = saved_files(folder)
    write_list(tmp_path, text="CAT;50\nDOG;40\nEAR;30\nPEA;20\n")
    build = Builder(words=[("CAT", 50), ("DOG", 40), ("EAR", 30), ("PEA", 20)])
    index = saved_index([words], build, folder)
    assert build.calls == 1
    assert index.find("PEA", 0) == [("PEA", 20)]
    assert len(saved_files(folder)) == 1 and saved_files(folder) != old


def test_a_list_whose_date_alone_changed_is_built_again(tmp_path, folder):
    words = write_list(tmp_path)
    saved_index([words], Builder(), folder)
    stat = os.stat(words)
    os.utime(words, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000_000))
    build = Builder()
    saved_index([words], build, folder)
    assert build.calls == 1
    assert len(saved_files(folder)) == 1


def test_the_same_lists_in_another_order_are_another_index(tmp_path, folder):
    # The first list's score wins for a word in both, so the order changes the index.
    one, two = write_list(tmp_path, "one.txt"), write_list(tmp_path, "two.txt")
    build = Builder()
    saved_index([one, two], build, folder)
    saved_index([two, one], build, folder)
    saved_index([one, two], build, folder)
    assert build.calls == 2
    assert len(saved_files(folder)) == 2


def test_a_list_reached_by_another_spelling_of_its_path_is_the_same_index(tmp_path, folder):
    words = write_list(tmp_path)
    (tmp_path / "sub").mkdir()
    build = Builder()
    saved_index([words], build, folder)
    saved_index([str(tmp_path / "sub" / ".." / "words.txt")], build, folder)
    assert build.calls == 1


def test_a_change_of_the_format_version_builds_again(tmp_path, folder, monkeypatch):
    words = write_list(tmp_path)
    saved_index([words], Builder(), folder)
    monkeypatch.setattr(fill_index, "INDEX_VERSION", fill_index.INDEX_VERSION + 1)
    build = Builder()
    saved_index([words], build, folder)
    assert build.calls == 1
    assert len(saved_files(folder)) == 1


@pytest.mark.parametrize("damage", [b"", b"not an archive", None], ids=["empty", "garbage", "cut-short"])
def test_a_saved_index_that_cannot_be_read_is_built_again_and_replaced(tmp_path, folder, damage):
    words = write_list(tmp_path)
    saved_index([words], Builder(), folder)
    path = folder / saved_files(folder)[0]
    path.write_bytes(path.read_bytes()[:200] if damage is None else damage)
    build = Builder()
    index = saved_index([words], build, folder)
    assert build.calls == 1
    assert index.find("CAT", 0) == [("CAT", 50)]
    assert LetterBitsetIndex.load(path).find("CAT", 0) == [("CAT", 50)]


def test_a_saved_archive_that_holds_no_word_is_built_again_and_replaced(tmp_path, folder):
    # An archive with the alphabet alone loads without an error, as an index of no words. Read as
    # the saved index it would leave every entry of every grid without a word.
    words = write_list(tmp_path)
    saved_index([words], Builder(), folder)
    path = folder / saved_files(folder)[0]
    with open(path, "wb") as f:
        np.savez(f, alphabet=np.array(list("ACT")))
    build = Builder()
    index = saved_index([words], build, folder)
    assert build.calls == 1
    assert index.find("CAT", 0) == [("CAT", 50)]
    assert LetterBitsetIndex.load(path).find("CAT", 0) == [("CAT", 50)]


def test_a_save_that_fails_midway_leaves_no_index_and_no_temp_file_and_the_check_still_answers(tmp_path, folder, monkeypatch):
    words = write_list(tmp_path)

    def cut_short(self, path):
        with open(path, "wb") as handle:
            handle.write(b"half")
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(LetterBitsetIndex, "save", cut_short)
    index = saved_index([words], Builder(), folder)
    assert index.find("CAT", 0) == [("CAT", 50)]
    assert saved_files(folder) == []


def test_an_index_folder_that_cannot_be_made_does_not_stop_the_check(tmp_path):
    words = write_list(tmp_path)
    in_the_way = tmp_path / "a-file"
    in_the_way.write_text("x")
    build = Builder()
    index = saved_index([words], build, in_the_way / "index")
    assert index.find("CAT", 0) == [("CAT", 50)]
    assert build.calls == 1


def test_a_list_that_is_absent_is_left_to_the_build_to_refuse(tmp_path, folder):
    class Refused(Exception):
        pass

    def build():
        raise Refused()

    with pytest.raises(Refused):
        saved_index([str(tmp_path / "absent.txt")], build, folder)
    assert saved_files(folder) == []


def test_the_folder_holds_at_most_the_newest_indexes(tmp_path, folder, monkeypatch):
    monkeypatch.setattr(fill_index, "MAX_SAVED_INDEXES", 2)
    lists = [write_list(tmp_path, f"list{i}.txt") for i in range(3)]
    for i, path in enumerate(lists):
        saved_index([path], Builder(), folder)
        for name in saved_files(folder):  # distinct dates, whatever the clock's grain
            if (folder / name).stat().st_mtime > 10_000:
                os.utime(folder / name, (1000 + i, 1000 + i))
    assert len(saved_files(folder)) == 2
    first_again = Builder()
    saved_index([lists[0]], first_again, folder)  # the oldest went
    last_again = Builder()
    saved_index([lists[2]], last_again, folder)
    assert (first_again.calls, last_again.calls) == (1, 0)


def test_reading_an_index_counts_as_using_it_for_the_cap(tmp_path, folder, monkeypatch):
    monkeypatch.setattr(fill_index, "MAX_SAVED_INDEXES", 2)
    one, two, three = (write_list(tmp_path, f"list{i}.txt") for i in range(3))
    saved_index([one], Builder(), folder)
    saved_index([two], Builder(), folder)
    for i, name in enumerate(saved_files(folder)):
        os.utime(folder / name, (1000 + i, 1000 + i))
    saved_index([one], Builder(), folder)  # read: now the most recently used
    saved_index([three], Builder(), folder)
    again = Builder()
    saved_index([one], again, folder)
    assert again.calls == 0


def test_a_temp_file_left_by_a_killed_run_is_cleared_once_it_is_old(tmp_path, folder):
    words = write_list(tmp_path)
    folder.mkdir()
    stale, fresh = folder / "fill-index-dead.tmp", folder / "fill-index-live.tmp"
    stale.write_bytes(b"x")
    fresh.write_bytes(b"x")
    os.utime(stale, (1000, 1000))
    saved_index([words], Builder(), folder)
    assert not stale.exists()
    assert fresh.exists()  # another run may be writing it now


def test_files_this_module_did_not_name_are_never_removed(tmp_path, folder, monkeypatch):
    monkeypatch.setattr(fill_index, "MAX_SAVED_INDEXES", 1)
    folder.mkdir()
    theirs = [folder / "mine.npz", folder / "notes.tmp", folder / "0123456789abcdef.npz"]
    for path in theirs:
        path.write_bytes(b"x")
        os.utime(path, (1000, 1000))
    saved_index([write_list(tmp_path, "one.txt")], Builder(), folder)
    saved_index([write_list(tmp_path, "two.txt")], Builder(), folder)
    assert all(path.exists() for path in theirs)
    assert len(saved_files(folder)) == len(theirs) + 1


def test_two_first_uses_at_once_both_answer_and_leave_one_whole_index(tmp_path, folder):
    words = write_list(tmp_path)
    results = []

    def run():
        results.append(saved_index([words], Builder(delay=0.2), folder).find("?A?", 0))

    threads = [threading.Thread(target=run) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert results == [[("CAT", 50), ("EAR", 30)]] * 2
    assert len(saved_files(folder)) == 1
    assert LetterBitsetIndex.load(folder / saved_files(folder)[0]).find("CAT", 0) == [("CAT", 50)]


def test_the_default_folder_is_the_environment_variables_or_the_fallback(monkeypatch):
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", "/somewhere/else")
    assert str(default_index_dir()) == "/somewhere/else"
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", "")
    assert default_index_dir() == fill_index.DEFAULT_INDEX_DIR
    monkeypatch.delenv("CROSSWORD_INDEX_DIR")
    assert default_index_dir() == fill_index.DEFAULT_INDEX_DIR
