# The letters a square can still hold: design

**Version 0.2.0** · Claude with Arthur Passuello · 2026-12-22 · status: approved by the owner on 2026-12-22 ("I trust you
and approve your design"). He named none of the six decisions of section 7, so each is taken as recommended; that his
approval covers each of them is Claude's reading.

---

**What this document answers**

- What did the owner ask for, and what can the fill check say about it?
- Which square turns red, and how is it found?
- What comes after the red square?
- What was decided, and what did each choice beat?

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for the rules. Read `[NOTE]` only for context. Sentences in quotation marks are the owner's words,
with their date. Decisions are numbered within this document: cite one as "Decision N (red-square design)". Sections
4 to 6 are built.

---

## 1. What he asked for

**[SPEC]**

- "We could see the letters still allowed by clicking, sure." (2026-12-21, 19:47)
- "I would just make the cell red if a letter that can't be held is entered." (2026-12-21, 19:47)
- "that list should be provided to whichever tool fills cells or helps with the grid [...] to filter out words that would
  lead to inserting letters that can't be held" (2026-12-21, 19:47); "I want it everywhere else (theme placement
  suggestion, the assistant suggestions, etc.)", with Autofill decided "at the end" (2026-12-21, 21:35).
- "if it would be possible to add a black square somewhere and make it feasible to place shorter word(s) there, then it's
  not a dead-end" (2026-12-21, 21:45).

## 2. What the check can say, and what it cannot

**[SPEC]**

1. It proves one thing: with the black squares and the letters exactly as they are, no fill exists from the ticked lists.
   It never considers adding a black square, and "no dead end found" never means the grid can be filled.
2. A half-typed entry is judged; a finished one is not, in the lists or not. So a word in no list turns the grid into a
   dead end while it is typed and frees it at its last letter. Its letters still narrow the entries that cross it.
3. A letter the crossings still allow can be a dead end once typed. Only a trial of the letter agrees with the check.
4. While a dead end stands, the proof says nothing about any other square.

"Dead end" and red mean, everywhere: **with the black squares as they are**.

## 3. The three steps

**[SPEC]**

| Step | He sees | Asked when |
|---|---|---|
| 1. The red square | the square whose letter made the dead end, in red | at each dead end that letters made |
| 2. A black square that frees it | up to three squares named in the line under the grid | only at a dead end |
| 3. The letters of a square | the letters the selected empty square can hold, on a line under the grid | when no dead end was found |

Each is an option of `check-fill`, the command the page already asks: no new command, route or panel.

## 4. Step 1: the red square

**[SPEC]**

**Rule.** When letters go in and the next check finds a dead end that was not there before, one square turns red: the one
whose letter made it. The squares written since the last answer with no dead end are put back one at a time, from the last
one written, each to the letter it held at that answer; the square that first leaves no dead end is the red one. During
that walk, an entry that is finished in the grid as it stands is not judged once a letter is off it: a finished word is
never judged, and putting a letter back must not start judging it. While it is whole it stays in the grid and keeps its
word from the other entries.

A letter typed alone is the red one. In a word typed in a burst, or written whole by a click, it is the letter after which
no fill exists.

**One red square at a time.** Once a dead end stands, later letters are not judged (section 2, point 4). When the red
square is corrected and the grid is still dead because of a letter typed meanwhile, the next answer turns that one red.

**What reddens nothing.** A dead end that was there before the letters; an undo or a redo; a change of black squares; an
import, an opened grid; the letters an autofill or an area fill writes. The amber entry and the line stay as they are. The red is
not saved: after a reload the amber is back and the red is not.

**The command.** `check-fill --written` takes the squares in the order of their last write, each with the letter it held at
the last answer with no dead end. It adds `went_dead_at` (a square or `null`) and `went_dead_timed_out`. The walk stops on
a clock, never on a count of trials. The domain function is `went_dead_at` (`cli/src/domain/fillability.py`).

**The page.** The letters are told to the check by the handlers that write them. The list of squares is tied to the grid's
own letters and black squares, so any other edit makes it unknown without having to say so (`src/lib/writtenSquares.js`).
The question goes with the one that already asks for the words to take back. The red square stays on screen while the next
letters wait for their answer. It takes the place of the amber on its square, in a stronger red than a cell an autofill
could not fill around, since a light red over the amber reads as orange.

