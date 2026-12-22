/** A refused placement's reasons as one line, the first in full; null without any. */
export function conflictText(details) {
  if (!Array.isArray(details) || details.length === 0) return null;
  const [first, ...rest] = details;
  return rest.length > 0 ? `${first} (+${rest.length} more)` : first;
}
