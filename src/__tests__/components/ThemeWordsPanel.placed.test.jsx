/**
 * A Theme row says when its entry is on the grid: requirements 4 to 8 of
 * docs/superpowers/plans/2026-12-25-theme-row-on-the-grid.md, on the rendered panel.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import React, { useState } from 'react';
import { render, screen, waitFor, act, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import toast from 'react-hot-toast';
import ThemeWordsPanel from '../../components/ThemeWordsPanel';
import { toCliStrings } from '../../api/gridCodec';
import {
  addThemeLines,
  removeThemeEntry,
  setThemeEntryAside,
  bringThemeEntryBack,
  toggleThemeRevealer,
  toggleThemeCentre,
  setThemeTitle,
} from '../../lib/gridEdits';
import { createEmptyGrid } from '../fixtures/gridFixtures';
import { deferred, setOf, reportFor, routeReport, routePlacements, routePlaced } from '../themeWorkbench';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
}));

// Well past the 400 ms debounce.
const QUIET = 1000;

const hostSeen = { setSet: null, replaceDocument: null };

// What App is to the panel: it owns the set and the document's number.
function Host({ initialSet = null, ...props }) {
  const [themeSet, setThemeSet] = useState(initialSet);
  const [epoch, setEpoch] = useState(0);
  hostSeen.setSet = setThemeSet;
  hostSeen.replaceDocument = (set) => {
    setThemeSet(set);
    setEpoch((e) => e + 1);
  };
  return (
    <ThemeWordsPanel
      {...props}
      themeSet={themeSet}
      docEpoch={epoch}
      onApplyPlacement={vi.fn()}
      onClose={vi.fn()}
      onAddLines={(text) => setThemeSet((s) => addThemeLines(s, text))}
      onRemoveEntry={(i) => setThemeSet((s) => removeThemeEntry(s, i))}
      onSetEntryAside={(i) => setThemeSet((s) => setThemeEntryAside(s, i))}
      onBringEntryBack={(i) => setThemeSet((s) => bringThemeEntryBack(s, i))}
      onToggleRevealer={(i) => setThemeSet((s) => toggleThemeRevealer(s, i))}
      onToggleCentre={(i) => setThemeSet((s) => toggleThemeCentre(s, i))}
      onSetTitle={(t) => setThemeSet((s) => setThemeTitle(s, t))}
    />
  );
}

/** A copy of `grid` with `patch` written into one cell. */
const withCell = (grid, r, c, patch) =>
  grid.map((row, i) => row.map((cell, j) => (i === r && j === c ? { ...cell, ...patch } : { ...cell })));

const BASE = withCell(withCell(createEmptyGrid(7), 0, 0, { letter: 'B' }), 0, 5, { isBlack: true });
const LETTER = (letter) => withCell(BASE, 3, 3, { letter });

const ui = (grid = BASE, props = {}) => <Host grid={grid} gridSize={grid.length} {...props} />;

const sleep = (ms) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const until = (fn) => waitFor(fn, { timeout: 4000 });
const release = async (gate) => {
  await act(async () => gate.resolve());
  await sleep(300);
};

const rows = () => Array.from(document.querySelectorAll('.theme-entry'));
const textOf = (r) => r.querySelector('.theme-entry-text').textContent;
const row = (text) => rows().find((r) => textOf(r) === text);
const press = (user, text, name) => user.click(within(row(text)).getByRole('button', { name }));
/** The texts of the rows that say `on the grid`, in the order shown: the set, then Set aside. */
const marked = () => rows().filter((r) => r.querySelector('.theme-entry-on-grid')).map(textOf);
const marks = () => Array.from(document.querySelectorAll('.theme-entry-on-grid'));
const addEntry = async (user, text) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Add entries' }), { target: { value: text } });
  await user.click(screen.getByRole('button', { name: 'Add' }));
};

/** An answer that names these texts, at whatever indexes the request gave them. */
const named = (body, ...texts) => ({
  success: true,
  on_grid: body.theme.entries.map((e, i) => (texts.includes(e.text) ? i : -1)).filter((i) => i >= 0),
});

const WORDS = ['Fenza', 'Blorp', 'Plim', 'Dronk'];

beforeEach(() => {
  vi.clearAllMocks();
  routeReport();
  routePlacements();
});

