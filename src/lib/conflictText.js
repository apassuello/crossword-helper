/**
 * A refused placement's reasons as one line, the first in full; null without any. apply-placement's 400 body
 * carries them in `details` (client.js rule 5), which has another shape on other endpoints.
 */
export function conflictText(details) {
  if (!Array.isArray(details) || details.length === 0) return null;
  const [first, ...rest] = details;
  return rest.length > 0 ? `${first} (+${rest.length} more)` : first;
}
