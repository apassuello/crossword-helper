"""
Regression tests for audit Slice 4 (rest of the backend).

Each test failed on the code before its fix; the row ids are the ``S4-*``
rows of ``docs/dev/audit/ledger.md``. Word-list tests repoint the manager
at a tmp directory (never data/wordlists/).
"""

import json

import pytest

from backend.api import wordlist_routes
from backend.app import app
from backend.data.wordlist_manager import WordListManager


@pytest.fixture
def wl_dir(tmp_path, monkeypatch):
    root = tmp_path / "wl"
    (root / "core").mkdir(parents=True)
    (root / "custom").mkdir()
    (root / "metadata.json").write_text(json.dumps({"wordlists": {}, "categories": {}, "tags": {}}))
    (root / "core" / "shipped.txt").write_text("# shipped\nAPPLE\nGRAPE\n")
    (root / "custom" / "t1.txt").write_text("APPLE\n")
    (tmp_path / "secret.json").write_text('["HELLO", "WORLD"]\nHELLO\nWORLD\n')
    monkeypatch.setattr(wordlist_routes, "wordlist_manager", WordListManager(wordlist_dir=str(root)))
    return root


@pytest.fixture
def client(wl_dir):
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


# S4-1 ---------------------------------------------------------------------


def test_get_refuses_a_name_outside_the_list_directory(client):
    r = client.get("/api/wordlists/..%2Fsecret.json")
    assert r.status_code == 400
    assert "HELLO" not in r.get_data(as_text=True)


def test_search_refuses_an_absolute_list_name(client, wl_dir):
    secret = str(wl_dir.parent / "secret.json")
    r = client.post("/api/wordlists/search", json={"pattern": "?????", "wordlists": [secret]})
    assert r.status_code == 400
    assert "HELLO" not in r.get_data(as_text=True)


def test_manager_load_refuses_an_escaping_name(wl_dir):
    manager = WordListManager(wordlist_dir=str(wl_dir))
    with pytest.raises(ValueError):
        manager.load("../secret.json")
    with pytest.raises(ValueError):
        manager.load(str(wl_dir.parent / "secret.json"))


def test_search_still_finds_words_in_a_list(client):
    r = client.post("/api/wordlists/search", json={"pattern": "APP?E", "wordlists": ["custom/t1"]})
    assert r.status_code == 200
    assert r.get_json()["results"] == [{"word": "APPLE", "sources": ["custom/t1"]}]


# S4-2 ---------------------------------------------------------------------


def test_post_refuses_a_shipped_list_named_with_its_suffix(client, wl_dir):
    before = (wl_dir / "core" / "shipped.txt").read_text()
    r = client.post("/api/wordlists/core/shipped.txt", json={"words": ["ZZZQX"]})
    assert r.status_code == 403
    assert (wl_dir / "core" / "shipped.txt").read_text() == before


# S4-5 ---------------------------------------------------------------------


def test_add_words_is_seen_under_every_spelling_of_the_name(client):
    assert client.get("/api/wordlists/custom/t1.txt").get_json()["words"] == ["APPLE"]
    r = client.put("/api/wordlists/custom/t1", json={"add_words": ["BERRY"]})
    assert r.status_code == 200
    assert client.get("/api/wordlists/custom/t1.txt").get_json()["words"] == ["APPLE", "BERRY"]


def test_remove_words_is_seen_under_every_spelling_of_the_name(client):
    assert client.get("/api/wordlists/custom/t1").get_json()["words"] == ["APPLE"]
    r = client.put("/api/wordlists/custom/t1.txt", json={"remove_words": ["APPLE"]})
    assert r.status_code == 200
    assert client.get("/api/wordlists/custom/t1").get_json()["words"] == []


# S4-6 ---------------------------------------------------------------------


def test_put_replace_with_a_suffixed_name_writes_that_file(client, wl_dir):
    r = client.put("/api/wordlists/custom/t1.txt", json={"words": ["MANGO"]})
    assert r.status_code == 200
    assert not (wl_dir / "custom" / "t1.txt.txt").exists()
    assert client.get("/api/wordlists/custom/t1.txt").get_json()["words"] == ["MANGO"]


