/**
 * WordListPanel upload flow: no extension gate, dry-run preview, confirm/cancel,
 * and 400 reasons (spec 2026-10-22-basics-first O6, O8, O9).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';

// jsdom's Blob has no text(); real browsers do, and the component relies on it.
if (typeof Blob.prototype.text !== 'function') {
  Blob.prototype.text = function text() {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsText(this);
    });
  };
}

const LIST_RESPONSE = { wordlists: [], categories: {}, tags: {} };

const parsed = (n) =>
  Array.from({ length: n }, (_, i) => ({ word: `WORD${String.fromCharCode(65 + (i % 26))}${i}`, score: 50 + i }));

async function openUploadAndPick(user, file, name, props = {}) {
  render(<WordListPanel {...props} />);
  await waitFor(() => expect(api.getWordlists).toHaveBeenCalled());
  await user.click(await screen.findByRole('button', { name: /upload wordlist/i }));
  const input = document.querySelector('input[type="file"]');
  await user.upload(input, file, { applyAccept: false });
  if (name) {
    const nameBox = screen.getByPlaceholderText(/name for this wordlist/i);
    await user.clear(nameBox);
    await user.type(nameBox, name);
  }
}

describe('WordListPanel upload', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue(LIST_RESPONSE);
    vi.spyOn(api, 'getWordlist').mockResolvedValue({
      metadata: { name: 'nexus', category: 'custom', description: '' },
      words: ['AAA'],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('does not restrict the file input by extension', async () => {
    render(<WordListPanel />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /upload wordlist/i }));
    const input = document.querySelector('input[type="file"]');
    expect(input.hasAttribute('accept')).toBe(false);
    expect(screen.queryByText(/\.txt/)).not.toBeInTheDocument();
  });

  it('a .dict file reaches the dry-run call and name auto-fill strips its extension', async () => {
    const spy = vi.spyOn(api, 'importWordlist').mockResolvedValue({
      words: parsed(2),
      skipped: [],
    });
    const user = userEvent.setup();
    const file = new File(['CAT;50\nDOG;40'], 'nexus.dict', { type: '' });
    await openUploadAndPick(user, file);
    expect(screen.getByPlaceholderText(/name for this wordlist/i)).toHaveValue('nexus');
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][0]).toMatchObject({
      name: 'nexus',
      content: 'CAT;50\nDOG;40',
      dryRun: true,
    });
  });

  it('shows totals, skipped reasons, first 20 words with scores, Confirm and Cancel', async () => {
    vi.spyOn(api, 'importWordlist').mockResolvedValue({
      words: parsed(25),
      skipped: [
        { line: 3, text: 'a', reason: 'too short' },
        { line: 4, text: 'b', reason: 'too short' },
        { line: 5, text: 'c1', reason: 'bad score' },
      ],
    });
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['x'], 'l.dict'));
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    const preview = await screen.findByTestId('upload-preview');
    expect(within(preview).getByText(/25 valid words/i)).toBeInTheDocument();
    expect(within(preview).getByText(/3 skipped/i)).toBeInTheDocument();
    expect(within(preview).getByText(/too short/)).toBeInTheDocument();
    expect(within(preview).getByText(/bad score/)).toBeInTheDocument();
    expect(within(preview).getAllByTestId('preview-word')).toHaveLength(20);
    expect(within(preview).getByText('WORDA0')).toBeInTheDocument();
    expect(within(preview).getByText('50')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: /confirm/i })).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: /cancel/i })).toBeInTheDocument();
  });

  it('Confirm sends the real import (dryRun false) after the dry run', async () => {
    const spy = vi
      .spyOn(api, 'importWordlist')
      .mockResolvedValueOnce({ words: parsed(2), skipped: [] })
      .mockResolvedValueOnce({ name: 'nexus' });
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['CAT\nDOG'], 'nexus.dict'));
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    const preview = await screen.findByTestId('upload-preview');
    await user.click(within(preview).getByRole('button', { name: /confirm/i }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy.mock.calls[1][0]).toMatchObject({ name: 'nexus', content: 'CAT\nDOG', category: 'custom' });
    expect(spy.mock.calls[1][0].dryRun).toBeFalsy();
    await waitFor(() => expect(api.getWordlist).toHaveBeenCalledWith('nexus', expect.anything()));
  });

  it('Cancel in the preview sends one request in total', async () => {
    const spy = vi.spyOn(api, 'importWordlist').mockResolvedValue({ words: parsed(2), skipped: [] });
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['CAT\nDOG'], 'nexus.dict'));
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    const preview = await screen.findByTestId('upload-preview');
    await user.click(within(preview).getByRole('button', { name: /cancel/i }));
    expect(screen.queryByTestId('upload-preview')).not.toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a 400 renders the error, skipped count and reasons, with no preview', async () => {
    const spy = vi.spyOn(api, 'importWordlist').mockRejectedValue(
      new ApiError({
        status: 400,
        code: 'HTTP_400',
        message: 'No valid words found',
        details: { skipped: 4, reasons: { 'too short': 3, 'bad score': 1 } },
      })
    );
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['a\nb'], 'x.dict'), 'x');
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    expect(await screen.findByText(/No valid words found/)).toBeInTheDocument();
    expect(screen.getByText(/4 skipped/i)).toBeInTheDocument();
    expect(screen.getByText(/too short/)).toBeInTheDocument();
    expect(screen.getByText(/bad score/)).toBeInTheDocument();
    expect(screen.queryByTestId('upload-preview')).not.toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a dry-run response for a file the user has since replaced is ignored', async () => {
    let resolveFirst;
    vi.spyOn(api, 'importWordlist').mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; })
    );
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['OLD'], 'old.dict'), 'old');
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    await waitFor(() => expect(resolveFirst).toBeTypeOf('function'));
    await user.upload(document.querySelector('input[type="file"]'), new File(['NEW'], 'new.dict'), {
      applyAccept: false,
    });
    resolveFirst({ words: parsed(1), skipped: [] });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId('upload-preview')).not.toBeInTheDocument();
  });

  it('picking another file after a 400 clears the stale skipped-reasons box', async () => {
    vi.spyOn(api, 'importWordlist').mockRejectedValue(
      new ApiError({
        status: 400,
        code: 'HTTP_400',
        message: 'No valid words found',
        details: { skipped: 4, reasons: { 'too short': 4 } },
      })
    );
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['a\nb'], 'x.dict'), 'x');
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    expect(await screen.findByText(/4 skipped/i)).toBeInTheDocument();
    await user.upload(document.querySelector('input[type="file"]'), new File(['CAT'], 'y.dict'), {
      applyAccept: false,
    });
    expect(screen.queryByText(/4 skipped/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/too short/)).not.toBeInTheDocument();
  });
});

describe('WordListPanel upload notifies the parent', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue(LIST_RESPONSE);
    vi.spyOn(api, 'getWordlist').mockResolvedValue({
      metadata: { name: 'nexus', category: 'custom', description: '' },
      words: ['AAA'],
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  async function uploadAndConfirm(onWordlistImported) {
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['CAT\nDOG'], 'nexus.dict'), null, { onWordlistImported });
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    const preview = await screen.findByTestId('upload-preview');
    expect(onWordlistImported).not.toHaveBeenCalled(); // nothing is stored yet
    await user.click(within(preview).getByRole('button', { name: /confirm/i }));
  }

  it('calls onWordlistImported once with the key the server stored it under, after Confirm, and says so', async () => {
    vi.spyOn(api, 'importWordlist')
      .mockResolvedValueOnce({ words: parsed(2), skipped: [] })
      .mockResolvedValueOnce({ name: 'custom/nexus' });
    const spy = vi.fn();
    await uploadAndConfirm(spy);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith('custom/nexus');
    expect(
      await screen.findByText('"nexus" is now ticked for Search and Autofill. Lists that were ticked stay ticked.')
    ).toBeInTheDocument();
  });

  it('an import the server refuses does not notify the parent', async () => {
    vi.spyOn(api, 'importWordlist')
      .mockResolvedValueOnce({ words: parsed(2), skipped: [] })
      .mockRejectedValueOnce(new Error('boom'));
    const spy = vi.fn();
    await uploadAndConfirm(spy);
    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByText(/is now ticked/)).not.toBeInTheDocument();
  });
});

describe('WordListPanel delete notifies the parent', () => {
  const KEY = 'custom/demo_words';
  beforeEach(() => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue({
      wordlists: [{ key: KEY, name: 'Demo Words', category: 'custom' }],
      categories: {},
      tags: {},
    });
    vi.spyOn(api, 'getWordlist').mockResolvedValue({
      metadata: { name: 'Demo Words', category: 'custom', description: '' },
      words: ['CAT'],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  async function selectAndDelete(onWordlistDeleted) {
    render(<WordListPanel onWordlistDeleted={onWordlistDeleted} />);
    const user = userEvent.setup();
    await user.click(await screen.findByText('Demo Words'));
    await user.click(await screen.findByRole('button', { name: /^delete$/i }));
  }

  it('calls onWordlistDeleted once with the list key after the delete succeeds', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const del = vi.spyOn(api, 'deleteWordlist').mockResolvedValue({});
    const spy = vi.fn();
    await selectAndDelete(spy);
    await waitFor(() => expect(del).toHaveBeenCalledWith(KEY));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith(KEY);
  });

  it('regression pin (passes before the fix): a failed delete does not notify the parent', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const del = vi.spyOn(api, 'deleteWordlist').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = vi.fn();
    await selectAndDelete(spy);
    await waitFor(() => expect(del).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(spy).not.toHaveBeenCalled();
  });

  it('regression pin (passes before the fix): cancelling the confirm deletes nothing and does not notify the parent', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const del = vi.spyOn(api, 'deleteWordlist').mockResolvedValue({});
    const spy = vi.fn();
    await selectAndDelete(spy);
    await new Promise((r) => setTimeout(r, 0));
    expect(del).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });
});

// The Lists tab shows the app's one set of ticks (owner, 2026-12-19) and changes it in place.
describe('WordListPanel ticks', () => {
  const SHIPPED = { key: 'comprehensive', name: 'Comprehensive Dictionary', category: 'core' };
  const NEXUS = { key: 'custom/nexus', name: 'nexus', category: 'custom' };

  beforeEach(() => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [SHIPPED, NEXUS], categories: {}, tags: {} });
    vi.spyOn(api, 'getWordlist').mockResolvedValue({
      metadata: { name: 'nexus', category: 'custom', description: '' },
      words: ['AAA'],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows each list ticked or not as the set says', async () => {
    render(<WordListPanel wordlists={['comprehensive']} onWordlistsChange={vi.fn()} />);
    expect(await screen.findByRole('checkbox', { name: 'Comprehensive Dictionary' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'nexus' })).not.toBeChecked();
  });

  it('ticking a list adds it to the set without opening it', async () => {
    const change = vi.fn();
    const user = userEvent.setup();
    render(<WordListPanel wordlists={['comprehensive']} onWordlistsChange={change} />);
    await user.click(await screen.findByRole('checkbox', { name: 'nexus' }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith(['comprehensive', 'custom/nexus']);
    expect(api.getWordlist).not.toHaveBeenCalled();
  });

  it('unticking a list takes it out of the set without opening it', async () => {
    const change = vi.fn();
    const user = userEvent.setup();
    render(<WordListPanel wordlists={['comprehensive', 'custom/nexus']} onWordlistsChange={change} />);
    await user.click(await screen.findByRole('checkbox', { name: 'Comprehensive Dictionary' }));
    expect(change).toHaveBeenCalledWith(['custom/nexus']);
    expect(api.getWordlist).not.toHaveBeenCalled();
  });

  it('clicking a row outside its tick still opens the list', async () => {
    const user = userEvent.setup();
    render(<WordListPanel wordlists={[]} onWordlistsChange={vi.fn()} />);
    await screen.findByRole('checkbox', { name: 'nexus' });
    await user.click(screen.getByText('nexus', { selector: '.wordlist-name' }));
    await waitFor(() => expect(api.getWordlist).toHaveBeenCalledWith('custom/nexus', expect.anything()));
  });

  it('a tick changed here clears the "now ticked" message of an upload', async () => {
    vi.spyOn(api, 'importWordlist')
      .mockResolvedValueOnce({ words: parsed(2), skipped: [] })
      .mockResolvedValueOnce({ name: 'custom/nexus' });
    const change = vi.fn();
    const user = userEvent.setup();
    await openUploadAndPick(user, new File(['CAT\nDOG'], 'nexus.dict'), null, {
      wordlists: ['comprehensive', 'custom/nexus'],
      onWordlistsChange: change,
      onWordlistImported: vi.fn(),
    });
    await user.click(screen.getByRole('button', { name: /^upload$/i }));
    await user.click(within(await screen.findByTestId('upload-preview')).getByRole('button', { name: /confirm/i }));
    expect(await screen.findByText(/is now ticked/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'nexus' }));
    expect(change).toHaveBeenCalledWith(['comprehensive']);
    expect(screen.queryByText(/is now ticked/)).not.toBeInTheDocument();
  });
});
