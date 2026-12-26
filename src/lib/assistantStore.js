/**
 * The assistant's conversations, one for each puzzle, in the tab's own storage: a reload keeps them and closing the
 * tab forgets them. No function throws: a browser may refuse storage, or have no room left.
 */
const PREFIX = 'crossword_assistant:';
const keyOf = (docId) => PREFIX + docId;

const parsed = (raw) => {
  try {
    const record = JSON.parse(raw);
    return Array.isArray(record?.turns) && record.turns.every((turn) => Array.isArray(turn?.parts)) ? record : null;
  } catch {
    return null;
  }
};

const written = (key, value) => {
  try {
    sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

/** The conversations of the other puzzles as [key, value], the one longest unchanged first. */
function othersThan(key) {
  return Array.from({ length: sessionStorage.length }, (_, at) => sessionStorage.key(at))
    .filter((name) => name.startsWith(PREFIX) && name !== key)
    .map((name) => [name, sessionStorage.getItem(name)])
    .map((other) => ({ other, at: parsed(other[1])?.at ?? 0 }))
    .sort((a, b) => a.at - b.at)
    .map(({ other }) => other);
}

/**
 * Keeps `{ turns, conversation, cost }` for the puzzle and says whether it could. With too little room the others go,
 * the one longest unchanged first; if it does not fit alone they stay, and nothing of it is kept.
 */
export function keep(docId, { turns, conversation, cost }) {
  const key = keyOf(docId);
  const value = JSON.stringify({ at: Date.now(), turns, conversation, cost });
  if (written(key, value)) return true;
  try {
    sessionStorage.removeItem(key);
    const dropped = [];
    for (const other of othersThan(key)) {
      sessionStorage.removeItem(other[0]);
      dropped.push(other);
      if (written(key, value)) return true;
    }
    dropped.forEach(([name, kept]) => written(name, kept));
  } catch {
    // Storage is refused altogether.
  }
  return false;
}

/** What was kept for the puzzle, or null. */
export function recall(docId) {
  try {
    const record = parsed(sessionStorage.getItem(keyOf(docId)));
    return record && { turns: record.turns, conversation: record.conversation, cost: record.cost ?? null };
  } catch {
    return null;
  }
}

export function forget(docId) {
  try {
    sessionStorage.removeItem(keyOf(docId));
  } catch {
    // Nothing is kept in a browser that refuses storage.
  }
}

/** Gives the conversation of one id to another, as when a save goes on under a new one. */
export function move(fromId, toId) {
  try {
    const value = sessionStorage.getItem(keyOf(fromId));
    if (value === null) return;
    sessionStorage.removeItem(keyOf(fromId));
    sessionStorage.setItem(keyOf(toId), value);
  } catch {
    // As in `forget`.
  }
}