describe('what the panel asks (requirements 4 and 5)', () => {
  const SET = {
    title: 'Sounds',
    entries: [{ text: 'Fenza', centre: true }, { text: 'Blorp', revealer: true }, { text: 'Plim', aside: true }],
  };
  const SENT = { entries: [{ text: 'Fenza' }, { text: 'Blorp' }, { text: 'Plim' }] };

  it('asks once, 400 ms after it opens, with the grid as the commands read it and the texts alone', async () => {
    const calls = routePlaced();
    const opened = Date.now();
    render(ui(BASE, { initialSet: SET }));
    await until(() => expect(calls).toHaveLength(1));
    expect(calls[0].at - opened).toBeGreaterThanOrEqual(380);
    expect(calls[0].body).toStrictEqual({ grid: toCliStrings(BASE), size: 7, theme: SENT });
    await sleep(QUIET);
    expect(calls).toHaveLength(1);
  });

  it('waits for the last of two letter changes', async () => {
    const calls = routePlaced();
    const { rerender } = render(ui(BASE, { initialSet: SET }));
    await until(() => expect(calls).toHaveLength(1));
    rerender(ui(LETTER('A'), { initialSet: SET }));
    await sleep(200);
    const changed = Date.now();
    rerender(ui(LETTER('E'), { initialSet: SET }));
    await until(() => expect(calls).toHaveLength(2));
    expect(calls[1].at - changed).toBeGreaterThanOrEqual(380);
    expect(calls[1].body.grid).toEqual(toCliStrings(LETTER('E')));
    await sleep(QUIET);
    expect(calls).toHaveLength(2);
  });

  const BLACKED = withCell(BASE, 4, 4, { isBlack: true });
  const BIGGER = createEmptyGrid(9);
  const RENAMED = setOf('Fenza', 'Blorps');

  it.each([
    ['a letter', (rerender) => rerender(ui(LETTER('A'))), { grid: toCliStrings(LETTER('A')) }],
    ['a black square', (rerender) => rerender(ui(BLACKED)), { grid: toCliStrings(BLACKED) }],
    ['the size', (rerender) => rerender(ui(BIGGER)), { grid: toCliStrings(BIGGER), size: 9 }],
    [
      "an entry's text",
      () => act(() => hostSeen.setSet(RENAMED)),
      { theme: { entries: [{ text: 'Fenza' }, { text: 'Blorps' }] } },
    ],
    ['the document', () => act(() => hostSeen.replaceDocument(setOf('Fenza', 'Blorp'))), {}],
  ])('asks again 400 ms after a change of %s', async (_what, change, expected) => {
    const calls = routePlaced();
    const { rerender } = render(ui(BASE, { initialSet: setOf('Fenza', 'Blorp') }));
    await until(() => expect(calls).toHaveLength(1));
    const changed = Date.now();
    change(rerender);
    await until(() => expect(calls).toHaveLength(2));
    expect(calls[1].at - changed).toBeGreaterThanOrEqual(380);
    expect(calls[1].body).toMatchObject(expected);
    await sleep(QUIET);
    expect(calls).toHaveLength(2);
  });

  it('asks about an entry that is added', async () => {
    const user = userEvent.setup();
    const calls = routePlaced();
    render(ui(BASE, { initialSet: setOf('Fenza') }));
    await until(() => expect(calls).toHaveLength(1));
    await addEntry(user, 'Blorp');
    await until(() => expect(calls).toHaveLength(2));
    expect(calls[1].body.theme).toStrictEqual({ entries: [{ text: 'Fenza' }, { text: 'Blorp' }] });
  });

  it.each([
    ['setting aside', (user) => press(user, 'Fenza', 'Set aside')],
    ['bringing back', (user) => press(user, 'Plim', 'Bring back')],
    ['a revealer mark', (user) => press(user, 'Fenza', 'Revealer')],
    ['a centre mark', (user) => press(user, 'Fenza', 'Centre')],
    ['the title', (user) => user.type(screen.getByRole('textbox', { name: 'Title' }), 'X')],
    [
      'a theme lock',
      (_user, rerender, set) => rerender(ui(withCell(BASE, 0, 0, { isThemeLocked: true }), { initialSet: set })),
    ],
  ])('asks nothing after %s, and still asks after a letter change', async (_what, change) => {
    const user = userEvent.setup();
    const calls = routePlaced();
    const set = { entries: [{ text: 'Fenza' }, { text: 'Blorp' }, { text: 'Plim', aside: true }] };
    const { rerender } = render(ui(BASE, { initialSet: set }));
    await until(() => expect(calls).toHaveLength(1));
    await change(user, rerender, set);
    await sleep(QUIET);
    expect(calls).toHaveLength(1);
    rerender(ui(LETTER('A'), { initialSet: set }));
    await until(() => expect(calls).toHaveLength(2));
  });

  it('asks nothing with no entries', async () => {
    const user = userEvent.setup();
    const calls = routePlaced();
    const { rerender } = render(ui(BASE));
    await sleep(QUIET);
    rerender(ui(LETTER('A')));
    await sleep(QUIET);
    act(() => hostSeen.setSet({ entries: [] }));
    await sleep(QUIET);
    expect(calls).toHaveLength(0);
    await addEntry(user, 'Blorp');
    await until(() => expect(calls).toHaveLength(1));
    rerender(ui(LETTER('E')));
    await until(() => expect(calls).toHaveLength(2));
  });

  it('asks nothing once the last entry is removed', async () => {
    const user = userEvent.setup();
    const calls = routePlaced();
    const { rerender } = render(ui(BASE, { initialSet: setOf('Blorp') }));
    await until(() => expect(calls).toHaveLength(1));
    await press(user, 'Blorp', 'Remove');
    rerender(ui(LETTER('A')));
    await sleep(QUIET);
    expect(calls).toHaveLength(1);
    await addEntry(user, 'Fenza');
    await until(() => expect(calls).toHaveLength(2));
  });

  it("asks nothing while the assistant's panel lies over it", async () => {
    const calls = routePlaced();
    const set = setOf('Blorp');
    const { rerender } = render(ui(BASE, { initialSet: set, covered: true }));
    await sleep(QUIET);
    rerender(ui(LETTER('A'), { initialSet: set, covered: true }));
    await sleep(QUIET);
    expect(calls).toHaveLength(0);

    rerender(ui(LETTER('E'), { initialSet: set, covered: false }));
    await until(() => expect(calls).toHaveLength(1));
    expect(calls[0].body.grid).toEqual(toCliStrings(LETTER('E')));

    rerender(ui(LETTER('I'), { initialSet: set, covered: true }));
    await sleep(QUIET);
    expect(calls).toHaveLength(1);
    rerender(ui(LETTER('O'), { initialSet: set, covered: false }));
    await until(() => expect(calls).toHaveLength(2));
  });

  it("asks again when the assistant's panel closes, about a change made under it", async () => {
    const calls = routePlaced((body, n) => named(body, n === 0 ? 'Blorp' : 'Dronk'));
    const set = setOf(...WORDS);
    const { rerender } = render(ui(BASE, { initialSet: set }));
    await until(() => expect(marked()).toEqual(['Blorp']));

    rerender(ui(BASE, { initialSet: set, covered: true }));
    rerender(ui(LETTER('A'), { initialSet: set, covered: true }));
    await sleep(QUIET);
    expect(calls).toHaveLength(1);

    rerender(ui(LETTER('A'), { initialSet: set, covered: false }));
    await until(() => expect(calls).toHaveLength(2));
    expect(calls[1].body.grid).toEqual(toCliStrings(LETTER('A')));
    await until(() => expect(marked()).toEqual(['Dronk']));
    await sleep(QUIET);
    expect(calls).toHaveLength(2);
  });
});

