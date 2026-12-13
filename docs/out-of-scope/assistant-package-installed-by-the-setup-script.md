# `setup.sh` installing the assistant's package

**Proposed.** `setup.sh` would install the Anthropic package without asking whenever Python is 3.10 or
later, and say in one line whether it did (proposal 16 of version 0.1.1 of the theme-assistant spec).

**Why not.** The owner ruled the assistant an optional install ("1. a and install python 3.10 (or later) on
this machine", 2026-12-13). The assistant also needs an API key, which is the harder step for a new user,
so installing the package unasked saves only the easier one, and every install on a current Python would
fetch a package that not every user wants. Claude first recommended the automatic install, then a command
named in the README. The owner answered the second with "as your recommend" (2026-12-13, 18:37): Decision
16 of the [theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
