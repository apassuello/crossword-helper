# The assistant's credentials from a stored sign-in, or from a field in the app

**Proposed.** Two sources for the assistant's credentials other than a key in the environment. The first is
the sign-in that Anthropic's `ant auth login` stores, which the SDK finds by itself; version 0.1.1 of the
theme-assistant spec had it as a second source (proposal 14). The second is a key field in the app, with
the backend storing the key.

**Why not.** The owner described a chat that "would require an API key to work" (2026-12-13). The status
route must say whether credentials are present without calling an outside service. For a key in the
environment that is one check; how to tell that a sign-in is stored was not established. A key field would
send the key through the browser and make the backend store a secret. Claude recommended the key in the
environment alone and the owner answered "as your recommend" (2026-12-13, 18:37): Decision 14 of the
[theme-assistant spec](../superpowers/specs/2026-12-13-theme-assistant-design.md).

**Came up.** 2026-12-13.
