# Find words by pattern

## Goal

List the words that fit a pattern such as `C?T`, where `?` stands for any single letter, and optionally put one
into your grid. This is the `Pattern Search` part of the Search tool. For the words that fit an entry of your grid,
see [Pick a word for an entry](pick-a-word-for-an-entry.md).

## Prerequisites

- The app is running ([Install the app](install-on-macos.md)).

## Steps

### 1. Open Search and enter a pattern

Click **Search** in the left rail. Under `Pattern Search`, type a pattern in the field (`Enter pattern (e.g., ?I?A)`). Use letters
for the squares you know and `?` for each unknown letter. The pattern must be at least 3 characters; a
shorter one shows `Pattern must be at least 3 characters`. Lowercase is accepted and treated as uppercase.

![Diagram: the pattern C?T and the seven words it matches](../images/diagram-pattern.svg)

### 2. Choose which word lists to search

Under `Search in wordlists (the same ticks as in Autofill):`, tick the lists to use. `Comprehensive Dictionary` is
ticked by default. The app has one set of ticks: what you change here also changes which lists Autofill, the fill
check, `Verify words` and `Clean grid` use, and it is remembered when you reload the page. With nothing
ticked, the app shows `Select at least one word list` and the `Search` button is disabled. To add your own
list, see [Use your own word lists](use-your-own-word-lists.md).

### 3. Search and read the results

Click `Search`. Results appear under `Results (N)`, each with its score, the list it came from, and its
length. The list named is the first one you ticked that holds the word; the score can come from another ticked
list ([which list's score a word gets](use-your-own-word-lists.md#4-which-lists-score-a-word-gets)). A word with a line
in [`My verdicts`](reject-a-word.md) names `my_verdicts` instead, and a word you rejected is not found.
A search returns at most 50 words. `Sort by` (`Score`, `Alphabetical`, `Length`) and `Min Score` take
effect when you click `Search`, so change them first, or change them and click `Search` again. If nothing fits
you will see `No matching words found`.

![The Search panel with the pattern C?T and its results](../images/search-results.png)

*The Search panel after searching for C?T. The lists under Custom are the ones on the computer this was captured on; yours show your own.*

A score comes from `My verdicts`, else from a ticked list that gives the word one, or else from the word's letters. The shipped list is
large and includes obscure entries and abbreviations, so
a high result count does not mean every result is a word you would put in a puzzle.

### 4. Put a result into the grid

Select the square where the word should start (and press `Enter` to choose across or down), then click a
result. The word is written into the grid from that square in the selected direction. It stops at a black
square or the grid edge and leaves theme-locked letters as they are.

### 5. Choose the algorithm (optional)

`Algorithm` offers `Regex (Classic)` (the default) and `Trie (Fast)`. Both take the same patterns, so you
can leave it on the default.

## Final Result

A list of matching words with scores, and, if you clicked one, that word written into the grid.

## Next Steps

- Fill the rest automatically: [Autofill a grid](autofill-a-grid.md).
- All Search controls: [Web app reference](../reference/web-app.md).
