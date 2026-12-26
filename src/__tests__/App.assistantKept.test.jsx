/**
 * The assistant's conversation in the real App over a reload, Open saved, New grid, an import and a save under a
 * new name (docs/superpowers/plans/2026-12-26-assistant-conversation-kept.md). Real App and real storage over a
 * localStorage kept in a map; only the network is mocked. A reload is an unmount and a new render: sessionStorage
 * and the saved grids stay.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';
import { SAVE_KEY } from '../lib/storage';
import { recall } from '../lib/assistantStore';
import { server } from './fixtures/apiMocks';
import { cells, letters, entryOf, saveGrid, DIRTY } from './appClues';
import { importFile, fileOf } from './appCluesImport';
import { readBlob } from './importExportHelpers';
import { TOO_LONG, captureFiles, refuseStorage } from './assistantKeptHelpers';

const UNDER_LOAD = { timeout: 5000 };
const button = (name) => screen.getByRole('button', { name });

let store;
const stored = () => JSON.parse(store.get(SAVE_KEY) ?? '[]');
let bodies;
// The tool runs the answer of the n-th request starts with, if any.
let looks;

// The answer to the n-th request: it says `Answer n`, costs n times $0.10 and gives `turn n` to send on.
const conversation = (n) => [{ role: 'user', content: `turn ${n}` }];

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  sessionStorage.clear();
  store = new Map();
  global.localStorage.getItem.mockImplementation((key) => (store.has(key) ? store.get(key) : null));
  global.localStorage.setItem.mockImplementation((key, value) => {
    store.set(key, String(value));
  });
  global.localStorage.removeItem.mockImplementation((key) => {
    store.delete(key);
  });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [{ key: 'comprehensive', name: 'Comprehensive' }] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  bodies = [];
  looks = {};
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', async ({ request }) => {
      bodies.push(await request.json());
      const n = bodies.length;
      const events = [
        ...(looks[n] ?? []),
        { type: 'text', text: `Answer ${n}` },
        { type: 'usage', input: 1, output: 1, cache_write: 0, cache_read: 0, cost: n / 10 },
        { type: 'done', stop: 'end', conversation: conversation(n) },
      ];
      return new HttpResponse(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Two saved grids told apart by one letter. The newest is the first, and the one a load restores.
const ALPHA = () => entryOf('alpha', 'Alpha', 15, { '0,0': { letter: 'A' } });
const BETA = () => entryOf('beta', 'Beta', 15, { '0,0': { letter: 'B' } });
const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify(entries));

// ---------- driving the app ----------

/** A page on the saved grids: `name` is the one it restores, or nothing for a blank grid. */
const load = async (name) => {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  const restored = name && new RegExp(`^Restored "${name.replace(/[()]/g, '\\$&')}"`);
  if (name) await screen.findByText(restored, {}, UNDER_LOAD);
  else await waitFor(() => expect(cells(view.container)).toHaveLength(225), UNDER_LOAD);
  return { user, ...view };
};
const openAssistant = async (user) => {
  if (!screen.queryByRole('textbox', { name: 'Message' })) await user.click(button('Assistant'));
  return screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD);
};
/** Send a message and wait for the answer to the request it makes. */
const ask = async (user, words) => {
  const n = bodies.length + 1;
  await user.type(await openAssistant(user), `${words}{Enter}`);
  expect(await screen.findByText(`Answer ${n}`, {}, UNDER_LOAD)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Send' }, UNDER_LOAD)).toBeInTheDocument();
};
const said = (words) => screen.queryByText(words);
const costs = (amount) => screen.queryByText(`This conversation so far: about $${amount}`);
/** The conversation on screen is this one: these answers and no other, at this cost. */
const shows = async (answers, cost) => {
  await waitFor(
    () => {
      const found = Array.from(document.querySelectorAll('.assistant-reply'), (el) => el.textContent);
      expect(found).toEqual(answers.map((n) => `Answer ${n}`));
    },
    UNDER_LOAD
  );
  if (cost) expect(costs(cost)).toBeInTheDocument();
  else expect(screen.queryByText(/This conversation so far/)).toBeNull();
};

const replaceIfAsked = async (user) => {
  const replace = screen.queryByRole('button', { name: 'Replace' });
  if (replace) await user.click(replace);
};
const openSaved = async (page, name, letter) => {
  const { user, container } = page;
  await user.click(button('Grid'));
  await user.click(button('Open saved'));
  const list = await waitFor(() => {
    const found = document.querySelector('.xw-saved-list');
    expect(found).not.toBeNull();
    return found;
  }, UNDER_LOAD);
  const row = within(list).getByText(name).closest('li');
  await user.click(within(row).getByRole('button', { name: 'Open' }));
  await replaceIfAsked(user);
  await waitFor(() => expect(letters(container)).toEqual(letter ? [letter] : []), UNDER_LOAD);
};
const newGrid = async ({ user, container }) => {
  await user.click(button('Grid'));
  await user.click(button('15×15'));
  await replaceIfAsked(user);
  await waitFor(() => expect(letters(container)).toEqual([]), UNDER_LOAD);
};
const saveAs = async (user, name) => {
  await user.click(screen.getByRole('button', { name: /save grid/i }));
  const field = await screen.findByRole('textbox', { name: 'Name this grid' });
  await user.clear(field);
  await user.type(field, name);
  await user.click(button('Save'));
  await waitFor(() => expect(stored().map((entry) => entry.name)).toContain(name), UNDER_LOAD);
};

describe('the assistant’s conversation over a reload', () => {
  it('is there again, and the next message continues it', async () => {
    seed(ALPHA());
    const first = await load('Alpha');
    await ask(first.user, 'What pairs?');
    await first.user.type(screen.getByRole('textbox', { name: 'Message' }), 'half typed');
    first.unmount();

    const second = await load('Alpha');
    expect(await openAssistant(second.user)).toHaveValue('');
    await shows([1], '0.10');
    expect(said('What pairs?')).toBeInTheDocument();
    await ask(second.user, 'And now?');
    expect(bodies[1].conversation).toEqual(conversation(1));
    await shows([1, 2], '0.30');
    second.unmount();

    const third = await load('Alpha');
    await openAssistant(third.user);
    await shows([1, 2], '0.30');
    const { files, restore } = captureFiles();
    try {
      await third.user.click(button('Save as text'));
      await waitFor(() => expect(files).toHaveLength(1));
      expect(await readBlob(files[0].blob)).toBe(
        'Conversation with the assistant\nCost: about $0.30\n\n' +
          'You: What pairs?\nAssistant: Answer 1\n\nYou: And now?\nAssistant: Answer 2\n'
      );
    } finally {
      restore();
    }
    await ask(third.user, 'More?');
    expect(bodies[2].conversation).toEqual(conversation(2));
  });

  it('is there again for a grid that was saved only after the question', async () => {
    const first = await load();
    await ask(first.user, 'What pairs?');
    await saveGrid(first.user);
    await waitFor(() => expect(stored()).toHaveLength(1), UNDER_LOAD);
    const [{ name }] = stored();
    first.unmount();

    const second = await load(name);
    await openAssistant(second.user);
    await shows([1], '0.10');
  });

  it('does not come back after New conversation', async () => {
    seed(ALPHA());
    const first = await load('Alpha');
    await ask(first.user, 'What pairs?');
    first.unmount();

    const second = await load('Alpha');
    await openAssistant(second.user);
    await shows([1], '0.10');
    await second.user.click(button('New conversation'));
    second.unmount();

    const third = await load('Alpha');
    await openAssistant(third.user);
    await shows([], null);
    await ask(third.user, 'Again?');
    expect(bodies[1]).not.toHaveProperty('conversation');
  });

  it('can still add the entries proposed before it, one after the other', async () => {
    const entry = (index, words) => ({ index, text: words, length: words.length, status: 'orphan', places_in_grid: 2 });
    looks[1] = [
      {
        type: 'tool',
        name: 'theme_report',
        summary: 'Checked 3 entries with your set',
        failed: false,
        result: { success: true, entries: [entry(0, 'Moon River'), entry(1, 'Moon Rocks'), entry(2, 'Star Trekker')], lengths: [] },
      },
    ];
    seed({ ...ALPHA(), theme: { entries: [{ text: 'Moon River' }] } });
    const rows = () => within(screen.getByRole('list', { name: 'Proposed entries' })).getAllByRole('listitem');
    const first = await load('Alpha');
    await ask(first.user, 'What pairs?');
    expect(rows()[0]).toHaveTextContent('fits 2 places in the grid');
    first.unmount();

    const second = await load('Alpha');
    await openAssistant(second.user);
    await shows([1], '0.10');
    expect(rows()[0]).not.toHaveTextContent('in the grid');
    await second.user.click(within(rows()[0]).getByRole('button', { name: 'Add to set' }));
    expect(within(rows()[0]).getByText('in your set')).toBeInTheDocument();
    expect(within(rows()[1]).getByRole('button', { name: 'Add to set' })).toBeEnabled();
  });
});

describe('the assistant’s conversation when the grid changes', () => {
  it('is put away with its puzzle, and comes back when that one is opened again', async () => {
    seed(ALPHA(), BETA());
    const page = await load('Alpha');
    await ask(page.user, 'About Alpha?');

    await openSaved(page, 'Beta', 'B');
    await openAssistant(page.user);
    await shows([], null);
    expect(said('About Alpha?')).toBeNull();

    await openSaved(page, 'Alpha', 'A');
    await openAssistant(page.user);
    await shows([1], '0.10');

    // Beta had none and was given none while Alpha's was on screen.
    await openSaved(page, 'Beta', 'B');
    await openAssistant(page.user);
    await shows([], null);
    await ask(page.user, 'About Beta?');
    expect(bodies[1]).not.toHaveProperty('conversation');
    await page.user.type(screen.getByRole('textbox', { name: 'Message' }), 'half typed');

    await openSaved(page, 'Alpha', 'A');
    expect(await openAssistant(page.user)).toHaveValue('half typed');
    await shows([1], '0.10');
    await page.user.clear(screen.getByRole('textbox', { name: 'Message' }));
    await ask(page.user, 'More on Alpha?');
    expect(bodies[2].conversation).toEqual(conversation(1));

    await openSaved(page, 'Beta', 'B');
    await openAssistant(page.user);
    await shows([2], '0.20');
    await ask(page.user, 'More on Beta?');
    expect(bodies[3].conversation).toEqual(conversation(2));
  });

  it('is still each puzzle’s own after a switch and a reload', async () => {
    seed(ALPHA(), BETA());
    const first = await load('Alpha');
    await ask(first.user, 'About Alpha?');
    await openSaved(first, 'Beta', 'B');
    await ask(first.user, 'About Beta?');
    first.unmount();

    const second = await load('Alpha');
    await openAssistant(second.user);
    await shows([1], '0.10');
    await openSaved(second, 'Beta', 'B');
    await openAssistant(second.user);
    await shows([2], '0.20');
  });

  it('is kept when the puzzle already open is opened again', async () => {
    seed(ALPHA());
    const page = await load('Alpha');
    await ask(page.user, 'What pairs?');

    await openSaved(page, 'Alpha', 'A');
    // Opening takes the restore banner away: the grid has been read again.
    await waitFor(() => expect(screen.queryByText(/^Restored "Alpha"/)).toBeNull(), UNDER_LOAD);
    await openAssistant(page.user);
    await shows([1], '0.10');
    await ask(page.user, 'And now?');
    expect(bodies[1].conversation).toEqual(conversation(1));
  });

  it.each([
    ['New grid', newGrid, []],
    [
      'an import',
      async ({ user, container }) => {
        await importFile(user, fileOf(15, { cells: { '0,0': 'C' } }));
        await replaceIfAsked(user);
        await waitFor(() => expect(letters(container)).toEqual(['C']), UNDER_LOAD);
      },
      ['C'],
    ],
  ])('shows none on %s, and the saved puzzle keeps its own', async (_, replace) => {
    seed(ALPHA());
    const page = await load('Alpha');
    await ask(page.user, 'About Alpha?');

    await replace(page);
    await openAssistant(page.user);
    await shows([], null);
    await ask(page.user, 'About this one?');
    expect(bodies[1]).not.toHaveProperty('conversation');
    await shows([2], '0.20');

    await openSaved(page, 'Alpha', 'A');
    await openAssistant(page.user);
    await shows([1], '0.10');
    await ask(page.user, 'More on Alpha?');
    expect(bodies[2].conversation).toEqual(conversation(1));
  });
});

describe('the assistant’s conversation when the grid is saved as another', () => {
  it('moves to the new name, and the old name has none', async () => {
    seed(ALPHA());
    const first = await load('Alpha');
    await ask(first.user, 'What pairs?');

    await saveAs(first.user, 'Alpha two');
    expect(stored()).toHaveLength(2);
    expect(new Set(stored().map((entry) => entry.id)).size).toBe(2);
    await openAssistant(first.user);
    await shows([1], '0.10');
    await ask(first.user, 'And now?');
    expect(bodies[1].conversation).toEqual(conversation(1));

    await openSaved(first, 'Alpha', 'A');
    // Both have the same grid: the banner going is what shows that the old one was read.
    await waitFor(() => expect(screen.queryByText(/^Restored "Alpha"/)).toBeNull(), UNDER_LOAD);
    await openAssistant(first.user);
    await shows([], null);

    await openSaved(first, 'Alpha two', 'A');
    await openAssistant(first.user);
    await shows([1, 2], '0.30');
    first.unmount();

    const second = await load('Alpha two');
    await openAssistant(second.user);
    await shows([1, 2], '0.30');
  });

  it('goes with a save that becomes a (copy)', async () => {
    seed(ALPHA());
    const page = await load('Alpha');
    await ask(page.user, 'What pairs?');
    // Another tab saved this grid meanwhile.
    seed({ ...ALPHA(), savedAt: '2026-12-01T00:00:00.000Z' });

    await saveGrid(page.user);
    await waitFor(() => expect(stored().map((entry) => entry.name)).toContain('Alpha (copy)'), UNDER_LOAD);
    await openAssistant(page.user);
    await shows([1], '0.10');

    await openSaved(page, 'Alpha', 'A');
    await waitFor(() => expect(screen.queryByText(/^Restored "Alpha"/)).toBeNull(), UNDER_LOAD);
    await openAssistant(page.user);
    await shows([], null);
    await openSaved(page, 'Alpha (copy)', 'A');
    await openAssistant(page.user);
    await shows([1], '0.10');
  });
});

describe('the assistant’s conversation when the page is left', () => {
  const keptMessages = (id) => recall(id)?.turns.map((turn) => turn.message) ?? null;

  it('has moved to a (copy) made by the save then, before the page renders again', async () => {
    seed(ALPHA());
    const page = await load('Alpha');
    await ask(page.user, 'What pairs?');
    await page.user.click(cells(page.container)[1]);
    fireEvent.keyDown(page.container.querySelector('.xw-grid-focus'), { key: 'Z' });
    await waitFor(() => expect(screen.getByText(DIRTY)).toBeInTheDocument(), UNDER_LOAD);
    // Another tab saved this grid meanwhile.
    seed({ ...ALPHA(), savedAt: '2026-12-01T00:00:00.000Z' });
    expect(keptMessages('alpha')).toEqual(['What pairs?']);

    // A page that is left renders no more. act holds React's renders back until it ends, and the page is taken down
    // inside it, so what is read is what the event and its microtasks did. Dispatching outside act would not do:
    // here `window.event` stays on the last click, and React then renders in a microtask.
    let atCopy;
    let atAlpha;
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      for (let microtask = 0; microtask < 50; microtask += 1) await null;
      const copy = stored().find((entry) => entry.name === 'Alpha (copy)');
      atCopy = copy ? keptMessages(copy.id) : 'no copy was made';
      atAlpha = keptMessages('alpha');
      page.unmount();
    });
    expect(atCopy).toEqual(['What pairs?']);
    expect(atAlpha).toBeNull();

    const second = await load('Alpha (copy)');
    await openAssistant(second.user);
    await shows([1], '0.10');
    await openSaved(second, 'Alpha', 'A');
    await openAssistant(second.user);
    await shows([], null);
  });
});

describe('a browser that refuses storage', () => {
  it('says that the conversation cannot be kept, and the conversation goes on', async () => {
    refuseStorage();
    seed(ALPHA());
    const page = await load('Alpha');
    await ask(page.user, 'What pairs?');
    expect(await screen.findByText(TOO_LONG, {}, UNDER_LOAD)).toBeInTheDocument();
    await ask(page.user, 'And now?');
    expect(bodies[1].conversation).toEqual(conversation(1));
    await shows([1, 2], '0.30');
  });
});