def test_delete_with_a_suffixed_name_deletes_that_file(client, wl_dir):
    r = client.delete("/api/wordlists/custom/t1.txt")
    assert r.status_code == 200
    assert not (wl_dir / "custom" / "t1.txt").exists()


def _dotted(wl_dir):
    """`custom/my.list.txt`, listed as `custom/my.list` (Greptile on PR 156)."""
    (wl_dir / "custom" / "my.list.txt").write_text("APPLE\n")
    return wl_dir / "custom" / "my.list.txt"


def test_a_dotted_list_is_listed_and_read_under_its_listed_name(client, wl_dir):
    _dotted(wl_dir)
    names = [w["key"] for w in client.get("/api/wordlists").get_json()["wordlists"]]
    assert "custom/my.list" in names
    assert client.get("/api/wordlists/custom/my.list").get_json()["words"] == ["APPLE"]


def test_delete_by_listed_name_deletes_a_dotted_list(client, wl_dir):
    path = _dotted(wl_dir)
    assert client.delete("/api/wordlists/custom/my.list").status_code == 200
    assert not path.exists()


def test_put_replace_by_listed_name_replaces_a_dotted_list(client, wl_dir):
    path = _dotted(wl_dir)
    r = client.put("/api/wordlists/custom/my.list", json={"words": ["MANGO"]})
    assert r.status_code == 200
    assert not (wl_dir / "custom" / "my.list").exists()
    assert path.read_text().split() == ["MANGO"]


def test_a_new_dotted_name_is_created_as_a_txt_list(client, wl_dir):
    r = client.post("/api/wordlists/custom/my.new", json={"words": ["KIWI"]})
    assert r.status_code == 201, r.get_json()
    assert (wl_dir / "custom" / "my.new.txt").exists()
    assert not (wl_dir / "custom" / "my.new").exists()


def test_delete_of_a_legacy_extensionless_list_drops_its_metadata(client, wl_dir):
    """A file POST used to create without .txt; path_for maps its name to it only while it exists."""
    (wl_dir / "custom" / "my.list").write_text("APPLE\n")
    from backend.api import wordlist_routes as routes

    routes.wordlist_manager._metadata["wordlists"]["custom/my.list"] = {"description": "old"}
    assert client.delete("/api/wordlists/custom/my.list").status_code == 200
    assert not (wl_dir / "custom" / "my.list").exists()
    assert "custom/my.list" not in routes.wordlist_manager._metadata["wordlists"]


def test_a_category_directory_name_is_not_read_as_a_list(client):
    assert client.get("/api/wordlists/custom").status_code == 404


# S4-3 ---------------------------------------------------------------------


def test_resolver_refuses_names_outside_the_data_directory(tmp_path):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    data_dir = tmp_path / "wordlists"
    (data_dir / "core").mkdir(parents=True)
    (data_dir / "core" / "ok.txt").write_text("CAT\n")
    outside = tmp_path / "outside.txt"
    outside.write_text("DOG\n")
    names = [str(outside), "../outside", "core/../../outside", "core/ok", "core/ok.txt"]
    paths, missing = resolve_wordlist_paths_strict(names, data_dir)
    assert missing == [str(outside), "../outside", "core/../../outside"]
    assert paths == [str(data_dir / "core" / "ok.txt")] * 2


def test_resolver_ignores_the_working_directory(tmp_path, monkeypatch):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    (tmp_path / "cwd" / "sub").mkdir(parents=True)
    (tmp_path / "cwd" / "sub" / "list.txt").write_text("CAT\n")
    (tmp_path / "wordlists").mkdir()
    monkeypatch.chdir(tmp_path / "cwd")
    paths, missing = resolve_wordlist_paths_strict(["sub/list.txt"], tmp_path / "wordlists")
    assert (paths, missing) == ([], ["sub/list.txt"])


def test_constraints_route_does_not_reveal_whether_a_file_exists(client):
    grid = [["."] * 3 for _ in range(3)]
    r = client.post("/api/constraints", json={"grid": grid, "size": 3, "wordlists": ["/etc/hosts"]})
    assert r.status_code == 400
    assert "Unknown wordlist" in r.get_data(as_text=True)


