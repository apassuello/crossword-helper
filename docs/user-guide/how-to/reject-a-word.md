# Reject a word for good

## Goal

Stop the app from offering a word you do not want in any puzzle. The same place also lets you approve a word of your
own, or give a word a score of your own.

## Prerequisites

- The app is running and online ([Install the app](install-on-macos.md)).

## Steps

### 1. Click `never` beside the word

A small `never` button stands beside a word where the app proposes it:

- in the words for an entry, at the top of the Search tool ([Pick a word for an entry](pick-a-word-for-an-entry.md));
- in the words with a fill of the marked area behind them, above that list
  ([Pick a word for an entry](pick-a-word-for-an-entry.md));
- in the list of the Review tool ([Check and clean a grid](check-and-clean-a-grid.md#4-review-the-finished-entries));
- on the cards of an area's fill in the Assistant
  ([Fill a corner](use-the-theme-assistant.md#fill-a-corner-fill-this-area)).

The app asks no question: one click rejects the word. While autofill runs, the button does nothing. A word you chose
for this puzzle has no `never` in three places: a word marked `THEME` in the words for an entry, a word of your theme set
in the words of the marked area, and an entry of your theme set in Review.

What you see next depends on where you clicked:

- **Words for an entry:** the list starts again from the first word, without the rejected one. With an area marked, the
  area is searched again too, which can take ten seconds. It is the same when you click in the words of the marked area.
- **Review:** the review is asked again, and the entry is marked `rejected`.
- **An area's fill:** nothing is asked of Claude, since each question is billed. The word reads `rejected` on every card
  that holds it, `Apply` is off on those cards, and a line reads, for example,
  `ARONI is rejected. Ask again for fills without it.`

If the words for an entry, the words of the marked area or the review are open under the Assistant panel, they are asked again
too. If the Lists tool is open under the Assistant panel, `My verdicts` gets the word's line and its `remove` as well:
close the panel to see them.

The cards follow `My verdicts`. A word you rejected in another tool is marked on them too, and the marks are still there
when you close the Assistant panel and open it again. Once you remove the word from `My verdicts`, or give it a score
above 0, `Apply` works again on its cards.

The Assistant's other cards count with `My verdicts`: the places tried for theme words, the ways out of an area, and what
the check found for black squares. Any change of a verdict puts the earlier ones out of date, and they say so: ask again to
use them.

If the app cannot save it, a line says so, for example `ARONI was not rejected: …`. If no answer comes within 10 seconds,
the line reads
`No answer after 10 seconds: ARONI may still have been rejected. My verdicts in the Lists tool shows it.`
Look in `My verdicts` ([step 4](#4-take-a-word-back)), and click `never` again if the word has no line there.

### 2. What a rejected word does from then on

No list of words, count, search or fill offers it, in any grid, whatever `Min Score` is set to. It does not matter
whether `Count only words of … or more` is ticked under the grid. Autofill, Fill an area, Pattern Search and the
assistant's searches leave it out.

One exception: a rejected word of your theme set is still listed first among the words for its entry, marked `THEME`,
with the score 0, when the app finds no dead end with it written in
([Pick a word for an entry](pick-a-word-for-an-entry.md#3-read-the-list)).

### 3. A rejected word that is already in your grid

It stays. Nothing is erased, and the fill check does not mark the entry. The Review tool shows it with the score 0 and
marks it `rejected`. Change the entry yourself if you want the word gone.

### 4. Take a word back

Open the **Lists** tool in the left rail. At the top, `My verdicts` holds one line for each word you have decided on,
such as `ARONI;0`. Click `remove` beside the line. The word is offered again if one of your ticked lists holds it.

If no answer to `remove`, or to `Add verdict` (step 5), comes within 10 seconds, a line reads
`No answer after 10 seconds. The change may still have been saved; the list is read again.`
Look at the list to see whether your change is there.

`My verdicts` is kept in the project folder with your own word lists. It is not one of the lists you tick: the app
always reads it, before every ticked list. It belongs to your copy of the app, not to a puzzle.

### 5. Approve a word, or change its score

In the **Lists** tool, type a line in the field under `My verdicts`: the word, a semicolon and a score from 0 to 100,
such as `PRETTY;95`. Press `Enter` or click `Add verdict`.

- Your score wins over the score of every ticked list.
- A word that no ticked list holds is offered too, with your score.
- The score 0 is the same as `never`. To bring back a word that a list itself scores 0, give it a score above 0 here.
- Each word has one line. A new line for it replaces the old one, so `never` replaces a score you gave, and `remove`
  deletes it.
- `Min Score` still applies: where it counts, a score under it leaves the word out.

A line without a semicolon and a score shows `Write a line as WORD;N, with N from 0 to 100.` A word must have 3 to 21
letters.

## Final Result

`My verdicts` lists your decisions, and every new list of words, count, search and fill follows them.

## Known problems

`Verify words` and `Clean grid` do not read `My verdicts`; they look only at the ticked word lists and the grid's
[theme list](use-your-own-word-lists.md#6-the-theme-list).

- A rejected word that one of those lists holds still passes `Verify words`.
- A word you approved that none of those lists holds is flagged as invalid, **and `Clean grid` erases it** (it asks first).
  To keep it, add the word to [a word list of your own](use-your-own-word-lists.md) and tick that list.

If the file of your verdicts is damaged, `My verdicts` shows `my_verdicts could not be read`, and checks that need your
word lists fail until it is repaired. The file is `data/wordlists/custom/my_verdicts.txt` in the project folder. Do not
rely on Pattern Search meanwhile: it can offer rejected words again.

## Next Steps

- Give scores to many words at once: [Use your own word lists](use-your-own-word-lists.md).
- Every control: [Web app reference](../reference/web-app.md#my-verdicts).
