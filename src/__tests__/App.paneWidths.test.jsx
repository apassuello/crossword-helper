/**
 * The left and right panes can be made wider or narrower (plan of 2026-12-25,
 * docs/superpowers/plans/2026-12-25-pane-widths.md; "point N" below is a point under "What must be
 * true" or "Added after the review"). Real App, driven through the rendered page: the two separators,
 * their aria values, the two style properties on `.xw-app` and the two storage keys. Point 15 alone
 * reads the style files.
 *
 * The window is `window.innerWidth` plus a `resize` event (`matchMedia` answers from the same
 * number). Every window here is wider than 768, where the plan has lines to drag.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { cells, letters, openTool, spyApp, undoBtn, waitForBlank15 } from './appClues';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));

const NAME = { left: 'Width of the left pane', right: 'Width of the right pane' };
const KEY = { left: 'crossword_left_pane_width', right: 'crossword_right_pane_width' };
const WIDE = 1440;

// ---------- the browser: storage, window, pointer capture ----------

const store = new Map();
let mediaLists = [];
let captured = new Map(); // pointerId -> element
const original = {
  innerWidth: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
  matchMedia: window.matchMedia,
};
const CAPTURE = {
  setPointerCapture(id) {
    captured.set(id, this);
  },
  releasePointerCapture(id) {
    captured.delete(id);
  },
  hasPointerCapture(id) {
    return captured.get(id) === this;
  },
};
let addedCapture = [];

function installStorage() {
  localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  localStorage.setItem.mockImplementation((k, v) => store.set(k, String(v)));
  localStorage.removeItem.mockImplementation((k) => store.delete(k));
  localStorage.clear.mockImplementation(() => store.clear());
}

/** What is kept for a pane. No entry and `null` both read as `null`, the standard. */
const kept = (side) => JSON.parse(store.get(KEY[side]) ?? 'null');

const mediaMatches = (query) => {
  const parts = [...query.matchAll(/\((min|max)-width:\s*(\d+)px\)/g)];
  return (
    parts.length > 0 &&
    parts.every(([, kind, px]) => (kind === 'max' ? window.innerWidth <= +px : window.innerWidth >= +px))
  );
};

function matchMedia(query) {
  const listeners = new Set();
  const list = {
    media: query,
    get matches() {
      return mediaMatches(query);
    },
    onchange: null,
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
    last: mediaMatches(query),
    notify() {
      if (list.last === list.matches) return;
      list.last = list.matches;
      const event = { matches: list.matches, media: query };
      listeners.forEach((fn) => fn(event));
      list.onchange?.(event);
    },
  };
  mediaLists.push(list);
  return list;
}

const setInnerWidth = (width) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });

/** The window made `width` wide while the page is open. */
const resize = (width) =>
  act(() => {
    setInnerWidth(width);
    mediaLists.forEach((list) => list.notify());
    window.dispatchEvent(new Event('resize'));
  });