describe('what the rows show (requirement 6)', () => {
  it('writes on the grid in the row of each entry named, set aside ones too, and in no other', async () => {
    const set = {
      entries: [{ text: 'Fenza', aside: true }, { text: 'Blorp' }, { text: 'Plim' }, { text: 'Dronk' }, { text: 'BLORP' }],
    };
    routeReport((body) => reportFor(body, { statuses: { Blorp: 'paired', Dronk: 'orphan', BLORP: 'duplicate' } }));
    routePlaced(() => ({ success: true, on_grid: [0, 1, 3, 4] }));
    render(ui(BASE, { initialSet: set }));
    await until(() => expect(marked()).toEqual(['Blorp', 'Dronk', 'BLORP', 'Fenza']));
    expect(marks().map((el) => el.textContent.trim())).toEqual(Array(4).fill('on the grid'));
    expect(document.querySelectorAll('.theme-aside .theme-entry-on-grid')).toHaveLength(1);
    await until(() => expect(row('Blorp').querySelector('.theme-entry-status')).not.toBeNull());
    expect(row('Blorp').querySelector('.theme-entry-status').textContent).toBe('pairs');
    expect(row('Dronk').querySelector('.theme-entry-status').textContent).toBe('no partner');
    expect(row('Blorp').querySelector('.theme-entry-on-grid')).not.toBeNull();
  });

  it('keeps the words through a set-aside and a bring-back, while the report is out and after it', async () => {
    const user = userEvent.setup();
    const reportGate = deferred();
    routeReport(async (body, n) => {
      if (n > 0) await reportGate.promise;
      return reportFor(body);
    });
    const calls = routePlaced((body) => named(body, 'Blorp'));
    render(ui(BASE, { initialSet: setOf(...WORDS) }));
    await until(() => expect(marked()).toEqual(['Blorp']));
    await press(user, 'Blorp', 'Set aside');
    expect(marked()).toEqual(['Blorp']);
    expect(row('Blorp').closest('.theme-aside')).not.toBeNull();
    await sleep(QUIET);
    expect(marked()).toEqual(['Blorp']);
    await press(user, 'Blorp', 'Bring back');
    expect(marked()).toEqual(['Blorp']);
    expect(row('Blorp').closest('.theme-set')).not.toBeNull();
    await release(reportGate);
    await sleep(QUIET);
    expect(marked()).toEqual(['Blorp']);
    expect(calls).toHaveLength(1);
  });

  it('keeps each word with its entry when another row is removed', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    routePlaced(async (body, n) => {
      if (n > 0) await gate.promise;
      return named(body, 'Blorp', 'Dronk');
    });
    render(ui(BASE, { initialSet: setOf(...WORDS) }));
    await until(() => expect(marked()).toEqual(['Blorp', 'Dronk']));
    await press(user, 'Fenza', 'Remove'); // before both: their indexes move
    expect(marked()).toEqual(['Blorp', 'Dronk']);
    await sleep(QUIET);
    expect(marked()).toEqual(['Blorp', 'Dronk']);
    await press(user, 'Blorp', 'Remove');
    expect(marked()).toEqual(['Dronk']);
    await sleep(QUIET);
    await release(gate);
    expect(marked()).toEqual(['Dronk']);
  });
});