# S4-4 ---------------------------------------------------------------------


def _blank(size):
    return [[{"letter": "", "isBlack": False} for _ in range(size)] for _ in range(size)]


@pytest.mark.parametrize(
    "row, col, direction",
    [(-1, 0, "across"), (0, -1, "across"), (9, 0, "across"), (0, 9, "down"), (4, 0, "down"), (0, 4, "across")],
)
def test_apply_placement_refuses_a_word_outside_the_grid(client, row, col, direction):
    grid = _blank(5)
    placement = {"word": "CAT", "row": row, "col": col, "direction": direction}
    r = client.post("/api/theme/apply-placement", json={"grid": grid, "placement": placement})
    assert r.status_code == 400
    assert r.get_json()["applied"] is False
    assert any("out of bounds" in c for c in r.get_json()["conflicts"])


def test_apply_placement_reads_a_null_letter_as_empty(client):
    grid = _blank(5)
    grid[0][1] = {"letter": None, "isBlack": False}
    placement = {"word": "CAT", "row": 0, "col": 0, "direction": "across"}
    r = client.post("/api/theme/apply-placement", json={"grid": grid, "placement": placement})
    assert r.status_code == 200, r.get_data(as_text=True)
    assert [c["letter"] for c in r.get_json()["grid"][0][:3]] == ["C", "A", "T"]


@pytest.mark.parametrize("field, value", [("row", "0"), ("col", 1.5), ("direction", "diagonal"), ("word", 7)])
def test_apply_placement_rejects_bad_field_types_with_400(client, field, value):
    placement = {"word": "CAT", "row": 0, "col": 0, "direction": "across", field: value}
    r = client.post("/api/theme/apply-placement", json={"grid": _blank(5), "placement": placement})
    assert r.status_code == 400


# S4-8 ---------------------------------------------------------------------


def test_black_square_suggestion_never_lands_on_a_letter():
    from backend.core.black_square_suggester import BlackSquareSuggester

    grid = [[{"letter": "", "isBlack": False} for _ in range(15)] for _ in range(15)]
    for c in range(15):
        grid[0][c] = {"letter": chr(ord("A") + c), "isBlack": False, "isThemeLocked": True}
    slot = {"row": 0, "col": 0, "direction": "across", "length": 15, "pattern": "ABCDEFGHIJKLMNO"}
    suggestions = BlackSquareSuggester(15).suggest_placements(grid, slot, max_suggestions=15)
    assert suggestions == []


def test_black_square_suggestion_still_offers_an_empty_cell():
    from backend.core.black_square_suggester import BlackSquareSuggester

    grid = [[{"letter": "", "isBlack": False} for _ in range(15)] for _ in range(15)]
    slot = {"row": 0, "col": 0, "direction": "across", "length": 15, "pattern": "?" * 15}
    suggestions = BlackSquareSuggester(15).suggest_placements(grid, slot, max_suggestions=3)
    assert suggestions


# S4-9 ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "primary, symmetric",
    [
        ({"row": 9, "col": 9}, {"row": -1, "col": -1}),
        ({"row": 0, "col": 1}, {"row": 4, "col": 9}),
        ("0,7", {"row": 4, "col": 3}),
        ({"row": "0", "col": 1}, {"row": 4, "col": 3}),
        ({"row": True, "col": 1}, {"row": 4, "col": 3}),
    ],
)
def test_apply_black_squares_refuses_a_position_off_the_grid(client, primary, symmetric):
    grid = _blank(5)
    r = client.post("/api/grid/apply-black-squares", json={"grid": grid, "primary": primary, "symmetric": symmetric})
    assert r.status_code == 400
    assert r.get_json()["error"]["code"] == "INVALID_REQUEST"


def test_apply_black_squares_still_applies_a_valid_pair(client):
    r = client.post(
        "/api/grid/apply-black-squares",
        json={"grid": _blank(5), "primary": {"row": 0, "col": 1}, "symmetric": {"row": 4, "col": 3}},
    )
    assert r.status_code == 200
    out = r.get_json()["grid"]
    assert out[0][1]["isBlack"] and out[4][3]["isBlack"]


