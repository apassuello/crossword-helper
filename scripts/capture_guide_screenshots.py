#!/usr/bin/env python3
"""Capture the screenshots used by the user guide (docs/user-guide/images/).

Drives the running web app through the tutorial and each tool with Playwright, in
a fresh browser profile (empty local storage), light theme, at a fixed viewport.
Re-run it after a UI change and commit the images that changed.

Prerequisites, not installed by setup.sh:
  pip install playwright        # uses the installed Google Chrome, no browser download
  npm run build                 # Flask serves frontend/dist; a stale build gives a stale UI
  PORT=5077 python3 run.py      # in another terminal

Usage:
  python scripts/capture_guide_screenshots.py [--url http://localhost:5077] [--only NAME ...]

Autofill output differs from run to run, so the shots taken after a fill (Verify,
Clean, Save, Export) use a fixed grid, scripts/guide_fixtures/tutorial-filled.json.
If that file is missing, this script writes it from the live fill it just made.
The picture of the printed page is that grid with the clues of tutorial-clues.json,
written by `crossword export`, whose page the app downloads as it is.

The pictures named recipe-* come from a flow of their own, which carries out the steps of
tutorials/themed-crossword.md as a reader would: it uploads the word list the page names (and
deletes it from data/wordlists/custom at the end, unless it was there before), places the theme, sets the black squares, fills
the grid and chooses one corner again. It waits for the texts the page quotes, so a step that no longer works stops it. The
clues and the printed page come from scripts/guide_fixtures/recipe-finished.json.

The three `assistant-*.png` pictures are not taken here: two show real answers, which Anthropic bills.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import BrowserContext, Locator, Page
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "user-guide" / "images"
FIXTURES = ROOT / "scripts" / "guide_fixtures"
FILLED = FIXTURES / "tutorial-filled.json"
CLUES = FIXTURES / "tutorial-clues.json"
RECIPE_FINISHED = FIXTURES / "recipe-finished.json"
RECIPE_LIST = ROOT / "data" / "wordlists" / "external" / "crossword_nexus.dict"

VIEWPORT = {"width": 1440, "height": 900}
SCALE = 2

# Tutorial step 4: (row, column), counted from 1.
TUTORIAL_BLACKS = [(1, 5), (2, 5), (3, 5), (4, 1), (4, 6), (4, 7), (4, 8), (5, 1), (5, 8), (6, 4)]

# Tutorial step 10: the entries given a clue, as keys of CLUES (row and column from 0).
TUTORIAL_CLUED = ["0,0,across", "1,5,across", "2,5,across"]

# The recipe's black squares by step, (row, column) counted from 1; Symmetry adds the mirror squares.
RECIPE_ABOVE_THEME = [(1, 11), (2, 11)]
RECIPE_MIDDLE = [(7, 4), (7, 10), (6, 1), (6, 2), (6, 3), (6, 4), (6, 5), (6, 9)]
RECIPE_OUTER = [(5, 6), (5, 7), (5, 13), (5, 14), (5, 15), (4, 8), (1, 5), (2, 5)]

# The recipe's corner: the last square and the length of each entry across that is emptied, then the first
# square of each entry and the words the page says its list has. The first of them is the one chosen.
RECIPE_CORNER = [((11, 15), 5), ((12, 15), 7), ((14, 15), 4), ((15, 15), 4)]
RECIPE_CORNER_WORDS = [
    ((12, 9), ["POINTER", "DONOVAN", "POINTED"]),
    ((11, 11), ["RUSSO"]),
    ((14, 12), ["ELSE"]),
    ((15, 12), ["DEER"]),
]

IMPORT_EXAMPLE = {
    "size": 5,
    "grid": [
        ["C", "A", "T", "#", "."],
        [".", ".", ".", ".", "."],
        [".", ".", "#", ".", "."],
        [".", ".", ".", ".", "."],
        [".", "#", ".", ".", "."],
    ],
}


class Shooter:
    def __init__(self, page: Page, only: set[str] | None):
        self.page = page
        self.only = only
        self.taken: list[str] = []

    def _wanted(self, name: str) -> bool:
        return not self.only or name in self.only

    def full(self, name: str) -> None:
        if self._wanted(name):
            self.page.screenshot(path=str(OUT / f"{name}.png"))
            self.taken.append(name)

    def region(self, name: str, *locators: Locator, pad: int = 12) -> None:
        """Screenshot the union of the locators' boxes, padded, clipped to the viewport."""
        if not self._wanted(name):
            return
        boxes = [box for box in (loc.bounding_box() for loc in locators) if box]
        if not boxes:
            raise RuntimeError(f"{name}: no visible element to capture")
        left = max(0, min(box["x"] for box in boxes) - pad)
        top = max(0, min(box["y"] for box in boxes) - pad)
        right = min(VIEWPORT["width"], max(box["x"] + box["width"] for box in boxes) + pad)
        bottom = min(VIEWPORT["height"], max(box["y"] + box["height"] for box in boxes) + pad)
        self.page.screenshot(
            path=str(OUT / f"{name}.png"),
            clip={"x": left, "y": top, "width": right - left, "height": bottom - top},
        )
        self.taken.append(name)

    def whole_panel(self, name: str) -> None:
        """The right-hand panel from its top, unscrolled: grow the window to fit the panel's
        content, capture the panel, then restore the window."""
        if not self._wanted(name):
            return
        panel = self.page.locator(".xw-inspector")
        content_height = panel.evaluate("el => { el.scrollTop = 0; return el.scrollHeight; }")
        top = panel.bounding_box()["y"]
        self.page.set_viewport_size({"width": VIEWPORT["width"], "height": int(top + content_height + 24)})
        self.page.wait_for_timeout(300)
        panel.screenshot(path=str(OUT / f"{name}.png"))
        self.page.set_viewport_size(VIEWPORT)
        self.page.wait_for_timeout(200)
        self.taken.append(name)


