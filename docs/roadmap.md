# Roadmap: construction workflow

**Status (2026-12-08): proposed by Claude, not ruled by the owner.** The goal is the owner's, signed. The
milestones, their order and every item under them are a first attempt.

**What this document answers**

- What is the goal, and when is it met?
- Which milestones lead there, and what can the constructor do after each?
- What does each milestone hold, as far as that is known today?
- What is left for after the goal?

Scope, context, options and components are in the
[construction-workflow design](superpowers/specs/2026-12-08-construction-workflow-design.md). The reason for the
order is [ADR-0005](adr/0005-milestones-follow-the-workflow.md). What milestone 1 must do, slice by slice, is in
its [specification](superpowers/specs/2026-12-11-milestone-1-theme-set-design.md).

## Goal

**[SPEC]**

A theme idea becomes a puzzle ready to submit without leaving the app, at 15x15 and 21x21, and at every stage
on the way the app either does the work or helps the constructor do it
([ADR-0001](adr/0001-one-workflow-from-theme-idea-to-ready-to-submit.md),
[ADR-0002](adr/0002-automate-where-guaranteed-assist-otherwise.md)).

The goal is met when milestones 1 to 5 are done. Each milestone holds at both sizes.

## Milestones

**[NOTE]** Proposed by Claude; see the status line at the top.

The items are capabilities, named as in the design's options section. An item marked "extent open" is in the
milestone, but how far it goes is not yet specified. The options tables also mark smaller rows with a
milestone and "extent open"; those belong to that milestone and are not repeated here. Until its milestone
lands, a stage works as it does today. Where an unticked item carries a "Delivered" line, that part is on
`main`, and its "Open" line says what is left.

### Milestone 1: A theme set

Stages: target and constraints; theme and theme entries.

Afterwards you can go from an idea to a set of theme entries whose lengths pair, with one set of limits in
force for the grid's size.

- [x] Venue profile: the limits every later check reads, one set per size
      ([ADR-0006](adr/0006-the-venue-profile-is-one-set-of-limits-per-size.md)).
- [x] Theme workbench: hold more candidates than needed, see each one's normalised form and length, see which
      pair by length and which are orphans, prune, and hand the set to placement. The set is saved with the grid.
- [x] Revealer, title and an optional unpaired centre entry, kept with the set.
- [x] Theme helpers: candidates by pattern from the word lists, alternates of a needed length, the theme's size
      against the guidelines.
  - Delivered: `theme find` searches the word lists for entries that hold a word, at the start, at the end or
    anywhere, and `--length` keeps the entries of a needed length; fixed-length patterns stay with the
    `pattern` command. The optional theme assistant is a chat in the app: a proposal the model has run
    through the CLI's theme report shows as a row with its length and its partners, and a click adds it to
    the set. The buttons Check, Expand, Repair and Prune send the usual requests, and the assistant has
    notes on a theme's size and on its freshness, each seen at work with the real model on 2026-12-22
    ([specification](superpowers/specs/2026-12-13-theme-assistant-design.md),
    [plan of the chat](superpowers/plans/2026-12-17-theme-assistant-chat-plan.md)). The Theme panel counts the
    theme's letters and shows what published guides ask for at the grid's width, 15 and 21 among them, with no
    verdict, since the guides differ (Decision 34 of the
    [milestone-1 specification](superpowers/specs/2026-12-11-milestone-1-theme-set-design.md)).

### Milestone 2: A grid you can trust

Stages: placing theme entries; black squares; testing the grid.

Afterwards you can place the theme and build the blocks while the app shows at once what can no longer be
filled.

- [x] Placement suggestions moved into the CLI, where the project rule puts crossword logic.
  - Delivered, after a dry run of one 15x15 on 2026-12-18: places that leave entries under three letters rank
    last, parallel entries are kept apart where they fit and spread over the grid, theme entries run across
    by preference, and "Apply All Best Placements" says how many went in, what it skipped and what
    it left ([plan](superpowers/plans/2026-12-18-counts-area-fill-placement.md), part C).
  - Delivered too: the `theme suggest`, `theme place` and `theme short-entries` commands do the work and the routes
    call them. The request carries the grid and the set with its marks, so the entry marked `Centre` is offered the
    centre place first and two entries of one length are offered places that face each other.
