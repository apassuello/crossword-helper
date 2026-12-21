/**
 * The live checks can count only the words of a minimum score: the Autofill slider's figure, applied by a
 * box beside the line under the grid. Off on a fresh start; the figure and the box are remembered across a
 * reload. Real App, real hooks; only the API client is spied. A reload is an unmount and a new render over
 * the same storage.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

const FIGURE = 'crossword_min_score';
const BOX = 'crossword_checks_at_min_score';
const SLOW = { timeout: 3000 };
const CLEAR = { success: true, refuted: false, entry: null };

let store;
let checkSpy;

beforeEach(() => {
  store = new Map();
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'numberGrid').mockResolvedValue({ numbering: {} });
  vi.spyOn(api, 'getWordlists').mockResolvedValue({
    wordlists: [{ key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' }],
  });
  checkSpy = vi.spyOn(api, 'checkFill').mockResolvedValue(CLEAR);
});
afterEach(() => { vi.restoreAllMocks(); });

const open = () => render(<App />, { wrapper: ToastProvider });
const statusLine = (container) => container.querySelector('p.xw-fill-check');
const box = () => screen.findByRole('checkbox', { name: /^Count only words of \d+ or more$/ });
const lastAsked = () => checkSpy.mock.calls[checkSpy.mock.calls.length - 1][0];
const slider = () => document.querySelector('input[type="range"]');
const openAutofill = async (user) => {
  await user.click(screen.getByRole('button', { name: /^autofill$/i }));
  await screen.findByText(/^Min Score:/);
};

describe('the checks at a minimum score', () => {
  it('the box is off on a fresh start, and the check sends no min_score', async () => {
    const { container } = open();
    expect(await box()).not.toBeChecked();
    await waitFor(() => expect(statusLine(container).textContent).toBe('No dead end found.'), SLOW);
    expect(checkSpy.mock.calls.every((c) => !('minScore' in c[0]))).toBe(true);
  });

  it('ticking it asks again with the default figure, 30, and the line names it', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await waitFor(() => expect(statusLine(container).textContent).toBe('No dead end found.'), SLOW);
    const before = checkSpy.mock.calls.length;

    await user.click(await box());
    expect(statusLine(container).textContent).toBe('');
    await waitFor(
      () => expect(statusLine(container).textContent).toBe('No dead end found, with words of 30 or more.'),
      SLOW
    );
    expect(checkSpy.mock.calls.length).toBeGreaterThan(before);
    expect(lastAsked().minScore).toBe(30);

    await user.click(await box());
    await waitFor(() => expect(statusLine(container).textContent).toBe('No dead end found.'), SLOW);
    expect('minScore' in lastAsked()).toBe(false);
  });

  it('the figure and the box are remembered across a reload', async () => {
    const user = userEvent.setup();
    const first = open();
    await openAutofill(user);
    fireEvent.change(slider(), { target: { value: '60' } });
    await user.click(await box());
    await waitFor(() => expect(lastAsked().minScore).toBe(60), SLOW);
    expect(store.get(FIGURE)).toBe('60');
    expect(store.get(BOX)).toBe('true');
    first.unmount();
    checkSpy.mockClear();

    const second = open();
    expect(await box()).toBeChecked();
    await waitFor(() => expect(lastAsked().minScore).toBe(60), SLOW);
    await waitFor(
      () => expect(statusLine(second.container).textContent).toBe('No dead end found, with words of 60 or more.'),
      SLOW
    );
    await openAutofill(user);
    expect(screen.getByText(/^Min Score:/).textContent).toBe('Min Score: 60');
    expect(slider().value).toBe('60');
  });

  it('moving the Autofill slider while the box is on changes what the check sends, and the line', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await user.click(await box());
    await waitFor(() => expect(lastAsked().minScore).toBe(30), SLOW);

    await openAutofill(user);
    fireEvent.change(slider(), { target: { value: '80' } });
    await waitFor(() => expect(lastAsked().minScore).toBe(80), SLOW);
    expect(screen.getByRole('checkbox', { name: 'Count only words of 80 or more' })).toBeChecked();
    await waitFor(
      () => expect(statusLine(container).textContent).toBe('No dead end found, with words of 80 or more.'),
      SLOW
    );
  });

  it('moving the slider with the box off asks nothing again and sends no minimum', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await waitFor(() => expect(statusLine(container).textContent).toBe('No dead end found.'), SLOW);
    await openAutofill(user);
    checkSpy.mockClear();
    fireEvent.change(slider(), { target: { value: '80' } });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(checkSpy).not.toHaveBeenCalled();
    expect(statusLine(container).textContent).toBe('No dead end found.');
  });

  it.each([
    ['not a number', 'abc'],
    ['over 100', '150'],
    ['below 0', '-5'],
    ['not whole', '12.5'],
    ['a string', '"60"'],
  ])('a remembered figure that is %s falls back to 30', async (_name, stored) => {
    store.set(FIGURE, stored);
    store.set(BOX, 'true');
    open();
    await waitFor(() => expect(lastAsked().minScore).toBe(30), SLOW);
  });

  it('a remembered whole figure from 0 to 100 is kept, 0 included', async () => {
    store.set(FIGURE, '0');
    store.set(BOX, 'true');
    open();
    await waitFor(() => expect(lastAsked().minScore).toBe(0), SLOW);
  });
});