# S4-10 --------------------------------------------------------------------


@pytest.mark.parametrize("status", ["running", "error"])
def test_send_progress_survives_a_tracker_removed_mid_call(monkeypatch, status):
    from backend.api import progress_routes

    task_id = progress_routes.create_progress_tracker()
    real_time = progress_routes.time.time

    def removing_time():
        # Runs while the event is built: after the unlocked check at the top.
        progress_routes.cleanup_progress_tracker(task_id)
        return real_time()

    monkeypatch.setattr(progress_routes.time, "time", removing_time)
    progress_routes.send_progress(task_id, 50, "half", status=status)
    assert task_id not in progress_routes.progress_queues


# S1-P1 (parked in Slice 1, closed here) -------------------------------------
# Real subprocess: the seam rule in .claude/CLAUDE.md.


@pytest.mark.parametrize(
    "word, slot, message",
    [
        ("CAT", {"row": 9, "col": 0, "direction": "across", "length": 3}, "out of bounds"),
        ("CAT", {"row": 0, "col": 0, "direction": "sideways", "length": 3}, "Direction"),
        ("C4T", {"row": 0, "col": 0, "direction": "across", "length": 3}, "only letters"),
        ("CATS", {"row": 0, "col": 0, "direction": "across", "length": 5}, "has 4 letters"),
    ],
)
def test_placement_impact_answers_a_rejected_request_with_400(client, word, slot, message):
    grid = [["."] * 5 for _ in range(5)]
    body = {"grid": grid, "word": word, "slot": slot, "wordlists": ["comprehensive"]}
    r = client.post("/api/constraints/impact", json=body)
    assert r.status_code == 400, r.get_data(as_text=True)
    assert message in r.get_json()["error"]


def test_placement_impact_still_answers_a_good_request(client):
    grid = [["."] * 5 for _ in range(5)]
    slot = {"row": 0, "col": 0, "direction": "across", "length": 5}
    body = {"grid": grid, "word": "CRANE", "slot": slot, "wordlists": ["comprehensive"]}
    r = client.post("/api/constraints/impact", json=body)
    assert r.status_code == 200, r.get_data(as_text=True)
    assert "impacts" in r.get_json()


@pytest.mark.parametrize("text, normalized", [("---", ""), ("--help", "HELP"), ("-x", "X")])
def test_normalize_reads_a_leading_dash_as_text(client, text, normalized):
    r = client.post("/api/normalize", json={"text": text})
    assert r.status_code == 200, r.get_data(as_text=True)
    assert r.get_json()["normalized"] == normalized


def test_adapter_passes_normalize_text_after_double_dash(monkeypatch):
    from backend.core.cli_adapter import CLIAdapter

    seen = []

    def fake_run(self, args, timeout=None, check_success=True):
        seen.append(args)
        return '{"normalized": ""}', "", 0

    monkeypatch.setattr(CLIAdapter, "_run_command", fake_run)
    CLIAdapter().normalize("--json-output")
    assert seen == [["normalize", "--json-output", "--", "--json-output"]]


def test_adapter_analyze_failure_without_a_json_error_is_a_server_error(monkeypatch):
    import subprocess

    from backend.core.cli_adapter import CLIAdapter

    monkeypatch.setattr(CLIAdapter, "_run_command", lambda self, args, timeout=None, check_success=True: ("", "Traceback", 1))
    with pytest.raises(subprocess.CalledProcessError):
        CLIAdapter().analyze_constraints({"size": 3, "grid": [["."] * 3] * 3}, ["x.txt"])


def test_adapter_analyze_unparseable_output_is_a_server_error(monkeypatch):
    from backend.core.cli_adapter import CLIAdapter

    monkeypatch.setattr(CLIAdapter, "_run_command", lambda self, args, timeout=None, check_success=True: ("not json", "", 0))
    with pytest.raises(RuntimeError):
        CLIAdapter().analyze_constraints({"size": 3, "grid": [["."] * 3] * 3}, ["x.txt"])