- [x] A placed entry's partner slot follows; theme entries are protected from edits.
  - Delivered: a placed theme letter is locked, and typing, Backspace, Delete and the black-square toggle
    leave a locked cell as it is and say why. A word typed by hand is marked as a theme word with `Cmd+L` or a
    button under the grid: the whole word is locked and joins the theme set. The same action unmarks it. The
    black square at either end of a marked word stays black, so the word cannot grow: `Space`, Shift-click and the
    assistant's `Make these changes` all leave it, and each says why (#206).
  - Delivered too: after one theme word goes in, the place a half turn puts it on is lit and a line under the grid
    offers the entries of the set that fit there; a click places one. The `theme partner` command does the work
    ([CLI reference](specs/CLI_SPEC.md)).
  - Ruled out, 2026-12-19: leaving out placements by the proof
    ([why](out-of-scope/theme-placements-left-out-by-the-fill-proof.md)).
- [x] The theme set's short entries placed once the black squares are in.
  - Delivered: at the foot of the Theme panel, `List where they fit` lists each entry of the set that is not on
    the grid with every open entry of its length whose letters agree, and the words each crossing entry would
    still have with the word written in. A place where the app finds a dead end is flagged and listed last, and
    one that would finish a crossing entry as letters no list holds says so; nothing is hidden. Pointing at a
    place shows the word on the grid, and `Place` writes and marks it with no black square added. In the Search
    panel the set's words that fit the selected entry come first, marked `theme`. The `theme fit` and
    `rank-words` commands do the work.
  - Delivered too: with the box beside the line under the grid ticked, the list judges and counts at its minimum and
    short-entry cut-off, the figure at any score beside each count where they differ.
  - Delivered too: for one word of your choice, in the theme set or not, `Where does a word fit?` in the Search panel
    lists the entries it fits, searches the corners for each place with no dead end, so long as its time lasts, and
    names a corner that has no fill with the word there. `List where they fit` searches no corners. `theme fit --word`
    does the work ([plan](superpowers/plans/2026-12-25-places-for-a-word.md)).
  - Set aside, 2026-12-22: a word is placed one click at a time
    ([why](out-of-scope/theme-short-entries-placed-in-one-go.md)); the area fill does not
    try the set's words first ([why](out-of-scope/area-fill-trying-the-theme-set-first.md)).
- [x] Forced blocks: the blocks that the ends of theme entries force, with their partners.
  - Delivered: applying a suggested placement writes the black squares at the entry's ends and their
    mirror squares (`apply_checked_placement` in `cli/src/core/theme_place.py`). Pointing at the
    suggestion shows the entry and those squares on the grid first.
  - Delivered too: marking a typed word that stops short of its entry writes the same squares. With `Symmetry` on,
    marking a whole entry adds the mirror square that a black square at its end lacks, and where it cannot the word is
    marked all the same, with the reason. The `theme place` command, with `--mirror-ends` for the second case, does the
    work ([CLI reference](specs/CLI_SPEC.md)).
- [x] Know-how for the first steps: where theme entries go, how to start and continue the black squares, what to change when
      nothing fits.
  - Delivered, in the optional assistant: every message carries the grid's state in words (counts against the usual
    maximums, where each theme word stands, the entries with the fewest words left, the rows), with the squares you
    have marked and the entry you have selected, counted at the minimum score of the box under the grid when it is
    ticked, and the page shows under each message what was sent with it; the
    buttons `Place theme` and `Black squares` send the usual requests. A black square it proposes has first been
    tried on a copy of the grid, and one click adds the tried squares with their mirror squares. It can also try opening black squares that are in the grid, so a move is
    tried and made the same way, and the check's own verdict on the try is shown beside the button, with the entries under
    three letters and a grid in two pieces when the try has them. Pointing at the tried squares draws them on the grid.
    The `grid-report` command does the work ([specification](superpowers/specs/2026-12-13-theme-assistant-design.md),
    Decisions 48 to 50).
    Also delivered with the state: a button's message carries its note, the effort is `high`, the conversation is
    cached for an hour, and the page shows what the conversation has cost so far (Decisions 51 to 53, same
    specification).
  - Delivered too, in the optional assistant: it tries places for theme words on a copy of the grid before it names one. A
    card for each shows the words left at each crossing, and `Place` or `Place all` writes what was tried. It can look up
    the theme words not on the grid with their places
    ([plan](superpowers/plans/2026-12-22-assistant-five-pieces.md), section C; Decision 60 of the same specification).
    The model's thinking shows while it works (section B of the plan). The line at the top of the assistant's panel names
    the next step without a key, and `Ask` asks the assistant about it (section A; Decision 58).
  - Tried, 2026-12-23: one invented 15x15 with three theme words went from this advice to a full fill in the app, with the
    real model, at a minimum score of 50 (section D of the plan). The advice placed the theme, built the black squares,
    moved some of them, and filled the grid area by area. Three areas were proved to have no fill on the way, and the ways
    out led on each time.
  - Open: one theme and one full fill, at 15x15 only; 21x21 is not tried. The app looks for no move by itself. The line on
    a grid in two pieces is held by tests only, and the real model has not yet looked up the places of the theme words not
    on the grid. Without the assistant the app gives, of this, only the line that names the next step and, under the grid,
    the current step and the next one ([plan](superpowers/plans/2026-12-26-procedure-visible.md)).
  - The [design for the assistant while building the grid](superpowers/specs/2026-12-21-assistant-while-building-design.md)
    sets out the slices (its section 5); the six that belong here are delivered. Not ruled (its section 4): the model, and
    whether "all the word lists" meant the lists that are not ticked.
