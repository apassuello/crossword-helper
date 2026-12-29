# Use the theme assistant

## Goal

Get help with a puzzle from a chat with Claude, Anthropic's AI model: finding theme entries, choosing between them,
deciding where they go in the grid, placing the black squares, and then the fill: where to start, what to do when
nothing fits, whole fills for a corner you point at, and what to look at once the grid is full. The assistant has its
own place in the tool rail. The line at the top of its panel names the next step of the construction, and shows without a
key. The chat is optional. Everything else in the app works without it.

## Before you decide

- **It costs money.** Anthropic bills each answer to your own account. In tries on 15×15 puzzles in December 2026,
  `Check` and `Prune` cost about 5 US cents an answer, and the other buttons between 7 and 28. Those search the
  word lists or try squares in the grid before they answer. A long conversation costs more, because all of it is sent
  again with each message. Above the conversation the chat shows `This conversation so far: about $…`, the sum of
  its answers at the prices the app has in it. It is an estimate, not Anthropic's bill. [?] *Those tries were made
  before the assistant was set to think harder and to keep a conversation for an hour. Two were repeated with those
  settings: `Black squares` cost 20 cents, and an `Expand` that made eleven searches 48.* All of these ran on Opus 5.5. You
  can [choose another model](#choose-the-model-and-the-effort): it changes the price.
- **What is sent.** Your messages, your theme set with its title, what the assistant finds in your word lists, and your
  grid with every message: a description of it in words (how many black squares and words it has, where each theme word
  stands, the entries with the fewest words left, its rows), the squares you have marked as theme words, the entry you
  have selected and the area you have chosen. It goes to Anthropic, under your account. Nothing is sent until you press a
  button of the chat or `Send`. The line that names the next step is worked out on your computer and sends nothing.
- **It proposes, and you decide.** Nothing goes into your set or your grid until you click. It can be wrong, also
  about what it has just counted, so check what matters to you.

## Set it up, once

You need the app installed ([Install Crossword Helper](install-on-macos.md)). Run the commands below in Terminal,
in the project folder.

### 1. Check the Python version

The assistant needs Python 3.10 or later. The rest of the app also runs on 3.9, which is what Apple's own developer
tools install, so check which one the app was set up with:

```bash
venv/bin/python3 --version
```

If it prints 3.9, install a newer Python from [python.org](https://www.python.org/downloads/), open a new Terminal window, and set
the app up again with it:

```bash
python3 --version              # must now print 3.10 or later
python3 -m venv --clear venv
./setup.sh
```

The second line matters: without it, `./setup.sh` keeps the old Python. Your word lists and saved grids are not
touched.

### 2. Install its package

```bash
source venv/bin/activate
pip install -r requirements-assistant.txt
```

### 3. Get a key from Anthropic

The key is what lets the app ask Claude on your account. In the [Claude Console](https://platform.claude.com/):

1. Sign in, or create an account.
2. Buy credits on the Billing page. Answers are paid from them, and stop when they run out.
3. If you like, set your own monthly limit under
   [Spend limits](https://platform.claude.com/docs/en/api/rate-limits).
4. Create a key on the [API keys](https://platform.claude.com/keys/api-keys) page. For `Scope`, choose a workspace, not
   `Organization`. The key is shown only once: copy it.

Anthropic describes these steps in [Get your Claude API key](https://platform.claude.com/docs/en/get-api-key). [?] *The
steps in the Console are taken from Anthropic's pages, read in December 2026. They were not carried out with a new
account for this page.*

Treat the key like a password. Anyone who has it can spend your credits. Do not write it in a file of the project.

### 4. Start the app with the key

The app reads the key when it starts. Stop the app first if it is running (`Ctrl+C`). There are two ways to give it.

**Paste it each time.** After the first line, paste the key and press `Return`. Nothing shows while you paste.

```bash
source venv/bin/activate
read -rs ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY && python3 run.py
```

**Or keep it in your Mac's Keychain**, where passwords are kept. Store it once:

```bash
security add-generic-password -a "$USER" -s crossword-helper-anthropic -w
```

Terminal asks for the password data: paste the key. Then start the app like this each time:

```bash
source venv/bin/activate
ANTHROPIC_API_KEY="$(security find-generic-password -s crossword-helper-anthropic -w)" python3 run.py
```

To replace the key later, run the first command with `-U` before `-w`. [?] *Storing and reading a key were checked; the
question that Terminal asks was seen, but could not be answered by the script that checked this page.*

### 5. Open the chat

In the app, click **Assistant** in the left rail, between `Theme` and `Review`. A panel headed `Assistant` opens, with
`×` to close it. If something is still missing, the panel says what, under the line that names the next step.

The panel lies over the tool on the right. Any other tool in the rail closes it, and `×` shows what was there before. Your
conversation, what you have typed in its box and an answer being written are all kept. Opened while the Theme panel is
shown, it covers that panel and does not close it: what you typed there stays, a running `Apply All Best Placements` goes
on, and `×` or `Theme` shows the panel again. Any other tool closes the Theme panel too, as it always does. What a
reload or another grid keeps is under [Keep a conversation](#keep-a-conversation).

![The Assistant panel: the line naming the next step at the top, the command buttons, the Model and Effort lists, and a message typed in the box](../images/assistant-ready.png)

*The chat before the first message, with no theme set and an empty grid. The line at the top reads `Next: a theme. Add its
entries under Theme, or start on the black squares.`, and has no `Ask`. `Expand` is on because something is typed. The
others are grey until there is a set, a grid or a chosen area for them to work on.*

## Use it, in the order of the work

A button sends a ready-made question, with the assistant's own notes on that task, which the app sends along unless the
conversation holds them already. `Expand` needs some words in the box; with the others you can add some, such as
"I need four of them." An answer usually takes less than a minute. [?] *That was seen before the assistant was set to think harder; it may now take longer.*
Above it, small lines tell you what the assistant did, such as
`Checked your set`. Click one to see the details.

While you wait, grey text under `Thinking, not checked:` shows Claude's own summary of its thinking as it arrives. It may
hold wrong turns, and nothing in it has been checked. It folds away when a small line or the answer's text follows. Once
the answer has ended, also after `Stop` or a failure, click `What it considered` to read all of it. You can scroll up to
an earlier answer while it thinks: neither the thinking nor `Stop` pulls you back down.

Under each of your messages a line starts with `Sent with it:` and says in short what was sent about your grid: how many
theme words are on it, the black squares and words against the usual maximums, whether a dead end was found (`with words
of 50 or more` while the box under the grid is ticked), and the entry you had selected. The assistant reads the grid as it stood at each message, so after you change the grid, send a new
message and it sees the change. If the app could not read the grid, the line says why instead, and the assistant answers
without it. Above the conversation, `This conversation so far` gives what the answers have cost. It starts with the first
answer. Each grid's conversation has its own sum, and `New conversation` sets it back.

### See what comes next: the line at the top

At the top of the panel a line starts with `Next:` and names the next step of the construction, from your grid, your theme
set and your ticked word lists. The app works it out itself, not Claude: it shows without a key and sends nothing to
Anthropic. It is read when you open the panel, and again half a second after you stop changing the grid, the set, the
ticked lists, the minimum score or the short entries the box under the grid counts by. The first of these that applies is
shown:

| The line, by example | What it asks of you |
|---|---|
| `Next: a theme. Add its entries under Theme, or start on the black squares.` | Your set has no theme word and the grid is blank. This line has no `Ask`: the idea is yours |
| `Next: a partner for SECONDWIND, 10 letters.` | A long theme word has no partner, and the black squares are not done: find an entry of that length. An entry that can stand in the middle row needs none |
| `Next: place the theme. 1 of 3 on the grid.` | Write the long theme words into the grid before the black squares |
| `Next: black squares. 12 in, 38 is the usual maximum.` | Go on with the black squares |
| `Next: mend the pattern. 2 entries under three letters.` or `Next: mend the pattern. The grid is not in one piece.` | Change the black squares |
| `Next: a way out of the dead end at 17 Across.` | The grid cannot be filled as it stands: change a word or a black square |
| `Next: 2 theme words still to place: HAIL, FOG.` | Write these into the grid, short ones included |
| `Next: fill. The tightest entry is 35 Down, 44 words left.` | Fill. The entry it names is the open one with the fewest words left |
| `Next: review the full grid.` | Read it through. `1 word is in none of your lists.` may follow; the `Review` tool lists it |

With `Must go in` pressed on some theme words in the Theme tool, the lines about your theme count those only. The same
step is also under the grid whichever tool is open, with the step after it: see
[Where you are](../reference/web-app.md#where-you-are).

A theme word is long from 8 letters; when none that counts is that long, all of them count as long. The black squares are
done once no open entry runs from one edge of the grid to the other, or once you are at the usual maximum of black squares.
So a long entry you mean to leave open from edge to edge keeps the line at the black squares until you fill it or reach
that maximum.

`Ask`, beside the line, asks Claude what to do about it. The app sends a ready-made question with the line in it, and the
assistant's notes on that step, along with whatever you have typed in the box. It is billed like any other message. `Ask`
is off while an answer is being written and while the line is being read again after a change. While autofill runs the line
is not read: one already there stays, with `Ask` off. There is no `Ask` when the assistant cannot run. When the app cannot
read the grid, there is no line.

### Find entries: `Expand`

Type the idea, for example "phrases that start with a kind of weather", and press `Expand`. The assistant searches
the word lists you have ticked, and a list of phrases that comes with the app. It proposes entries with their lengths and says which ones pair up. `Add to set` beside an entry puts it in your set.

Once your black squares are in, and the check finds no dead end in the grid, a proposed entry may also say
`fits 4 places in the grid` or `fits no place in the grid`. That counts the places the grid has for it now, leaving out
those where writing it would make a dead end. Nothing is said for an entry when one of its places could not be judged
(see [Not judged yet](#not-judged-yet)). The figure goes away once you change the grid, the ticked lists, the minimum
score or the short entries the box under the grid counts by.

![Entries proposed by the assistant, each with its length, its partner and an Add to set button](../images/assistant-expand.png)

*A real answer to the message above. "Not in your set" means that the partner is another of the proposals: add both.*

### Mend the lengths: `Repair`

In a symmetric grid, theme entries sit opposite a partner of the same length. Press `Repair` when the set shows
entries without a partner. It names them and offers entries of the missing length, each with `Add to set`, or
another way out, such as the centre row for an entry with an odd number of letters.

### Look for the odd one out: `Check`

Press `Check` when the set feels complete. It says what rule it thinks your entries follow, and which entry breaks it: a
key word at the other end of the phrase, or a word used twice. If it read your idea wrongly, tell it the idea
and ask again.

### Choose: `Prune`

With more entries than you need, type how many you want to keep and press `Prune`. It groups the entries by
length, says what speaks against some of them, and gives a few combinations that work, with the one it prefers.

### Place the entries: `Place theme`

Press `Place theme`, or ask in your own words, for example "where could HAIL still go?". The answer gives a row and
columns for each entry, with the reason. The assistant is told to try every place it proposes on a copy of your grid
first, all the words together, with the black squares their ends need. Under the answer you then see a card for each
place. Nothing goes into your grid until you press the button under the cards.

Once your black squares are in, the assistant can also look for the places of the theme words that are not in the grid
yet, among the entries your grid has. The small line above the answer then reads, for example,
`Looked for places: 2 theme words not on the grid`. Click it to see, for each word, how many places it has, such as
`HAIL: 12 places, 2 dead ends, 3 not judged.`

#### What a card says

| On the card | It means |
|---|---|
| `HAIL · 23 Down` | The word, and the entry it would go into, with the number that entry has once the words are in |
| `Adds 2 black squares: row 4, column 10 · row 12, column 6.` | The black squares the word needs at its ends, their mirror squares included. Rows count from the top and columns from the left, from 1 |
| `22 Across 3 (5 at any score)` | How many words are left for an entry that crosses the word: 3 at your minimum score, 5 with words of any score. One figure when the two are the same. `22 Across 5 at any score` when the check gave no figure at your minimum, because it found a dead end there |
| `Would finish 5 Across as letters that are in none of the lists.` | The word fills the last empty square of 5 Across, and no ticked list holds what 5 Across then reads |
| `Would finish 5 Across as a word under the minimum score.` | The same, but your lists hold it under your minimum score |
| `Not judged yet: …` | No figures for this place: see below |

Once the answer has ended you see the cards. All their figures are taken with all their words in the grid, so they hold
for the words together. A crossing entry that is itself one of those words, or that was full already, has no figure.

Point at a card, or reach it with `Tab`, to see its word and black squares in grey on the grid. Point at the button to
see them all. Nothing is written by pointing.

#### Not judged yet

`Not judged yet: 9 of the entries it crosses still run from edge to edge.` means that the app will not say anything
about this place yet. This is usual before the black squares are in. In a full-size grid, few words are long enough to
run from one edge to the other, and two or three crossing letters often rule them all out, so a check would call almost
every place a dead end. Put in more black squares and ask again. You can also place the word now: the button stays.

When one of the words tried cannot be judged, none is, since they were tried together. The other cards then say
`Not judged yet: it was tried together with SECONDWIND, which cannot be judged.`

#### The line above the cards

| It says | It means |
|---|---|
| `No dead end found. Tightest crossing: 12 words.` | The check found no entry left without a word. 12 is the fewest words any crossing entry on the cards keeps. It is no promise that the grid can be filled. Read the cards too: an entry that the words finish as letters in no list is not counted as a dead end |
| `Dead end: the grid can't be filled with the word here.` (`with these words here`) | With the words in, some entry has no word left |
| `The grid is a dead end with or without this: the words run out at 17 Across.` (`with or without these`) | The grid could not be filled before these words, so do not blame the places for that. Mend 17 Across |
| `… It holds with words of any score.` | The dead end is there at your minimum score only. With words of any score there is none, so lowering the minimum would help |

None of these lines shows while a card is not judged. `The numbers on the cards are those the grid has with these words in.` appears
when a card adds black squares, because a new black square can change the numbering of the entries.

#### `Place` and `Place all`

`Place` (for one word) or `Place all` (for several) writes exactly what was tried: the words, their black squares and
their mirror squares, whatever the `Symmetry` switch says. It locks the letters of the words and adds the words to your
theme set if they are not in it. A message says, for example, `Placed HAIL and FOG. Added 2 black squares.` One `Undo`
takes back the letters, the locks and the black squares; the words stay in your theme set. The button is there for a
dead end too: the choice is yours. There is one button for all the words, since the figures hold for them together.

The button is off while autofill or `Apply All Best Placements` runs, and when a square it would black has a theme lock
(rest the pointer on the button: `One of its squares has a theme lock`).

Once you change the grid, tick other word lists, change a word in `My verdicts`, or change the minimum score or the short
entries the box under the grid counts by, the figures belong to another grid: the lines above and the button go. A card whose word and black squares
are all in your grid says `in your grid`. Unless every card does, a line reads
`These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.`

You can also place the entries by hand, in the Theme panel (`Theme` in the left rail) or by typing them in the grid
([Add theme words](add-theme-words.md)). If the answer also proposes other black squares, with `Add these squares`, place
the words first and add those squares after.

### Start the black squares: `Black squares`

With your theme entries in the grid, press `Black squares`. The assistant reads the state of the grid that goes with the message, tries a few squares in a copy of it, and
proposes the ones that help, with the reason. Point at the squares under the answer or at the button, or reach the button
with `Tab`, to see them in grey on the grid. Nothing is written by pointing. `Add these squares` adds them with their mirror
squares, whatever the `Symmetry` switch says. One `Undo` takes them all out again. Then press `Black squares` again for the
next few.

Beside the button a line starts with `With these changes:` and says what the check found in that copy: `No dead end found.`,
or `a dead end`, with the entry for which no word of your lists is left once every crossing is counted. That is the entry
the line under the grid names after the click. It comes from the check, not from the assistant's words. With
`Count only words of 50 or more` ticked under the grid, the assistant is sent the grid's state, and looks at the grid,
with the words of that score or more, and the line says so (`no word of 50 or more is left for 23 Across`). Once you change the grid, tick other word lists,
change a word in `My verdicts`, or change the box, the figure or the cut-off beside it, a line says that what the check found is not shown: ask again for a
fresh try.

Two more lines that start with `With these changes:` may follow, each only when it is true of the tried grid:
`2 entries under three letters.` (with their number) and `the grid is not in one piece.`

![Six black squares added to a grid with three theme entries, beside the answer that proposed them](../images/assistant-black-squares.png)

*A first step, after `Add these squares`. The line at the top of the panel reads `Next: black squares. 6 in, 38 is the
usual maximum.`, and the line under the grid still reads `This grid can't be filled as it stands: the words run out at
1 Down.` That is normal this early: the long columns need more black squares.*

If nothing fits any more, it says what to change first instead of adding squares.

### Move or take out black squares

The assistant can also try opening black squares that are in your grid, alone or together with new ones, which is a move.
Ask for it in your own words, for example "try moving the black squares near 20 Down". Under the answer you then see
the squares `To open` and the squares `To black`, and the button reads `Make these changes`, with how many squares it opens
and blacks beside it. Pointing at it draws the move on the grid, as for added squares: a square to open shows as an empty
one. One click makes the whole move, mirror squares included, and one `Undo` takes it back. An opened square is empty.

A move goes in whole or not at all. If a letter or a theme lock is on a square it would black, or on that square's mirror
square, or if a marked theme word ends at a square it would open (a try made before you marked the word), a line says so
in place of the button. A try does not open the black square at the end of a theme entry of your set,
since the entry would no longer end there.

### Try a swap of two theme words

At a dead end, or when a theme word seems to sit in the wrong place, it may help to make two of your theme words change
places. Ask in your own words, for example "would swapping two theme words free the grid?". The assistant can try a swap
on a copy of your grid, and is told to try one before it proposes it. Your grid does not change.

The small line above the answer then reads, for example, `Tried a swap of START and COMET`, or
`Tried a swap of START and COMET: the app refuses it`. Click it to see the rows of the grid it looked at.

- Both words must be marked as theme words, complete and of the same length.
- A swap also changes letters in the entries that cross the two words. The app can refuse it for that. The assistant is
  told to say why, and to name the entries in the way.
- No dead end found is no promise that the grid can be filled.

A try has no card and no button. You make the swap yourself, in the Grid tool:
[Swap two theme words](add-theme-words.md#10-swap-two-theme-words).

### Fill a corner: `Fill this area`

Click `Choose an area` above the buttons and drag a rectangle on the grid, then press `Fill this area`. The app searches the word
lists you have ticked for words that fill every entry through the area, to its end, so letters can land outside the
rectangle. The search runs on your computer, for ten seconds at most. While the assistant searches, the panel says
`Searching, up to a minute…`. When the search proves that the corner cannot be filled, it goes on by itself to see what
would free it, which takes longer: see [When no fill exists](#when-no-fill-exists). The assistant reads what the search finds, may search again without a word it dislikes, and says what it would take and why.

Under the answer each fill is a card, three at most, with every word it finishes and the word's score. Point at a card to see its
letters in grey on the grid. `Apply` writes them, and one `Undo` takes them back. No dead end was found after any of
these fills, which is no promise that the rest of the grid can be filled. The first cards differ in the longest entry; when it has
only one word that works, two cards can be one short word apart.

Beside each word of a card, `never` [rejects it for good](reject-a-word.md). It asks Claude nothing, so it costs
nothing: the word is marked `rejected`, and no card that holds it can be applied. Ask again for fills without it.

The small line above the answer says how the search ended:

| It says | It means |
|---|---|
| `3 fills found, the most one search gives. There may be others` | Ask for other fills, or name a word to keep or to leave out |
| `… and no other exists …: every word was tried` | You see every fill there is with these word lists, this minimum score and the words kept or left out |
| `no fill exists …: every word was tried` | The corner cannot be filled as it stands, with these lists, this minimum and the words the line says were kept or left out. The line goes on with what would free it: see [When no fill exists](#when-no-fill-exists) |
| `… before the time ran out` | Nothing is proved. Choose a smaller area, or name a word to keep |
| `not searched, because keeping … leaves a dead end` | The kept word is what stands in the way, not the grid |
| `not searched, because …` | An entry has no word to begin with, or the grid is a dead end already. The line names the entry |

You can also ask in your own words, for example "fill it again without LENAS". `Clear` forgets the area. Once you change
the grid, the ticked lists or the minimum score, the cards can no longer be applied: ask again.

The Autofill tool has a button of the same name for the same area, which needs no key and gives no advice:
[Fill an area](fill-an-area.md). The Search tool uses the same area too, also without a key: it lists
[the words of one entry that have a fill of it](pick-a-word-for-an-entry.md#in-a-corner-mark-the-area).

#### When no fill exists

When every word has been tried and the corner cannot be filled, the search changes one thing at a time and looks again:

- it takes back one finished word that crosses the words of the corner, if that is not a word of your theme set;
- it makes one square of your rectangle black, together with its mirror square, where neither holds a letter, no entry
  of one or two squares would appear and the grid stays in one piece;
- it lowers the minimum score, five lower each time and last down to 0, which counts every word of your ticked lists
  that you have not rejected,
  and it also tries any word you have not rejected, whatever its score, in entries of up to 3 or 4 letters. With the box
  `Count only words of … or more` under the grid unticked, there is no minimum to lower;
- it takes back a theme word, only when none of those words and black squares frees the corner.

It never makes two changes at once. The wait is longer, and `Searching, up to a minute…` stays. These are limits set in
the app: ten seconds for the first search, then up to twelve for each of the four kinds of change, so close to a minute
in all, before the assistant writes its answer. Nothing of this happens when the line says that the time ran out, or
`not searched`.

The line above the answer then goes on with what was found:

| It says | It means |
|---|---|
| `Taking back STORAGE frees it.` | With that word taken out, the corner can be filled |
| `A black square at row 1, column 12 frees it.` | With that square of your rectangle and its mirror square black, the corner can be filled |
| `It fills at 45.` | It can be filled with a minimum score of 45. At 0, words of any score count, except rejected ones |
| `It fills with any word in entries of up to 4 letters.` | It can be filled when entries that short take every word, and longer ones keep your minimum |
| `Taking back the theme word … frees it.` | None of the other words and black squares it tried frees it, but giving up that theme word does |
| `No word crossing the area, theme words aside, frees it when taken back.` | Deleting any one finished word that crosses the words of the corner does not help, your theme words not counted. A word farther out was not tried |
| `No black square inside the area frees it without erasing a letter.` | No black square in your rectangle, with its mirror square, helps. A square outside the rectangle was not tried, nor one whose mirror square holds a letter |
| `No lower minimum frees it.` | Even with every word of your ticked lists you have not rejected, whatever its score, the corner cannot be filled as the grid stands, any word you asked to leave out staying out. Lowering the minimum will not help: another word list or another change to the grid might |
| `No theme word crossing the area frees it when taken back.` | Giving up any one theme word that crosses the words of the corner does not help. A theme word farther out was not tried |
| `… not every way was tried.` | The time ran out before every change of that kind had been searched to the end. Nothing is proved about it |

Where there was nothing to try, the line says nothing: for example about a lower minimum when none is set, or about
theme words when another word or a black square already frees the corner.

Under the answer there is a card for each change that works, and a theme word's card comes last. Point at a card, or
reach it with `Tab`, to see in grey on the grid a fill found with that change. A square the change would empty
shows its new letter or nothing, and the black squares it would add are drawn. Nothing is written by pointing.

- `Take back` empties the squares of the word, except those that belong to another finished word.
- `Add` blacks the square and its mirror square, whatever the `Symmetry` switch says.

Neither writes a letter, and one `Undo` takes it back. Then press `Fill this area` again to get fills for the changed
grid.

A lower minimum has no button, because the minimum is your setting. To use it, change the setting and ask again:

- for `It fills at 45`, set `Min Score` in the Autofill tool to the card's figure. The slider moves in tens, so where it
  cannot stop on that figure, set the ten below it (40 for 45). For `It fills at 0`, set it to 0, or untick
  `Count only words of … or more` under the grid;
- for `It fills with any word in entries of up to 4 letters`, choose that length at `except in entries of up to` under
  the grid.

A theme word has no button either, and its card says `theme word`. Your theme words are yours to give up: unlock its
squares if you have locked them, and delete it yourself.

A button is off once you have changed the grid, the ticked lists, `My verdicts` or the minimum score since the search; ask again. It is
also off while autofill or `Apply All Best Placements` runs. `Take back` and `Add` are off, too, when one of the squares
they would change has a theme lock; for `Add`, the mirror square counts as well.

When nothing frees the corner, these are left to try by hand, since the search does not try them:

- delete a word farther out, one that does not cross the words of the corner;
- add a black square outside your rectangle, or one whose mirror square holds a letter (with `Symmetry` on, that letter
  is erased);
- make two of these changes at once.

You can also tick another word list, or choose a smaller area.

The assistant may propose a black square outside your rectangle itself, with `Add these squares`. Such a square has only
passed the check for dead ends. Press `Fill this area` again once it is in: only that search says whether the corner can
now be filled.

### Ask in your own words

Type a question and press `Enter` or `Send`. `Shift+Enter` starts a new line. The assistant remembers the
conversation, so "why not row 3?" works. `New conversation` starts afresh, which also makes the next answers cheaper.

### Choose the model and the effort

Two lists above the message box say which Claude answers, and how hard it thinks. The app starts on Opus 5.5 at `high`.
Your choice counts from the next message, for all your grids, and stays in this browser.

| `Model` | Price, against Opus 5.5 | Good to know |
|---|---|---|
| `Opus 5.5` | | The one the assistant was tried with |
| `Opus 5.6` | The same | Its thinking shows only after each stretch of it has ended, so `Thinking…` stays longer. Needs an account that lets Anthropic keep your data for 30 days |
| `Sonnet 5.6` | Half | Its thinking shows late in the same way |
| `Fable 5.2` | Double, except for reading back what it has kept of the conversation, which costs the same | Needs an account that lets Anthropic keep your data for 30 days |

These are prices for the same amount of text. Each model writes and thinks more or less than another, so an answer may
not cost half or double. In one try each on 26 December 2026, `Check` as the first message, on a made-up theme of five entries
at `high`, cost 10 cents on Opus 5.6, 6 on Sonnet 5.6 and 22 on Fable 5.2. A first message costs more than the ones that
follow it closely, because Claude reads the app's instructions for the first time. `Effort` is `low`, `medium` or `high`: with less effort Claude thinks less, which is quicker and
cheaper, and may miss more.

Under each answer a line says what it ran on and what it cost, such as `Opus 5.5 · high · about $0.21`. An answer you
stopped shows what its finished steps cost.

You can change either in the middle of a conversation. The new model reads the whole conversation from the start, once, and
in a long conversation that can cost more than the answer. So before you send, a sentence under the lists gives an
estimate: `Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost
about $0.41 on top of its answer, once.` Put the lists back and it goes. The answers themselves cost what the new choice
costs. After a change of `Effort` alone the reading may cost less than that. The new model does not
always see what the other one thought, only what it said.

### Keep a conversation

Each grid has its own conversation. The app keeps it in your browser, for this tab only. It is not saved with the grid
and is not in an export.

- **After a reload** that reopens the same grid, the conversation is there again: your messages, the answers, the small
  lines, the cards and the cost. Your next message continues it.
- **When you open another grid**, with `Open saved`, `New grid` or an import, the conversation is put away with its grid.
  The other grid shows its own conversation, or none. Open the first grid again in the same tab and its conversation is
  back.
- **When you save under a new name**, a save becomes a `(copy)`, or the app
  [keeps a full grid](save-open-and-recover.md#a-full-saved-grid-stays-full), the conversation stays with the grid on
  screen. The old name has none.

It is lost:

- when you close the tab, with the conversations of all your grids;
- when you click `New conversation`, which forgets this grid's conversation and leaves those of your other grids;
- when its grid cannot be got back. A new grid that is still empty is not saved, so it is not there after a reload, and
  neither is its conversation. Click `Save grid` to keep both, before or after you ask. The same goes for an imported grid
  that you replace before it was saved: an import is always a new grid, even of a file you have imported before.

**After an update of the app** you can go on with a conversation begun before it. Anthropic ties Claude's thinking to the
instructions the app gave the assistant at the time, and an update can change them. The assistant then goes on with all
the messages, answers and look-ups, but without what it thought before the update. The next message costs more, because the
whole conversation is read anew.

A reload reopens your most recent save. If you were on an older one and had not changed it, you see the newer grid and
its conversation. Open yours with `Open saved`, and its conversation comes with it.

Let an answer finish before you open a grid or reload. When you open a grid, even the one already open, an answer still
being written is lost, and your message with it; the sum leaves its cost out. At a reload it depends on the browser:
Firefox keeps your message and what had come of the answer, marked as cut off, and Chrome loses both. The conversation
before it is kept either way. An answer that was cut off, that failed or that you stopped is kept as it looked, with its
cost, and the assistant still does not remember it. What you have typed in the box stays
when you open another grid, but not over a reload.

The browser gives a tab only so much room. When it runs short, the app drops the conversations of your other grids, the
one unchanged the longest first, without saying so. If one conversation does not fit even alone, none of it is kept, and
the panel says `This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.`
You can go on with it on screen until then.

#### Cards of a conversation that came back

The app cannot tell whether a word verdict has changed in the meantime. So every card that came back counts as out of
date, even when you have changed nothing. Ask again for fresh ones.

| What came back | What you can still do |
|---|---|
| Fills and ways out | Nothing on them can be applied, and pointing draws nothing. A line reads `From before the page was reloaded or another grid was opened. Ask again to use one.` Under fills, a line about a rejected word, or about a fill already in your grid, is shown in its place |
| Places tried | No line above the cards about dead ends, no `Place` or `Place all`, and pointing draws nothing. The same line shows, unless every card is already in your grid |
| Proposed black squares | `Add these squares` or `Make these changes` stays, and pointing still draws the squares. In place of what the check found, a line reads `What the check found in this try is not shown: it is from before the page was reloaded or another grid was opened.` |
| Proposed entries | `Add to set` stays while your set still has every entry it had when you sent that message, so adding one proposal leaves the others their button. Once you take out or change one of those entries, the button goes. `fits 4 places in the grid` is not shown |

Answers to the messages you send from then on behave as usual.

### Save the words: `Save as text`

`Save as text`, above the conversation beside `New conversation`, downloads `assistant-conversation.txt`. It holds the
cost, your messages (a button's name stands in brackets), the answers, one line for each thing the assistant looked up,
and why an answer was not finished. A heading that the panel shows in bold stands between asterisks in the file, as in
`**Answer:**`. The thinking, the `Sent with it:` lines and the cards are not in it. It is a text to
read: the app cannot load it back. The button is off while an answer is being written. It is there too when the panel says
that the backend cannot be reached or that something is missing, while the conversation itself is hidden.

## Its limits

- As of December 2026 it has been tried on 15×15 grids only, and nobody has taken its advice from an empty grid to a finished
  puzzle.
- It helps with the theme, the black squares and the fill, but it does not fill the whole grid and does not write clues.
  It finds words for an area. For one entry it does not list the words that fit: it names the entry, and the list is in
  `Search` once you select it.
- A large area may end with `before the time ran out` and no fill. When no fill exists, the changes it tries to free the
  area are made one at a time.

## When no answer comes

After each of these but the last, what you typed is back in the box, so you can send it again. The assistant forgets the
message that failed and keeps the conversation before it. The last one is not a missing answer.

| Message | What to do |
|---|---|
| `Nothing came from Anthropic for 120 seconds, so the wait was ended.` | Send it again, or try later. The message comes after about two minutes, or about six if Anthropic never took the request, because the app then tries twice more by itself. `Stop` ends the wait sooner |
| `There is no connection to Anthropic, or it was lost.` | Check your internet connection, then send again |
| `Anthropic rejected the API key.` | Start the app again with the right key |
| `Anthropic reports a problem with your account's billing.` | Look at the Billing page of the Claude Console |
| `… too many requests, or that your spending limit is reached.` | Wait, or look at your limit in the Console |
| `Anthropic could not answer (status …).` | The fault is at Anthropic's end. Try later |
| `The assistant was updated since this conversation began, and this model cannot go on with it.` | Click `New conversation`. To keep the words, click `Save as text` first |
| `This model needs an account that lets Anthropic keep data for 30 days, and yours does not.` | Choose `Opus 5.5` or `Sonnet 5.6` in `Model`, then send again |
| `The conversation is too long for the assistant.` | Click `New conversation`. To keep the words, click `Save as text` first |
| `The assistant stopped: it used its tools too many times …` | Ask for less at once |
| `The backend could not be reached.` | The app itself has stopped. Start it again in Terminal, then send again, or press `Retry` if the panel shows it |
| `This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.` | The conversation on screen goes on, but a reload or opening a grid loses it. Click `Save as text` to keep its words. A browser that refuses to store anything gives the same message. See [Keep a conversation](#keep-a-conversation) |

## Final Result

You have a theme set whose entries pair up, and a grid with the entries and the first black squares in it, all of them put
there by your own clicks.

## Next Steps

- See the whole work, from the idea to the printed page: [Build a themed crossword](../tutorials/themed-crossword.md).
- Place and lock your entries: [Add theme words](add-theme-words.md).
- Go on with the black squares yourself: [Set up the grid](set-up-the-grid.md).
- Every control of the chat: [Web app reference](../reference/web-app.md#assistant).