def test_delete_by_suffixed_name_drops_metadata_under_either_spelling(client, wl_dir):
    r = client.post("/api/wordlists/custom/x", json={"words": ["CAT"], "metadata": {"description": "old"}})
    assert r.status_code == 201
    r = client.delete("/api/wordlists/custom/x.txt")
    assert r.status_code == 200
    metadata = json.loads((wl_dir / "metadata.json").read_text())["wordlists"]
    assert "custom/x" not in metadata and "custom/x.txt" not in metadata
    client.post("/api/wordlists/custom/x", json={"words": ["DOG"]})
    assert client.get("/api/wordlists/custom/x").get_json()["metadata"].get("description") != "old"


# Coverage of the remaining refusal branches -------------------------------


@pytest.mark.parametrize("name", ["", "   ", 7, "a\x00b", ".", "C:x"])
def test_path_for_refuses_a_name_that_is_not_a_list_file(wl_dir, name):
    manager = WordListManager(wordlist_dir=str(wl_dir))
    with pytest.raises(ValueError):
        manager.path_for(name)


def test_metadata_keys_that_are_not_names_are_kept_on_delete(client, wl_dir):
    metadata = {"wordlists": {"../odd": {"description": "kept"}}, "categories": {}, "tags": {}}
    (wl_dir / "metadata.json").write_text(json.dumps(metadata))
    wordlist_routes.wordlist_manager._load_metadata()
    assert client.delete("/api/wordlists/custom/t1").status_code == 200
    assert "../odd" in json.loads((wl_dir / "metadata.json").read_text())["wordlists"]


def test_search_rejects_wordlists_that_is_not_a_list(client):
    r = client.post("/api/wordlists/search", json={"pattern": "?????", "wordlists": "custom/t1"})
    assert r.status_code == 400


@pytest.mark.parametrize("name", [None, "", "a\x00b"])
def test_resolver_refuses_a_non_name(tmp_path, name):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    assert resolve_wordlist_paths_strict([name], tmp_path) == ([], [name])


def test_apply_black_squares_refuses_a_grid_that_is_not_rows(client):
    r = client.post(
        "/api/grid/apply-black-squares",
        json={"grid": ["....."], "primary": {"row": 0, "col": 0}, "symmetric": {"row": 0, "col": 0}},
    )
    assert r.status_code == 400


def test_constraints_route_answers_a_cli_rejection_with_400(client, monkeypatch):
    from backend.core.cli_adapter import CLIAdapter

    def rejected(self, grid_data, wordlist_paths):
        raise ValueError("Error loading grid: bad")

    monkeypatch.setattr(CLIAdapter, "analyze_constraints", rejected)
    r = client.post("/api/constraints", json={"grid": [["."] * 3] * 3, "wordlists": ["comprehensive"]})
    assert r.status_code == 400
    assert r.get_json()["error"] == "Error loading grid: bad"


# S4-12 (home reviewer on PR 156's head) ------------------------------------


@pytest.mark.parametrize(
    "url, extra",
    [
        ("/api/constraints", {}),
        (
            "/api/constraints/impact",
            {"word": "CRANE", "slot": {"row": 0, "col": 0, "direction": "across", "length": 5}},
        ),
    ],
)
def test_constraint_routes_do_not_leak_the_cli_path_when_the_adapter_cannot_start(client, monkeypatch, url, extra):
    from backend.api import constraint_routes

    def broken(*args, **kwargs):
        raise ValueError("CLI path is not a file: /srv/secret/cli/crossword")

    monkeypatch.setattr(constraint_routes, "CLIAdapter", broken)
    body = {"grid": [["."] * 5 for _ in range(5)], "wordlists": ["comprehensive"], **extra}
    r = client.post(url, json=body)
    assert r.status_code == 500
    assert "/srv/secret" not in r.get_data(as_text=True)


# S4-13 (home reviewer, MR !3): a symlink must not carry a list outside -------