- [x] A live signal on every edit: a proof that no fill exists, naming the dead slots, and a plain "not
      decided" when it could not tell in time.
  - Delivered: half a second after an edit, the first entry the proof leaves without a word turns amber, and
    a line under the grid names it and up to three placed words whose removal would free it. One dead entry
    is shown at a time: freeing it can reveal another. When the proof finds nothing the line reads "No dead
    end found.", and after an error or five seconds "Not checked." Once the black squares are
    in, each corner is then searched for a fill of its own, and the line names one that has none, or that was
    not settled in time ([plan](superpowers/plans/2026-12-25-corner-check.md)). A box beside the line, off at first, makes it
    count only the words of the Autofill tool's `Min Score` or more, and the line then names the score. When letters
    made the dead end, the square after whose letter no fill exists turns red
    ([design](superpowers/specs/2026-12-22-red-square-and-letters-design.md), section 4), and the line names up to
    three black squares that would free the grid (section 5). When there is no dead end, a second line gives the letters
    the selected empty square can hold (section 6). The
    `check-fill` command does the work
    ([plan](superpowers/plans/2026-12-17-milestone-2-core.md)). The earlier ruling that kept the proof out
    of the app is lifted for this check; see the design's "Not yet specified".
- [x] Option counts drawn on the grid, and a jump to the most constrained slot.
  - Delivered: when the proof finds no dead end, each open entry with fewer than 100 words left shows that
    count in its first cell, a count of 1 in the accent colour. The rail's "Tightest" line names the open
    entry with the fewest words left, and a click selects it. The counts come in the `check-fill` command's
    answer, with the proof ([plan](superpowers/plans/2026-12-18-counts-area-fill-placement.md)). While the
    grid has a dead end no count is shown. With the box beside the line under the grid ticked, the counts are of
    the words of the Autofill tool's `Min Score` or more. A count is not a promise that the entry can be filled.
- [x] Live counts against the venue profile.
  - Delivered: the rail beside the grid shows the words, the black squares and the three-letter words as
    the grid changes, each against the usual maximum for the grid's size where the size has one, and in the
    warning colour when over (`GridValidator.limit_counts`). A word is an entry of three letters or more.
    A warning line appears when one of the three goes over its maximum (`GridValidator.limit_warnings`).
- [x] Repair moves: swap two theme entries of equal length, flip the grid.
  - Delivered: under `Repair moves` in the Grid tool, the selected marked theme word changes places with another of its
    length, and the grid is mirrored top to bottom or left to right. Clues go with their entries, and one Undo takes a
    move back. A swap that would change a letter of a typed or marked word is refused, and so is a flip that would turn
    a full entry backwards; the message names the entries. Neither flip works on a full grid, since each keeps words
    readable in one direction only ([plan](superpowers/plans/2026-12-22-swap-and-flip.md)).

### Milestone 3: Fill with help

Stages: filling; review of the full grid.

Afterwards you can fill region by region from ranked candidates, and be led out of a dead end.

