# `theme find` without an HTTP route

**Proposed.** Up to version 0.1.3 the theme-assistant spec gave `theme find` a CLI command and an adapter
method and no route, because only the chat's tool calls it and tools call the adapter. A route would come
when a screen needed one. Claude proposed it and recommended it.

**Why not.** Asked on 2026-12-13 to choose between no route until a screen needs one (a) and a route in the
first cut (b), the owner answered "1. b" (19:48). The project builds a capability through every layer, and
with the route in place a later search box, for a constructor who has no API key, needs no backend work:
Decision 11 of the [theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
