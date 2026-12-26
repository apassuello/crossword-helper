# Use your own word lists

## Goal

Add a word list of your own, check how the app reads it before you commit to it, and choose it in Search and
Autofill. Use this when the shipped list lacks words you want, such as names or topic vocabulary.

## Prerequisites

- The app is running ([Install the app](install-on-macos.md)), started from the project folder.
- A plain text file with your words.

## Steps

### 1. Prepare the file

Put one entry per line. Each line can be a bare word, a word with a score after a semicolon, or a word with
a score after a comma:

```text
# my list (blank lines and lines starting with # are ignored)
ZEBRA;80
quiz,60
CAFÉ
```

The full rules (letters A-Z only, accents folded, 3 to 21 letters, scores, duplicates) are in
[File formats](../reference/file-formats.md#word-list-file). The upload preview tells you how many lines were
skipped and why, so you can fix the file before you confirm.

### 2. Upload it in the app

1. Open the **Lists** tool in the left rail.
2. Click `Upload Wordlist`.
3. Type a name in `Wordlist Name:` and choose the file with `Select File:`.
4. Click `Upload`. Nothing is stored yet: the app shows a `Preview` with the number of valid words, the
   number skipped with the reason for each kind, and the first words with their scores.
5. Click `Confirm` to store the list, or `Cancel` to throw the preview away. A stored list is ticked for you, and
   the panel says so. Lists that were ticked stay ticked.

![The upload preview: 3 valid words, 1 skipped as not letters only, with Confirm and Cancel](../images/lists-upload-preview.png)

*The preview for the example file above: ICE CREAM is skipped as not letters only, and CAFÉ is stored as CAFE.*

If the preview finds no valid words, the app refuses the upload and reports why.

The list is stored as a text file under `data/wordlists/custom/` in the project folder. [?] *Uploading under the
name of an existing custom list appears from the code to add the new words to that list rather than replace
it, and the list's displayed name may be the name you typed with underscores shown as spaces; neither was run
for this page.*

### 3. Use it

Your list is ticked as soon as it is stored. The app has one set of ticks, which you can change in three places: in
**Lists**, beside each list's name; in **Search**; and in **Autofill** under Word Lists, where yours is under
**Custom**. All three always show the same.

- **To use only your list:** untick `Comprehensive Dictionary`.
- **To make a fill prefer it:** in Autofill, a ticked custom list shows a `Priority theme list` choice; select it
  ([Autofill a grid](autofill-a-grid.md)).
- **What else follows the ticks:** `Verify words` and `Clean grid` use them too (the `Comprehensive Dictionary` when
  none is ticked), and the grid's [theme list](#6-the-theme-list) whether it is ticked or not, so the words of those
  lists count as valid ([Check and clean a grid](check-and-clean-a-grid.md)).

### 4. Which list's score a word gets

A list can give a word a score (`ZEBRA;80`) or only name it (`ZEBRA`). In the **Lists** tool each list says which
kind it is:

| The list says | It means |
|---|---|
| `scores of its own` | At least one word in the list has a score |
| `scored by its letters` | No word has one: each word takes another ticked list's score, or one the app works out from its letters |

A list that says neither could not be counted.

Ticking a list can change a word's score, up or down, and so move the word above or below `Min Score`. A score of 0
means never: a list that gives a word 0 takes it away, unless a list you ticked before it gives the word a higher score.
Your own [verdicts](reject-a-word.md), the lines of `My verdicts`, come before every ticked list: there you can reject a
word, approve one or give it a score of your own. When several ticked lists hold the same word, and you have no verdict
on it:

- The first list you ticked that **gives the word a score** decides it.
- A list that only names the word is passed over, even if you ticked it first. This goes word by word: a list that
  says `scores of its own` may still hold some words without one.
- If no ticked list gives the word a score, the app works one out from its letters.

For example, `Comprehensive Dictionary` is ticked from the start and has no scores. You upload a list holding
`ZEBRA;80`: ZEBRA scores 80, although the dictionary was ticked first. Now tick a second list holding `ZEBRA;40`:
ZEBRA stays at 80, because your first list was ticked before it. To make the second one decide, untick the first
list and tick it again.

What counts is the order in which you ticked the lists, not the order they appear in on screen, and the app does not
show it. A list you tick goes to the end of the order, and the app remembers the order when you reload the page.

### 5. Change or remove a custom list

Select the list in the **Lists** tool. `Add Words` opens a box (`Enter words (one per line)`) that you submit with
`Add Words to List`, and `Show Stats` shows its size and letter statistics. The delete button asks, in a browser
dialog, `Delete wordlist "custom/<name>"? This cannot be undone.`

The shipped lists are read-only. The app refuses to overwrite or delete them and tells you to create a
custom list instead.

### 6. The theme list

The app keeps the words of a grid's [theme set](add-theme-words.md) as a custom list, named from the set, such as
`Theme Thirty Rock` (`data/wordlists/custom/theme_thirty_rock.txt`). It shows the next time you open **Lists**,
**Search** or **Autofill**.

- `Verify words` and `Clean grid` read the open grid's theme list without a tick. Every other tool reads it only when
  you tick it, like any list.
- The app rewrites it from the set, so change the words in the Theme tool: a change made in the file is lost.
- Do not use `Add Words` on it. That removes the line that marks the file as the app's: the app then leaves the file as
  it is and writes the set to another list, ending in `_2`.
- The ticks are the same for every grid: a ticked theme list stays ticked, with its words, when you open another puzzle.
- Two sets named from the same title share one list, which holds the set written last.
- Remove every entry and the title, and the file keeps its last words. The app deletes no theme list: use the delete
  button.

It is not the `Priority theme list` of step 3, a choice you can make for any ticked custom list.

## Final Result

Your list appears in Search and in Autofill's Word Lists, and a search for a pattern that your words fit
returns them with your list's file name shown as the source.

## Next Steps

- The word list file format: [File formats](../reference/file-formats.md).
- Put your own theme entries into the grid: [Add theme words](add-theme-words.md).