- [x] Candidates for a slot, ranked by quality and by what each leaves the crossing slots; candidates proven
      dead removed; letters every candidate shares shown; what a choice would force elsewhere shown.
  - Delivered: selecting an entry lists the words that fit it at the top of the Search panel, by the list's
    score in steps of ten and then by the room each word leaves its crossing entries; a click puts the word
    in. The words that would block the grid are left out, and a line says how many. The theme set's words
    that fit come first, marked `theme`,
    when the app finds no dead end with the word written in; a set it cannot read is left out, and a line says so.
    The `rank-words` command does the work ([plan](superpowers/plans/2026-12-17-milestone-3-core.md)).
    With the box beside the line under the grid ticked, the list and its `leaves N` count only the words of the
    Autofill tool's `Min Score` or more, and the theme set's words come first whatever their own score.
  - Delivered too: the list holds only words that were tried (Decision 7 of the
    [milestone-3 design](superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md)). When the time for
    the trials runs out, a line says how many were tried, kept, would block and are not tried yet, and
    `Check more` goes on from there.
  - Delivered too: in a rectangle marked on the grid from the Search panel, with no key and no model, the list for an
    entry in it opens with the words that have a fill of the area behind them, and says when they are all of them.
    Pointing at one shows one fill it allows. When they are all of them, the letters they share show in grey.
    `search-area --differ-in` does the work ([CLI reference](specs/CLI_SPEC.md)).
  - Open: the theme set's words in a marked area, which the block leaves aside and says so; the letters every candidate
    shares, outside a marked area; the letters a word forces in every fill
    (the last two set aside by the owner on 2026-12-22,
    [milestone-3 design](superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md), section 8).
- [x] Autofill in small leaps: one region on request, several alternatives, accept or reject
      ([ADR-0004](adr/0004-autofill-is-a-helper-inside-stages.md)).
  - Delivered: in the Autofill tool, `Choose an area` and a drag mark a rectangle, and up to three fills of it
    show in grey as they are found; `Accept` writes one as a single undo step. The `fill-area` command does
    the work ([plan](superpowers/plans/2026-12-18-counts-area-fill-placement.md), which holds the timings).
  - Delivered, in the optional assistant: `Choose an area`, then `Fill this area`. The `search-area` command finds up
    to three whole fills of the area's entries in ten seconds at most, or proves that there is none; the assistant
    steers it and says which fill it would take; a click on a card writes it
    ([specification](superpowers/specs/2026-12-13-theme-assistant-design.md), Decision 56).
  - Open: on a grid already filled by hand the default algorithm can take over a minute for one corner, and
    no algorithm is best everywhere; not tried at 21x21. The assistant's search can run out of time on a wide area, and
    has been tried with the real model on two invented patterns only, one of them to a full grid.
- [x] Word verdicts that last: reject a word for good, approve one, change a score
      ([milestone-3 design](superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md), section 6).
  - Delivered: a `never` beside a word in the list for an entry, in the `Review` list and on an area fill's cards
    rejects it for good; `My verdicts` in the Lists tool takes it back, and takes a typed `WORD;N` to approve a word or
    change its score. Every command that reads word lists reads `My verdicts` first
    ([guide](user-guide/how-to/reject-a-word.md)).
  - Open: `Verify words` and `Clean grid` do not read `My verdicts`; approving a word and changing its score have no
    control beside the word.
- [x] A guided walkback from a dead end that names the slots causing it
      ([milestone-3 design](superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md), section 5: the entries
      named are those whose word, taken back, frees the area).
  - Delivered, in the optional assistant: when `Fill this area` ends with no fill, the search goes on by itself and tries
    what would free the area, one change at a time: a finished word taken back, a black square with its mirror, a lower
    minimum score, and a theme word only when no other word and no black square does it. Each way that works is a card
    that shows its fill on the grid; a word and a black square have a button that makes the change as one undo step.
    `search-area --ways-out` does the work ([CLI reference](specs/CLI_SPEC.md)).
  - Open: after a search that ran out of time no way out is tried. Never tried: two changes at once, a word that does
    not cross the area, a black square outside it. The assistant may propose such a square, but cannot search the area
    with it in the grid. Not run at 21x21, nor on an area crossed by many finished words.
