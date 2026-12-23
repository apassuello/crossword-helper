// The thinking shown during the wait (plan of 2026-12-22, five pieces, section B, points 2 to 4 and 10 to 12).
import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const HEADING = 'Thinking, not checked:';
const LINE = 'What it considered';
const THINKING = 'Thinking…';
const WHOLE = 'Working on the answer. It will arrive in one piece.';

const SET = {
  grid: fromCliStrings([['.', '.'], ['.', '.']]),
  themeSet: { entries: [{ text: 'Moon River' }] },
  onAdd: () => {},
  addDisabled: false,
};
const noop = () => {};
const chat = (over) => ({ turns: [], running: false, draft: '', setDraft: noop, send: noop, sendCommand: noop, stop: noop, startOver: noop, ...over });
const turnOf = (parts, over = {}) => ({ message: 'Hi', setLength: 1, parts, failure: null, ...over });
const think = (words) => ({ type: 'thinking', text: words });
const text = (words) => ({ type: 'text', text: words });
const NOTE = { type: 'tool', name: 'read_note', summary: 'Read the note: expand', failed: false, result: { text: 'x' } };

const viewOf = (turns, running) => <AssistantView {...SET} chat={chat({ turns, running })} />;
const running = (parts) => viewOf([turnOf(parts)], true);
const ended = (parts, over) => viewOf([turnOf(parts, over)], false);
const show = async (view) => {
  server.use(http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })));
  const shown = render(view);
  await screen.findByRole('textbox', { name: 'Message' });
  return shown;
};

const seen = (words) => expect(screen.getByText(words)).toBeVisible();
/** Not on the page, or folded away. */
const unseen = (words) => screen.queryAllByText(words).forEach((found) => expect(found).not.toBeVisible());
const waitLines = () => [WHOLE, THINKING].filter((line) => screen.queryByText(line));
const before = (first, second) => expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

describe('the thinking while the answer runs', () => {
  it('is shown as it arrives, under its words, in place of the waiting line', async () => {
    const { rerender } = await show(running([]));
    expect(waitLines()).toEqual([THINKING]);
    expect(screen.queryByText(HEADING)).toBeNull();

    rerender(running([think('Rivers first.')]));
    seen(HEADING);
    seen('Rivers first.');
    before(screen.getByText(HEADING), screen.getByText('Rivers first.'));
    expect(waitLines()).toEqual([]);
    expect(screen.queryByText(LINE)).toBeNull();

    rerender(running([think('Rivers first. Then lakes.')]));
    seen('Rivers first. Then lakes.');
  });

  it('folds away when a look-up follows it, and the wait is said again', async () => {
    const { rerender } = await show(running([think('Rivers first.')]));
    seen('Rivers first.');
    rerender(running([think('Rivers first.'), NOTE]));
    unseen('Rivers first.');
    unseen(HEADING);
    expect(screen.queryByText(LINE)).toBeNull();
    expect(waitLines()).toEqual([WHOLE]);
  });

  it("folds away when the answer's text follows it", async () => {
    const { rerender } = await show(running([think('Rivers first.')]));
    seen('Rivers first.');
    rerender(running([think('Rivers first.'), text('Moon')]));
    seen('Moon');
    unseen('Rivers first.');
    unseen(HEADING);
    expect(screen.queryByText(LINE)).toBeNull();
    expect(waitLines()).toEqual([]);
  });

  it.each([
    ['a look-up', NOTE],
    ['a text', text('Let me look.')],
  ])('shows the next stretch open after %s, and only that one', async (_what, between) => {
    await show(running([think('Rivers first.'), between, think('Now the lakes.')]));
    seen('Now the lakes.');
    expect(screen.getAllByText(HEADING)).toHaveLength(1);
    unseen('Rivers first.');
    expect(waitLines()).toEqual([]);
  });

  it.each([
    ['nothing before it', [], THINKING],
    ['a look-up before it', [NOTE], WHOLE],
  ])('takes a stretch of blanks for none, with %s', async (_when, earlier, line) => {
    const { rerender } = await show(running([...earlier, think('Rivers first.')]));
    seen(HEADING);
    expect(waitLines()).toEqual([]);
    rerender(running([...earlier, think(' \n\n ')]));
    expect(screen.queryByText(HEADING)).toBeNull();
    expect(waitLines()).toEqual([line]);
  });

  it('is not read out piece by piece', async () => {
    await show(running([think('Rivers first.')]));
    expect(screen.getByText('Rivers first.').closest('[aria-live]')).toHaveAttribute('aria-live', 'off');
  });
});

