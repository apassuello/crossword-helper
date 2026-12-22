---
name: size
when: The note on how much theme a puzzle carries, on a revealer and on a title; read it when asked if the set is enough, where a revealer goes, or whether to title.
sources: [M1-S1, M1-S2, M1-S3, M1-S5, C-3, C-4, C-5, C-6, C-9]
---
# How much theme, a revealer, a title

## Procedure
1. Call `theme_report` with no candidates. Its `theme_size` holds `entries` and `letters`, the count of the entries that can go on the grid and of their letters: those marked `aside`, `duplicate`, `too_short` or `too_long` are left out. Add nothing up yourself. The report holds no positions, so a square that two entries share counts twice.
2. Beside that count, give what each of the `guides` in `theme_size` says for the grid's width, naming the source; pick none. When `guides` is empty, no source gives a figure for that width: say so, and scale none from another width. The constructor sees the same figures in the Set view.
3. Whether the set is enough, or a revealer or title is wanted, is your reading; the constructor decides. Name the entry, the rule and the reason. Change nothing. Entry lengths are in `expand`.

## How much theme
What the sources say beyond the figures of `guides`:
- Berry gives no maximum, but says that fill suffers from more theme [M1-S1]. Salomon, for 15 wide: three 15s or four 10s is plenty [C-3].
- Kurzban and Rosen, in both their books: 15% of all squares is the least, though some editors take less [M1-S3, M1-S2]. One asks for as many thematic answers as you can [M1-S2], the other for as many letters in them as possible [M1-S3]. Their table starts at 15 wide.
- Universal's and the LA Times' figures are as Weyer relays them [M1-S5]. Salomon's for 21 wide are from two pieces of hers [C-4, C-5].

## Revealer
- Placement. Dodge: towards the bottom right [C-9]. Weyer: usually last; an unmatched odd-length entry, a revealer too, may be centred in the middle row [C-6]. Salomon: in untitled 15-wide puzzles a short helper entry often sits in the SE corner, usually with no matching entry in the NW [C-5]. Berry, for a theme on words that go before a key word: recommends the key word in the grid, preferably at a prominent spot, such as the middle entry or the last of the Acrosses [M1-S1].
- Length. For the report a revealer is an entry like any other; it shows as paired only if another entry has its length; where Salomon's helper has none, the report marks it `orphan`. The constructor decides.

## Title
- The Set view has a Title field, the constructor's; the report's `title` holds it.
- The two books: most puzzles larger than 15 wide carry titles, and some publications title 15-wide ones too; suggest a title with a themed puzzle [M1-S3, M1-S2].
- Berry alone: ask first where the puzzle will go; a puzzle whose entries make no sense without its title must go to a venue with titles; hint rather than give the theme away [M1-S1]. Berry and the 1995 handbook: the title repeats no weighty word of the entries [M1-S1, M1-S2].
- Weyer relays the LA Times: no titles on dailies, so the theme has to be plain by itself or tied by a revealing entry; Universal: asks that the reason for the theme be given by a title, by a revealer, or by both [M1-S5].

## What goes wrong
- Giving one source's figure as the standard, or saying that the set passes or fails: the sources differ.
