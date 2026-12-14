# Keeping the theme upload route

**Proposed.** Keep `/api/theme/upload` in the backend after slice 4, unused by the workbench, instead of
deleting it with its tests and documents.

**Why not.** The route's rules contradict the workbench and the CLI's theme report: it skips any line with a
space, hyphen or digit (`Tina Fey`, `30 Rock`), upper-cases and drops repeats, and refuses a whole list for one
entry that is too short or too long. Kept, it is a second validator that disagrees with the CLI, documented
and tested for nothing. Claude recommended deleting it and the owner answered "1. remove it I guess."
(2026-12-14, 16:31): ruling C of the
[slice-4 draft](../superpowers/specs/2026-12-14-milestone-1-slice-4-workbench-draft.md).

**Came up.** 2026-12-14.
