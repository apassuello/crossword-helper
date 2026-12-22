/**
 * The assistant fills an area, in the real App (plan page of 2026-12-22): the rectangle is dragged while the
 * assistant is open and goes with the message, pointing at a fill draws it in grey over squares that stay
 * empty, Apply writes it as one undo step, and closing the assistant takes the rectangle off the grid.
 * Real App, real hooks; the backend is msw's.
 */
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';
import { server } from './fixtures/apiMocks';
import { undoBtn } from './appClues';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const FILL = {
  words: [
    { number: 1, row: 1, col: 1, direction: 'across', word: 'CAT', score: 60 },
    { number: 1, row: 1, col: 1, direction: 'down', word: 'COD', score: 55 },
  ],
};
const result = { success: true, fills: [FILL], ended: 'found', outcome: '1 fill found', counted: 'words of any score' };
let bodies;

beforeEach(() => {
  // jsdom puts its own AbortController in place of Node's, and Node's fetch refuses the signal of that one.
  vi.stubGlobal('AbortController', function () {
    return transferableAbortController();
  });
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  bodies = [];
  const commands = [{ id: 'fill-area', label: 'Fill this area', needs: 'area' }];
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands })),
    http.post('*/api/assistant/turns', async ({ request }) => {
      bodies.push(await request.json());
      const events = [
        { type: 'tool', name: 'search_area', summary: 'Searched it: 1 fill found', result, failed: false },
        { type: 'text', text: 'Take fill 1.' },
        { type: 'done', stop: 'end', conversation: [] },
      ];
      return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const textOf = (nodes) => Array.from(nodes).map((el) => el.textContent);
const grey = (c) => textOf(c.querySelectorAll('.xw-cell-letter[data-preview="true"]'));
const written = (c) => textOf(c.querySelectorAll('.xw-cell-letter:not([data-preview])'));
const outline = (c) => c.querySelector('[data-area-outline]');

// The 15x15 is drawn 594 wide: a margin of 12 and cells of 38.
function dragFirstTwoRowsAndColumns(container) {
  const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 594, height: 594 });
  const sheet = container.querySelector('[data-area-sheet]');
  fireEvent.pointerDown(sheet, { clientX: 31, clientY: 31, pointerId: 1 });
  fireEvent.pointerUp(sheet, { clientX: 69, clientY: 69, pointerId: 1 });
  box.mockRestore();
}

async function areaChosen() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
  await user.click(button('Theme'));
  await user.click(button('Assistant'));
  await user.click(await screen.findByRole('button', { name: 'Choose an area' }, UNDER_LOAD));
  dragFirstTwoRowsAndColumns(container);
  return { user, container };
}

describe('the assistant fills an area', () => {
  it('the rectangle dragged goes with the command, and Apply writes the fill as one step', async () => {
    const { user, container } = await areaChosen();
    expect(container.querySelector('[data-area-sheet]')).toBeNull();
    expect(outline(container)).not.toBeNull();
    expect(screen.getByText('Area: rows 1 to 2, columns 1 to 2.')).toBeInTheDocument();

    await user.click(button('Fill this area'));
    const apply = await screen.findByRole('button', { name: 'Apply fill 1' }, UNDER_LOAD);
    expect(bodies[0]).toMatchObject({ command: 'fill-area', area: { top: 0, left: 0, bottom: 1, right: 1 } });

    await user.hover(apply);
    expect(grey(container)).toEqual(['C', 'A', 'T', 'O', 'D']);
    expect(written(container)).toEqual([]);
    expect(undoBtn()).toBeDisabled();

    await user.click(apply);
    expect(written(container)).toEqual(['C', 'A', 'T', 'O', 'D']);
    expect(grey(container)).toEqual([]);
    expect(outline(container)).toBeNull();
    expect(screen.getByText('in your grid')).toBeInTheDocument();
    await user.click(undoBtn());
    expect(written(container)).toEqual([]);
  });

  it('the rectangle is off the grid while the assistant is closed, and the drag with it', async () => {
    const { user, container } = await areaChosen();
    await user.click(button('Theme'));
    expect(outline(container)).toBeNull();
    await user.click(button('Assistant'));
    await user.click(await screen.findByRole('button', { name: 'Choose another' }, UNDER_LOAD));
    expect(container.querySelector('[data-area-sheet]')).not.toBeNull();
    await user.click(button('Theme'));
    expect(container.querySelector('[data-area-sheet]')).toBeNull();
    await user.click(button('Assistant'));
    expect(await screen.findByRole('button', { name: 'Choose another' }, UNDER_LOAD)).toBeInTheDocument();
    expect(container.querySelector('[data-area-sheet]')).toBeNull();
  });

  it('Clear forgets the rectangle, and the next message goes without one', async () => {
    const { user, container } = await areaChosen();
    await user.click(button('Clear'));
    expect(outline(container)).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Hello{Enter}');
    await waitFor(() => expect(bodies).toHaveLength(1), UNDER_LOAD);
    expect(bodies[0]).not.toHaveProperty('area');
  });
});