def _symlink(link, target):
    """``link -> target``, or skip where the platform or user cannot make links (Windows)."""
    try:
        link.symlink_to(target, target_is_directory=target.is_dir())
    except (OSError, NotImplementedError) as e:
        pytest.skip(f"cannot create a symlink here: {e}")


def _escape_link(wl_dir):
    outside = wl_dir.parent / "outside_secret.txt"
    outside.write_text("SECRET\n")
    _symlink(wl_dir / "custom" / "escape.txt", outside)
    return outside


def test_get_refuses_a_list_symlinked_outside_the_directory(client, wl_dir):
    _escape_link(wl_dir)
    r = client.get("/api/wordlists/custom/escape")
    assert r.status_code in (400, 404)
    assert "SECRET" not in r.get_data(as_text=True)


def test_put_does_not_write_through_a_symlink_outside_the_directory(client, wl_dir):
    outside = _escape_link(wl_dir)
    r = client.put("/api/wordlists/custom/escape", json={"words": ["MANGO"]})
    assert r.status_code == 400
    assert outside.read_text() == "SECRET\n"


def test_resolver_refuses_a_list_symlinked_outside_the_data_directory(tmp_path):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    data_dir = tmp_path / "wordlists"
    (data_dir / "core").mkdir(parents=True)
    (tmp_path / "outside.txt").write_text("DOG\n")
    _symlink(data_dir / "core" / "escape.txt", tmp_path / "outside.txt")
    paths, missing = resolve_wordlist_paths_strict(["core/escape"], data_dir)
    assert paths == [] and missing == ["core/escape"]


def test_a_symlink_that_stays_inside_the_directory_still_works(client, wl_dir):
    _symlink(wl_dir / "custom" / "alias.txt", wl_dir / "custom" / "t1.txt")
    assert client.get("/api/wordlists/custom/alias").get_json()["words"] == ["APPLE"]


def test_put_add_and_remove_words_do_not_write_through_a_symlink_outside(client, wl_dir):
    outside = _escape_link(wl_dir)
    for body in ({"add_words": ["MANGO"]}, {"remove_words": ["SECRET"]}):
        r = client.put("/api/wordlists/custom/escape", json=body)
        assert r.status_code == 400
    assert outside.read_text() == "SECRET\n"


def test_post_and_delete_refuse_a_list_symlinked_outside(client, wl_dir):
    outside = _escape_link(wl_dir)
    assert client.post("/api/wordlists/custom/escape", json={"words": ["MANGO"]}).status_code == 400
    assert client.delete("/api/wordlists/custom/escape").status_code == 400
    assert outside.read_text() == "SECRET\n"


def test_a_directory_symlinked_outside_carries_no_read_or_write(client, wl_dir):
    outside_dir = wl_dir.parent / "outside_dir"
    outside_dir.mkdir()
    (outside_dir / "list.txt").write_text("SECRET\n")
    _symlink(wl_dir / "custom" / "linked", outside_dir)
    r = client.get("/api/wordlists/custom/linked/list")
    assert r.status_code == 400
    assert "SECRET" not in r.get_data(as_text=True)
    assert client.put("/api/wordlists/custom/linked/list", json={"words": ["MANGO"]}).status_code == 400
    assert (outside_dir / "list.txt").read_text() == "SECRET\n"


# 2026-12-12 review of PR 161: a link out of the directory must not break the
# routes that never name it ----------------------------------------------------


def test_search_of_every_list_skips_a_list_symlinked_outside(client, wl_dir):
    _escape_link(wl_dir)
    r = client.post("/api/wordlists/search", json={"pattern": "?????"})
    assert r.status_code == 200
    assert "APPLE" in [hit["word"] for hit in r.get_json()["results"]]
    r = client.post("/api/wordlists/search", json={"pattern": "??????"})
    assert r.status_code == 200
    assert "SECRET" not in r.get_data(as_text=True)


def test_listing_leaves_out_a_list_symlinked_outside(client, wl_dir):
    _escape_link(wl_dir)
    manager = wordlist_routes.wordlist_manager
    keys = [entry["key"] for entry in manager.list_all()]
    assert "custom/t1" in keys
    assert "custom/escape" not in keys


