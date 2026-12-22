# ADR-0007: The theme assistant is an optional part that calls an outside service

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decision makers:** Arthur Passuello (owner); recorded by Claude
- **Confidence:** the owner called the backend loop a first try ("let's try A first yes"); not stated for
  the rest

## Decision

**The theme assistant is a chat that calls the Anthropic API from the Flask backend, through the Anthropic
Python SDK. It is an optional install that needs Python 3.10 or later. Everything else in the app keeps
running on Python 3.9, with no SDK, no credentials and no network.**

The owner's part, in three answers of 2026-12-13:

- On the interface and the provider: "Why not integrate a chat tab, which would require an API key to work
  (only support anthropic for now) and implement (or integrate it) commands, KB, skills, tools that would
  help with the whole task ? (theme related task)".
- On where the conversation loop runs, asked to choose between our Flask backend with the Anthropic Python
  SDK (A), Anthropic's Managed Agents and the Claude Agent SDK: "2. let's try A first yes".
- On Python, asked to choose between an optional install that needs 3.10 or later (a), raising the whole
  project to 3.10 (b) and pinning the last SDK release that installs on 3.9 (c): "1. a and install python
  3.10 (or later) on this machine".

On 2026-12-19 he widened its scope beyond the "theme related task" to the start of the grid: placing the theme entries and
the first black squares, with the grid shown to the model when it asks for it. To four choices put together, the first being
this one or a static guide beside the grid, he answered "sure let's go" (19:52). Decision 48 of the theme-assistant spec.
On 2026-12-21 it widened again, to the order and the method of the fill, in words: four notes the assistant reads, which
send him to the app's own list of words for the words themselves. The assistant names no word to enter and changes nothing
in the grid. Decision 54 of the theme-assistant spec.
On 2026-12-22 it widened to whole fills of an area the constructor points at: "Go with A, start building" (13:52). A search
on this machine finds them, the assistant steers it and advises, and a click of the constructor writes one. Decision 56 of the
theme-assistant spec.

Which model the assistant uses, how the SDK is installed and what the chat's routes are called are not part
of this decision. The theme-assistant spec holds them.

## Context

The app called no outside service before this decision, and a constructor could use every feature offline.
The owner's goal of 2026-10-23 is that a novice with nothing installed "can install it on a fresh machine
and use every feature" (novice-readiness spec, section 1).

The project supports Python 3.9: the README and `setup.sh` name it as the minimum, and the test workflow
runs 3.9 to 3.12. Apple's own `python3` on the owner's machine is 3.9.6 (run 2026-12-13), so a Mac user who
installs no Python of their own gets 3.9.

The Anthropic Python SDK needs Python 3.10 or later from its 1.0 release on. Its newest release on
2026-12-13 was 2.20.0 (`pip index versions anthropic`).

## Candidates

### Python and the SDK

**A. The assistant is an optional install that needs Python 3.10 or later (accepted).**
- The core keeps its 3.9 floor. A user on 3.9, or without the SDK or credentials, sees in the Assistant view
  what is missing; nothing else changes for them.
- Cost: two install shapes, and the assistant's tests cannot run on the 3.9 job.

**B. Raise the whole project to Python 3.10.**
- One install shape and no optional part.
- Set aside: a Mac user on Apple's `python3` would have to install Python before anything works, for a
  feature that also needs a key they may not have.

**C. Pin the last SDK release that installs on Python 3.9.**
- No floor change and no optional part.
- Set aside: it ties the assistant to an old release line. What that line lacks was not checked.

### Where the loop runs

**A. Our Flask backend, with the Anthropic Python SDK (accepted as a first try).**
- The tools are the project's own CLI commands, reached through the adapter the backend already has.

**B. Anthropic's Managed Agents. C. The Claude Agent SDK.**
- Named to the owner as the other options; he chose A first. Neither was tried.

## Consequences

- The app has its first outside dependency. When the assistant is used, the conversation and the theme set
  leave the machine for the Anthropic API, and so does the grid, as a state in words with every message (Decision 51 of the theme-assistant spec; before it, only when the assistant looked at it). Clues do not.
- Each turn costs tokens on the account whose credentials the backend holds. No figure is given here:
  nothing has been measured.
- The credentials stay on the backend. The browser never receives them.
- Only Anthropic is supported.
- The fresh-install goal holds for everything except the assistant, which by the owner's own description
  "would require an API key to work".

## Re-evaluation Triggers

- The project drops Python 3.9 for another reason: the optional install then has no purpose.
- The backend loop turns out not to be enough (the owner's "first").
- A second provider is wanted.