describe('the thinking once the answer has ended', () => {
  const PARTS = [think('Rivers first.'), NOTE, think('Now the lakes.'), text('Moon River.')];

  it.each([
    ['ended well', PARTS, {}],
    ['was stopped', PARTS, { failure: 'You stopped this answer.' }],
    ['was stopped before any text', PARTS.slice(0, 3), { failure: 'You stopped this answer.' }],
    ['failed before any text', PARTS.slice(0, 3), { failure: 'It broke.' }],
  ])('is under one closed line above the answer, when the turn %s', async (_how, parts, over) => {
    await show(ended(parts, over));
    seen(LINE);
    for (const words of [HEADING, 'Rivers first.', 'Now the lakes.']) unseen(words);
    before(screen.getByText(LINE), screen.getByText(NOTE.summary));
    if (parts.length > 3) before(screen.getByText(LINE), screen.getByText('Moon River.'));

    await userEvent.setup().click(screen.getByText(LINE));
    seen(HEADING);
    seen('Rivers first.');
    seen('Now the lakes.');
    const stretches = ['Rivers first.', 'Now the lakes.'].map((words) => screen.getByText(words));
    expect(stretches.map((found) => found.tagName)).toEqual(['P', 'P']);
    before(...stretches);
  });

  it('has a line only on a turn that thought, blanks not counted', async () => {
    const turns = [
      turnOf([think('Rivers first.'), NOTE, think(' \n '), NOTE, text('One.')]),
      turnOf([NOTE, text('Two.')]),
      turnOf([think(' \n\n '), text('Three.')]),
    ];
    await show(viewOf(turns, false));
    const [thought, without, blank] = document.querySelectorAll('.assistant-turn');
    expect(within(thought).getByText(LINE)).toBeVisible();
    expect(within(without).queryByText(LINE)).toBeNull();
    expect(within(blank).queryByText(LINE)).toBeNull();

    await userEvent.setup().click(within(thought).getByText(LINE));
    expect([...thought.querySelectorAll('p')].filter((p) => !p.textContent.trim())).toEqual([]);
  });

  it('stays on an earlier turn while the next one thinks', async () => {
    await show(viewOf([turnOf([think('Rivers first.'), text('One.')]), turnOf([think('Now the lakes.')])], true));
    const [earlier, now] = document.querySelectorAll('.assistant-turn');
    expect(within(earlier).getByText(LINE)).toBeVisible();
    unseen('Rivers first.');
    expect(within(now).getByText('Now the lakes.')).toBeVisible();
    expect(within(now).getByText(HEADING)).toBeVisible();
    expect(within(now).queryByText(LINE)).toBeNull();
  });
});