def button(page: Page, name: str, exact: bool = True) -> Locator:
    return page.get_by_role("button", name=name, exact=exact)


def wait_block(page: Page) -> None:
    """The block under the grid comes with an answer of its own, after the grid is drawn."""
    page.get_by_role("group", name="Where you are").wait_for(timeout=20000)


def tool(page: Page, name: str) -> None:
    page.locator(".xw-toolrail .xw-tool-btn", has_text=name).first.click()
    page.wait_for_timeout(300)


def cell_centre(page: Page, row: int, col: int) -> tuple[float, float]:
    """The middle of the square at (row, col), counted from 1, by geometry of the grid SVG."""
    svg = page.locator(".xw-grid-svg")
    size = int(svg.get_attribute("aria-label").split(" by ")[0])
    box = svg.bounding_box()
    inset = 12  # the SVG draws the grid 12px inside its box
    cell = (box["width"] - 2 * inset) / size
    return box["x"] + inset + cell * (col - 0.5), box["y"] + inset + cell * (row - 0.5)


def click_cell(page: Page, row: int, col: int) -> None:
    page.mouse.click(*cell_centre(page, row, col))


def drag_area(page: Page, start: tuple[int, int], end: tuple[int, int]) -> None:
    """Drag from one square to another, each (row, column) counted from 1, as an area is chosen."""
    page.mouse.move(*cell_centre(page, *start))
    page.mouse.down()
    page.mouse.move(*cell_centre(page, *end), steps=10)
    page.mouse.up()


def dismiss_toasts(page: Page) -> None:
    for btn in page.locator(".xw-toast-dismiss").all():
        try:
            btn.click(timeout=500)
        except PlaywrightTimeout:
            pass  # the toast closed on its own between listing and clicking
    page.wait_for_timeout(200)


def wait_hot_toasts_gone(page: Page) -> None:
    """The Theme and Lists panels report through react-hot-toast, which has no close
    button; wait for its toasts to time out instead."""
    page.wait_for_function("() => !document.querySelector('[role=status][aria-live]')", timeout=15000)


def wait_toast(page: Page, text: str, timeout: int = 15000) -> Locator:
    toast = page.locator(".xw-toast", has_text=text).first
    toast.wait_for(timeout=timeout)
    return toast


def new_grid(page: Page, size: str) -> None:
    tool(page, "Grid")
    button(page, size).click()
    replace = button(page, "Replace")
    if replace.count():
        replace.click()
    page.wait_for_timeout(300)


