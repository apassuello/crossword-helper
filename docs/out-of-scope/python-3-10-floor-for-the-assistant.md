# Raising the Python floor, or pinning an old SDK, for the theme assistant

**Proposed.** Two ways to fit the Anthropic Python SDK, which needs Python 3.10 or later, into a project
whose floor is 3.9: raise the whole project to 3.10, or pin the last SDK release that installs on 3.9.
Claude put both to the owner on 2026-12-13 beside a third option, an optional install.

**Why not.** The owner chose the optional install: "1. a and install python 3.10 (or later) on this
machine" (2026-12-13). The core stays on 3.9 and the assistant alone needs 3.10 or later.
[ADR-0007](../adr/0007-the-theme-assistant-is-an-optional-part-that-calls-an-outside-service.md) records the
decision and what each option would have cost.

**Came up.** 2026-12-13.
