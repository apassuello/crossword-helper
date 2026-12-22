# Use the theme assistant

## Goal

Get help with a puzzle from a chat with Claude, Anthropic's AI model: finding theme entries, choosing between them,
deciding where they go in the grid, placing the black squares, and then the fill: where to start, what to do when
nothing fits, and what to look at once the grid is full. The assistant is optional.
Everything else in the app works without it.

## Before you decide

- **It costs money.** Anthropic bills each answer to your own account. In tries on 15×15 puzzles in December 2026,
  `Check` and `Prune` cost about 5 US cents an answer, and the other buttons between 7 and 26. Those search the
  word lists or try squares in the grid before they answer. A long conversation costs more, because all of it is sent
  again with each message. Above the conversation the chat shows `This conversation so far: about $…`, the sum of
  its answers at the prices the app has in it. It is an estimate, not Anthropic's bill. [?] *Those tries were made
  before the assistant was set to think harder and to keep a conversation for an hour; they were not repeated with
  those settings.*
- **What is sent.** Your messages, your theme set with its title, what the assistant finds in your word lists, and your
  grid with every message: a description of it in words (how many black squares and words it has, where each theme word
  stands, the entries with the fewest words left, its rows), the squares you have marked as theme words and the entry you
  have selected. It goes to Anthropic, under your account. Nothing is sent until you press a button of the chat or `Send`.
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

In the app, click **Theme** in the left rail, then `Assistant` at the top of the panel. If something is still missing,
the panel says what.

![The Assistant view with its six buttons, a message typed in the box](../images/assistant-ready.png)

*The chat before the first message. `Expand` is on because something is typed. The others are grey until there is a set or a grid
for them to work on. The picture was taken before the sentence at the top was reworded; it now reads `Your messages, your
theme set and your grid, with every message, are sent to Anthropic.`*

## Use it, in the order of the work

A button sends a ready-made question, with the assistant's own notes on that task, which the app sends along unless the
conversation holds them already. `Expand` needs some words in the box; with the others you can add some, such as
"I need four of them." An answer usually takes less than a minute. [?] *That was seen before the assistant was set to think harder; it may now take longer.*
Above it, small lines tell you what the assistant did, such as
`Checked your set`. Click one to see the details.

Under each of your messages a line starts with `Sent with it:` and says in short what was sent about your grid: how many
theme words are on it, the black squares and words against the usual maximums, whether a dead end was found (`with words
of 50 or more` while the box under the grid is ticked), and the entry you had selected. The assistant reads the grid as it stood at each message, so after you change the grid, send a new
message and it sees the change. If the app could not read the grid, the line says why instead, and the assistant answers
without it. Above the conversation, `This conversation so far` gives what the answers have cost. It starts with the first
answer, and `New conversation` or another grid sets it back.

### Find entries: `Expand`

Type the idea, for example "phrases that start with a kind of weather", and press `Expand`. The assistant searches
the word lists you have ticked, and a list of phrases that comes with the app. It proposes entries with their lengths and says which ones pair up. `Add to set` beside an entry puts it in your set.

![Entries proposed by the assistant, each with its length, its partner and an Add to set button](../images/assistant-expand.png)

*A real answer to the message above. "Not in your set" means that the partner is another of the proposals: add both. The picture was taken before a button carried its note and
before the line under your message: the row `Read the note: expand` no longer comes after a button, and `Sent with it:` now
sits under your message.*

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

It gives a row and columns for each entry, with the reason, and the black squares this forces. It does not place the
entries: do that yourself under `Set`, or by typing them in the grid ([Add theme words](add-theme-words.md)). Place them
first. Then, if the answer proposes black squares, click `Add these squares` under it.

### Start the black squares: `Black squares`

With your theme entries in the grid, press `Black squares`. The assistant reads the state of the grid that goes with the message, tries a few squares in a copy of it, and
proposes the ones that help, with the reason. `Add these squares` adds them with their mirror squares, whatever the `Symmetry`
switch says. One `Undo` takes them all out again. Then press `Black squares` again for the next few.