describe('which answer the rows show (requirement 7)', () => {
  /** The first request is answered at once with `Blorp`; each later one is held on its own gate. */
  const held = (...words) => {
    const gates = words.map(() => deferred());
    const calls = routePlaced(async (body, n) => {
      if (n === 0) return named(body, 'Blorp');
      await gates[n - 1].promise;
      return named(body, words[n - 1]);
    });
    return { gates, calls };
  };

  const open = async (calls) => {
    const set = setOf(...WORDS);
    const { rerender } = render(ui(BASE, { initialSet: set }));
    await until(() => expect(marked()).toEqual(['Blorp']));
    return async (letter) => {
      const asked = calls.length;
      rerender(ui(LETTER(letter), { initialSet: set }));
      await until(() => expect(calls).toHaveLength(asked + 1));
    };
  };

  it('shows the last answer while a newer question is out, then the new one', async () => {
    const { gates, calls } = held('Plim');
    const change = await open(calls);
    await change('A');
    expect(marked()).toEqual(['Blorp']);
    await release(gates[0]);
    await until(() => expect(marked()).toEqual(['Plim']));
  });

  it('does not use an answer that arrives after a newer question went out', async () => {
    const { gates, calls } = held('Fenza', 'Plim');
    const change = await open(calls);
    await change('A');
    await change('E');
    await release(gates[0]);
    expect(marked()).toEqual(['Blorp']);
    await release(gates[1]);
    await until(() => expect(marked()).toEqual(['Plim']));
  });

  it('does not use an answer that arrives after the newer one', async () => {
    const { gates, calls } = held('Fenza', 'Plim');
    const change = await open(calls);
    await change('A');
    await change('E');
    await release(gates[1]);
    await until(() => expect(marked()).toEqual(['Plim']));
    await release(gates[0]);
    expect(marked()).toEqual(['Plim']);
  });

  it('keeps the newer words when an overtaken request fails', async () => {
    const gate = deferred();
    const calls = routePlaced(async (body, n) => {
      if (n !== 1) return named(body, n === 0 ? 'Blorp' : 'Plim');
      await gate.promise;
      return HttpResponse.json({ error: { code: 'TIMEOUT', message: 'late' } }, { status: 504 });
    });
    const change = await open(calls);
    await change('A');
    await change('E');
    await until(() => expect(marked()).toEqual(['Plim']));
    await release(gate);
    expect(marked()).toEqual(['Plim']);
  });

  it('takes the words of a replaced document away before the new one is answered', async () => {
    const { gates, calls } = held('Plim');
    await open(calls);
    act(() => hostSeen.replaceDocument(setOf(...WORDS)));
    expect(marked()).toEqual([]);
    await until(() => expect(calls).toHaveLength(2));
    expect(marked()).toEqual([]);
    await release(gates[0]);
    await until(() => expect(marked()).toEqual(['Plim']));
  });

  it('shows nothing for a late answer of a replaced document', async () => {
    const first = deferred();
    const second = deferred();
    const calls = routePlaced(async (body, n) => {
      await (n === 0 ? first : second).promise;
      return named(body, n === 0 ? 'Blorp' : 'Plim');
    });
    render(ui(BASE, { initialSet: setOf(...WORDS) }));
    await until(() => expect(calls).toHaveLength(1));
    act(() => hostSeen.replaceDocument(setOf(...WORDS)));
    await release(first); // before the new document has asked: no newer question is out yet
    expect(marked()).toEqual([]);
    await until(() => expect(calls).toHaveLength(2));
    await release(second);
    await until(() => expect(marked()).toEqual(['Plim']));
  });
});

