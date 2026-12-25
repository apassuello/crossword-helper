# Fill with help: the design of what milestone 3 still lacks

**Version 0.1.10** · Claude with Arthur Passuello · 2026-12-25 · status: proposed. The owner approved the scope on
2026-12-22 ("scope is good, go on now", 14:37) and ruled on decisions 1, 4, 5 and 7 of section 9 and on the order of
section 8 (15:25, 15:26), and at 17:07 brought the review's check on obscure crossings back in as a sixth piece (section 8).
At 17:45 he approved the one-page plans of the six pieces and ruled on decisions 3, 7 (its order of trying) and 9.
At 19:46 he ruled Decision 10.
Decisions 2, 6 and 8 are Claude's defaults, which he has not ruled on.

---

**What this document answers**

- What did the owner ask for, and what do today's tools give, run?
- Which list's score does a word get?
- How is he led out of a dead end, the one the check does not see included?
- How does a word he rejects stay out?
- What does the list of words for an entry still lack?
- In which order, on what does each piece wait, and what is left out?

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for the rules. Read `[NOTE]` only for context. `[?]` holds what is not known. Sentences in
quotation marks are the owner's words, with their time on 2026-12-22. Decisions are numbered within this document:
cite one as
"Decision N (milestone-3 design)". Sections 5, 6 and 7 (b) and (c) describe what is built; the exact forms are in the
[CLI reference](../../specs/CLI_SPEC.md), `search-area` and
[the words never offered](../../specs/CLI_SPEC.md#a-word-scored-0-or-less-is-never-offered). Whether another piece is built, see the
[roadmap](../../roadmap.md). Section 2 is a dated record of runs: rerun the named command before repeating a figure,
and the "Today" column of section 3 is the state on 2026-12-22 before any of this.

---

## 1. What he asked for

**[SPEC]**

- "worker session 4 should finish the design then" (13:50, to the coordinating session, as it reported it). That "the
  design" means the parts of [milestone 3](../../roadmap.md) with none is that session's reading.
- "But let's drop autofill, I don't necessarily need it" (13:13). "I'd rather have robust, reliable and capable
  suggestions in the other tabs and tools (search, the assistant, the grid verification, etc)" (13:14).
- "The "choose an area" assistance should come from the assistant, who may use our tools to assess the viability of the
  candidates it explores." (13:17)
- "I already said we needed to make sure that all the tools use the same set of wordlists." (14:00) "I meant the lists
  ticked in the Search tab" (14:01).
- "You looked at what those processes output are expected to be and assumed we get that from them today" (13:13). So
  every figure of section 2 was run, and what was not run is in section 10.

The scope he approved, in his order: which list's score a word gets; the walkback from a dead end; word verdicts in
their smallest form; what the candidates for an entry still lack. Not now: the review list's open lines and work on the
fill algorithms (section 8).

## 2. What today's tools give

**[NOTE]** Run on 2026-12-22 between 14:40 and 15:10 on an invented 15x15 pattern with three theme rows, not on his
grid. Lists: the nine recorded as ticked on 2026-12-21, his upload of Crossword Nexus first unless said. `check-fill`
and `rank-words` are those of `main`. The area search is the command of the branch `feat/assistant-fills-an-area`, <!-- docs-check: allow (branch name, not a path) -->
approved on 2026-12-22 ("Go with A, start building", 13:52, as the coordinating session reported it) and not merged.
The letters of a square are the `check-fill` option of the red-square design's step 3, run from its branch; it reached
`main` at 15:33 the same day, with the black squares that free a dead end.

| # | Asked | Answer |
|---|---|---|
| 1 | Which of the nine lists carry scores | One, Nexus (0 to 100). The other eight get the letter formula, under which no three-letter word scores over 36 and no four-letter word over 48. |
| 2 | The words Nexus shares with the other eight | 44,351 of their 50,152. For 17,760 of them the formula and Nexus fall on different sides of 50. |
| 3 | `check-fill --min-score 50` on the empty pattern, Nexus given first, then last | First: no dead end. Last: a dead end, a four-letter entry with no word. The same with two lists. |
| 4 | With `comprehensive` alone: a second list given first that scores one of its words 1, then 0 | At a minimum of 30 the word leaves the ranked list. With no minimum it stays, also at 0. Given second, the list changes nothing. |
| 5 | `rank-words --drop-blocking --min-score 50` on seven entries of the empty pattern | On five the four seconds ran out. Of the 40 words then shown, 26 to 39 are a dead end for `check-fill` once written in. On the two that finished, none is. |
| 6 | The same filter with no time limit, one seven-letter entry | 164 of 3,179 words kept, in 188 s. |
| 7 | The area search on that entry's corner at 50, asked for up to 40 fills | Four words of the entry have a fill behind them, and it proves there is no fifth, in 1.1 s. Of the first 60 words the filter kept in the run of the line above, it finds a fill behind 2. |
| 8 | A corner with no fill at 50 | `check-fill` finds no dead end. The area search proves there is no fill, in 9 to 13 s against its limit of 10. |
| 9 | Ways out of that corner, each tried by the area search | A fill exists at 45 (3.2 s). With every word allowed in entries of up to four letters, one exists at 50 (1.0 s); with up to three, the search ran out of time. Of the three black squares that keep the pattern valid, two free it (0.6 s and 4.0 s). |
| 10 | Three words written into another corner, one of them wrong | `check-fill --take-back` names the wrong one. The area search agrees: the corner fills with that word taken back and with neither of the others (1.1 s for the three). |
| 11 | The letters of a square, for each of the 20 empty squares of a corner with one word in | One letter in 19 of them; 16 s for the 20. |

Line 5 corrects this lane's assessment of the same day, which put the dead words in the list down to a loose proof.
Most were never tried: out of time, the filter fills the list with untried words (`drop_blocking`,
`cli/src/domain/ranking.py`). The proof is loose as well, which lines 6 and 7 show, but that is the smaller part of what
he sees.

## 3. The end state

**[SPEC]**

| | Today | End state |
|---|---|---|
| A word's score | The score of the first ticked list that holds it. The order of his ticks decides, and nothing shows it | His verdict, then a list's own score, then the formula. The order of the ticks decides nothing between a scored list and an unscored one |
| A dead end the check sees | The amber line, the red square, the words to take back, the black squares that free it | The same |
| A dead end only a search sees | Nothing. The corner looks fine until he has tried it | The area search says that no fill exists, and names what frees the area: a word to take back, a black square, a lower minimum, each tried |
| A word he does not want | Offered again by every list, search and answer | One click, and no tool offers or counts it again |
| Words for an entry | Up to 40, some of them never tried | Only words that were tried; in a marked area, the words with a fill behind them |

One tool carries three of the four pieces: the area search. The check answers for the whole grid in under a second and
proves only the dead ends it can see. The search is exact inside an area of about a corner. This design gives the search
the questions the check cannot answer and leaves the check where it is.
Since 2026-12-25 that holds for the grid as a whole only: the check also searches the four corners by itself
([plan of 2026-12-25](../plans/2026-12-25-corner-check.md)).

## 4. Piece 1: which list's score a word gets

**[SPEC]**

**Rule.** A word's score is, in this order:

1. his verdict on it (section 6);
2. the score it has in the first ticked list, in the order of the ticks, that carries a score of its own for it;
3. the letter formula, when no ticked list scores it.

A word is in play when any ticked list holds it or a verdict above 0 is on it, unless it is "never" (section 6).
The rule has one home in the CLI, read by every command that
loads lists. Today "the first list wins" is written in the list loader, in `cli/src/core/fill_index.py`, in
`cli/src/core/review.py`, in `docs/api/openapi.yaml` and in `docs/specs/CLI_SPEC.md`: all five change together.

**What he sees.** The Lists tab says of each list whether it has scores of its own or is scored by its letters. With
one scored list ticked, the order of the ticks no longer matters.

**What it does not change.** A fresh install has no scored list, so every score there stays the formula's. Words that
only unscored lists hold keep the formula: 5,801 on his lists, 1,786 of them under 50. The short-entry cut-off beside
the box stays his way to let short entries off the minimum.

**[NOTE]** The record of the checks' minimum score names "a list whose scores everyone trusts becoming the default" as
what would change its ruling ([record](../../out-of-scope/checks-minimum-score-without-the-box.md)). This rule is not
that: Nexus is his upload, and no scored list ships.

## 5. Piece 2: the walkback

**[SPEC]**

**Which dead end.** For a dead end the check sees, today's answers stand: the line under the grid, the red square, the
words to take back, and the black squares of the [red-square design](2026-12-22-red-square-and-letters-design.md),
step 2. This piece is for the area whose search ends with no fill, whatever the check says of the grid.

**The ways out.** The search then goes on by itself, in the same request, and tries the ways out in this order:

1. **Take back a word.** Each finished entry that crosses the area and is not a word of the theme set is taken back
   alone, as the check's own take-back does it (the squares no other finished entry holds).
2. **A black square.** Each empty square of the area is tried black with its mirror, under the rule the check's own
   freeing squares follow (`squares_to_try`, `cli/src/core/fill_check.py`): neither square holds a letter, the grid
   stays in one piece and no entry of one or two squares appears.
3. **A lower minimum.** The minimum is lowered five at a time, down to 0, which counts every word, and the short-entry
   cut-off is tried at 3 and 4 letters.
4. **Take back a theme word**, only when no word of step 1 and no black square of step 2 frees the area. "It can be
   offered but not systematically and not as a first recommendation" (15:25). Its card comes last and says that it is a
   theme word. That "not systematically" means "only when steps 1 and 2 free nothing" is Claude's reading.

A way out is kept when the search then finds a fill, and it carries that fill as its proof. Each of the four kinds has
a clock, and each search inside it a shorter one; the answer says when one ran out; none stops on a count. A kind that
was tried and frees nothing is said too, in a sentence that names what was tried: "No word crossing the area, theme
words aside, frees it when taken back." (Decision 10).

**What he sees.** While the assistant searches, its answer says `Searching, up to a minute…`. Then, after the line that
says no fill exists, there is a card for each way out that works: `Take back STORAGE`,
`A black square at row 1, column 12`, `It fills at 45`. Pointing at a card draws the fill found with it. A card that
takes back a word or adds a black square has a button that does exactly what was tried, as
one Undo step. The card of the minimum has none: the minimum is his setting.

**The command.** An option of the area search, `--ways-out`, adds `ways_out` to its answer:
four parts, `take_back`, `black_squares`, `minimum` and `take_back_theme`, each with the ways it `found`, each of
those with its `fill`, the number it `tried` and its `timed_out`. A trial has its own time limit inside its part's, and
carries the words the request keeps or leaves out. The command reads the theme set from the grid's document. The assistant's tool passes it on; the model is told to say only what the
result says.

**[NOTE]** This is the roadmap's "walkback that names the slots causing it" in the form the runs support: the entries
named are those whose word, taken back, frees the area. The seventh slice of the
[assistant-while-building design](2026-12-21-assistant-while-building-design.md) expected a new answer of the check
that names the entries that squeeze; no such answer is designed here, since the check does not see this dead end at all
(section 2, line 8).

## 6. Piece 3: word verdicts, in their smallest form

**[SPEC]**

**Built.** The exact forms are in the [CLI reference](../../specs/CLI_SPEC.md#a-word-scored-0-or-less-is-never-offered),
the [API reference](../../api/API_REFERENCE.md#my-verdicts) and the
[web app reference](../../user-guide/reference/web-app.md#my-verdicts).

**Its place.** "sure. not something I asked for though so not a priority" (15:25): it is built last (section 8). Where
it serves: the fills the search found at 50 on his lists still hold a few words a constructor may not want (SNEERAT,
ENSEATS, SAIDAAH), and every later search, list and answer offers them again. It serves less on a list with scores of
its own than on `comprehensive`, where the formula cannot tell ARONI from a good word.

**One list of his.** `My verdicts`, a list file kept with his own lists, one line a word: `WORD;N`. Every command reads
it before any ticked list, whether it is ticked or not, so it is step 1 of the rule of section 4. It belongs to the
install, not to a puzzle. A verdict above 0 keeps its word in play when no ticked list holds it, with that score: a
line typed there is his word.

**Reject.** A score of 0 is "never": the word is in no count, no list, no search and no answer, at any minimum and with
no minimum. Today a 0 still counts when the checks run at any score (section 2, line 4). The rule holds for every list,
so the 321 words Nexus scores 0 leave as well. A score below 0 means the same (the builder's default).

**What he sees.** A small `never` control beside a word wherever the app proposes one: the words for an entry, the
words of a marked area (section 7 (b)), the Review list, the words of an area's fill. One click writes the line and asks
the list, the area or the review again. On the
cards of an area's fill it sends no question, since a question to the assistant is billed: the word is marked
`rejected` there, and a card that holds it cannot be applied. That is the builder's default, not the owner's ruling.
The Lists
tab shows `My verdicts` with a remove beside each line, which is the undo. A rejected word already in the grid stays
there, since a finished entry is never judged, and the Review list marks it. `Verify words` and `Clean grid`, which
read words without scores, do not read `My verdicts`.

**Approve, and change a score.** A line `WORD;N` with the score he wants, typed into `My verdicts` in the Lists tab.
No control of its own in this form.

**How it reaches every tool.** The backend puts the list first in what it hands each command, in the adapter that
calls the commands, with a contract test on the arguments and one real run through the subprocess. It is not put
among the ticked lists where their names are resolved: the callers there pair each path with a ticked name. The
assistant's tools read the same lists, so none of its searches offers a rejected word; a word Claude suggests of its own
accord is not checked against them. The area search keeps its own option for
the words a single answer leaves out.

## 7. Piece 4: what the candidates still lack

**[SPEC]**

**(a) No word that nobody tried.** "we can just show nothing, or the top N we've tried so far. It should be clearly
indicated that there are many more. To avoid always seeing the same words, they should be tried "randomly" or ordered
by score or something." (15:25) When the filter's time runs out, the list shows the words it tried and kept so far, best
first, and nothing when it kept none. A line above them says how many were tried, how many would block and how many
are not tried yet, and `Check more` goes on from where it stopped. `rank-words` stops filling the page with untried
words.

The words are tried in today's order: by score, in the steps of ten the list already has, and inside a step the word
that leaves the most room first. Versions 0.1.1 to 0.1.4 had a shuffled order inside a step, on his "randomly" above.
Measured for the plan on 2026-12-22 (the empty invented pattern, Min Score 50, three shuffles): over the five entries
whose four seconds run out, the shuffled order kept 15 to 19 words where today's order kept 31, and none or one where
it kept eight on a nine-letter entry. Put to him with those figures, he chose "Most room first" (17:45). Other words
come with `Check more`, and as the grid fills.

**(b) In a marked area, the words with a fill behind them.** When the selected entry runs through the rectangle he has
drawn, the list opens with a block from the area search: the words of that entry for which a fill of the area exists,
best score first. When the search has tried everything, the block says that these are all of them. It needs no key and
no model. The search takes the entry its fills must differ in (`--differ-in`); without it, it picks the longest.

**(c) Shared letters, and what a word leads to.** When the block is complete, a letter that all its words share at a
square is shown in that square in grey. Pointing at a word of the block draws the fill found with it, which is one fill
that word allows and is worded so.

**As built (b and c).** The Search tool has its own `Choose an area`, since without it no rectangle could be drawn
there with no key. The block shows when the entry has an empty square inside the rectangle. It holds forty words at
most, and its search has the ten seconds of the area search. It counts the ticked lists, the minimum score and the
cut-off, and does not add the theme set's words, which the list under it does; with a theme set, its two sentences about
every word say `theme words aside`. When the search stopped before every
word was tried, the block reads `There may be others.` and shows no shared letter.

**[?]**

- The letters a word forces elsewhere, in every fill and not in one: not designed. Asking the letters of a square for
  each square of a corner took 16 s (section 2, line 11).
- (b) outside a marked area. Which entries the search would take by itself around a selected entry is not designed and
  was not run.
- Whether trying the words in another order would let the filter of (a) keep more in its four seconds: not looked at.

## 8. Order, what each piece waits on, and what is left out

**[SPEC]**

| Order | Piece | Waits on |
|---|---|---|
| 1 | The score rule (section 4) | Nothing |
| 2 | Candidates (a): no word that nobody tried (section 7) | Nothing |
| 3 | The walkback (section 5) | The area search on `main`: there since 17:51 on 2026-12-22 |
| 4 | Candidates (b) and (c) (section 7) | The area search on `main`; piece 3, which changes the same search |
| 5 | Verdicts (section 6) | Piece 1, whose function it extends |
| 6 | The review says when two obscure entries cross (below) | Piece 1: the review must know whether a score is a list's own |

Verdicts are last by his word of 15:25. (a) of the candidates is small, waits on nothing and changes what he sees at
every click on an entry: put to him at 15:20 as a move to second place, "5. accepted" (15:26).

**The sixth piece, added on 2026-12-22 at 17:07.** Put to him by the coordinating session as "Obscure words that cross:
Build it, after the score rule. It affects whoever solves your gift. It has to wait because Comprehensive scores words
by their letters, so 'obscure' can't be read from it yet", he answered "agree with all" (as that session reported it).
The row's number is its place in this table, not its turn: it is built after piece 1 and before the verdicts, which
stay last. The `review` command names each square where an obscure Across entry and an obscure Down entry cross, and
the Review tool shows a line for each above the entries, since a solver who knows neither word cannot get that square.
A theme word is never obscure, and neither is a word scored by its letters only, since the formula cannot tell a word
a solver knows from one he does not (section 2, line 1). Run by the coordinating session on `main` the same day: with
ESNE and ANOA crossing and `comprehensive` alone, `review` lists both one by one and says nothing of the square.

A word is obscure when its score is a list's own and under 40 ("Under 40", 17:45: Crossword Nexus has ESNE at 35 and
ANOA at 30, and ERNE and OLIO at 40), or when no ticked list holds it and it is not a marked theme word ("Yes, except
theme words", 17:45). He confirmed the 17:07 answer in this lane's session at 17:45 ("Confirm both").

**The roadmap's "Candidates for a slot"** is ticked when pieces 2 and 4 are built, with an Open line for what is set
aside: the shared letters outside a marked area, and the letters a word forces in every fill ("Tick, keep Open line",
17:45).

Left out, each with its record:

- The review list saying when two entries share a word part
  ([record](../../out-of-scope/review-shared-parts-and-obscure-crossings.md)). Until 17:07 the obscure entries that
  cross were left out with it; they are the sixth piece above.
- Work on the fill algorithms ([record](../../out-of-scope/work-on-the-fill-algorithms.md)), and Autofill reading the
  letters of a square ([record](../../out-of-scope/autofill-reading-the-letters-a-square-can-hold.md)).
- The area search for a constructor with no key, beyond the block of section 7 (b).

Each piece updates the roadmap's milestone 3, the CLI reference and the user guide when it is built. A one-page plan
for each follows his ruling on section 9.

## 9. What was decided, and what each choice beat

**[SPEC]** Proposed by Claude. Decisions 1, 4, 5 and 7 change what he sees and were put to him at 15:20. He ruled on
4, 5 and 7 at 15:25 and on 1 at 15:26. The others are taken unless he says otherwise.

1. **A list's own score beats the formula** (section 4). Ruled, 15:26: "1. accepted". It beat keeping "the first list
wins" with the order shown and
   movable in the Lists tab, which leaves a fresh tick of `comprehensive` ahead of any list uploaded later; and the
   highest score winning, under which 16,536 of the 44,351 shared words take the formula's figure over Nexus's.
2. **One function gives a word its score, for every command.** It beat changing the five places one by one.
3. **The walkback is the search's own next step** and names ways out that were tried. Ruled, 17:45: "By itself", on
   the wait it costs, up to about 45 s where the answer comes at about 11 s today. It beat a new answer of the check
   that names the entries that squeeze, since the check does not see this dead end; and a button that starts the ways
   out in a second request.
4. **A marked theme word is offered for taking back last, and only when nothing else frees the area.** Ruled, 15:25:
   "disagree. It can be offered but not systematically and not as a first recommendation", against Claude's proposal
   that it never be offered. It also beat offering every word that frees the area in one list, as the check does today.
5. **Verdicts belong to the install, in one list of his, and 0 is "never" in every list.** Ruled, 15:25: "sure", and
   not a priority. It beat verdicts kept in the
   puzzle file, a field every command that writes a grid would have to carry; and a separate file of rejected words,
   read through a new option of each command.
6. **Approve and change a score stay a line typed into that list.** It beat controls for them beside each word, left
   for when rejecting alone has been used.
7. **The list shows only words that were tried, says how many are not, and tries them in today's order.** Ruled,
   15:25, in his words of section 7 (a), and 17:45 for the order: "Most room first". It beat filling the page with
   untried words, as today, and showing them greyed; and trying them in a shuffled order, which his 15:25 words asked
   for and the measurement of section 7 (a) put at about half the words kept.
8. **In a marked area the list's first block comes from the search.** It beat running the proof longer: with no time
   limit it keeps 164 words where the search finds four (section 2, lines 6 and 7).
9. **The review flags a crossing of two obscure entries, and only a list's own score can call a word obscure.** Ruled
   in, 17:07 (section 8). It beat leaving the check for a puzzle sent to an editor, which was this document's choice
   until then; and reading "obscure" from every score, under which the letter formula would flag PRETTY (32). The line
   of 40 beat 50, which flags many short crossings once short entries are let off the minimum, and a line that follows
   the checks' minimum, under which the review's answer changes with a setting of the fill.
10. **The walkback says only what was tried, its lower minimums end at 0, and a line shows while the search runs.**
    Ruled, 19:46: "go", to that proposal. It beat trying words and squares farther out, which takes longer and is cut by
    the clocks more often; and sentences that say no
    word, or no black square, frees the area, which is more than was tried.

## 10. Not verified

**[?]**

- His own grid, and the order of his ticks: every run is on the invented pattern with the lists recorded on 2026-12-21.
- The effect of the rule of section 4 is read from runs with Nexus given first, made before the rule was built; the rule
  equals them for every word Nexus holds.
- The black squares of section 2, line 9 were filtered by a rule written for the run, not by `add_squares`.
- The proof of "no fill" in line 8 sits at the search's time limit: once inside it, once past it with the lists' index
  still to build.
- Areas larger than a corner, 21x21, and an area crossed by many finished words: not run for any way out.
- Nothing was run with the assistant, and no paid request was made.

## 11. Changelog

- 2026-12-22, Claude: 0.1.0, first text, from the runs of that afternoon and his scope of 14:37.
- 2026-12-22, Claude: 0.1.1, his answers of 15:25. A theme word can be offered for taking back, last (Decision 4,
  section 5). The list tries its words in a varied order and shows the tried ones (Decision 7, section 7). Verdicts are
  built last (Decision 5, sections 6 and 8).
- 2026-12-22, Claude: 0.1.2, his answers of 15:26. Decision 1 is ruled, and the list without untried words is built
  second (section 8).
- 2026-12-22, Claude: 0.1.3, rebased on `main` after the letters of a square and the freeing black squares were
  merged: section 2 says where each command ran, and the Autofill record is `main`'s.
- 2026-12-22, Claude: 0.1.4, his answer of 17:07, relayed by the coordinating session. The review's check on obscure
  entries that cross is a sixth piece, built after the score rule (section 8, Decision 9); shared word parts and the
  fill algorithms move to the roadmap's Future Considerations.
- 2026-12-22, Claude: 0.1.5, his answers of 17:45, given with his approval of the six plans. The words are tried in
  today's order, not shuffled (section 7 (a), Decision 7). The ways out are tried in the same request (Decision 3).
  Obscure is a list's own score under 40, or no ticked list (section 8, Decision 9). "Candidates for a slot" is ticked
  with pieces 2 and 4, an Open line kept (section 8).
- 2026-12-22, Claude: 0.1.6, after the one review of this document and its six plans by a fresh reviewer. The black
  squares of the walkback follow `squares_to_try`, not `add_squares`, which checks neither rule named (section 5). The
  verdicts' list is added in the adapter, not where the ticked lists are resolved (section 6). The ways out are four
  parts with a count and a time flag each (section 5). The area search is on `main` (section 8).
- 2026-12-22, Claude: 0.1.7, the walkback is built. Section 5 says what it does where the text differed: the words left
  to the theme part are those of the theme set, the minimum's steps, the clocks, the sentence for a kind that frees
  nothing. The reading instruction no longer says that nothing is built. His answer of 19:46 is added as
  Decision 10: the sentences name what was tried, the lower minimums end at 0, and a line shows while the search runs.
- 2026-12-22, Claude: 0.1.8, section 7 (b) and (c) are built, with a paragraph on what was built where the text did not
  say. No decision changed.
- 2026-12-23, Claude: 0.1.9, the verdicts are built. Sections 4 and 6 say that a verdict above 0 keeps a word in play
  and that a "never" word is out of it, and section 6 what the `never` on an area's fill does and which two tools do not
  read `My verdicts`. No decision is changed.
- 2026-12-25, Claude: 0.1.10, section 3 points to the plan of 2026-12-25: the check under the grid now searches the four
  corners too. No decision of this document is changed.
