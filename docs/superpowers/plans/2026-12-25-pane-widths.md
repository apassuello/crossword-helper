# The left and right panes can be made wider or narrower

2026-12-25. Written before the tests and the code, which come from separate contexts.

**Asked.** The owner, while building a 21x21, 2026-12-25 23:09: "would be nice to be able to adjust the width of the left and right panes".

**What they are, seen in the running page.** The left pane is the tool rail (tools, `VIEW`, `GRID`). The right pane is the column in which
every tool opens; the `Theme` and `Assistant` panels lie over it. Their widths are written in the styles: 112 and 460 pixels, or 92 and 380 in a
window 1200 pixels wide or less, and 450 for the two panels on top, whatever the window. The grid keeps its size, so a 21x21 is a little
wider than its place in a window of 1440 pixels. Where the place is much narrower than the grid, the grid's first columns are cut off and no
scrolling reaches them.

## What must be true

1. **Two lines to drag.** On the edge between the left pane and the grid, and on the edge between the grid and the right pane, there is a
   line to drag. Each is a `separator` with `aria-orientation` `vertical`, reached with the Tab key, named `Width of the left pane` and
   `Width of the right pane`. `aria-valuenow`, `aria-valuemin` and `aria-valuemax` are the pane's width and its limits, in whole pixels.
2. **Dragging.** The line follows the pointer (pointer events, main button only). Dragging the left line 40 pixels to the right makes the left
   pane 40 pixels wider; dragging the right line 40 pixels to the left makes the right pane 40 pixels wider. The width changes during the drag,
   not only at its end. After the pointer is released or the drag is cancelled, moving it changes nothing. A press without a move changes
   nothing and keeps nothing.
3. **Keys, on a focused line.** `ArrowLeft` and `ArrowRight` move the line 16 pixels that way: `ArrowLeft` on the right line makes the right pane
   16 pixels wider. `Home` gives the pane its smallest width, `End` its largest. `Enter` gives the standard width back. No other key is taken.
4. **Double click** on a line gives that pane its standard width back.
5. **Standard widths** are today's: 112 and 460, or 92 and 380 when the window is 1200 pixels wide or less. A pane that was never changed, or was
   given back its standard width, follows the window over that limit.
6. **Limits.** The left pane is 92 to 240 pixels wide. The right pane is at least 320, and at most what leaves the grid 320 pixels: the window's width,
   less the left pane, less 320 (but never under 320). In a window of 1440 pixels with the left pane at 112, that is 1008. Widening the left pane
   makes a right pane that is at its largest give way.
7. **Kept.** Each width is remembered in the browser and is there after a reload, for every grid: `crossword_left_pane_width` and
   `crossword_right_pane_width` in the browser's storage, a number, or `null` for the standard. Anything else found there, a negative number or a
   text for example, counts as the standard.
8. **A narrower window** shows a kept width only as wide as the limits allow then, and does not forget it: the window made wide again shows the
   kept width again. This happens as the window changes, without a reload.
9. **`Theme` and `Assistant`** are as wide as the right pane, before and after a change, and the right line can be dragged while one of them is open.
10. **Nothing else changes.** A drag or a key on a line does not change the grid, its selected square, the open tool or `Undo`.
11. **The whole grid can be reached** by scrolling, however narrow its place is.

For the tests: the element `.xw-app` carries the two widths as the style properties `--xw-left-pane` and `--xw-right-pane` (`112px`), which the
columns and the two panels read. Points 9 (the drawing) and 11 are layout, which jsdom does not have: they are tried in a real browser.

## Added after the review (2026-12-26)

12. **What moves nothing on screen changes nothing that is kept.** A key that cannot move the line (`ArrowLeft` or `Home` on a left line already at
    92, `ArrowLeft` or `End` on a right line already at its largest) leaves the kept width as it was, `null` included. So does a drag that ends
    where it began, and one that only pushes against a limit the pane is already at. Example: 900 is kept, the window is 1000 wide and shows 588;
    `ArrowLeft`, or a drag 40 pixels to the left, or one pixel to the right and back, leaves 900 kept, and the window made 1440 wide shows 900.
    Example: a left pane never changed, in a window of 1200, `ArrowLeft`; the window made 1440 wide shows 112.
13. **Keys with Ctrl, Cmd or Alt** on a line are not taken: nothing moves, and the browser's own action is not prevented. A key that is taken
    (point 3) has its default action prevented, also where the line cannot move.
14. **A drag ends** also when the line loses the pointer without a release (`lostpointercapture`).
15. **Above and below.** The `Name this grid` prompt lies above the lines: in the styles, the `z-index` of `.xw-save-prompt` is greater than that of
    `.xw-pane-divider`, which is greater than that of the `Theme` and `Assistant` panels.
16. **The lines can be seen at rest**: a small grip in the middle of each. On a left pane too narrow for both, `Symmetry` and `Fill check` show the word
    without its icon. Both are tried in the browser.

17. **One drag follows one pointer.** While a line is dragged, another pointer (a second finger, with its own `pointerId`) pressed, moved, released,
    cancelled or lost on the same line changes nothing: the pane follows the first pointer, from where that one began, until it is released,
    cancelled or lost. After that, a new press starts a new drag, whichever pointer it is. (Greptile on #246, 2026-12-26.)

## Defaults taken

The mechanics were left to the session. Not asked for and not built: hiding a pane, a size control for the grid, widths kept per tool or per
grid. In a window 768 pixels wide or less `Theme` and `Assistant` cover the page as today and there is no line to drag.
