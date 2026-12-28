# Autofill a grid

## Goal

Let the app fill the empty squares of your grid with words from your word lists, then keep or discard the
result. Autofill is known to be imperfect: it can finish with entries that are not valid words, and some
settings can stop without changing the grid. This page shows how to run it and read what comes back.

![Diagram: start autofill, keep or reset the result, verify, clean the flagged letters and run again](../images/diagram-autofill-loop.svg)

## Prerequisites

- A grid with black squares set and any words you want to keep already typed or placed
  ([Set up the grid](set-up-the-grid.md), [Add theme words](add-theme-words.md)).
- At least one word list ticked (`Comprehensive Dictionary` is ticked by default).

## Steps

### 1. Open Autofill and review the options

Click **Autofill** in the left rail. The heading shows how many slots are still empty (a slot is one across or
down entry; a slot with some letters but not all of them still counts as empty). Leave the options on their
defaults unless you have a reason to change them:

![The Autofill panel with its options](../images/autofill-options.png)

*The Autofill panel, here with Timeout set to 1 min. Lists you upload join Demo Words under Custom.*

| Option | What it does | Default |
|---|---|---|
| `Algorithm` | `Repair (Recommended)`, `Hybrid (Beam + Repair)`, `Beam Search`, `Classic CSP` | `Repair (Recommended)` |
| `Timeout` | How long a run may take: 1, 2, 5, 10 or 30 min | 5 min |
| `Min Score` | Minimum word score the fill may use, 0 to 100 in steps of 10 | 30 |
| `Adaptive mode` | [?] Lets the fill add black squares when it gets stuck; a `Max adaptations` slider (1 to 5) appears | off, 3 |
| `Partial fill` | [?] Stops when stuck instead of backtracking hard | off |
| `Cleanup invalid words` | [?] After the fill, removes invalid words while keeping letters shared with valid crossing words; of a word that stands twice, clears the copy the fill placed, never one you typed | off |
| Word Lists | Which lists the fill may take words from; under **Custom**, a ticked list can be made the `Priority theme list` | `Comprehensive Dictionary` |

