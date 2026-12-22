/**
 * Plan 1 of milestone 3, point 12: each list in the Lists tab says whether it has scores of its own.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import WordListPanel from '../../components/WordListPanel';
import { api } from '../../api/client';

const list = (name, scored) => ({ key: `custom/${name}`, name, category: 'custom', scored });
const LISTS = [list('nexus', 557610), list('one-score', 1), list('plain', 0), list('unread', null)];

const OWN = 'scores of its own';
const LETTERS = 'scored by its letters';

const row = async (name) =>
  (await screen.findByText(name, { selector: '.wordlist-name' })).closest('.wordlist-item');

describe('WordListPanel says how each list is scored', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: LISTS, categories: {}, tags: {} });
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(['nexus', 'one-score'])('a list with scored words (%s) reads "scores of its own"', async (name) => {
    render(<WordListPanel />);
    const item = await row(name);
    expect(item).toHaveTextContent(OWN);
    expect(item).not.toHaveTextContent(LETTERS);
  });

  it('a list with none reads "scored by its letters"', async () => {
    render(<WordListPanel />);
    const item = await row('plain');
    expect(item).toHaveTextContent(LETTERS);
    expect(item).not.toHaveTextContent(OWN);
  });

  it('a list whose count failed reads neither, beside lists that do', async () => {
    render(<WordListPanel />);
    expect(await row('nexus')).toHaveTextContent(OWN);
    expect(await row('plain')).toHaveTextContent(LETTERS);
    const item = await row('unread');
    expect(item).not.toHaveTextContent(OWN);
    expect(item).not.toHaveTextContent(LETTERS);
  });
});
