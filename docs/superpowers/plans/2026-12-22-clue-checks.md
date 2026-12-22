# Clue checks: every entry has a clue, no clue contains its answer

2026-12-22 · "Clue checks", the first line of milestone 4 in the [roadmap](../../roadmap.md). Written before the tests and the
code, which come from separate contexts. Every example is invented.

**Ruling.** The owner answered the plan's three questions on 2026-12-22 at 22:03, in the coordinating session, which passed his words
on: "1 yes, 2 B, 3 not now". So: (1) this is built now; (2) "contains" means the answer, its other forms and a shared part of four
letters or more, and he had been told the cost, an occasional flag on a good clue with no button to clear it; (3) a clue that uses
the answer of *another* entry is not flagged ([record](../../out-of-scope/clue-using-another-entrys-answer.md)). What (2) beat: the
answer and its other forms only, hardly ever wrong, but silent on REDROSE clued "Rose for a valentine".

## What you see

In the Clues panel, a line under the counts (`38 across · 38 down`). Heading, counts and line stay in view while the rows scroll;
today they scroll away. That is tried in the browser, not in a test.

    5 entries have no clue · 2 clues contain their answer

Each half is a button to the next such entry. Under a flagged clue, in the warning colour: `Contains its answer: Rose`, several
names joined by a comma and a space. A screen reader reads the mark with its field. The clue stays as typed; no commit, save or
export is refused. Export of the printable puzzle, which already names the entries with no clue, gets one more sentence:
`Clue contains its answer: 5 Across, 12 Down.`

## When a clue contains its answer

**Words of the clue.** A word is a run of letters; an apostrophe (`'` or `’`) between two letters stays inside it, and a combining
accent belongs to the letter before it. Everything else separates, hyphens and digits included. A word is read folded
(`fold_letters`), then in capitals (so ß reads SS), without its apostrophes. A word that ends in an apostrophe and an S, small or
capital, has a second reading without them: `Baker's` reads BAKERS and BAKER. A word that still holds a letter outside A to Z matches
nothing.

**Forms of a word.** The word itself, and what is left when it ends in S, ES, D, ED or ING and at least three letters remain. After
ED or ING, also that rest with an E added, and, when the rest is longer than three letters and ends in a doubled letter, the rest
without its last letter. After ES or ED, when the rest ends in I, also the rest with that I turned into Y. So RUNNING has the forms
RUNNING, RUNN, RUNNE and RUN; CITIES has CITIES, CITIE, CITI and CITY.

The clue is flagged when one of these holds:

1. **Run together.** Two or more words in a row, first readings joined, spell the answer, which has four letters or more. The first
   such stretch is named as it stands in the clue, and nothing else is.
2. **Same word.** A reading of a word is the answer, at any length.
3. **Another form.** The answer and a reading, both of three letters or more, have a form in common.
4. **Shared part.** A form of the answer and a form of a reading, again both words of three letters or more: the longer begins or ends
   with the shorter, and the shorter has four letters or more.

For 2 to 4 the words are named as typed, in clue order. The same word typed the same way is named once; `Rose` and `rose` are two
names.

| Answer | Clue | Named | | Answer | Clue | Named |
|---|---|---|---|---|---|---|
| ROSE | A rose by any other name | rose | | REDROSE | Rose for a valentine | Rose |
| ONE | One of two | One | | REDROSES | Rose bouquet | Rose |
| CAFE | Café stop | Café | | EVERYONE | Every person | Every |
| AND | Salt and pepper link | and | | ROSE | Primrose, for one | Primrose |
| ICECREAM | Ice-cream cone filler | Ice-cream | | BAKERY | Baker's shop | Baker's |
| DRIVERSLICENSE | Driver's license, e.g. | Driver's license | | BAKED | Like bread, after baking | baking |
| CAT | Cats, singly | Cats | | THERE | Not here | here |
| RUNS | Running total | Running | | ROSE | Prose writer's bloom | Prose |
| CITY | Paris or Rome, among cities | cities | | SEED | See 17-Across | See |

Named nothing: INA "Chef in a hat"; STREET "Tree-lined way"; OFFERS "Takes off"; ICEAGE "Age of mammoths"; PAINTTHETOWNRED "Go to
town"; GEESE "More than one goose"; RAN "Did run"; ICE "Icing" (only two letters remain).

THERE, ROSE "Prose…" and SEED are flags on good clues. ICEAGE, PAINTTHETOWNRED, GEESE and RAN are misses: the grid holds no spaces, so
the app cannot tell that ICEAGE is two words. Both kinds are accepted. A throwaway script gave every result above; on the tutorial's
own clues it flags none. It was not tried on published clues.

## What must be true

**In the CLI**