def annotate_overview(page: Page) -> None:
    """Overlay numbered callouts on the main regions; the guide's text explains each number."""
    page.evaluate(
        """() => {
      const marks = [
        ['.xw-topbar-right', 1, 'top bar'],
        ['.xw-toolrail-top', 2, 'tool rail'],
        ['.xw-toolrail-bottom', 3, 'view, grid stats, violations'],
        ['.xw-grid-wrap', 4, 'grid'],
        ['.xw-inspector', 5, 'tool panel'],
      ];
      for (const [sel, n] of marks) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const box = document.createElement('div');
        box.className = 'guide-annot';
        Object.assign(box.style, {position:'fixed', left:rect.x+2+'px', top:rect.y+2+'px',
          width:rect.width-4+'px', height:rect.height-4+'px', border:'2px dashed #1d5fa8',
          borderRadius:'6px', zIndex:9999, pointerEvents:'none'});
        // A small numbered badge on the box's corner; the guide's text names each number.
        const badge = document.createElement('div');
        badge.textContent = n;
        Object.assign(badge.style, {position:'absolute', right:'-11px', bottom:'-11px', width:'22px',
          height:'22px', lineHeight:'22px', textAlign:'center', background:'#1d5fa8', color:'#fff',
          font:'700 13px system-ui, sans-serif', borderRadius:'50%', boxShadow:'0 0 0 2px #fff'});
        box.appendChild(badge);
        document.body.appendChild(box);
      }
    }"""
    )


def clear_annotations(page: Page) -> None:
    page.evaluate("() => document.querySelectorAll('.guide-annot').forEach(e => e.remove())")


def export_json(page: Page, dest: Path) -> None:
    tool(page, "Export")
    page.locator(".xw-inspector select").first.select_option(label="JSON (for reimport)")
    with page.expect_download() as dl:
        page.locator(".xw-inspector .export-btn").click()
    dl.value.save_as(str(dest))


def import_json(page: Page, data: dict) -> None:
    tool(page, "Import")
    button(page, "Paste JSON").click()
    page.locator(".xw-inspector textarea").fill(json.dumps(data))
    button(page, "Validate JSON").click()
    page.wait_for_timeout(500)


def run(url: str, only: set[str] | None) -> list[str]:
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="guide-capture-"))
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        taken: list[str] = []
        try:
            for flow, prefix in ((_flow, ""), (_recipe_flow, "recipe-")):
                if only and not any(name.startswith("recipe-") == bool(prefix) for name in only):
                    continue
                ctx = browser.new_context(
                    viewport=VIEWPORT, device_scale_factor=SCALE, color_scheme="light", accept_downloads=True
                )
                page = ctx.new_page()
                s = Shooter(page, only)
                try:
                    flow(page, ctx, s, url, tmp)
                except Exception:
                    debug = tmp / "failure.png"
                    page.screenshot(path=str(debug))
                    print(f"capture failed; page state saved to {debug}", file=sys.stderr)
                    raise
                finally:
                    ctx.close()
                taken += s.taken
        finally:
            browser.close()
    return taken


def open_app(page: Page, url: str) -> None:
    page.goto(url)
    page.locator(".xw-status", has_text="online").wait_for(timeout=15000)
    page.evaluate("() => { localStorage.setItem('xw_theme', 'light'); }")
    page.reload()
    page.locator(".xw-status", has_text="online").wait_for(timeout=15000)


def blacken(page: Page, squares: list[tuple[int, int]]) -> None:
    for r, c in squares:
        click_cell(page, r, c)
        page.keyboard.press(".")


def wait_text(page: Page, text: str, timeout: int = 20000) -> None:
    page.get_by_text(text, exact=False).first.wait_for(timeout=timeout)


def raise_min_score(page: Page, score: int) -> None:
    tool(page, "Autofill")
    slider = page.locator(".xw-inspector input[type=range]").first
    slider.focus()
    while int(slider.input_value()) < score:
        page.keyboard.press("ArrowRight")


def save_grid(page: Page, name: str | None = None) -> None:
    """Save the grid under the name the prompt offers, or under another."""
    button(page, "Save grid", exact=False).click()
    if name:
        page.locator("input[type=text]").first.fill(name)
    button(page, "Save").click()
    page.get_by_text("saved locally · just now").wait_for(timeout=15000)


def select_across(page: Page, square: tuple[int, int]) -> None:
    """Select the entry across through a square; the Search tool, which names the entry, must be open."""
    click_cell(page, *square)
    page.wait_for_timeout(250)
    if "Across" not in page.locator(".xw-ranked").inner_text().splitlines()[0]:
        page.keyboard.press("Enter")
        page.wait_for_timeout(250)


