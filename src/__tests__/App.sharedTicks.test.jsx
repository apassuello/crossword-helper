/**
 * One set of word-list ticks for the whole app (owner, 2026-12-19): the Search, Autofill and Lists
 * panels show and change the same ticks, and an uploaded list is ticked. Real App and real panels; the list
 * of lists is spied, the import goes through the shared MSW reply.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { ToastProvider } from '../components/bench/Toast';
import { api } from '../api/client';

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), loading: vi.fn() }),
  Toaster: () => null,
}));

// jsdom's Blob has no text(); real browsers do, and the upload relies on it.
if (typeof Blob.prototype.text !== 'function') {
  Blob.prototype.text = function text() {
    return new Response(this).text();
  };
}

const TICKS = 'crossword_ticked_wordlists';
const SHIPPED = { key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' };
const DEMO = { key: 'custom/demo_words', name: 'Demo Words', category: 'custom' };
const MINE = { key: 'custom/My Big List', name: 'My Big List', category: 'custom' };

let store;
let lists;

beforeEach(() => {
  store = new Map();
  lists = [SHIPPED, DEMO];
  global.localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  global.localStorage.setItem.mockImplementation((k, v) => { store.set(k, String(v)); });
  global.localStorage.removeItem.mockImplementation((k) => { store.delete(k); });
  vi.spyOn(api, 'health').mockResolvedValue({ status: 'healthy' });
  vi.spyOn(api, 'getWordlists').mockImplementation(async () => ({ wordlists: lists, categories: {}, tags: {} }));
  vi.spyOn(api, 'getWordlist').mockResolvedValue({
    metadata: { name: 'My Big List', category: 'custom', description: '' }, words: ['CAT'],
  });
});
afterEach(() => { vi.restoreAllMocks(); });

async function boot() {
  const user = userEvent.setup();
  const { container } = render(<App />, { wrapper: ToastProvider });
  await waitFor(() => expect(container.querySelectorAll('rect[fill="transparent"]')).toHaveLength(225));
  return user;
}
const openTool = (user, name) => user.click(screen.getByRole('button', { name }));
const box = (label) => screen.findByRole('checkbox', { name: label });

async function upload(user) {
  await openTool(user, 'Lists');
  await user.click(await screen.findByRole('button', { name: /upload wordlist/i }));
  await user.upload(document.querySelector('input[type="file"]'), new File(['CAT'], 'My Big List.txt'));
  await user.click(screen.getByRole('button', { name: 'Upload' }));
  const preview = await screen.findByTestId('upload-preview');
  expect(store.get(TICKS) || '').not.toContain('My Big List'); // a preview ticks nothing
  lists = [SHIPPED, DEMO, MINE];
  await user.click(within(preview).getByRole('button', { name: 'Confirm' }));
  await screen.findByText(/is now ticked for Search and Autofill/);
}

describe('one set of word-list ticks', () => {
  it('a list ticked in Search is ticked in Autofill, and one unticked in Autofill is unticked in Search', async () => {
    const user = await boot();
    await openTool(user, 'Search');
    await user.click(await box('Demo Words'));
    await openTool(user, 'Autofill');
    expect(await box('Demo Words')).toBeChecked();
    expect(await box('Comprehensive Dictionary')).toBeChecked();

    await user.click(await box('Comprehensive Dictionary'));
    await openTool(user, 'Search');
    expect(await box('Comprehensive Dictionary')).not.toBeChecked();
    expect(await box('Demo Words')).toBeChecked();
  });

  it('a list ticked in Lists is ticked in Search, and one unticked in Autofill is unticked in Lists', async () => {
    const user = await boot();
    await openTool(user, 'Lists');
    expect(await box('Comprehensive Dictionary')).toBeChecked();
    await user.click(await box('Demo Words'));
    await openTool(user, 'Search');
    expect(await box('Demo Words')).toBeChecked();

    await openTool(user, 'Autofill');
    await user.click(await box('Comprehensive Dictionary'));
    await openTool(user, 'Lists');
    expect(await box('Comprehensive Dictionary')).not.toBeChecked();
    expect(await box('Demo Words')).toBeChecked();
  });

  it('with nothing ticked Pattern Search asks for a list, not searching the shipped one unasked', async () => {
    const user = await boot();
    await openTool(user, 'Autofill');
    await user.click(await box('Comprehensive Dictionary'));
    await openTool(user, 'Search');
    expect(await screen.findByText('Select at least one word list')).toBeInTheDocument();
    expect(await box('Comprehensive Dictionary')).not.toBeChecked();
  });

  it('an uploaded list is ticked in both panels, and the others stay as they were', async () => {
    const user = await boot();
    await upload(user);
    for (const tool of ['Search', 'Autofill']) {
      await openTool(user, tool);
      expect(await box('My Big List')).toBeChecked();
      expect(await box('Comprehensive Dictionary')).toBeChecked();
      expect(await box('Demo Words')).not.toBeChecked();
    }
  });

  it('uploading a list that is already ticked does not tick it twice', async () => {
    const ticked = [MINE.key, SHIPPED.key];
    lists = [SHIPPED, DEMO, MINE];
    const user = await boot();
    await openTool(user, 'Autofill');
    await user.click(await box('My Big List'));
    expect(JSON.parse(store.get(TICKS)).sort()).toEqual([...ticked].sort());
    await openTool(user, 'Lists');
    await user.click(await screen.findByRole('button', { name: /upload wordlist/i }));
    await user.upload(document.querySelector('input[type="file"]'), new File(['CAT'], 'My Big List.txt'));
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    await user.click(within(await screen.findByTestId('upload-preview')).getByRole('button', { name: 'Confirm' }));
    await screen.findByText(/is now ticked for Search and Autofill/);
    expect(JSON.parse(store.get(TICKS)).sort()).toEqual([...ticked].sort());
  });
});