1. An entry is a run of two squares or more. It has no clue when the clue map holds none at its key. Empty entries count.
2. A clue is compared only when its entry has a letter in every square, and with the letters in the grid **now**: a clue written for
   other letters is compared with the new word. A clue whose entry is gone is never compared.
3. A revealer is an entry like any other. The title is not a clue and is not compared.
4. `crossword clues check` keeps `statuses`, its refusals and its exit codes, and on success always adds:
   - `unclued`: the keys of the entries with no clue;
   - `contains_answer`: `{"4,0,across": ["Rose"]}`, flagged clues only;
   - `not_compared`: the keys of the clues whose entry has an empty square.

   The two lists run across first, then down, each by row, then column. A file with no `clues` key lists every entry in `unclued` and
   leaves the other two empty.
5. The printable puzzle's new sentence comes after `Clue written for other letters:` and before `Not printed, its entry is gone:`.
   It names entries as they do. It is not on the solution page.

**In the panel**

6. The line has up to three parts, joined by ` · `; a part that is 0 is left out:
   - `5 entries have no clue`, or `1 entry has no clue` (a button);
   - `2 clues contain their answer`, or `1 clue contains its answer` (a button);
   - `3 clues wait for letters`, or `1 clue waits for letters` (text): the clues whose entry has an empty square.

   When all three are 0: `Every entry has a clue, and none contains its answer.` With no entry in the grid there is no line,
   after a failed check either.
7. A button selects the next such entry after the selected one, in the panel's order (Across, then Down), and puts the cursor in its
   field. From the last one, with nothing selected, or from a square in no entry, it starts at the top. If the selected entry is the
   only one, it stays there. If none of its entries is left in the grid, it does nothing.
8. The check runs when the panel opens and 300 ms after a letter, a black square or a **committed clue, its text included**, last
   changed. Until now a new text sent no check.
9. An answer or a failure counts only for the document it was asked for, as today, and only from the newest check sent. Until a
   new answer comes, the line keeps the figures of the last one and its buttons go to the entries of the last one. The mark
   under a row shows only while the row's clue text and letters are those the check was asked with: it goes at once when they
   change, and is back if they are put back. A text being typed is not the clue's text until it is committed, and `Keep` changes
   neither.
10. When a check fails, the line reads `Clues not checked.` and no row is marked, until the next answer, further edits included.
11. During an autofill run, and before the first answer after the panel opens or a run ends, there is no line and no mark.

## Names

`cli/src/core/clues.py`:

- `answer_in_clue(answer, text)`: `answer` in capitals A to Z, `text` the clue. Answers the list of names, `[]` for none.
- `clue_checks(grid, clues)`: `clues` validated. Answers `{"unclued", "contains_answer", "not_compared"}` as in point 4.

`useClueReconcile({ grid, gridSize, clues, active })` answers `{ statuses, checks }`.

- `statuses` follows today's rule, with `docSigOf` in place of `statusSigOf`: after any change, a clue's text included, it is the
  browser's own until the next answer.
- `checks` is `null` for point 11, with no grid, and for an answer without `unclued`; `{ failed: true }` for point 10; else
  `{ unclued, containsAnswer, notCompared, marks }`. The first three are the last answer's, whole: the line and the buttons read them.
  `marks` is `containsAnswer` without the rows that point 9 leaves unmarked: the rows read it.

`CluesPanel` takes it as the prop `checks`; absent or `null` means no line and no mark. A key in `checks` that is no longer an entry is
not a stop for a button.

The adapter, the route and `api.checkClues` pass the CLI's answer on as it is.

## Existing tests that change

- `useClueReconcile.test.jsx`: the answer is read through `.statuses`; "a text-only change sends nothing" becomes one request after
  300 ms. `statusSigOf` loses its only reader and goes, with its tests in `contentSig.test.js`.
- `test_clues_command.py`, `test_clues_check_e2e.py`: answers compared whole gain the three keys.

Any other test that turns red is a question, not a test to edit.

## Defaults the owner let stand

- No button to say "this one is fine": it would add a field to every saved clue.
- Theme words are compared like the others. The theme set may hold their spaces ("paint the town red"), which would catch middle words,
  but the check is not sent the set. It can be added later.
- Clue length, the fact-check list and the final report are other lines of milestone 4.

## Order

One branch, one pull request: a fresh review of this page; tests by one agent, from this page; code by another; one review of the
branch; a try in a real browser. The shared documents come last, after the open merges: `openapi.yaml`, `CLI_SPEC.md`, the clue spec's
sections 3.6, 4.1, 5.2, 5.6 and 6.2, write-clues, import-and-export, the web-app reference, step 8 of the themed tutorial, the roadmap.
