# The `theme find` route checking its options' types

**Proposed.** The route `POST /api/theme/find` checks that `at` is a string, `lengths` an array of integers
and `max_results` an integer, refusing `true`, `false` and fractions, before the command runs. It was the
default of the theme-assistant spec 0.1.8.

**Why not.** The project's rule is that the CLI holds the logic and the backend passes requests through. A
type check in the route is a second set of option rules beside the command's, which can drift from it; the
command already refuses every such value with `INVALID_OPTION` once it is handed as text. The only check the
route cannot leave to the command is that `lengths` is an array, since a single number cannot become
`--length` arguments. Claude recommended that and the owner answered "4. b" (2026-12-14, 16:31): Decision 44
of the [theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-14.
