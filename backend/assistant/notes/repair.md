---
name: repair
when: An entry of the set has no partner of its length and the constructor wants the lengths fixed.
sources: [M1-S1, M1-S2, M1-S3, C-2, C-6, C-9]
---
# Repairing a length

## Procedure
1. Call `theme_report` on the set. It gives each entry's length and marks entries with no partner (`orphan`). Do not count letters yourself.
2. The tools only read, and `theme_report` adds candidates after the set and removes nothing. The entry being repaired stays in every report: read the candidate's own row, and tell the constructor which entry to replace or drop.
3. Inflection or pronoun: propose another inflected form of the same phrase, or another pronoun in it. A list search does not find such forms, and `theme_find` knows nothing of inflections. So you propose the form, then run `theme_report` on it to read its length. Kurzban and Rosen give this as a way to match lengths [M1-S3, M1-S2]; a course page lists changing noun and verb endings among fixes for a grid that is hard to fill [C-6].
   Example: SPILL THE BEANS, SPILLS THE BEANS and SPILLED THE BEANS are one phrase in three forms, each with its own length in `theme_report`.
4. Another entry for the same idea: call `theme_find` with the member word and `lengths` set to the missing length. Berry says to pick, from the phrases found, a subset that fits together and pairs by length [M1-S1]. One account listed five candidates for three or four places [C-9].
5. Advise dropping the orphan. One constructor tried to keep a 13-letter entry with no partner, scrapped the grid, and began again without it [C-9].
6. Advise discarding the category. Berry alone: when the good answers will not pair, do not pad with obscure ones, find a new category [M1-S1].

## Rules the set keeps
- Entries pair off by length. One entry of odd length may stay unpaired, in the centre; the 1981 book allows one or two [M1-S1, M1-S3].
- Entries with related words keep the identical relationship throughout [M1-S2].

## What goes wrong
- Swapping two entries of equal length trades their places and changes no length. Two sources offer it for a grid that will not fill, not for pairing [C-2, C-6]. The app has a button for it: see `fill-dead-end`.