Use `Repair (Recommended)`. The README warns that with `Beam Search` or `Classic CSP` a run can stop with the
grid unchanged and no red cell (see [Known Limitations](../../../README.md#known-limitations)).

[?] *The descriptions of `Adaptive mode`, `Partial fill` and `Cleanup invalid words` come from the command-line
tool's help text; their effects were not measured for this page.*

Raising `Min Score` limits the fill to higher-scoring words but makes a complete fill harder; at the top of
the scale a run on an open grid fills almost nothing.

### 2. Start the run

Click `Start Autofill`. The button is greyed out, with a hint under it, when no word list is ticked
(`Select at least one word list`) or when there is nothing left to fill (`The grid is full. Empty the fill or an
area to run autofill again.`; see [Start a second fill](set-up-the-grid.md#start-a-second-fill-from-your-theme-words)
and [Empty the area](fill-an-area.md#empty-the-area-first)). It is only shown while no result is open: after any outcome, click `Reset` before you start another
run.

While it runs, the grid shows `Editing is paused while autofill runs.`, and the panel shows a progress bar
and `Pause` and `Cancel` buttons. Wait for it to end, or click `Cancel`. While `Pause` reads `Pausing…`,
`Cancel` is greyed out [?].

To stop a run and carry on later, click `Pause`. The button reads `Pausing…` until the run reaches a point
where it can save its progress, then the panel shows `Paused at N/M slots.` with `Resume`, `Discard`, and
`Keep partial fill` if the run had made progress [?]. `Resume` carries on from where the run stopped, using
the options now set in the panel, with one exception: a run paused under `Classic CSP` carries on as
`Classic CSP` from its saved position, whatever `Algorithm` now says. A run paused under any other algorithm
starts the algorithm now selected again from the paused grid [?]. `Discard` throws the paused run away. A run
started in adaptive mode cannot be paused, so `Pause` stays greyed out for it.

If a resumed run does not start, fails or is cancelled, the panel goes back to the paused run, with
`Resume did not start: …`, `Resume failed: …` or `Resume cancelled.` followed by `The paused run is still
saved.`, so you can resume again or discard it. If the paused run's saved state is gone, the resume fails
like any run instead [?].

If you change the grid while a run is paused, `Resume` is greyed out with a note: a resumed run would not
see your changes. Click `Discard` and start a new run instead [?].

![Autofill running: the grid paused, a progress bar, and Pause and Cancel buttons](../images/autofill-running.png)

### 3. Read the result

The panel ends with one of these outcomes:

| Message | What happened | What you can do |
|---|---|---|
| `Successfully filled N/M slots!` | The fill completed with valid words; it is already in the grid | Click `Reset`, then carry on |
| `Filled N/M slots — K entries may be invalid or repeated (use Verify Words to check for invalid ones)` (or `some entries may need review` in place of the count) | Every square is filled, but some entries are not in the word list, or stand in the grid twice (`Verify words` does not flag those) | `Keep fill`, or `Reset` |
| `Partial: N/M slots (P%).`, then [why](#why-a-run-left-squares-empty) | The run ended with squares still empty | `Keep partial fill (N/M slots)` if offered, or `Reset` |
| `Nothing was filled (0/M slots).`, then [why](#why-a-run-left-squares-empty) | The run completed no entry | `Keep partial fill (0/M slots)` if offered, or `Reset` |
| `Autofill could not fill around the highlighted letters.`, then [why](#why-a-run-left-squares-empty) | Squares are still empty, and letters the run could not work around are marked red | `Keep partial fill (N/M slots)` if offered, or `Reset`, then change the red letters |
| `No word fits the highlighted letters.` or `The selected word lists have no words of length N.` | The run could not start usefully: a pattern fits no word in the chosen lists | Change the highlighted letters or tick another list |
| `Cancelled by user` | You clicked `Cancel` | `Reset`; a `Keep partial fill` offer may appear if the run had made progress [?] |
| `No solution found` | The run found no fill | `Reset` [?] |
| `Autofill failed`, or the message the backend gave | The run failed | `Reset` [?] |
| `Lost contact with the autofill run.` | The app lost its connection to the run | `Reset`, then run again [?] |
| `Paused at N/M slots.` | You clicked `Pause` | `Resume`, `Keep partial fill` if offered, or `Discard` [?] |
| `Resume did not start: …`, `Resume failed: …` or `Resume cancelled.`, then `The paused run is still saved.` | A resumed run did not start, failed, or you cancelled it; the paused run is kept | `Resume`, `Keep partial fill` if offered, or `Discard` [?] |
| `Autofill was paused outside the app.` | Someone paused the run from the command line | `Resume`, `Keep partial fill` if offered, or `Discard` [?] |

[?] *Rows marked `[?]` are read from the app's code (`src/hooks/useAutofillMachine.js`) and were not reproduced
for this page.*

#### Why a run left squares empty

The message ends with one of three reasons. Only the last says that the grid cannot be filled:

| The message says | What to try |
|---|---|
| `The time limit ran out, which proves nothing: a fill may still exist.` | A longer `Timeout`, another `Algorithm`, a lower `Min Score` or another word list |
| `Autofill stopped before its time limit. It does not try every word, so a fill may still exist.` | Another `Algorithm`, or `Repair` again; then a lower `Min Score` or another word list |
| `No fill exists for the grid as it stands, with these word lists at this minimum score: an entry has no word left that fits. Change the grid, lower Min Score or tick another word list.` | What the message says. A longer `Timeout` will not help |

Only `Classic CSP` says that no fill exists, and not every time that is so. The proof is about the grid as it
stands, every letter in it included. `Repair` may change letters that an earlier fill put there, so it can
still fill such a grid.

`Keep partial fill` is offered only when the run put a letter in an empty square. So `Partial: …` can come
without it, because `Repair` counts the entries you had typed, and `Nothing was filled` can come with it, when
the run wrote letters without completing an entry.

For the outcomes with a `Keep` button, the grid keeps showing the state from before the run until you click
`Keep fill` (or `Keep partial fill`). `Reset` closes the result without taking the fill.

![The Autofill panel after a run, with Keep fill and Reset](../images/autofill-result.png)

*A filled-but-unverified outcome. The grid behind it still shows the pre-run state until you click Keep fill.*

Autofill does not change letters you typed or theme words you locked.

### 4. Check what you kept

Click `Verify words` in the top bar. Entries that are not in the word list are flagged and listed in a
message; see [Check and clean a grid](check-and-clean-a-grid.md). `Verify words` and `Clean grid` use the
lists ticked in Word Lists (the `Comprehensive Dictionary` by default, and when none is ticked) and the grid's
[theme list](use-your-own-word-lists.md#6-the-theme-list). Words that come only from another list you left unticked are flagged, and
`Clean grid` would blank them. To run again, click `Reset`, empty some squares if the grid is full, and click
`Start Autofill`; results differ from run to run.

## Final Result

The grid is filled (or partly filled) with your choice of result kept, and `Verify words` tells you which
entries to look at again.

## Next Steps

- Fill one part only, with a choice of fills: [Fill an area](fill-an-area.md).
- Remove or fix invalid entries: [Check and clean a grid](check-and-clean-a-grid.md).
- Every autofill control and its default: [Web app reference](../reference/web-app.md).
