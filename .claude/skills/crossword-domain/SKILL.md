---
name: crossword-domain
description: Use when working on grid validity, numbering, symmetry, word-length limits, entry conventions or word scoring in this repo - separates the rules the CLI enforces (validate, number, normalize, word scoring) from crossword conventions the code does not enforce (word-count limits, size labels, fill-quality taste).
---

# Crossword Domain Knowledge

Crossword construction rules and conventions. Each rule says where the code enforces it,
or is marked as a convention the code does not enforce.

## Grid Standards (NYT)

### Symmetry
- **180° rotational symmetry required**
- The black-square pattern looks the same when rotated upside down (letters are not compared)
- Black squares mirror across center
- Enforced: `GridValidator.validate_all` (`cli/src/core/validator.py`) reports an error via
  `Grid.check_symmetry`; `Grid.set_black_square` mirrors by default (`enforce_symmetry=True`).

### Constraints
- All white squares must connect (no isolated regions)
  - Enforced: `GridValidator._check_connectivity`, called by `validate_all`.
- No 1 or 2-letter words (minimum 3 letters)
  - Enforced: `GridValidator._check_minimum_word_length`, called by `validate_all`.
- Max 78 words for 15×15 themed puzzle
- Max 72 words for 15×15 themeless puzzle
  - Convention, not enforced: the validator checks no word count (`get_grid_stats` reports
    `word_count` only). `BlackSquareSuggester.word_count_ranges` in
    `backend/core/black_square_suggester.py` is a per-size target range used to score
    black-square suggestions; it is not a limit and has no themed/themeless split.
- Black squares: at most 17% of the grid (38 for 15×15)
  - Enforced as a hard maximum, not a "typical" value: `validate_all` errors when the share
    exceeds 17%, so on 15×15 (17% is 38.25 squares) 38 pass and 39 fail.

### Grid Sizes
- **11×11**: Compact daily puzzle
- **15×15**: Standard daily puzzle
- **21×21**: Sunday puzzle
- Enforced: only these three sizes (`Grid.__init__` with its default `validate_size`;
  `new --size`); `validate` and `number` take `--allow-nonstandard`. The labels are convention.

---

## Numbering Algorithm

Standard crossword numbering rules, implemented by `GridNumbering.auto_number`
(`cli/src/core/numbering.py`, used by the `number` command):

1. **Scan left-to-right, top-to-bottom**
2. **Number cell if it starts:**
   - Across word (white cell with black/edge to left AND white to right)
   - OR down word (white cell with black/edge above AND white below)
3. **Numbers increment sequentially** (1, 2, 3, ...)
4. **Each cell gets maximum ONE number** (even if starts both across and down)

### Example:
```
R  A  T  #  C  A  T
#  T  #  #  #  T  #
D  O  G  #  B  A  T

Numbering (as GridNumbering computes it with a black row below):
1:R (starts across)
2:A (starts down)
3:C (starts across)
4:A (starts down)
5:D (starts across)
6:B (starts across)
```

---

## Multi-Word Entry Conventions

Implemented by `ConventionHelper` (`cli/src/core/conventions.py`, the `normalize` command).
The first rule in `RULES` whose pattern matches names the entry's type; the result is then
reduced to letters only, folded and uppercased (`_letters_only`), so an entry matching two
rules still loses both characters (`Spider-Man's` gives `SPIDERMANS`, typed `hyphenated`).

### Two-Word Names
Remove space, capitalize each word
- "Tina Fey" → **TINAFEY**
- "Real Madrid" → **REALMADRID**
- "Tracy Jordan" → **TRACYJORDAN**

### Titles with Articles
Keep article, remove space
- "La haine" → **LAHAINE**
- "The Office" → **THEOFFICE**
- "A League of Their Own" → **ALEAGUEOFTHEIROWN**

### Hyphenated Words
Remove hyphen
- "self-aware" → **SELFAWARE**
- "co-worker" → **COWORKER**
- "twenty-one" → **TWENTYONE**

### Apostrophes
Remove apostrophe
- "driver's license" → **DRIVERSLICENSE**
- "can't" → **CANT**

---

## Pattern Matching

### Wildcard Syntax
- `?` = any single letter (`WILDCARD` in `cli/src/core/cell_types.py`; the `pattern` command)
- Example: `?I?A` matches VISA, PITA, DIVA (not KIWI: it ends in I)

### Letter Frequency (for scoring)

Word scoring in the code uses two letter classes, not three:

**Common (+10 each):**
E, A, R, I, O, T, N, S

**Uncommon (-15 each):**
J, Q, X, Z

All other letters are regular (+5 each). `WordList._score_word` (`cli/src/fill/word_list.py`) is the
scorer the fill uses: it also adds a length bonus, penalizes repeated and doubled letters, and a
score read from a scored word-list file overrides the computed one. `score_word` in
`cli/src/core/scoring.py` is a simpler variant the fill does not call.

**Scoring principle:**
Words with more common letters score higher. Convention, not stated in code: they are easier to
cross with other words.

---

## Crossword Fill Quality

Convention, not enforced by `validate`. Only the items marked "Enforced" are implemented.

### Good Fill
- Common words (everyday vocabulary)
- High letter frequency (the code's common set is EARIOTNS)
- Minimal crosswordese (overused obscure words)

### Crosswordese (avoid when possible)
- **ALOE** (plant mentioned too often)
- **OREO** (brand overused)
- **ESNE** (archaic for slave)
- **ETUI** (ornamental needle case)
- Enforced in beam search only (`filter_crosswordese`, `get_crosswordese_penalty` in
  `cli/src/fill/crosswordese.py`, applied in `cli/src/fill/beam_search/beam/manager.py`): by slot
  length, short slots accept it, medium slots halve the score, long slots drop it. ALOE, OREO and
  ESNE are in `CROSSWORDESE_4`; ETUI is not in that module (it is in
  `data/wordlists/core/crosswordese.txt`).

### Best Practices
- Use fresh, interesting words
- Avoid repeating entries within puzzle
  - Enforced by CSP autofill (`Autofill.used_words`); `validate` does not check duplicates.
- Balance proper nouns with common words
- Theme entries should be longest in grid

---

**Usage:** Invoke this skill when working on crossword-specific logic (numbering, conventions, scoring, validation).
