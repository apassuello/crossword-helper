# Save, reopen and recover your work

## Goal

Keep a grid so you can come back to it, get it back after closing or reloading the tab, and step back from a
mistake. These steps apply to the web app.

![Diagram: saved grids live in the browser, exports in the downloads folder, word lists in the project folder](../images/diagram-where-things-live.svg)

## Prerequisites

- The app is running and you have a grid open ([Set up the grid](set-up-the-grid.md)).

## Steps

### 1. Save the grid under a name

Click `Save grid` in the top bar. A prompt titled `Name this grid` appears with a suggested name (for example
`11×11 2026-10-29 13:53`). Edit the name if you like and click `Save` (or press `Cancel`, or `Escape`, to
close the prompt without saving).

![The Name this grid prompt under the Save grid button](../images/save-prompt.png)

If the grid already had a name and you type a different one, the app saves a new grid under the new name and keeps
the one under the old name as it was last saved: the grid you go on editing is the new one. To have your latest changes under
both names, save under the old name first, then under the new one. The first name you give a grid that
still has its suggested name only replaces that name, unless [a full grid is kept](#a-full-saved-grid-stays-full).

If another saved grid already has that name, the app asks `Replace the saved grid named "<name>"?`. Click
`Replace` to overwrite it, or `Cancel` and choose a different name.

The prompt stays open if the app saves by itself in the meantime, even when that save makes a new grid to
[keep a full one](#a-full-saved-grid-stays-full). If you have typed nothing, the box then shows the new grid's name, such
as `First version (2)`, and `Save` asks nothing. A name you typed stays in the box, even if you typed it back to what it
was; if it is the full grid's name, `Save` asks to replace the full grid, and `Cancel` keeps it.

After a save, the label beside the button reads `saved locally · just now`, then ages (for example
`saved locally · 1m ago`).

The app also saves your grid by itself, about 30 seconds after you start editing (the delay is `AUTOSAVE_MS`
in `src/hooks/useSaveMachine.js`), and [when you leave the page](#what-is-saved-when-you-leave-the-page). While
changes are waiting the label reads `unsaved changes`, then `saving…`, then `saved locally · just now`; if a save fails
it reads `offline — will retry`. It also reads `unsaved changes` for a grid that is in no saved grid: one you have just
imported, or one whose save you deleted. The app writes over the saved
grid you have open, except when [it keeps a full one](#a-full-saved-grid-stays-full). To keep a version as it is
now, save it, then save it again under a second name: your changes then go to the second one.

Saved grids are stored in your browser's local storage. They are not files in the project folder. [?] *Browser
storage is per browser, so they should not appear in another browser or on another computer, and clearing the
site's data removes them; this is general browser behaviour and was not tested here.* To keep a copy outside
the browser, [export the grid](import-and-export-grids.md).

#### A full saved grid stays full

A grid is full when every white square has a letter. A full saved grid is never saved over by a grid with an empty
square. Your changes go to a new saved grid instead. This holds for `Save grid` and for the app's own saves, and
however the squares came to be empty: with `Backspace`, `Clean grid`, [emptying the fill or an
area](set-up-the-grid.md#start-a-second-fill-from-your-theme-words), `Undo`, or a black square turned white. A
message says:

`"First version" stays full. Your changes are now saved as "First version (2)".`

`First version` is as it was, and you go on with `First version (2)`. `Undo` still works: what it brings back is
saved in `First version (2)`.

- The new grid takes the first free number. When the same happens to `First version (2)`, you get
  `First version (3)`.
- A full grid that still has its suggested name stays under it, and the new one gets a new suggested name. If another
  grid already has that name, you get the old name with a number.
- If you type a different name at `Save grid`, the new grid takes that name. You then get the message only if the
  full grid still had its suggested name.

What the rule does not do:

- It keeps only a grid that was full when it was last saved. A grid with an empty square is still saved over in
  place, whatever you erase from it.
- A letter you turn into a black square, or replace with another letter, leaves the grid full, so it is saved in
  place.
- When you leave or reload the page, the full grid is kept too, but no message says so.
- The app saves about 30 seconds after your first unsaved change. A word you erase and type again before then makes
  no second grid.
- It does not protect another saved grid that you choose to `Replace`, full or not.

To be rid of the full grid, [delete it](#3-delete-a-saved-grid).

#### What is saved when you leave the page

When you leave, close or reload the page, the app saves the grid on screen if you have changed it since the last save.
It also saves a grid that is in no saved grid, even if you changed nothing: one you imported, or one whose save you
deleted. If you gave it no name, it gets a suggested one.

- A new or imported grid with nothing in it is not saved: no letter, black square, clue or theme words.
- A saved grid that you opened only to look at stays as it was.
- If the browser's storage is full, nothing can be saved at that moment, and no message says so. While the label reads
  `unsaved changes`, click `Save grid` first if you want to be sure.

### 2. Reopen a saved grid

In the **Grid** tool, under **Saved grids**, click `Open saved`. Each saved grid is listed with its size and
save time, and `Open` and `Delete` buttons. Click `Open` on the one you want. If the current grid has
content, the app asks `Replace the current grid? Unsaved changes are lost.` first.

![The Grid panel with the saved grids listed under Open saved](../images/saved-grids.png)

### 3. Delete a saved grid

In the same list, click `Delete`. The app asks `Delete "<name>"?`; click `Delete` to confirm.

If it is the save of the grid you have open, the grid stays on screen, and the label reads `unsaved changes`. The app
saves it again, as a new saved grid with a suggested name, about 30 seconds after your next edit or when you leave the
page. To be rid of both, open another grid or start a new one.

### 4. Recover after a reload

When you reload the page, the app reopens your most recent save and shows a banner: `Restored "<name>" (saved
<time>)`, with `New grid…` and a dismiss `×`. `New grid…` dismisses the banner and opens the Grid tool;
it does not clear the grid by itself. To get an empty grid, click `11×11`, `15×15` or `21×21` under `New grid` and confirm
with `Replace`.

![The Restored banner above the grid after a reload](../images/restore-banner.png)

*After a reload: the banner above the grid names the save it restored.*

Only one save is restored automatically: the newest one the app can read. If the newest is damaged, the next
older one is restored instead. All your saves are still in `Open saved`.

A grid you imported and did not change is the newest save after a reload, because [leaving the page saved
it](#what-is-saved-when-you-leave-the-page).

After the app has [kept a full grid](#a-full-saved-grid-stays-full), the newest save is the new grid, so that is
the one reopened. The full one is in `Open saved`.

### 5. Step back from a mistake

Click `Undo` in the top bar, or press `Cmd+Z` (`Ctrl+Z` on Linux); `Redo` is `Cmd+Shift+Z`. [?] *The README
describes undo as one step per letter, with a placed word, `Apply All Best Placements`, a clean or a finished
autofill each undoing as one step, and as not reaching back across starting a new grid, importing or opening a
saved grid; this was not re-tested for this page.*

## Final Result

The label by `Save grid` reads `saved locally · just now`, and the grid appears under `Open saved`.

## Known problems

If the browser's storage is full, a save fails with `Could not save: browser storage is full. Delete a saved
grid or export this one.` Other save and restore edge cases are listed under "Known Limitations" in the
[README](../../../README.md).

## Next Steps

- Export a copy you can print or re-import: [Import and export grids](import-and-export-grids.md).
- All controls: [Web app reference](../reference/web-app.md).
