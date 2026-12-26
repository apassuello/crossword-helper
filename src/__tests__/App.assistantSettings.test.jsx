// The Assistant's model and effort in the real App: chosen in the panel, posted with the turn, and kept.
import { transferableAbortController } from 'node:util';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './fixtures/apiMocks';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import storage from '../lib/storage';

const button = (name) => screen.getByRole('button', { name });
const UNDER_LOAD = { timeout: 5000 };
const OPUS_PRICES = { input: 4, output: 20, cache_write: 8, cache_read: 0.2 };
const STATUS = {
  available: true,
  missing: [],
  commands: [],
  models: [
    { id: 'claude-opus-5-5', label: 'Opus 5.5', prices: OPUS_PRICES },
    { id: 'claude-opus-5-6', label: 'Opus 5.6', prices: OPUS_PRICES },
    { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', prices: { input: 2, output: 10, cache_write: 4, cache_read: 0.1 } },
    { id: 'claude-fable-5-2', label: 'Fable 5.2', prices: { input: 8, output: 40, cache_write: 16, cache_read: 0.2 } },
  ],
  efforts: ['low', 'medium', 'high'],
  defaults: { model: 'claude-opus-5-5', effort: 'high' },
};
// Two requests each turn, $0.21 together. The last one's tokens come to 102500.
const REQUESTS = [
  { input: 90000, cache_write: 5000, cache_read: 1000, output: 4000, cost: 0.15 },
  { input: 500, cache_write: 2000, cache_read: 90000, output: 10000, cost: 0.06 },
];

let store;
let bodies;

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
  vi.spyOn(storage, 'list').mockResolvedValue([]);
  bodies = [];
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json(STATUS)),
    http.post('*/api/assistant/turns', async ({ request }) => {
      const body = await request.json();
      bodies.push(body);
      const { model = STATUS.defaults.model, effort = STATUS.defaults.effort } = body;
      const events = [
        { type: 'text', text: `Answer ${bodies.length}` },
        ...REQUESTS.map((counts) => ({ type: 'usage', model, effort, ...counts })),
        { type: 'done', stop: 'end', conversation: [{ role: 'user', content: `turn ${bodies.length}` }] },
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

async function openAssistant() {
  const user = userEvent.setup();
  const view = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(view.container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225), UNDER_LOAD);
  await user.click(button('Theme'));
  await user.click(button('Assistant'));
  await screen.findByRole('textbox', { name: 'Message' }, UNDER_LOAD);
  return { user, ...view };
}
const send = async (user, words) => {
  const n = bodies.length + 1;
  await user.type(screen.getByRole('textbox', { name: 'Message' }), `${words}{Enter}`);
  expect(await screen.findByText(`Answer ${n}`, {}, UNDER_LOAD)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Send' }, UNDER_LOAD)).toBeInTheDocument();
};
const modelList = () => screen.getByRole('combobox', { name: 'Model' });
const effortList = () => screen.getByRole('combobox', { name: 'Effort' });
const changed = () => screen.queryByText(/Changed since the last answer it remembers/);

describe('the assistant’s model and effort in the app', () => {
  it('are posted once chosen, and the change is priced before the message is sent', async () => {
    const { user } = await openAssistant();
    await send(user, 'What pairs?');
    expect(bodies[0]).not.toHaveProperty('model');
    expect(bodies[0]).not.toHaveProperty('effort');
    expect(await screen.findByText('Opus 5.5 · high · about $0.21')).toBeInTheDocument();
    expect(changed()).toBeNull();

    await user.selectOptions(modelList(), 'Sonnet 5.6');
    expect(
      screen.getByText(
        'Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost about $0.41 on top of its answer, once.'
      )
    ).toBeInTheDocument();
    await user.selectOptions(effortList(), 'low');
    expect(bodies).toHaveLength(1);

    await send(user, 'And now?');
    expect(bodies[1]).toMatchObject({ model: 'claude-sonnet-5-6', effort: 'low' });
    expect(await screen.findByText('Sonnet 5.6 · low · about $0.21')).toBeInTheDocument();
    expect(screen.getByText('Opus 5.5 · high · about $0.21')).toBeInTheDocument();
    expect(screen.getByText('This conversation so far: about $0.42')).toBeInTheDocument();
    expect(changed()).toBeNull();
  });

  it('are still chosen after a reload', async () => {
    const first = await openAssistant();
    await first.user.selectOptions(modelList(), 'Fable 5.2');
    await first.user.selectOptions(effortList(), 'medium');
    first.unmount();

    const second = await openAssistant();
    expect(modelList()).toHaveDisplayValue('Fable 5.2');
    expect(effortList()).toHaveDisplayValue('medium');
    await send(second.user, 'What pairs?');
    expect(bodies[0]).toMatchObject({ model: 'claude-fable-5-2', effort: 'medium' });
  });
});
