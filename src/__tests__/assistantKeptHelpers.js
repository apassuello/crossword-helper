/**
 * Helpers for the tests of the kept assistant conversation
 * (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md). Not a test file.
 */
import { vi } from 'vitest';

export const PREFIX = 'crossword_assistant:';
export const TOO_LONG = 'This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.';
export const CAME_BACK_NOTE = 'From before the page was reloaded or another grid was opened. Ask again to use one.';
export const TRY_NOT_SHOWN =
  'What the check found in this try is not shown: it is from before the page was reloaded or another grid was opened.';

// The page's example: the turns it was made from, and the file's text.
export const EXAMPLE_TURNS = [
  {
    command: 'Black squares',
    message: 'keep it open',
    setLength: 0,
    parts: [
      {
        type: 'tool',
        name: 'grid_report',
        summary: 'Looked at the grid: no dead end',
        failed: false,
        result: {
          success: true,
          rows: ['...'],
          counts: { words: 0, black_squares: 0, three_letter_words: 0 },
          added: [],
          removed: [],
          refused: [],
        },
      },
      { type: 'text', text: 'Row 4 would do.' },
    ],
    failure: null,
  },
  {
    message: 'why not row 3?',
    setLength: 0,
    parts: [],
    failure: 'You stopped this answer. This message and its answer are not remembered.',
  },
];
export const EXAMPLE_TEXT = [
  'Conversation with the assistant',
  'Cost: about $0.21',
  '',
  'You: [Black squares] keep it open',
  'Look-up: Looked at the grid: no dead end',
  'Assistant: Row 4 would do.',
  '',
  'You: why not row 3?',
  'Not finished: You stopped this answer. This message and its answer are not remembered.',
  '',
].join('\n');

// ---------- sessionStorage ----------

// Not `Storage.prototype`: Node 22 and later has a sessionStorage of its own, of another class than jsdom's `Storage`.
const storagePrototype = () => Object.getPrototypeOf(window.sessionStorage);

export const storedKeys = () => Array.from({ length: sessionStorage.length }, (_, at) => sessionStorage.key(at));

/** The characters of every key and value in sessionStorage, the key `except` left out. */
export const storedSize = (except) =>
  storedKeys()
    .filter((key) => key !== except)
    .reduce((sum, key) => sum + key.length + sessionStorage.getItem(key).length, 0);

/** A full sessionStorage: a write that would take it over `limit` characters throws and changes nothing. */
export function limitStorage(limit) {
  const proto = storagePrototype();
  const write = proto.setItem;
  return vi.spyOn(proto, 'setItem').mockImplementation(function (key, value) {
    if (storedSize(String(key)) + String(key).length + String(value).length > limit) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    write.call(this, key, value);
  });
}

const refuse = () => {
  throw new DOMException('The operation is insecure.', 'SecurityError');
};

/** A browser that blocks storage: reading `sessionStorage` itself throws. Returns the way back. */
export function refuseStorage() {
  const spy = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(refuse);
  return () => spy.mockRestore();
}

/** A storage whose every method throws. Returns the way back. */
export function breakStorage() {
  const proto = storagePrototype();
  const spies = ['getItem', 'setItem', 'removeItem', 'key', 'clear'].map((name) =>
    vi.spyOn(proto, name).mockImplementation(refuse)
  );
  return () => spies.forEach((spy) => spy.mockRestore());
}

// ---------- downloads ----------

/** What the page downloads, each with its file name and Blob, as a click on a link with a `download` name. */
export function captureFiles() {
  const { createObjectURL, revokeObjectURL } = URL;
  const blobs = new Map();
  const files = [];
  URL.createObjectURL = vi.fn((blob) => {
    const url = `blob:kept/${blobs.size}`;
    blobs.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    files.push({ name: this.download, blob: blobs.get(this.getAttribute('href')) });
  });
  const restore = () => {
    click.mockRestore();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  };
  return { files, restore };
}
