# The assistant's conversation: kept over a reload, put away with its puzzle, saved as text

2026-12-26. Approved by the owner at 14:27 ("go with recommendations", `worker-session-2`'s tab), choices 4 to 6 of six;
choices 1 to 3 (models, effort) are a second pull request. This page is what the tests are written from.

Today a reload loses the conversation, and so does opening another grid (Decision 36 of the
[theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md)). Decision 36's reason stays: a proposed row's facts
are true of the set its turn sent, so no conversation is ever shown on another puzzle.

## What the constructor sees

1. After a reload that reopens the same puzzle, the conversation is there again: messages, answers, look-ups, cards and cost. The next message continues it.
2. Opening another save, a new grid or an import puts the conversation away with its puzzle. The other puzzle shows its own conversation, or none. Reopening the first puzzle in the same tab brings its conversation back. Opening again the puzzle already open keeps it too, unless there is no room for it (below).
3. Saving under a new name, or a save that becomes a `(copy)`, keeps the conversation with the grid on screen: it moves to the new save, and the old name has none. So does a `(copy)` made by the save as the page is left: after the reload it is there with the copy.
4. `New conversation` also forgets the kept one. Closing the tab forgets all of them.
5. An answer still being written when another grid is opened is lost with its question, and its cost is not in the sum. At a reload it depends on the browser: Firefox ends the answer before the page goes, so it is kept as one that was cut off, with its cost; Chrome does not, and it is lost with its question. Either way the conversation before it is kept and goes on.
6. An answer that failed or was stopped is kept as it looked, with its cost, and is still not remembered by the assistant.
7. What is typed in the box is not kept over a reload. It stays when another grid is opened, as today.

8. An update of the app that changes the assistant's prompt or tools can make Anthropic refuse a conversation begun before it. The page keeps it all the same; only the guide says so in this piece.

## Cards of a conversation that came back

The page cannot tell whether a verdict changed meanwhile, so every card that came back counts as out of date:

- The fills found and the ways out cannot be applied and draw nothing on the grid. Their note reads `From before the page was reloaded or another grid was opened. Ask again to use one.` The notes on a rejected word and on a fill already in the grid stay as they are and come first.
- Places tried behave as they do today when the lists or verdicts have changed since, with the note above in place of theirs (`to use one` included).
- Tried squares keep their button, as today. In place of what the check found: `What the check found in this try is not shown: it is from before the page was reloaded or another grid was opened.`
- The count of places beside a proposed entry is not shown.
- A proposed entry keeps `Add to set` while every entry of the set its look-up was asked with is still in the set. Adding one entry therefore leaves the others their button. Once one of those entries is gone, the row stays without the button.

Turns sent after the conversation came back are ordinary ones.

## When there is no room

The browser gives a tab limited storage. When a conversation does not fit, the ones of other puzzles are dropped, the
one longest unchanged first, until it does. If it does not fit alone, the others stay, nothing of it is kept, no older version either, and
the panel says: `This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.` The conversation on
screen goes on. A browser that refuses storage altogether gives the same sentence. A kept record that cannot be read, or whose turns are not turns (each an object with its `parts` in a list), counts as none.

## `Save as text`

A button beside `New conversation`, there when the conversation has a turn, off while an answer is being written. It
downloads `assistant-conversation.txt`:

    Conversation with the assistant
    Cost: about $0.21

    You: [Black squares] keep it open
    Look-up: Looked at the grid: no dead end
    Assistant: Row 4 would do.

    You: why not row 3?
    Not finished: You stopped this answer. This message and its answer are not remembered.

The cost line is absent when no cost is known, and is worded as in the panel (`under $0.01`). The name of a command stands in
brackets, alone if nothing was typed. Parts stand in the order they came; a look-up is its summary on one line. The
thinking is left out. The file cannot be loaded back.

## Names

- `useAssistant` takes `docId`, the open puzzle's id, beside `docEpoch`. A change of `docEpoch` means the document was replaced; a change of `docId` alone means the same document under a new id. Without `docId` nothing is kept. It also returns `notKept`, true while the sentence above applies.
- `useAssistant` also returns `conversationKey`, a number that changes whenever the screen goes to another conversation or to a new one, and not while one goes on. The view uses it so that nothing opened or said in one conversation (`What it considered`, a failed `never`) is still open in the next.
- A turn that came back has `restored: true`; other turns lack the key.
- `src/lib/assistantStore.js`: `keep(docId, { turns, conversation, cost })` returns whether it was kept; `recall(docId)` returns that object or `null`; `move(fromId, toId)`; `forget(docId)`. It uses `sessionStorage`, one key per puzzle, each starting with `crossword_assistant:`. No function throws.
- `src/lib/conversationText.js`: `conversationText({ turns, cost })` returns the file's text, ending with one newline.

## Trap

When the puzzle changes, one render has the new `docId` with the old turns. Writing in an effect at that moment files the old
conversation under the new puzzle. The tests check what is stored for both puzzles after every kind of replacement.
An answer can also end in the very render that brings the new puzzle: it is then kept for the puzzle it was asked on.

## Not in this piece

Loading a file back, keeping conversations after the tab closes, the models and the effort, anything in the backend.