beforeEach(() => {
  store.clear();
  captured = new Map();
  mediaLists = [];
  spyApp();
  installStorage(); // after spyApp, which makes every read answer `null`
  window.matchMedia = matchMedia;
  addedCapture = Object.keys(CAPTURE).filter((name) => !(name in Element.prototype));
  addedCapture.forEach((name) => {
    Element.prototype[name] = CAPTURE[name];
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  addedCapture.forEach((name) => delete Element.prototype[name]);
  window.matchMedia = original.matchMedia;
  Object.defineProperty(window, 'innerWidth', original.innerWidth);
});

// ---------- the page ----------

async function boot({ width = WIDE, stored = {} } = {}) {
  setInnerWidth(width);
  Object.entries(stored).forEach(([key, value]) => store.set(key, value));
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitForBlank15(view.container);
  return { user, ...view };
}

const line = (side) => screen.getByRole('separator', { name: NAME[side] });
const styleWidth = (side) =>
  document.querySelector('.xw-app').style.getPropertyValue(`--xw-${side}-pane`).trim();
const widthNow = (side) => Number(line(side).getAttribute('aria-valuenow'));

/** The line's value and the style property both say `px`. */
const shows = (side, px) =>
  waitFor(() => {
    expect(line(side)).toHaveAttribute('aria-valuenow', String(px));
    expect(styleWidth(side)).toBe(`${px}px`);
  });
const bothShow = async (left, right) => {
  await shows('left', left);
  await shows('right', right);
};
const limits = (side, min, max) =>
  waitFor(() => {
    expect(line(side)).toHaveAttribute('aria-valuemin', String(min));
    expect(line(side)).toHaveAttribute('aria-valuemax', String(max));
  });
const keeps = (side, value) => waitFor(() => expect(kept(side)).toBe(value));
/** Time for a late update to land, before asserting that nothing changed. */
const settle = () => act(() => new Promise((done) => setTimeout(done, 60)));

// ---------- pointer and keys ----------

function pointer(element, type, clientX, { button = 0, buttons = 1, pointerId = 1 } = {}) {
  const event = new window.PointerEvent(type, {
    bubbles: true,
    cancelable: type !== 'lostpointercapture',
    pointerId,
    clientX,
    screenX: clientX,
    clientY: 300,
    screenY: 300,
    button,
    buttons,
  });
  // Pointer 1 is the mouse; any other is a finger, the only one of its kind and so primary too.
  const pointerType = pointerId === 1 ? 'mouse' : 'touch';
  Object.defineProperties(event, { isPrimary: { value: true }, pointerType: { value: pointerType } });
  fireEvent(element, event);
}

/**
 * A button pressed on the line, where the line is. The moves and the end are given as distances from
 * that point, positive to the right. `id` is the pointer, `off` how far into the line it lands.
 */
function press(side, { button = 0, buttons = 1, id: pointerId = 1, off = 2 } = {}) {
  const element = line(side);
  const x = side === 'left' ? widthNow(side) + off : window.innerWidth - widthNow(side) - off;
  const send = (type, at, how) => pointer(element, type, at, { ...how, pointerId });
  send('pointerdown', x, { button, buttons });
  const end = (type, dx) => {
    send(type, x + dx, { button: type === 'pointerup' ? button : -1, buttons: 0 });
    if (captured.get(pointerId) === element) {
      captured.delete(pointerId);
      send('lostpointercapture', x + dx, { button: -1, buttons: 0 });
    }
  };
  return {
    move: (dx) => send('pointermove', x + dx, { button: -1, buttons }),
    hover: (dx) => send('pointermove', x + dx, { button: -1, buttons: 0 }),
    release: (dx = 0) => end('pointerup', dx),
    cancel: (dx = 0) => end('pointercancel', dx),
    /** The line loses the pointer with no release: the button is still down. */
    lose: (dx = 0) => {
      captured.delete(pointerId);
      send('lostpointercapture', x + dx, { button: -1, buttons: 1 });
    },
  };
}

/** A whole drag of `dx` pixels, in two moves. */
function drag(side, dx) {
  const gesture = press(side);
  gesture.move(Math.round(dx / 2));
  gesture.move(dx);
  gesture.release(dx);
}

/** `keys` typed on the line, which has the focus. */
async function keyOn(user, side, keys) {
  act(() => line(side).focus());
  expect(line(side)).toHaveFocus();
  await user.keyboard(keys);
}

// ---------- the grid ----------

const squaresFilled = (fill) =>
  [...document.querySelectorAll(`.xw-grid-svg rect[fill="${fill}"]`)].map(
    (rect) => `${rect.getAttribute('x')},${rect.getAttribute('y')}`
  );
const pageState = (container) => ({
  selected: squaresFilled('var(--accent-15)'),
  word: squaresFilled('var(--accent-06)'),
  letters: letters(container),
  on: [...document.querySelectorAll('.xw-tool-btn.on')].map((button) => button.textContent),
  undoDisabled: undoBtn().disabled,
});

/** A letter typed, the next square selected by that, and the Export tool open. */
async function workUnderWay() {
  const view = await boot();
  await openTool(view.user, 'Export');
  await view.user.click(cells(view.container)[16]);
  await view.user.keyboard('A');
  return view;
}

// =====================================================================================

describe('the setup of these tests (both pass without the feature)', () => {
  it('boots the App, keeps storage over a reload, and can size the window and move a pointer', async () => {
    const first = await boot({ width: 1201 });
    expect(cells(first.container)).toHaveLength(225);
    const app = first.container.querySelector('.xw-app');
    expect(app).not.toBeNull();
    app.style.setProperty('--xw-probe', '7px');
    expect(app.style.getPropertyValue('--xw-probe')).toBe('7px');

    const symmetry = () => screen.getByRole('button', { name: 'Symmetry' });
    expect(symmetry()).toHaveClass('on');
    await first.user.click(symmetry());
    await waitFor(() => expect(store.get('crossword_symmetry_enabled')).toBe('false'));
    first.unmount();
    await boot({ width: 1201 });
    expect(symmetry()).not.toHaveClass('on');

    const heard = vi.fn();
    const query = window.matchMedia('(max-width: 1200px)');
    window.addEventListener('resize', heard);
    expect(query.matches).toBe(false);
    resize(1200);
    window.removeEventListener('resize', heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(window.innerWidth).toBe(1200);
    expect(query.matches).toBe(true);

    const seen = vi.fn();
    const probe = document.createElement('div');
    document.body.appendChild(probe);
    probe.addEventListener('pointermove', (e) => seen(e.clientX, e.pointerId, e.isPrimary));
    pointer(probe, 'pointermove', 40.5);
    probe.remove();
    expect(seen).toHaveBeenCalledWith(40.5, 1, true);
  });

  it('sees the grid’s state and Undo, can Tab past the grid, and can open Theme and a 21×21', async () => {
    const first = await boot();
    const grid = first.container.querySelector('.xw-grid-focus');
    for (let i = 0; i < 400 && document.activeElement !== grid; i += 1) await first.user.tab();
    expect(grid).toHaveFocus();
    await first.user.tab();
    expect(grid).not.toHaveFocus();
    first.unmount();

    const { user, container } = await workUnderWay();
    const state = pageState(container);
    expect(state.selected).toHaveLength(1);
    expect(state.word).toHaveLength(14);
    expect(state.letters).toEqual(['A']);
    expect(state.on).toContain('Export');
    expect(state.undoDisabled).toBe(false);
    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(letters(container)).toEqual([]));
    expect(undoBtn()).toBeDisabled();

    await openTool(user, 'Theme');
    expect(await screen.findByRole('textbox', { name: 'Add entries' })).toBeInTheDocument();
    await openTool(user, 'Grid');
    await user.click(screen.getByRole('button', { name: '21×21' }));
    await waitFor(() => expect(cells(container)).toHaveLength(441));
  });
});

describe('the two lines (point 1)', () => {
  it('are vertical separators that say each pane’s width and limits', async () => {
    await boot();
    for (const side of ['left', 'right']) {
      expect(screen.getAllByRole('separator', { name: NAME[side] })).toHaveLength(1);
      expect(line(side)).toHaveAttribute('aria-orientation', 'vertical');
    }
    await bothShow(112, 460);
    await limits('left', 92, 240);
    await limits('right', 320, 1008);
  });

  it('are both reached with the Tab key', async () => {
    const { user } = await boot();
    const wanted = [line('left'), line('right')];
    const reached = new Set();
    for (let i = 0; i < 400 && reached.size < 2; i += 1) {
      await user.tab();
      if (wanted.includes(document.activeElement)) reached.add(document.activeElement);
    }
    expect(reached.size).toBe(2);
  });
});

describe('the standard widths (point 5)', () => {
  it.each([
    [1200, 92, 380, 788],
    [1201, 112, 460, 769],
  ])('in a window of %i pixels are %i and %i', async (width, left, right, rightMax) => {
    await boot({ width });
    await bothShow(left, right);
    await limits('right', 320, rightMax);
  });

  it('follow the window over 1200 pixels while a pane was never changed', async () => {
    await boot({ width: 1201 });
    await bothShow(112, 460);
    resize(1200);
    await bothShow(92, 380);
    resize(1201);
    await bothShow(112, 460);
  });

  it('do not replace a width that was chosen when the window crosses 1200 pixels', async () => {
    await boot();
    await bothShow(112, 460);
    drag('left', 38);
    drag('right', -40);
    await bothShow(150, 500);
    resize(1200);
    await settle();
    await bothShow(150, 500);
    resize(1440);
    await settle();
    await bothShow(150, 500);
  });
});

describe('dragging a line (point 2)', () => {
  it('makes the left pane wider to the right and narrower to the left, during the drag', async () => {
    await boot();
    await shows('left', 112);

    const gesture = press('left');
    gesture.move(40);
    await shows('left', 152);
    gesture.move(30);
    await shows('left', 142);
    gesture.release(30);
    await shows('left', 142);
    await keeps('left', 142);

    drag('left', -40);
    await shows('left', 102);
    await keeps('left', 102);
    await shows('right', 460);
  });

  it('makes the right pane wider to the left and narrower to the right, during the drag', async () => {
    await boot();
    await shows('right', 460);

    const gesture = press('right');
    gesture.move(-40);
    await shows('right', 500);
    gesture.release(-40);
    await shows('right', 500);
    await keeps('right', 500);

    drag('right', 60);
    await shows('right', 440);
    await keeps('right', 440);
    await shows('left', 112);
  });

  it('takes the left pane to 92 and to 240 and no further', async () => {
    await boot();
    await shows('left', 112);
    for (const [dx, width] of [
      [127, 239],
      [1, 240],
      [1, 240],
      [-147, 93],
      [-1, 92],
      [-1, 92],
      [149, 240],
      [-149, 92],
    ]) {
      drag('left', dx);
      await shows('left', width);
      await keeps('left', width);
    }
  });

  it('takes the right pane to 320 and to the window less the left pane less 320, no further', async () => {
    await boot();
    await shows('right', 460);
    for (const [dx, width] of [
      [-547, 1007],
      [-1, 1008],
      [-1, 1008],
      [687, 321],
      [1, 320],
      [1, 320],
      [-689, 1008],
      [689, 320],
    ]) {
      drag('right', dx);
      await shows('right', width);
      await keeps('right', width);
    }
  });

  it('keeps following the pointer after it has been past a limit', async () => {
    await boot();
    await shows('left', 112);
    const gesture = press('left');
    gesture.move(500);
    await shows('left', 240);
    gesture.move(40);
    await shows('left', 152);
    gesture.move(-200);
    await shows('left', 92);
    gesture.move(20);
    await shows('left', 132);
    gesture.release(20);
  });

  it.each([
    ['left', 112, 40, 152],
    ['right', 460, -40, 500],
  ])('no longer moves the %s line once the button is released', async (side, start, dx, end) => {
    await boot();
    await shows(side, start);
    const gesture = press(side);
    gesture.move(dx);
    await shows(side, end);
    gesture.release(dx);

    gesture.hover(dx * 2);
    gesture.hover(-dx);
    await settle();
    await shows(side, end);
    expect(kept(side)).toBe(end);
  });

  it.each([
    ['left', 112, 40, 152],
    ['right', 460, -40, 500],
  ])('no longer moves the %s line once the drag is cancelled', async (side, start, dx, during) => {
    await boot();
    await shows(side, start);
    const gesture = press(side);
    gesture.move(dx);
    await shows(side, during);
    gesture.cancel(dx);
    await settle();
    const after = widthNow(side);

    gesture.hover(dx * 2);
    gesture.hover(-dx);
    await settle();
    await shows(side, after);
  });

  it.each([
    ['middle', 1, 4],
    ['right', 2, 2],
  ])('does nothing with the %s mouse button', async (_, button, buttons) => {
    await boot();
    await bothShow(112, 460);
    for (const [side, dx] of [
      ['left', 40],
      ['right', -40],
    ]) {
      const gesture = press(side, { button, buttons });
      gesture.move(dx);
      await settle();
      await bothShow(112, 460);
      gesture.release(dx);
    }
    await settle();
    await bothShow(112, 460);
    expect(kept('left')).toBeNull();
    expect(kept('right')).toBeNull();
  });

  it('changes and keeps nothing on a press without a move', async () => {
    await boot();
    await bothShow(112, 460);
    for (const side of ['left', 'right']) {
      const gesture = press(side);
      gesture.move(0);
      gesture.release(0);
    }
    await settle();
    await bothShow(112, 460);
    expect(kept('left')).toBeNull();
    expect(kept('right')).toBeNull();
    resize(1200);
    await bothShow(92, 380);
  });

  it('keeps the wider kept width on a press without a move in a narrower window', async () => {
    await boot({ width: 1000, stored: { [KEY.right]: '900' } });
    await shows('right', 588);
    press('right').release(0);
    await settle();
    await shows('right', 588);
    expect(kept('right')).toBe(900);
    resize(1440);
    await shows('right', 900);
  });

  it('gives whole pixels when the pointer is between two', async () => {
    await boot();
    await shows('left', 112);
    drag('left', 40.4);
    await waitFor(() => expect(widthNow('left')).toBeGreaterThan(112));
    const width = widthNow('left');
    expect([152, 153]).toContain(width);
    await shows('left', width);
  });
});

describe('keys on a focused line (point 3)', () => {
  it('ArrowRight and ArrowLeft move the left line 16 pixels that way', async () => {
    const { user } = await boot();
    await shows('left', 112);
    await keyOn(user, 'left', '{ArrowRight}');
    await shows('left', 128);
    await keeps('left', 128);
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    await shows('left', 96);
    await keeps('left', 96);
    await shows('right', 460);
  });

  it('ArrowLeft and ArrowRight move the right line 16 pixels that way', async () => {
    const { user } = await boot();
    await shows('right', 460);
    await keyOn(user, 'right', '{ArrowLeft}');
    await shows('right', 476);
    await keeps('right', 476);
    await user.keyboard('{ArrowRight}{ArrowRight}');
    await shows('right', 444);
    await keeps('right', 444);
    await shows('left', 112);
  });

  it('Home, End and the arrows keep the left pane from 92 to 240', async () => {
    const { user } = await boot();
    await shows('left', 112);
    await keyOn(user, 'left', '{ArrowRight}'.repeat(8));
    await shows('left', 240);
    for (const [key, width] of [
      ['{ArrowRight}', 240],
      ['{Home}', 92],
      ['{ArrowLeft}', 92],
      ['{ArrowRight}', 108],
      ['{ArrowLeft}', 92],
      ['{End}', 240],
      ['{ArrowLeft}', 224],
    ]) {
      await user.keyboard(key);
      await shows('left', width);
      await keeps('left', width);
    }
  });

  it('Home, End and the arrows keep the right pane from 320 to what leaves the grid 320', async () => {
    const { user } = await boot();
    await shows('right', 460);
    await keyOn(user, 'right', '{End}');
    await shows('right', 1008);
    for (const [key, width] of [
      ['{ArrowLeft}', 1008],
      ['{ArrowRight}', 992],
      ['{ArrowLeft}', 1008],
      ['{Home}', 320],
      ['{ArrowRight}', 320],
      ['{ArrowLeft}', 336],
      ['{ArrowRight}', 320],
    ]) {
      await user.keyboard(key);
      await shows('right', width);
      await keeps('right', width);
    }
  });

  it.each([
    ['left', 112, 92],
    ['right', 460, 380],
  ])('Enter gives the %s pane its standard width, kept as null', async (side, standard, narrow) => {
    const { user } = await boot();
    await shows(side, standard);
    await keyOn(user, side, '{Home}');
    await waitFor(() => expect(kept(side)).not.toBeNull());

    await user.keyboard('{Enter}');
    await shows(side, standard);
    await keeps(side, null);
    resize(1200);
    await shows(side, narrow);
  });

  it.each(['left', 'right'])('the %s line takes no other key', async (side) => {
    await boot();
    await bothShow(112, 460);
    act(() => line(side).focus());
    for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ', 'Escape', 'Tab', 'Backspace', 'a', '.', '+', '-']) {
      // `true`: the line left the key's default alone.
      expect({ key, left: fireEvent.keyDown(line(side), { key }) }).toEqual({ key, left: true });
    }
    await settle();
    await bothShow(112, 460);
    expect(kept(side)).toBeNull();
  });

  it('Ctrl+Z on a line still undoes, as anywhere else on the page', async () => {
    const { user, container } = await workUnderWay();
    await shows('left', 112);
    expect(letters(container)).toEqual(['A']);
    await keyOn(user, 'left', '{Control>}z{/Control}');
    await waitFor(() => expect(letters(container)).toEqual([]));
    await shows('left', 112);
  });
});

describe('double click on a line (point 4)', () => {
  it.each([
    ['left', 'right', 1440, 112],
    ['right', 'left', 1440, 460],
    ['left', 'right', 1200, 92],
    ['right', 'left', 1200, 380],
  ])('gives the %s pane alone its standard width (the other is the %s; window %i: %i)', async (side, other, width, standard) => {
    const { user } = await boot({ width, stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);

    await user.dblClick(line(side));
    await shows(side, standard);
    await keeps(side, null);
    await shows(other, other === 'left' ? 200 : 600);
    expect(kept(other)).toBe(other === 'left' ? 200 : 600);
  });

  it('leaves a pane following the window again', async () => {
    const { user } = await boot({ stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);
    await user.dblClick(line('left'));
    await user.dblClick(line('right'));
    await bothShow(112, 460);
    resize(1200);
    await bothShow(92, 380);
    resize(1201);
    await bothShow(112, 460);
  });
});

describe('the limits between the two panes (point 6)', () => {
  it('a left pane that grows makes a right pane at its largest give way, during the drag', async () => {
    const { user } = await boot();
    await shows('right', 460);
    await keyOn(user, 'right', '{End}');
    await bothShow(112, 1008);

    const gesture = press('left');
    gesture.move(40);
    await bothShow(152, 968);
    await limits('right', 320, 968);
    gesture.release(40);

    await keyOn(user, 'left', '{End}');
    await bothShow(240, 880);
    await limits('right', 320, 880);
  });

  it('a left pane that grows leaves a right pane below its largest as it was', async () => {
    const { user } = await boot();
    await bothShow(112, 460);
    await keyOn(user, 'left', '{End}');
    await bothShow(240, 460);
    await limits('right', 320, 880);
  });

  it('the limit holds for a right pane at its standard width too', async () => {
    const { user } = await boot({ width: 900 });
    await bothShow(92, 380);
    await keyOn(user, 'left', '{End}');
    await bothShow(240, 340);
    await limits('right', 320, 340);
    await user.keyboard('{Home}');
    await bothShow(92, 380);
  });

  it('the right pane is never under 320, however little that leaves the grid', async () => {
    const { user } = await boot({ width: 800 });
    await shows('left', 92);
    await keyOn(user, 'left', '{End}');
    await bothShow(240, 320);
    await limits('right', 320, 320);

    await keyOn(user, 'right', '{ArrowLeft}{End}');
    await settle();
    await shows('right', 320);
    drag('right', -100);
    await settle();
    await shows('right', 320);
  });
});

describe('the widths are kept (point 7)', () => {
  it('under their two keys, and are there after a reload', async () => {
    const first = await boot();
    await bothShow(112, 460);
    drag('left', 40);
    await keyOn(first.user, 'right', '{ArrowLeft}');
    await bothShow(152, 476);
    await keeps('left', 152);
    await keeps('right', 476);

    first.unmount();
    await boot();
    await bothShow(152, 476);
  });

  it('as the standard after a reload, once given back', async () => {
    const first = await boot({ stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);
    await keyOn(first.user, 'left', '{Enter}');
    await keyOn(first.user, 'right', '{Enter}');
    await keeps('left', null);
    await keeps('right', null);

    first.unmount();
    await boot();
    await bothShow(112, 460);
    resize(1200);
    await bothShow(92, 380);
  });

  it('for every grid: a new 21×21 has the same two widths', async () => {
    const { user, container } = await boot({ stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);
    await user.click(screen.getByRole('button', { name: '21×21' }));
    await waitFor(() => expect(cells(container)).toHaveLength(441));
    await bothShow(200, 600);
  });

  it('and `null` found in storage is the standard', async () => {
    await boot({ stored: { [KEY.left]: 'null', [KEY.right]: 'null' } });
    await bothShow(112, 460);
    resize(1200);
    await bothShow(92, 380);
  });

  it.each([
    ['a negative number', '-200', '-600'],
    ['a text', 'wide', 'wide'],
    ['a quoted text', '"wide"', '"wide"'],
    ['a number written as a text', '"200"', '"600"'],
    ['a list', '[200]', '[600]'],
    ['an object', '{"width":200}', '{"width":600}'],
    ['true', 'true', 'true'],
    ['nothing at all', '', ''],
  ])('and %s found there counts as the standard', async (_, left, right) => {
    await boot({ stored: { [KEY.left]: left, [KEY.right]: right } });
    await bothShow(112, 460);
    resize(1200);
    await bothShow(92, 380);
  });

  it.each([['0'], ['50'], ['5000']])('and a stored %s never shows a pane outside its limits', async (value) => {
    await boot({ stored: { [KEY.left]: value, [KEY.right]: value } });
    const within = (side, min, max) => {
      expect(widthNow(side)).toBeGreaterThanOrEqual(min);
      expect(widthNow(side)).toBeLessThanOrEqual(max);
      expect(styleWidth(side)).toBe(`${widthNow(side)}px`);
    };
    await waitFor(() => {
      within('left', 92, 240);
      within('right', 320, 1440 - widthNow('left') - 320);
    });
  });
});

describe('a narrower window (point 8)', () => {
  it('shows a kept width as wide as the limits allow, and the kept width when wide again', async () => {
    await boot();
    await bothShow(112, 460);
    drag('left', 88);
    drag('right', -440);
    await bothShow(200, 900);

    resize(1100);
    await bothShow(200, 580);
    await limits('right', 320, 580);
    await settle();
    expect(kept('right')).toBe(900);
    expect(kept('left')).toBe(200);

    resize(800);
    await bothShow(200, 320);

    resize(1440);
    await bothShow(200, 900);
    await limits('right', 320, 920);
  });

  it('does so for a width kept from an earlier visit', async () => {
    await boot({ width: 1000, stored: { [KEY.right]: '900' } });
    await bothShow(92, 588);
    await limits('right', 320, 588);
    expect(kept('right')).toBe(900);
    resize(1440);
    await bothShow(112, 900);
  });

  it.each([
    ['a key', async (user) => keyOn(user, 'right', '{ArrowRight}'), 572],
    ['a drag', async () => drag('right', 40), 548],
  ])('moves a narrowed line from where it is shown, with %s', async (_, narrowIt, width) => {
    const { user } = await boot({ width: 1000, stored: { [KEY.right]: '900' } });
    await shows('right', 588);
    await narrowIt(user);
    await shows('right', width);
    await keeps('right', width);
  });
});

describe('with the Theme panel open (point 9)', () => {
  it('the right line still moves by keys and by drag, and the panel stays open', async () => {
    const { user } = await boot();
    await openTool(user, 'Theme');
    const entries = () => screen.getByRole('textbox', { name: 'Add entries' });
    await waitFor(() => expect(entries()).toBeInTheDocument());
    await shows('right', 460);

    await keyOn(user, 'right', '{ArrowLeft}');
    await shows('right', 476);
    drag('right', -24);
    await shows('right', 500);
    expect(entries()).toBeInTheDocument();
  });
});

describe('nothing else changes (point 10)', () => {
  /** What is there before; after `act`, the same, and one Undo still takes the letter back. */
  async function unchangedBy(change) {
    const view = await workUnderWay();
    await bothShow(112, 460);
    const before = pageState(view.container);
    expect(before.selected).toHaveLength(1);
    expect(before.letters).toEqual(['A']);
    expect(before.on).toContain('Export');
    expect(before.undoDisabled).toBe(false);

    await change(view.user);
    await settle();
    expect(pageState(view.container)).toEqual(before);

    await view.user.click(undoBtn());
    expect(letters(view.container)).toEqual([]);
    expect(undoBtn()).toBeDisabled();
  }

  it('by a drag on either line', async () => {
    await unchangedBy(async () => {
      drag('left', 40);
      await shows('left', 152);
      drag('right', -40);
      await shows('right', 500);
    });
  });

  it('by the keys on either line', async () => {
    await unchangedBy(async (user) => {
      for (const side of ['left', 'right']) {
        await keyOn(user, side, '{ArrowLeft}{ArrowRight}{Home}{End}');
        await waitFor(() => expect(kept(side)).not.toBeNull());
        await user.keyboard('{Enter}');
      }
      await bothShow(112, 460);
    });
  });
});

// ---------- added after the review ----------

/** A drag through the distances of `way` from the press, showing each `[dx, width]` on the way. */
async function dragThrough(side, way) {
  const gesture = press(side);
  for (const [dx, width] of way) {
    gesture.move(dx);
    await shows(side, width);
  }
  gesture.release(way[way.length - 1][0]);
  await settle();
}
const key = (name) => (user, side) => keyOn(user, side, `{${name}}`);
/** A drag that only goes `dx` against the limit the pane is at. */
const push = (dx) => (_, side) => drag(side, dx);
/** One pixel inwards (`dx`) and back to where it began. */
const outAndBack = (dx, start, out) => (_, side) =>
  dragThrough(side, [
    [dx, out],
    [0, start],
  ]);

describe('what moves nothing on screen changes nothing that is kept (point 12)', () => {
  it.each([
    ['ArrowLeft', key('ArrowLeft')],
    ['End', key('End')],
    ['a drag 40 pixels to the left', push(-40)],
    ['a drag one pixel to the right and back', outAndBack(1, 588, 587)],
  ])('900 kept and 588 shown: %s leaves 900 kept, and 1440 shows it', async (_, change) => {
    const { user } = await boot({ width: 1000, stored: { [KEY.right]: '900' } });
    await shows('right', 588);

    await change(user, 'right');
    await settle();
    await shows('right', 588);
    expect(kept('right')).toBe(900);
    resize(1440);
    await shows('right', 900);
  });

  it.each([
    ['ArrowLeft', key('ArrowLeft')],
    ['Home', key('Home')],
    ['a drag 40 pixels to the left', push(-40)],
    ['a drag one pixel to the right and back', outAndBack(1, 92, 93)],
  ])('a left pane never changed, at 92: %s keeps nothing, and 1440 shows 112', async (_, change) => {
    const { user } = await boot({ width: 1200 });
    await shows('left', 92);

    await change(user, 'left');
    await settle();
    await shows('left', 92);
    expect(kept('left')).toBeNull();
    resize(1440);
    await shows('left', 112);
  });

  it.each([
    ['ArrowLeft', key('ArrowLeft')],
    ['End', key('End')],
    ['a drag 40 pixels to the left', push(-40)],
    ['a drag one pixel to the right and back', outAndBack(1, 368, 367)],
  ])('a standard right pane held at 368 by the window: %s keeps nothing', async (_, change) => {
    const { user } = await boot({ width: 780 });
    await bothShow(92, 368);
    await limits('right', 320, 368);

    await change(user, 'right');
    await settle();
    await shows('right', 368);
    expect(kept('right')).toBeNull();
    resize(1440);
    await shows('right', 460);
  });

  it.each([
    ['ArrowLeft', key('ArrowLeft')],
    ['ArrowRight', key('ArrowRight')],
    ['Home', key('Home')],
    ['End', key('End')],
    ['a drag to the left', push(-40)],
    ['a drag to the right', push(40)],
  ])('a right pane with 320 as both limits: %s leaves 700 kept', async (_, change) => {
    const { user } = await boot({ width: 800, stored: { [KEY.left]: '240', [KEY.right]: '700' } });
    await bothShow(240, 320);
    await limits('right', 320, 320);

    await change(user, 'right');
    await settle();
    await shows('right', 320);
    expect(kept('right')).toBe(700);
    resize(1440);
    await shows('right', 700);
  });

  it.each([
    // what, window, stored, line, start, dx, width out there, kept after, next window, width there
    ['a left pane never changed', 1440, {}, 'left', 112, 40, 152, null, 1200, 92],
    ['a right pane never changed', 1440, {}, 'right', 460, -40, 500, null, 1200, 380],
    ['a kept left width', 1440, { [KEY.left]: '200' }, 'left', 200, 30, 230, 200, 1200, 200],
    ['a kept right width shown narrower', 1000, { [KEY.right]: '900' }, 'right', 588, 40, 548, 900, 1440, 900],
  ])(
    'a drag out and back keeps what was kept: %s',
    async (_, width, stored, side, start, dx, out, keptAfter, next, there) => {
      await boot({ width, stored });
      await shows(side, start);

      await dragThrough(side, [
        [dx, out],
        [0, start],
      ]);
      await shows(side, start);
      expect(kept(side)).toBe(keptAfter);
      resize(next);
      await shows(side, there);
    }
  );

  it.each([
    // what, window, stored, line, start (a limit), push, inwards, width there
    ['900 kept, shown at its largest', 1000, { [KEY.right]: '900' }, 'right', 588, -40, 40, 548],
    ['a left pane never changed, at 92', 1200, {}, 'left', 92, -40, 40, 132],
    ['a standard right pane held at 368', 780, {}, 'right', 368, -40, 40, 328],
    ['a left pane at 240', 1440, { [KEY.left]: '240' }, 'left', 240, 40, -40, 200],
  ])(
    'a drag that pushes against a limit and then comes back inwards does change the width: %s',
    async (_, width, stored, side, start, against, inwards, end) => {
      await boot({ width, stored });
      await shows(side, start);

      await dragThrough(side, [
        [against, start],
        [inwards, end],
      ]);
      await shows(side, end);
      expect(kept(side)).toBe(end);
      resize(1440);
      await shows(side, end);
    }
  );
});

describe('a drag back to where it began (point 2)', () => {
  it.each([
    ['left', 112, 40, 152],
    ['right', 460, -40, 500],
  ])('shows the %s pane at its starting width again', async (side, start, dx, out) => {
    await boot();
    await shows(side, start);

    const gesture = press(side);
    gesture.move(dx);
    await shows(side, out);
    gesture.move(0);
    await shows(side, start);
    gesture.release(0);
    await settle();
    await shows(side, start);
  });
});

const TAKEN = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'];

describe('keys with Ctrl, Cmd or Alt are not taken (point 13)', () => {
  it.each(
    [
      ['Ctrl', 'ctrlKey'],
      ['Cmd', 'metaKey'],
      ['Alt', 'altKey'],
    ].flatMap(([name, flag]) => [
      [name, 'left', 200, flag],
      [name, 'right', 600, flag],
    ])
  )('%s on the %s line: nothing moves and the default is not prevented', async (_, side, width, flag) => {
    await boot({ stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);
    act(() => line(side).focus());

    const seen = TAKEN.map((name) => {
      const leftAlone = fireEvent.keyDown(line(side), { key: name, [flag]: true });
      return { key: name, leftAlone, width: widthNow(side), kept: kept(side) };
    });
    expect(seen).toEqual(TAKEN.map((name) => ({ key: name, leftAlone: true, width, kept: width })));
  });
});

/** Each key fired on the line, and whether its default was prevented. */
const preventedBy = (side, keys) =>
  keys.map((name) => ({ key: name, prevented: !fireEvent.keyDown(line(side), { key: name }) }));
const allPrevented = (keys) => keys.map((name) => ({ key: name, prevented: true }));

describe('a key that is taken has its default prevented (point 13)', () => {
  it.each(['left', 'right'])('on the %s line, where it moves the line', async (side) => {
    await boot({ stored: { [KEY.left]: '200', [KEY.right]: '600' } });
    await bothShow(200, 600);
    act(() => line(side).focus());

    expect(preventedBy(side, TAKEN)).toEqual(allPrevented(TAKEN));
  });

  it.each([
    ['the left line at 92', 1200, {}, 'left', 92, ['ArrowLeft', 'Home', 'Enter']],
    ['the left line at 240', 1440, { [KEY.left]: '240' }, 'left', 240, ['ArrowRight', 'End']],
    ['the right line at its largest', 780, {}, 'right', 368, ['ArrowLeft', 'End']],
    [
      'the right line with 320 as both limits',
      800,
      { [KEY.left]: '240', [KEY.right]: '700' },
      'right',
      320,
      ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
    ],
  ])('also where the line cannot move: %s', async (_, width, stored, side, shown, keys) => {
    await boot({ width, stored });
    await shows(side, shown);
    act(() => line(side).focus());

    expect(preventedBy(side, keys)).toEqual(allPrevented(keys));
    await settle();
    await shows(side, shown);
  });
});

describe('a line that loses the pointer (point 14)', () => {
  it.each([
    ['left', 112, 40, 152],
    ['right', 460, -40, 500],
  ])('ends the %s drag without a release', async (side, start, dx, during) => {
    await boot();
    await shows(side, start);
    const gesture = press(side);
    gesture.move(dx);
    await shows(side, during);

    gesture.lose(dx);
    await settle();
    const after = widthNow(side);
    const keptAfter = kept(side);
    gesture.move(dx * 2);
    gesture.move(-dx);
    await settle();
    await shows(side, after);
    expect(kept(side)).toBe(keptAfter);
  });
});

// Source guard, as themePanelLayout.test.js: jsdom lays nothing out, so this pins the order of the
// `z-index` values in the styles, not what the browser draws.
describe('the Name this grid prompt lies above the lines, the lines above the panels (point 15)', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  /** `z-index` of the first rule that names `selector`, alone or in a list, and sets one. */
  const zIndex = (file, selector) => {
    const src = readFileSync(path.join(repoRoot, file), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const [, head, body] of src.matchAll(/([^{};]+)\{([^{}]*)/g)) {
      const found = body.match(/z-index:\s*(\d+)/);
      if (found && head.split(',').some((one) => one.trim() === selector)) return Number(found[1]);
    }
    return null;
  };

  it.each(['.theme-words-panel', '.assistant-panel'])('%s < .xw-pane-divider < .xw-save-prompt', (selector) => {
    const panel = zIndex('src/components/ThemeWordsPanel.scss', selector);
    const divider = zIndex('src/styles/bench/base.css', '.xw-pane-divider');
    const prompt = zIndex('src/styles/bench/base.css', '.xw-save-prompt');
    expect([panel, divider, prompt]).not.toContain(null);
    expect(divider).toBeGreaterThan(panel);
    expect(divider).toBeLessThan(prompt);
  });
});

// ---------- one drag, one pointer ----------

describe('one drag follows one pointer (point 17)', () => {
  /** Outwards, which widens the pane: to the right on the left line, to the left on the right one. */
  const outwards = { left: 1, right: -1 };

  it('the pointer events of these tests reach a React handler with their own pointerId', () => {
    const seen = [];
    const note = (event) => seen.push([event.type, event.pointerId]);
    const view = render(
      <div
        data-testid="probe"
        onPointerDown={note}
        onPointerMove={note}
        onPointerUp={note}
        onPointerCancel={note}
        onLostPointerCapture={note}
      />
    );
    const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'];
    types.forEach((type, i) => pointer(view.getByTestId('probe'), type, 10, { pointerId: i + 2 }));
    expect(seen).toEqual(types.map((type, i) => [type, i + 2]));
  });

  it.each(['left', 'right'])('a second pointer pressed and moved leaves the %s drag as it was', async (side) => {
    const out = outwards[side];
    await boot();
    await bothShow(112, 460);
    const start = widthNow(side);

    const first = press(side);
    first.move(out * 40);
    await shows(side, start + 40);
    const second = press(side, { id: 2, off: 6 });
    second.move(out * 100);
    await settle();
    await shows(side, start + 40);

    first.move(out * 60);
    await shows(side, start + 60);
    first.release(out * 60);
    second.move(out * 10);
    await settle();
    await shows(side, start + 60);
    expect(kept(side)).toBe(start + 60);
  });

  it.each([
    ['released', 'release'],
    ['cancelled', 'cancel'],
    ['lost', 'lose'],
  ])('a second pointer %s does not end the drag, on either line', async (_, end) => {
    await boot();
    await bothShow(112, 460);
    for (const side of ['left', 'right']) {
      const out = outwards[side];
      const start = widthNow(side);

      const first = press(side);
      first.move(out * 20);
      await shows(side, start + 20);
      press(side, { id: 2, off: 6 })[end](out * 100);
      await settle();
      await shows(side, start + 20);

      first.move(out * 50);
      await shows(side, start + 50);
      first.release(out * 50);
      await settle();
      await shows(side, start + 50);
      expect(kept(side)).toBe(start + 50);
    }
  });

  it('once a drag has ended, a press by any pointer starts a new one', async () => {
    await boot();
    await bothShow(112, 460);
    for (const side of ['left', 'right']) {
      const out = outwards[side];
      // Each pointer follows a drag that another one had, ended in each of the three ways.
      for (const [id, end] of [
        [1, 'release'],
        [2, 'cancel'],
        [3, 'lose'],
        [2, 'release'],
      ]) {
        const before = widthNow(side);
        const gesture = press(side, { id });
        gesture.move(out * 16);
        await shows(side, before + 16);
        gesture[end](out * 16);
        await settle();
      }
    }
  });
});