def first_word_with_a_fill(page: Page, expected: list[str]) -> Locator:
    """The first word with a fill of the marked area behind it, once the list is complete and is the one expected."""
    page.locator(".xw-area-words", has_text="These are all of them, theme words aside.").wait_for(timeout=30000)
    listed = page.locator(".xw-area-words .xw-ranked-text").all_inner_texts()
    if listed != expected:
        raise RuntimeError(f"the list has {listed}, the page says {expected}")
    return page.locator(".xw-area-words .xw-ranked-word").first


def shoot_exported_page(ctx: BrowserContext, s: Shooter, name: str, html_file: Path) -> None:
    view = ctx.new_page()
    view.set_viewport_size({"width": 900, "height": 900})
    view.goto(html_file.as_uri())
    view.wait_for_timeout(300)
    box = view.evaluate(
        """() => { const r = document.body.getBoundingClientRect();
                   return {x: r.x - 16, y: 0, width: r.width + 32, height: r.bottom + 16}; }"""
    )
    view.screenshot(path=str(OUT / f"{name}.png"), clip=box, full_page=True)
    view.close()
    s.taken.append(name)


def _recipe_flow(page: Page, ctx: BrowserContext, s: Shooter, url: str, tmp: Path) -> None:
    """The steps of tutorials/themed-crossword.md, in its order."""
    open_app(page, url)
    panel = page.locator(".xw-inspector")
    stored_list = f"{url}/api/wordlists/custom/Crossword Nexus"
    already_there = page.request.get(stored_list).ok  # a list of the user's own is not ours to delete
    try:
        # Word list: upload it, then tick it alone.
        tool(page, "Lists")
        button(page, "Upload Wordlist", exact=False).click()
        panel.locator("input[type=text]").first.fill("Crossword Nexus")
        panel.locator("input[type=file]").first.set_input_files(str(RECIPE_LIST))
        panel.get_by_role("button", name="Upload", exact=True).click()
        panel.get_by_role("button", name="Confirm", exact=True).click(timeout=60000)
        panel.get_by_text("is now ticked", exact=False).first.wait_for(timeout=60000)
        panel.get_by_role("checkbox", name="Comprehensive Dictionary").uncheck()
        panel.get_by_role("checkbox", name="Crossword Nexus", checked=True).wait_for(timeout=15000)

        # The grid, its name, and the line that names the next step.
        new_grid(page, "15×15")
        save_grid(page, "Weather report")
        tool(page, "Assistant")
        wait_text(page, "Next: a theme. Add its entries under Theme, or start on the black squares.")

        # Theme list.
        tool(page, "Theme")
        theme = page.locator(".theme-words-panel")
        theme.locator("input[type=text]").first.fill("Weather report")
        theme.locator("textarea").first.fill("Brainstorm\nSecond wind\nUnder the weather\nPurple rain")
        theme.get_by_role("button", name="Add", exact=True).click()
        wait_text(page, "4 in the set · 3×10, 1×15 · 45 theme letters · 1 without a partner")
        theme.get_by_role("button", name="Set aside").nth(3).click()
        theme.get_by_role("button", name="Centre").nth(2).click()
        theme.get_by_role("button", name="Revealer").nth(2).click()
        page.get_by_text("centre, fits").wait_for(timeout=20000)
        wait_text(page, "3 in the set · 2×10 · 35 theme letters")
        page.wait_for_timeout(500)
        s.region("recipe-theme-list", theme)

        # The centre entry from its suggestion; one of the pair typed and marked, the other from the offer.
        button(page, "Find placements").click()
        place = theme.get_by_text("Row 8, Col 1 (across)")
        place.first.wait_for(timeout=20000)
        wait_text(page, "Mirrors SECONDWIND")
        theme.get_by_role("button", name="Apply This Placement", exact=False).first.click()
        page.wait_for_timeout(1000)
        dismiss_toasts(page)
        theme.get_by_role("button", name="×").click()
        tool(page, "Grid")
        click_cell(page, 3, 1)
        page.keyboard.type("BRAINSTORM")
        button(page, "Mark as theme word").click()
        wait_toast(page, "Marked BRAINSTORM as a theme word (added 2 black squares).")
        wait_text(page, "Faces BRAINSTORM:")
        offer = button(page, "SECONDWIND")
        offer.hover()
        page.wait_for_timeout(500)
        s.region("recipe-theme-faces", page.locator(".xw-grid-wrap"), page.locator(".xw-partner-slot-line"))
        offer.click()
        wait_toast(page, 'Applied "SECONDWIND" to grid!')
        click_cell(page, 3, 1)  # the swap of the page's box, tried and taken back
        button(page, "SECONDWIND (30 Across)").click()
        wait_toast(page, "Swapped BRAINSTORM and SECONDWIND.")
        button(page, "Undo").click()
        dismiss_toasts(page)
        blacken(page, RECIPE_ABOVE_THEME)
        page.get_by_text("the words run out at", exact=False).first.wait_for(timeout=15000)
        wait_hot_toasts_gone(page)
        s.region(
            "recipe-theme-placed",
            page.locator(".xw-toolrail-bottom"),
            page.locator(".xw-grid-wrap"),
            page.get_by_text("the words run out at", exact=False).first,
        )

        # The least a word must score, the black squares, then the fill.
        raise_min_score(page, 50)
        page.locator("label", has_text="Count only words of 50 or more").locator("input").check()
        blacken(page, RECIPE_MIDDLE)
        wait_text(page, "This grid can't be filled with words of 50 or more")
        blacken(page, RECIPE_OUTER)
        wait_text(page, "No dead end found, with words of 50 or more. Each corner has a fill of its own.")
        for figure in ("38/38", "76/78", "10/20", "26 Down", "23 words"):
            page.locator(".xw-toolrail-bottom", has_text=figure).wait_for(timeout=15000)
        page.wait_for_timeout(1500)
        s.region("recipe-pattern", page.locator(".xw-toolrail-bottom"), page.locator(".xw-grid-wrap"))
        button(page, "Choose an area").click()
        drag_area(page, (1, 1), (15, 15))
        button(page, "Fill this area").click()
        page.get_by_text("Fill 1 of", exact=False).wait_for(timeout=240000)
        button(page, "Cancel").wait_for(state="detached", timeout=240000)
        while button(page, "Next").is_enabled():
            button(page, "Next").click()
        page.wait_for_timeout(300)
        s.full("recipe-fill")
        button(page, "Accept").click()

        # The first fill kept under its name, the review, and one corner emptied and chosen again.
        save_grid(page)
        save_grid(page, "Weather report 2")
        tool(page, "Review")
        wait_text(page, "Every entry is finished.")
        page.wait_for_timeout(500)
        s.region("recipe-review", panel.locator(".xw-review h3"), panel.locator(".xw-review-entries > li").nth(14))
        panel.locator(".xw-review-entry", has_text="ITO").first.click()  # an entry down: the next clicks keep its direction
        tool(page, "Search")
        for last_square, letters in RECIPE_CORNER:
            select_across(page, last_square)
            for _ in range(2 * letters - 1):  # one press clears a letter, the next steps back
                page.keyboard.press("Backspace")
        raise_min_score(page, 70)
        tool(page, "Search")
        button(page, "Choose an area").first.click()
        drag_area(page, (11, 9), (15, 15))
        for square, words in RECIPE_CORNER_WORDS:
            select_across(page, square)
            choice = first_word_with_a_fill(page, words)
            choice.hover()
            page.wait_for_timeout(500)
            if words[0] == "POINTER":
                wait_text(page, "This square can hold: D L P R T")
                wait_text(page, "No dead end found, with words of 70 or more. Each corner has a fill of its own.")
                s.full("recipe-corner")
            choice.click()
            wait_text(page, "This entry is full.")
        button(page, "Verify words", exact=False).click()
        wait_toast(page, "All 76 words valid!")
        export_json(page, tmp / "recipe-grid.json")
        if json.loads((tmp / "recipe-grid.json").read_text())["grid"] != json.loads(RECIPE_FINISHED.read_text())["grid"]:
            raise RuntimeError(
                "the recipe's grid is not the one its clues were written for; see tutorials/themed-crossword.md"
            )

        # The clues and the printed page, from the finished puzzle.
        import_json(page, json.loads(RECIPE_FINISHED.read_text()))
        button(page, "Import Grid").click()
        button(page, "Replace").click()
        button(page, "Open saved").wait_for(timeout=15000)  # the import checks the clues, then opens the Grid tool
        tool(page, "Export")
        panel.locator("select").first.select_option(label="Puzzle (printable)")
        with page.expect_download() as dl:
            panel.locator(".export-btn").click()
        dl.value.save_as(str(tmp / "recipe-puzzle.html"))
        if s._wanted("recipe-printed-puzzle"):
            shoot_exported_page(ctx, s, "recipe-printed-puzzle", tmp / "recipe-puzzle.html")
    finally:
        if not already_there:
            page.request.delete(stored_list)


