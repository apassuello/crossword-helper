/**
 * After Add Words, the list's row in the Lists tab shows its new label and word count.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';

const OWN = 'scores of its own';
const LETTERS = 'scored by its letters';

const row = async (name) =>
  (await screen.findByText(name, { selector: '.wordlist-name' })).closest('.wordlist-item');

async function addScoredWord(user) {
  render(<WordListPanel />);
  const item = await row('plain');
  expect(item).toHaveTextContent(LETTERS);
  expect(item.querySelector('.word-count')).toHaveTextContent(/^2 words$/);

  await user.click(item);
  await user.click(await screen.findByRole('button', { name: 'Add Words' }));
  await user.type(screen.getByPlaceholderText('Enter words (one per line)'), 'DOG;35');
  await user.click(screen.getByRole('button', { name: 'Add Words to List' }));
  expect(api.updateWordlist).toHaveBeenCalledWith('custom/plain', { add_words: ['DOG;35'] });
}

describe("WordListPanel's list row after Add Words", () => {
  let added;
  let rereadSinceAdd;

  beforeEach(() => {
    added = false;
    rereadSinceAdd = false;
    // A new object on every call: the panel only sees new values by asking again.
    // As in the backend: add_words empties the cache, and list_all counts only a cached
    // list, so word_count is null until the one list has been read again.
    vi.spyOn(api, 'getWordlists').mockImplementation(async () => ({
      wordlists: [
        {
          key: 'custom/plain',
          name: 'plain',
          category: 'custom',
          scored: added ? 1 : 0,
          word_count: !added ? 2 : rereadSinceAdd ? 3 : null,
        },
      ],
      categories: {},
      tags: {},
    }));
    vi.spyOn(api, 'getWordlist').mockImplementation(async () => {
      if (added) rereadSinceAdd = true;
      return {
        metadata: { name: 'plain', category: 'custom', description: '' },
        words: added ? ['CAT', 'EMU', 'DOG'] : ['CAT', 'EMU'],
      };
    });
    vi.spyOn(api, 'updateWordlist').mockImplementation(async () => {
      added = true;
      return { message: 'Wordlist "custom/plain" updated successfully' };
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('a scored word added to a plain list shows "scores of its own" and the new word count', async () => {
    const user = userEvent.setup();
    await addScoredWord(user);
    expect(await screen.findByText('Successfully added 1 word(s)!')).toBeInTheDocument();

    const item = await row('plain');
    await waitFor(() => expect(item).toHaveTextContent(OWN));
    expect(item).not.toHaveTextContent(LETTERS);
    expect(item.querySelector('.word-count')).toHaveTextContent(/^3 words$/);
  });

  it('a failed add leaves the row "scored by its letters" with the old word count', async () => {
    api.updateWordlist.mockRejectedValue(
      new ApiError({ status: 500, code: 'HTTP_500', message: 'disk full' })
    );
    const user = userEvent.setup();
    await addScoredWord(user);
    expect(await screen.findByText(/disk full/)).toBeInTheDocument();

    const item = await row('plain');
    expect(item).toHaveTextContent(LETTERS);
    expect(item).not.toHaveTextContent(OWN);
    expect(item.querySelector('.word-count')).toHaveTextContent(/^2 words$/);
  });
});
