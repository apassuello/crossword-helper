// The assistant in the app: its two view buttons, and a chat that outlives the panel
// (theme-assistant spec, section 5).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './fixtures/apiMocks';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';

const button = (name) => screen.getByRole('button', { name });
let bodies;

beforeEach(() => {
  global.localStorage.getItem.mockReturnValue(null);
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  bodies = [];
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] })),
    http.post('*/api/assistant/turns', async ({ request }) => {
      bodies.push(await request.json());
      const events = [
        { type: 'text', text: `Answer ${bodies.length}` },
        { type: 'done', stop: 'end', conversation: [{ role: 'user', content: `turn ${bodies.length}` }] },
      ];
      return new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    })
  );
});
afterEach(() => vi.restoreAllMocks());

async function openTheme(user) {
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225));
  await user.click(button('Theme'));
}

describe('the assistant in the theme panel', () => {
  it('opens on Set, and what is typed there survives a look at the assistant', async () => {
    const user = userEvent.setup();
    await openTheme(user);
    expect(button('Set')).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Assistant'));
    expect(button('Assistant')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Add entries')).not.toBeVisible();
    await user.click(button('Set'));
    expect(screen.getByLabelText('Add entries')).toBeVisible();
    expect(screen.getByLabelText('Add entries')).toHaveValue('Moon River');
  });

  it('answers about the set on screen, and the chat outlives the panel', async () => {
    const user = userEvent.setup();
    await openTheme(user);
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    expect(await screen.findByText('Answer 1')).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({ message: 'What pairs?', size: 15, wordlists: ['comprehensive'] });
    expect(bodies[0].theme.entries).toEqual([{ text: 'Moon River' }]);

    await user.click(button('×'));
    expect(screen.queryByText('Answer 1')).toBeNull();
    await user.click(button('Theme'));
    await user.click(button('Assistant'));
    expect(screen.getByText('Answer 1')).toBeInTheDocument();
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'And now?{Enter}');
    expect(await screen.findByText('Answer 2')).toBeInTheDocument();
    expect(bodies[1].conversation).toEqual([{ role: 'user', content: 'turn 1' }]);
  });

  it('a proposed entry is added to the set with a click', async () => {
    const entry = (index, text, status) => ({ index, text, length: 9, status });
    const result = {
      success: true,
      entries: [entry(0, 'Moon River', 'paired'), entry(1, 'Moon Rocks', 'paired')],
      lengths: [{ length: 9, indexes: [0, 1] }],
    };
    const events = [
      { type: 'tool', name: 'theme_report', summary: 'Checked 1 entry with your set', result, failed: false },
      { type: 'done', stop: 'end', conversation: [] },
    ];
    server.use(
      http.post('*/api/assistant/turns', () =>
        new HttpResponse(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {
          headers: { 'Content-Type': 'text/event-stream' },
        })
      )
    );
    const user = userEvent.setup();
    await openTheme(user);
    await user.type(screen.getByLabelText('Add entries'), 'Moon River');
    await user.click(button('Add'));
    await user.click(button('Assistant'));
    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'What pairs?{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add to set' }));
    expect(await screen.findByText('in your set')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to set' })).toBeNull();
    await user.click(button('Set'));
    expect(screen.getAllByText('Moon Rocks').some((el) => el.closest('.theme-workbench'))).toBe(true);
  });
});
