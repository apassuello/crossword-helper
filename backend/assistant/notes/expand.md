---
name: expand
when: The constructor has given a word or a category and wants candidate theme entries built from it.
sources: [M1-S1, M1-S2, M1-S3, M1-S4, C-5, C-9]
---
# Expanding from a word or a category

## Procedure
1. For a category, list its member words, preferring short ones of three to nine letters [M1-S1]. Kurzban and Rosen say to list them without a reference work [M1-S3, M1-S2].
2. For each member word, call `theme_find`, `at` set by the kind's rule below: start, end, or any [M1-S1]. Ask for several member words in one reply: a turn has few tool rounds. Labels: `exact` is the word alone, `word` holds it as a whole word, `letters` is any other match, including a run across a word break.
3. Pun chain: take a member word, then propose words that sound like it or like a part of it; a list search cannot find sounds. Search each sound-alike with `theme_find` for phrases that hold it [M1-S3, M1-S2]. Putting the original word back is stated in the 1995 handbook only [M1-S2]. In the finished phrase the member word is the part that plays the sound-alike [M1-S1]. Example: PEAR, then PAIR, then a phrase holding PAIR, then the same phrase with PEAR.
4. Collect more candidates than the set needs: one account listed five for three or four places [C-9].
5. Run `theme_report` on every proposal, and read lengths and pairing from it.

## Kinds and their rules
- Berry alone: a category member inside each entry sits in the same position in every entry, and is a whole word, not part of a longer one [M1-S1].
- Word that goes before or after a key word: the same side for every entry; Berry alone on the rule [M1-S1, M1-S4].
- Hidden letters: one run in every entry, or runs from one category [M1-S4]. Berry prefers runs that surprise [M1-S1].
- Pun or homophone: one form throughout, one subject [M1-S2].
- Switch or letter change: one change, applied the same way to every entry [M1-S2, M1-S1].
- Quote: the entries read in order as one quote, which fits whole [M1-S2, M1-S1].
- Repeated word in every entry: Berry calls it out of date; the 1995 handbook says some editors frown on it [M1-S1, M1-S2].
- Topic, the entries loosely tied to one subject: Berry alone says it is losing ground and is now mostly used for holidays, the day being the subject [M1-S1].

## Rules the set keeps
- At least three entries on a 15x15 grid [M1-S1, M1-S2].
- Entries pair off by length. An odd number leaves one unpaired entry, of odd length, in the centre; the 1981 book allows one or two such entries [M1-S1, M1-S3].
- Entry length on a 15x15 grid: Berry says 9 to 15 [M1-S1]; Salomon says 8 to 15, with 7 acceptable when no longer fill entry could be taken for a theme entry [C-5]; the 1981 book says about half the grid's width or more, which is 7 [M1-S3].
- The set is consistent. The 1995 handbook makes it an absolute rule [M1-S2]. Berry lets a set of four or more vary if no single entry stands out, as two of one type and two of another [M1-S1].

## What goes wrong
- Berry alone: a well-known member left out, or an obscure one put in, gets noticed [M1-S1].
- Lengths that will not pair: Berry says to drop the category, not pad it with obscure answers [M1-S1]. Read the note `repair`.
- Rare letters and long runs of consonants or of vowels can kill a project early [M1-S3].