def _flow(page: Page, ctx: BrowserContext, s: Shooter, url: str, tmp: Path) -> None:
    open_app(page, url)

    # --- The app at a glance -------------------------------------------------------------
    page.locator(".xw-toolrail-bottom", has_text="0/38").wait_for(timeout=10000)  # the limits arrive after the grid
    wait_block(page)
    annotate_overview(page)
    s.full("app-overview")
    clear_annotations(page)

    # --- Tutorial: 11x11, black squares, JAZZ ---------------------------------------------
    new_grid(page, "11×11")
    for r, c in TUTORIAL_BLACKS:
        click_cell(page, r, c)
        page.keyboard.press("Space")
    click_cell(page, 1, 1)
    page.keyboard.type("JAZZ")
    # The counts come with the first sentence; the second follows, once the corners are searched.
    page.get_by_text("No dead end found. Each corner has a fill of its own.").wait_for(timeout=20000)
    s.region("tutorial-grid", page.locator(".xw-toolrail-bottom"), page.locator(".xw-grid-wrap"))

    button(page, "Verify words", exact=False).click()
    toast = wait_toast(page, "valid")
    s.region("verify-all-valid", page.locator(".xw-topbar-right"), toast)
    dismiss_toasts(page)

    # --- Search ---------------------------------------------------------------------------
    tool(page, "Search")
    page.get_by_placeholder("Enter pattern (e.g., ?I?A)").fill("C?T")
    page.locator(".xw-inspector").get_by_role("button", name="Search", exact=True).click()
    page.get_by_text("Results (", exact=False).first.wait_for(timeout=15000)
    page.wait_for_timeout(300)
    s.whole_panel("search-results")

    # --- Autofill -------------------------------------------------------------------------
    tool(page, "Autofill")
    page.locator(".xw-af-opts select").nth(1).select_option(label="1 min")
    s.whole_panel("autofill-options")
    button(page, "Start Autofill").click()
    page.wait_for_timeout(4000)
    s.full("autofill-running")
    keep = button(page, "Keep fill")
    reset = button(page, "Reset")
    reset.wait_for(timeout=150000)
    page.wait_for_timeout(500)
    s.whole_panel("autofill-result")
    if keep.count():
        keep.click()
    else:
        reset.click()
    page.wait_for_timeout(500)

    # --- A fixed filled grid for everything after the fill --------------------------------
    if not FILLED.exists():
        export_json(page, FILLED)
        print(f"wrote fixture {FILLED.relative_to(ROOT)} from this run's fill")
    import_json(page, json.loads(FILLED.read_text()))
    s.whole_panel("import-preview")
    button(page, "Import Grid").click()
    if button(page, "Replace").count():
        button(page, "Replace").click()
    page.wait_for_timeout(500)

    button(page, "Verify words", exact=False).click()
    wait_toast(page, "flagged")
    page.wait_for_timeout(300)
    s.full("verify-flagged")
    dismiss_toasts(page)

    button(page, "Clean grid", exact=False).click()
    confirm = page.locator(".xw-inline-confirm")
    confirm.wait_for(timeout=5000)
    s.region("clean-confirm", page.locator(".xw-topbar-right"), confirm)
    confirm.get_by_role("button", name="Cancel").click()

    # --- Tutorial: three clues ------------------------------------------------------------
    clues = json.loads(CLUES.read_text())
    tool(page, "Clues")
    for key in TUTORIAL_CLUED:
        row, col, _ = key.split(",")
        click_cell(page, int(row) + 1, int(col) + 1)
        page.locator(".xw-clue-row.on .xw-clue-input").fill(clues[key]["text"])
        page.keyboard.press("Enter")
    rows = page.locator(".xw-clue-row")
    unclued = rows.count() - len(TUTORIAL_CLUED)
    page.get_by_role("button", name=f"{unclued} entries have no clue").wait_for(timeout=5000)
    rows.first.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    s.region("tutorial-clues", page.locator(".xw-clues-head-bar"), rows.nth(0), rows.nth(5), pad=0)
    tool(page, "Grid")

    # --- Save, saved list, export ---------------------------------------------------------
    button(page, "Save grid", exact=False).click()
    prompt = page.locator("form.xw-save-prompt, .xw-save-prompt").first
    prompt.wait_for(timeout=5000)
    s.region("save-prompt", page.locator(".xw-topbar-right"), prompt)
    prompt.get_by_role("button", name="Save", exact=True).click()
    # Autosave may already have stored the grid under the suggested name.
    replace_saved = page.get_by_role("button", name="Replace", exact=True)
    try:
        replace_saved.wait_for(timeout=1500)
        replace_saved.click()
    except PlaywrightTimeout:
        pass
    page.get_by_text("saved locally", exact=False).first.wait_for(timeout=10000)
    page.wait_for_timeout(300)

    tool(page, "Grid")
    button(page, "Open saved").click()
    page.wait_for_timeout(500)
    s.region("saved-grids", page.locator(".xw-inspector .xw-grid-panel"))

    tool(page, "Export")
    page.locator(".xw-inspector select").first.select_option(label="Puzzle (printable)")
    s.whole_panel("export-panel")
    if s._wanted("export-html-page"):
        document = {**json.loads(FILLED.read_text()), "clues": json.loads(CLUES.read_text())}
        grid_file, html_file = tmp / "printable.json", tmp / "crossword-puzzle.html"
        grid_file.write_text(json.dumps(document))
        command = [sys.executable, "-m", "cli.src.cli", "export", str(grid_file), "-o", str(html_file)]
        subprocess.run([*command, "--title", "My first crossword"], cwd=ROOT, check=True)
        shoot_exported_page(ctx, s, "export-html-page", html_file)

    # --- Reload: the restore banner -------------------------------------------------------
    page.reload()
    banner = page.locator(".xw-restore-banner")
    banner.wait_for(timeout=10000)
    wait_block(page)
    page.wait_for_timeout(300)
    s.full("restore-banner")
    banner.get_by_role("button", name="Dismiss").click()

    # --- Theme words on an empty 15x15 ----------------------------------------------------
    new_grid(page, "15×15")
    tool(page, "Theme")
    page.locator(".theme-words-panel input[type=file]").set_input_files(str(FIXTURES / "theme-words.txt"))
    # The workbench shows the summary line once the entries have been checked; the grid is empty, so
    # nothing is found until Find placements is clicked. The heading is waited for by role: the
    # toast "Found placement suggestions for 4 words!" also holds the words.
    page.locator(".theme-summary", has_text="in the set").wait_for(timeout=20000)
    button(page, "Find placements").click()
    page.get_by_role("heading", name="Placement Suggestions").wait_for(timeout=20000)
    page.get_by_role("button", name="Apply This Placement", exact=False).first.wait_for(timeout=20000)
    page.wait_for_timeout(500)
    dismiss_toasts(page)
    wait_hot_toasts_gone(page)
    # Find placements scrolls the panel to the suggestions; the caption starts at the summary line
    page.locator(".theme-summary").first.evaluate("el => el.scrollIntoView({block: 'start'})")
    s.whole_panel("theme-suggestions")
    button(page, "Apply All Best Placements", exact=False).click()
    page.wait_for_timeout(2500)
    s.full("theme-applied")
    dismiss_toasts(page)
    page.keyboard.press("Escape")

    # --- Word list upload preview (Cancel: nothing is stored) -----------------------------
    tool(page, "Lists")
    button(page, "Upload Wordlist", exact=False).click()
    panel = page.locator(".xw-inspector")
    panel.locator("input[type=text]").first.fill("my words")
    panel.locator("input[type=file]").first.set_input_files(str(FIXTURES / "my-words.txt"))
    panel.get_by_role("button", name="Upload", exact=True).click()
    page.get_by_text("Preview", exact=False).first.wait_for(timeout=10000)
    page.wait_for_timeout(500)
    s.whole_panel("lists-upload-preview")
    panel.get_by_role("button", name="Cancel", exact=True).first.click()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--url", default="http://localhost:5077")
    parser.add_argument("--only", nargs="*", help="capture only these image names (the flow still runs)")
    args = parser.parse_args()
    taken = run(args.url, set(args.only) if args.only else None)
    for name in taken:
        print(f"docs/user-guide/images/{name}.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