describe('how the conversation scrolls during the wait', () => {
  const MORE = 'A much longer thought.';
  const original = Element.prototype.scrollIntoView;
  afterEach(() => (Element.prototype.scrollIntoView = original));

  // 300 high; 1000 of content, 1500 once the new piece is in it.
  const scrolledTo = async (first, from, next) => {
    const { rerender } = await show(running(first));
    const box = document.querySelector('.assistant-conversation');
    let top = 0;
    Object.defineProperties(box, {
      scrollHeight: { configurable: true, get: () => (box.textContent.includes(MORE) ? 1500 : 1000) },
      clientHeight: { configurable: true, get: () => 300 },
      scrollTop: { configurable: true, get: () => top, set: (value) => (top = value) },
    });
    box.scrollTo = (x, y) => (top = typeof x === 'object' ? x.top : y);
    // The view's way today: called in the conversation, it counts as going to the end.
    Element.prototype.scrollIntoView = function () {
      if (box.contains(this)) top = box.scrollHeight - box.clientHeight;
    };
    // One piece with the sizes in place, then he scrolls.
    rerender(running(first.map((part) => ({ ...part, text: `${part.text} Still.` }))));
    top = from;
    fireEvent.scroll(box);
    rerender(running(next));
    return box;
  };
  const piece = (from) => scrolledTo([think('Rivers.')], from, [think(`Rivers. Still. ${MORE}`)]);

  it.each([0, 40])('follows a piece of thinking when the end was %i pixels out of sight', async (away) => {
    const box = await piece(700 - away);
    expect(screen.getByText(`Rivers. Still. ${MORE}`)).toBeVisible();
    expect(box.scrollTop).toBeGreaterThanOrEqual(1200);
  });

  it.each([41, 600])('leaves the reader where they are when the end was %i pixels out of sight', async (away) => {
    const box = await piece(700 - away);
    expect(screen.getByText(`Rivers. Still. ${MORE}`)).toBeVisible();
    expect(box.scrollTop).toBe(700 - away);
  });

  it.each([
    ["a piece of the answer's text", [text(`Rivers. Still. ${MORE}`)]],
    ['a look-up', [text('Rivers. Still.'), { ...NOTE, summary: MORE }]],
  ])('goes to the end for %s wherever the reader is, as before', async (_what, next) => {
    const box = await scrolledTo([text('Rivers.')], 100, next);
    expect(box.scrollTop).toBeGreaterThanOrEqual(1200);
  });

  /** The box as a browser keeps it: 300 high, never scrolled past its end. The reader starts at `from`. */
  const sized = (height, from) => {
    const box = document.querySelector('.assistant-conversation');
    let top = from;
    const set = (value) => (top = Math.min(value, height(box) - 300));
    Object.defineProperties(box, {
      scrollHeight: { configurable: true, get: () => height(box) },
      clientHeight: { configurable: true, get: () => 300 },
      scrollTop: { configurable: true, get: () => top, set },
    });
    box.scrollTo = (x, y) => set(typeof x === 'object' ? x.top : y);
    Element.prototype.scrollIntoView = function () {
      if (box.contains(this)) set(Infinity);
    };
    return box;
  };

  describe.each([
    ['a look-up', [NOTE, text('One.')], NOTE.summary],
    ['`What it considered`', [think('Old thought.'), text('One.')], LINE],
  ])('once the reader opens %s of an earlier answer, with no scroll event', (_which, parts, label) => {
    const opened = async (longer) => {
      const earlier = turnOf(parts);
      const now = (words) => viewOf([earlier, turnOf([think(words)])], true);
      const { rerender } = await show(now('Rivers.'));
      const line = screen.getByText(label).closest('details');
      const box = sized(
        (in_) => 1000 + (line.open ? longer : 0) + (in_.textContent.includes(MORE) ? 500 : 0),
        700
      );
      rerender(now('Rivers. Still.'));
      expect(box.scrollTop).toBe(700);

      // A browser tells of this with `toggle` alone, on the line itself, not bubbling; jsdom does the same, later.
      const toggled = new Promise((resolve) => line.addEventListener('toggle', resolve, { once: true }));
      await userEvent.setup().click(screen.getByText(label));
      await act(async () => void (await toggled));
      expect(line.open).toBe(true);

      rerender(now(`Rivers. Still. ${MORE}`));
      expect(screen.getByText(`Rivers. Still. ${MORE}`)).toBeVisible();
      return box;
    };

    it('leaves them there for the next piece when that put the end out of sight', async () => {
      const box = await opened(400);
      expect(box.scrollTop).toBe(700);
    });

    it('still goes to the end when the line is so short that the end stays in sight', async () => {
      const box = await opened(30);
      expect(box.scrollTop).toBe(1230);
    });
  });

  it.each([
    ['goes to the end, the end being in sight', 700, 1200],
    ['goes to the end, the end being 40 pixels out of sight', 660, 1200],
    ['stays, the reader being 41 pixels above the end', 659, 659],
    ['stays, the reader having scrolled far up', 100, 100],
  ])('when the answer ends and no part is new: %s', async (_what, from, after) => {
    const turns = [turnOf([think('Rivers.'), text('Moon.')])];
    const { rerender } = await show(viewOf(turns, true));
    const box = sized((in_) => (in_.textContent.includes(LINE) ? 1500 : 1000), from);
    fireEvent.scroll(box);
    rerender(viewOf(turns, false));
    expect(screen.getByText(LINE)).toBeVisible();
    expect(box.scrollTop).toBe(after);
  });

  describe.each([
    ['is stopped', 'You stopped this answer.'],
    ['fails', 'The backend could not be reached.'],
  ])('when the turn %s during its thinking', (_how, failure) => {
    // `running` in each render that has the failure: it can arrive before the end of the run, or with it.
    describe.each([
      ['the failure first, then the end of the run', [true, false]],
      ['the failure and the end of the run at once', [false]],
    ])('with %s', (_order, renders) => {
      it.each([
        ['stays, the reader having scrolled far up', 100, 100],
        ['stays, the reader being 41 pixels above the end', 659, 659],
        ['goes to the end, the end being 40 pixels out of sight', 660, 1200],
        ['goes to the end, the end being in sight', 700, 1200],
      ])('%s', async (_what, from, after) => {
        const parts = [think('Rivers.')];
        const { rerender } = await show(viewOf([turnOf(parts)], true));
        const box = sized((in_) => (in_.textContent.includes(failure) ? 1500 : 1000), from);
        fireEvent.scroll(box);
        for (const still of renders) rerender(viewOf([turnOf(parts, { failure })], still));
        seen(failure);
        expect(box.scrollTop).toBe(after);
      });
    });
  });

  describe.each([
    ['the failure first, then the end of the run', [true, false]],
    ['the failure and the end of the run at once', [false]],
  ])('when a turn that ends in no thinking is stopped or fails, with %s', (_order, renders) => {
    const STOPPED = 'You stopped this answer.';
    const FAILED = 'The backend could not be reached.';
    const ANSWER = text('Moon.');

    it.each([
      ['stopped after a look-up, the reader far up: stays', NOTE, STOPPED, 100, 100],
      ['failed after a look-up, the reader far up: stays', NOTE, FAILED, 100, 100],
      ['stopped after a text, the reader far up: stays', ANSWER, STOPPED, 100, 100],
      ['failed after a text, the reader far up: stays', ANSWER, FAILED, 100, 100],
      ['stopped after a look-up, the end in sight: goes to the end', NOTE, STOPPED, 700, 1200],
      ['failed after a text, the end 40 pixels away: goes to the end', ANSWER, FAILED, 660, 1200],
    ])('%s', async (_what, last, failure, from, after) => {
      const { rerender } = await show(viewOf([turnOf([last])], true));
      const box = sized((in_) => (in_.textContent.includes(failure) ? 1500 : 1000), from);
      fireEvent.scroll(box);
      for (const still of renders) rerender(viewOf([turnOf([last], { failure })], still));
      seen(failure);
      expect(box.scrollTop).toBe(after);
    });
  });
});