describe('a request that fails (requirement 8)', () => {
  const refuse = (status, code) => () => HttpResponse.json({ error: { code, message: 'no luck' } }, { status });

  /** The panel's text without the words this feature writes. */
  const restOfPanel = () => {
    const copy = document.querySelector('.theme-words-panel').cloneNode(true);
    copy.querySelectorAll('.theme-entry-on-grid').forEach((el) => el.remove());
    return copy.textContent.replace(/\s+/g, '');
  };

  it.each([
    ['a 500', refuse(500, 'INTERNAL_ERROR')],
    ['a 504', refuse(504, 'TIMEOUT')],
    ['a refusal', refuse(400, 'INVALID_GRID')],
    ['no response', () => HttpResponse.error()],
  ])('takes the words away and says nothing: %s', async (_what, fail) => {
    const calls = routePlaced((body, n) => (n === 1 ? fail() : named(body, 'Blorp')));
    const set = setOf(...WORDS);
    const { rerender } = render(ui(BASE, { initialSet: set }));
    await until(() => {
      expect(marked()).toEqual(['Blorp']);
      expect(document.querySelectorAll('.word-suggestions')).toHaveLength(WORDS.length);
      expect(row('Blorp').querySelector('.theme-entry-status')).not.toBeNull();
    });
    const before = restOfPanel();

    rerender(ui(LETTER('A'), { initialSet: set }));
    await until(() => expect(calls).toHaveLength(2));
    await until(() => expect(marked()).toEqual([]));
    await sleep(QUIET);
    expect(marks()).toHaveLength(0);
    expect(restOfPanel()).toBe(before);
    for (const fn of [toast, toast.success, toast.error, toast.loading]) expect(fn).not.toHaveBeenCalled();

    rerender(ui(LETTER('E'), { initialSet: set }));
    await until(() => expect(marked()).toEqual(['Blorp']));
  });

  it('leaves the list and its summary as they are when the first request fails', async () => {
    const calls = routePlaced(refuse(500, 'INTERNAL_ERROR'));
    render(ui(BASE, { initialSet: setOf(...WORDS) }));
    await until(() => expect(calls).toHaveLength(1));
    await until(() => expect(document.querySelectorAll('.word-suggestions')).toHaveLength(WORDS.length));
    await sleep(150);
    expect(rows().map(textOf)).toEqual(WORDS);
    expect(document.querySelector('.theme-summary').textContent).toContain('4 in the set');
    expect(marks()).toHaveLength(0);
    expect(document.body.textContent).not.toContain('no luck');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
