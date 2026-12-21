# The end of a theme word read by the theme set, in the web app

**Proposed.** To decide whether a black square ends a theme word, the web app would read the theme set the way the
CLI's `grid-report` does: a finished entry whose letters are those of an entry of the set, set-aside entries left
out. Space or a Shift-click on that square, and `Make these changes` on a move that would open it, would then be refused
for every word of the set, whether or not it is marked.

**Why not.** Reading the set takes the CLI's rule for what an entry's letters are, which is crossword logic, and the
project keeps that in the CLI. The app would need a command, the adapter, a route and a request on each Space, each
Shift-click and each selection (for the `Black square` button), and Space would wait on that answer. The app reads the
locks instead (`endsMarkedThemeWord` in `src/lib/gridEdits.js`): marking a word locks it and adds it to the set, and
a word the theme apply places arrives locked, so the two readings agree on those words. The owner chose the locks:
"A" (2026-12-21, 19:41) to the two options put to him for #206.

**Left open by that choice.** A word of the set typed by hand and never marked can still be lengthened, by Space and
by a move the assistant tried before the word was finished. A fresh try of the assistant refuses it, since
`grid-report` reads the set. And a word that was marked, then set aside or removed from the set, keeps its locks: the
app refuses its end while the assistant can still try opening it, and that move then has no button.

**Came up.** 2026-12-21.