- [x] Review list: every entry with its score, worst first; duplicates; obscure entries that cross.
  - Delivered: the `Review` tool of the rail lists the finished entries, those in no ticked list first, then by
    score, lowest first, theme entries last, and above them each word the grid uses twice; a click selects the
    entry. It is asked for when the tool opens and on `Review again`, never by an edit, which greys it. The
    `review` command does the work ([CLI reference](specs/CLI_SPEC.md)).
  - Delivered: above the finished entries, a line for each square where two obscure entries cross; a click selects the
    square. An entry is obscure when no ticked list holds its word, or a list's own score for it is under 40; a theme
    entry never is ([milestone-3 design](superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md),
    section 8). Shared word parts moved to Future Considerations on 2026-12-22.

### Milestone 4: Ready to submit

Stages: clues; checks and test-solving; submission.

Afterwards you can run one final report, test-solve in the app, and export the venue's format.

- [x] Clue checks: every entry clued, no clue contains its answer.
  - Delivered: the `Clues` panel says how many entries have no clue, how many clues contain their answer and how
    many wait for letters, with a button to the next of the first two, and marks each flagged row; the printable
    puzzle's export names the flagged clues. Nothing is refused. `clues check` does the work
    ([CLI reference](specs/CLI_SPEC.md#clues-check), [plan](superpowers/plans/2026-12-22-clue-checks.md)).
  - Not in this line: clue length. A clue that uses another entry's answer is
    [set aside](out-of-scope/clue-using-another-entrys-answer.md).
- [ ] A fact-check list: the clues that hold something to verify.
- [ ] One pre-submission report: every automatic check and the grid's statistics against the venue profile.
- [ ] Test-solving: a solve mode in the app, a file or page for a test-solver, or both. Which: open.
  - Delivered: a page for a solver. `Export` writes a puzzle page (empty numbered grid, title, clues) and, apart from
    it, a solution page. Both print from the browser, and a 15x15 with its clues fits one A4 page.
  - Open: whether a solve mode in the app is wanted too.
- [ ] Export in the format the venue asks for. Which format: open.
- [ ] A "ready to submit" state: the report passes.

### Milestone 5: Grids from patterns

Stage: black squares, by the two ways the app does not have
([ADR-0003](adr/0003-three-ways-to-do-the-black-squares-stage.md)).

Afterwards you can start from a grid that fits the theme instead of placing every block.

- [ ] A pattern library, matched to the lengths of the theme entries. Source and licence: open.
- [ ] A pattern search of our own around the placed theme entries.

## What each milestone leans on

| Milestone | Leans on |
|---|---|
| 1 | Entry normalising, which exists in the CLI; limits from the craft sources, which disagree by venue |
| 2 | The fillability proof and the grid model of the September redesign, which are built; milestone 1's profile |
| 3 | Milestone 2's signal; the word lists and their scores |
| 4 | Milestone 1's profile; the existing clue feature; the venue's format sheet, not read yet |
| 5 | A pattern library and its licence; milestone 2 |

Speed at 21x21 is unmeasured for the proof and for autofill. It is measured in the first milestone that uses
them.

## Future Considerations

Beyond the goal, or not decided to be inside it:

- Clue suggestions, which need a language model or outside data.
- Lookups that need outside data: whether a theme or entry has run before, how a word was clued before,
  definitions, statistics of published grids. The default is a link out.
- Block suggestions for a stuck area. Their panel was removed from the interface on purpose (issue #16); the
  backend part remains.
- Symmetry kinds other than 180-degree rotation.
- Named snapshots of a puzzle, notes kept per puzzle or per section, and a view of where you are in the
  workflow. The current step and the next one are shown under the grid; the later slices of their
  [plan](superpowers/plans/2026-12-26-procedure-visible.md) are open.
- Themeless puzzles ("deferred").
- The review list saying when two entries share a word part (ALLPROS and ALLRISE in one grid). Moved here from
  milestone 3 on 2026-12-22: it matters for a puzzle sent to an editor
  ([why](out-of-scope/review-shared-parts-and-obscure-crossings.md)).
- Work on the fill algorithms, extent open. Moved here from milestone 3 on 2026-12-22, after Autofill was dropped
  as a target ([why](out-of-scope/work-on-the-fill-algorithms.md)).

The design's options tables mark further rows "later". The tables are the full list; this section names the
larger ones.