def test_bare_name_post_onto_a_custom_link_outside_is_a_400(client, wl_dir):
    outside = _escape_link(wl_dir)
    r = client.post("/api/wordlists/escape", json={"words": ["MANGO"]})
    assert r.status_code == 400
    assert outside.read_text() == "SECRET\n"


def _resolver_dir(tmp_path):
    data_dir = tmp_path / "wordlists"
    (data_dir / "core").mkdir(parents=True)
    (data_dir / "core" / "real.txt").write_text("CAT\n")
    (tmp_path / "outside.txt").write_text("DOG\n")
    return data_dir


def test_resolver_returns_the_file_it_checked_not_the_link(tmp_path):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    data_dir = _resolver_dir(tmp_path)
    link = data_dir / "core" / "alias.txt"
    _symlink(link, data_dir / "core" / "real.txt")
    paths, missing = resolve_wordlist_paths_strict(["core/alias"], data_dir)
    # Re-pointed between the check and the CLI's read: the CLI must still read
    # the file that was checked, not whatever the link names now.
    link.unlink()
    _symlink(link, tmp_path / "outside.txt")
    assert missing == []
    assert [open(p).read() for p in paths] == ["CAT\n"]


def test_resolver_logs_a_list_symlinked_outside(tmp_path, caplog):
    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    data_dir = _resolver_dir(tmp_path)
    _symlink(data_dir / "core" / "escape.txt", tmp_path / "outside.txt")
    with caplog.at_level("WARNING", logger="backend.core.wordlist_resolver"):
        resolve_wordlist_paths_strict(["core/escape"], data_dir)
    logged = " ".join(r.getMessage() for r in caplog.records if r.levelname == "WARNING")
    assert str(data_dir / "core" / "escape.txt") in logged
    assert str(tmp_path / "outside.txt") in logged


def test_resolver_treats_a_path_on_another_drive_as_outside(tmp_path, monkeypatch):
    import os

    from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

    data_dir = _resolver_dir(tmp_path)

    def other_drive(paths):
        # What ntpath.commonpath raises for a path on C: against one on D:
        raise ValueError("Paths don't have the same drive")

    monkeypatch.setattr(os.path, "commonpath", other_drive)
    assert resolve_wordlist_paths_strict(["core/real"], data_dir) == ([], ["core/real"])


# 2026-12-13 fix-diff review of PR 161: search_pattern caught every ValueError,
# so a mis-encoded list (UnicodeDecodeError is one) vanished from a search with
# no trace -----------------------------------------------------------------------


def test_search_skips_a_mis_encoded_list_and_warns_naming_it(client, wl_dir, caplog):
    (wl_dir / "custom" / "badenc.txt").write_bytes(b"APPLE\n\xff\xfe\xfa\n")
    with caplog.at_level("WARNING", logger="backend.data.wordlist_manager"):
        r = client.post("/api/wordlists/search", json={"pattern": "APP?E"})
    assert r.status_code == 200
    # sources come in directory-listing order, which differs between filesystems
    results = [(x["word"], sorted(x["sources"])) for x in r.get_json()["results"]]
    assert results == [("APPLE", ["core/shipped", "custom/t1"])]
    logged = " ".join(rec.getMessage() for rec in caplog.records if rec.levelname == "WARNING")
    assert "custom/badenc" in logged


def test_search_skips_a_list_whose_load_raises_valueerror_and_warns(client, wl_dir, caplog, monkeypatch):
    from backend.api import wordlist_routes

    manager = wordlist_routes.wordlist_manager
    real_load = manager.load

    def load(name):
        if name == "custom/t1":
            raise ValueError("a malformed line")
        return real_load(name)

    monkeypatch.setattr(manager, "load", load)
    with caplog.at_level("WARNING", logger="backend.data.wordlist_manager"):
        r = client.post("/api/wordlists/search", json={"pattern": "APP?E"})
    assert r.status_code == 200
    assert r.get_json()["results"] == [{"word": "APPLE", "sources": ["core/shipped"]}]
    logged = " ".join(rec.getMessage() for rec in caplog.records if rec.levelname == "WARNING")
    assert "custom/t1" in logged
