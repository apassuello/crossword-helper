// A letter, a digit or an asterisk beside the pair means a pattern (S**T), not a heading.
const PAIR = /(^|[^\p{L}\p{N}*])\*\*([^\s*](?:(?:(?!\*\*).)*[^\s*])?)\*\*(?![\p{L}\p{N}*])/gmu;

/** An answer's text as `{ text, bold }` parts in order, without the asterisks of its bold pairs. */
export function boldParts(text) {
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(PAIR)) {
    const start = match.index + match[1].length;
    if (start > end) parts.push({ text: text.slice(end, start), bold: false });
    parts.push({ text: match[2], bold: true });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), bold: false });
  return parts;
}