**[NOTE]** Why the page cannot do it alone: the check waits half a second after the last edit, so a word typed at normal
speed is one answer for several squares.

**[NOTE]** Why finished entries go unjudged on the way. On an empty 7x7 with the `comprehensive` list, `BLORPEN` (in no
list) typed over a `Q` under its third square is a dead end at the `O`, above the `Q`. Judging the word once its last
letters are off it finds `BLO`, then `BL`, dead for a reason of their own, and names the `L`. "The letter whose removal
alone frees the grid", the form the words to take back have, was the other candidate: it finds nothing for `PLANETS`
typed over a `B` under its last square.

## 5. Step 2: a black square that would free the dead end

**[SPEC]**

At a dead end, each empty square of the entry it names is tried black, with its mirror, by the rule the assistant's tries
follow (`add_squares`, `cli/src/core/grid_report.py`): never over a letter. A square is kept when the grid stays connected,
no entry of one or two squares appears, and the check finds no dead end any more. The line under the grid names up to three;
he adds the square himself. One square with its mirror, only in the named entry: when the sentence is absent, nothing is
claimed about two. A freed dead end is "no dead end found", not a promise of a fill.

- `squares_to_try` (`cli/src/core/fill_check.py`) picks the squares, `free_squares` (`cli/src/domain/fillability.py`) tries
  them. The first must leave out a square that would make a short entry: the proof has no entry under three squares, so it
  would not see one.
- Those nearest the middle of the entry are tried first. In reading order the first square named was often a corner, which only
  shortens the entry.
- Letters the black square closes off become a finished entry, which the check does not judge: a theme word typed at the
  start of a longer entry is freed by a black square after it.
- The search is part of the second question at a dead end, beside the words to take back, on its own clock of two seconds.

**[NOTE]** Why only the named entry. On 30 dead ends made by random words in three real 15x15 patterns (2026-12-22, a
throwaway script, the `comprehensive` list), a square of the named entry freed 8, a square of the entries through the red
square 7, and the two together 9. On empty grids holding one letter the second did better, 27 of 39 against 13. So the
sentence is absent at most dead ends of a real pattern, whichever entry is searched.

## 6. Step 3: the letters of a square

**[SPEC]**

For the selected square, when it is empty and no dead end was found, a line gives the letters it can hold: "This square can
hold: A E I O". Each letter is tried, so none of them turns red when typed. No letter at all is a dead end the check had not
found, and the line says "No letter fits here." While a dead end stands it says that letters are not shown. The question is
asked for the grid the check has just answered, and an answer for a square or a grid he has left is dropped.

- `square_letters` (`cli/src/domain/fillability.py`) tries the letters the words still possible for the square's entries have
  there, not all 26. At the last empty square of an entry every letter would pass the check, since it judges no finished entry.
- Its clock is four seconds: an open 15x15 needs about two for its trials. When it stops early the line says "at least".
- `useSquareLetters` (`src/hooks/useSquareLetters.js`) asks a quarter of a second after the last move, so squares passed
  through on the way are not asked about.

## 7. What was decided, and what each choice beat

**[SPEC]**

1. **Red and "dead end" mean "with the black squares as they are"**, and step 2 names the black square that would free one.
   It beat a "the pattern is set" switch ([record](../../out-of-scope/red-square-pattern-is-set-switch.md)) and wording alone.
2. **The letters shown are the tried ones.** It beat the letters the crossings allow, shown at once
   ([record](../../out-of-scope/letters-the-crossings-allow-at-once.md)).
3. **`Find placements` stays unchecked**, as ruled on 2026-12-19
   ([record](../../out-of-scope/theme-placements-left-out-by-the-fill-proof.md)). It beat marking its dead places.
4. **The assistant proposes no letter and no fill word, so there is nothing to filter.** Its advice on where to put a theme
   word belongs to the assistant's own design. It beat building that here.
5. **Pattern Search stays a free search**; the red square judges what it writes. It beat marking its words
   ([record](../../out-of-scope/pattern-search-words-marked-by-the-check.md)).
6. **A theme word in no list, typed by hand, reddens partway** and is freed at its last letter, as the amber does. It beat a
   check that reads the theme set ([record](../../out-of-scope/fill-check-reading-the-theme-set.md)).

Autofill does not read these letters: dropped by him on 2026-12-22
([record](../../out-of-scope/autofill-reading-the-letters-a-square-can-hold.md)). `Choose an area` is not covered here.