Beside the button a line starts with `With these changes:` and says what the check found in that copy: `No dead end found.`,
or `a dead end`, with the entry for which no word of your lists is left once every crossing is counted. That is the entry
the line under the grid names after the click. It comes from the check, not from the assistant's words. With
`Count only words of 50 or more` ticked under the grid, the assistant is sent the grid's state, and looks at the grid,
with the words of that score or more, and the line says so (`no word of 50 or more is left for 23 Across`). Once you change the grid, tick other word lists, or
change the box, the figure or the cut-off beside it, a line says that what the check found is not shown: ask again for a
fresh try.

![Six black squares added to a grid with three theme entries, beside the answer that proposed them](../images/assistant-black-squares.png)

*A first step, after `Add these squares`. The line under the grid still names 1 Down: the grid can't be filled as it
stands. That is normal this early: the long columns need more black squares. The picture was taken before that line was
reworded; it now reads `This grid can't be filled as it stands: the words run out at 1 Down.` It was also taken before a
button carried its note, so the row `Read the note: black-squares` no longer comes after a button, and before the line
`Sent with it:` and the cost line.*

If nothing fits any more, it says what to change first instead of adding squares.

### Move or take out black squares

The assistant can also try opening black squares that are in your grid, alone or together with new ones, which is a move.
Ask for it in your own words, for example "try moving the black squares near 20 Down". Under the answer you then see
the squares `To open` and the squares `To black`, and the button reads `Make these changes`, with how many squares it opens
and blacks beside it. One click makes the whole move, mirror squares included, and one `Undo` takes it back. An opened square
is empty.

A move goes in whole or not at all. If a letter or a theme lock is on a square it would black, or on that square's mirror
square, or if a marked theme word ends at a square it would open (a try made before you marked the word), a line says so
in place of the button. A try does not open the black square at the end of a theme entry of your set,
since the entry would no longer end there.

### Ask in your own words

Type a question and press `Enter` or `Send`. `Shift+Enter` starts a new line. The assistant remembers the
conversation, so "why not row 3?" works. `New conversation` starts afresh, which also makes the next answers cheaper. The
conversation is not saved with the grid: it is lost when you open another grid or start a new one, and when you reload the page.

## Its limits

- As of December 2026 it has been tried on 15×15 grids only, and nobody has taken its advice from an empty grid to a finished
  puzzle.
- It helps with the theme, the black squares and the order and method of the fill, but it does not fill the grid
  itself and does not write clues. It cannot list the words that fit an entry: it names the entry, and the list is in
  `Search` once you select it.

## When no answer comes

After each of these, what you typed is back in the box, so you can send it again. The assistant forgets the message that
failed and keeps the conversation before it.

| Message | What to do |
|---|---|
| `Nothing came from Anthropic for 120 seconds, so the wait was ended.` | Send it again, or try later. The message comes after about two minutes, or about six if Anthropic never took the request, because the app then tries twice more by itself. `Stop` ends the wait sooner |
| `There is no connection to Anthropic, or it was lost.` | Check your internet connection, then send again |
| `Anthropic rejected the API key.` | Start the app again with the right key |
| `Anthropic reports a problem with your account's billing.` | Look at the Billing page of the Claude Console |
| `… too many requests, or that your spending limit is reached.` | Wait, or look at your limit in the Console |
| `Anthropic could not answer (status …).` | The fault is at Anthropic's end. Try later |
| `The conversation is too long for the assistant.` | Click `New conversation` |
| `The assistant stopped: it used its tools too many times …` | Ask for less at once |
| `The backend could not be reached.` | The app itself has stopped. Start it again in Terminal, then send again, or press `Retry` if the panel shows it |

## Final Result

You have a theme set whose entries pair up, and a grid with the entries and the first black squares in it, all of them put
there by your own clicks.

## Next Steps

- See the whole work, from the idea to the printed page: [Build a themed crossword](../tutorials/themed-crossword.md).
- Place and lock your entries: [Add theme words](add-theme-words.md).
- Go on with the black squares yourself: [Set up the grid](set-up-the-grid.md).
- Every control of the chat: [Web app reference](../reference/web-app.md#assistant).
