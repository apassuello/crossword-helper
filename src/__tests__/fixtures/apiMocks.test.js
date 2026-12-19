/**
 * Audit S6-1, S6-6 (docs/dev/audit/ledger.md): the shared MSW handlers answer
 * the routes the client calls. A test that relies on a default mock is only
 * as good as the mock matching its request.
 */
import { describe, it, expect } from 'vitest';
import { api } from '../../api/client';

describe('default wordlist mocks', () => {
  it('searchWordlists gets the search reply, not a create-wordlist reply', async () => {
    const res = await api.searchWordlists({ pattern: 'C?T' });
    expect(res.results).toEqual([{ word: 'CAT', source: 'comprehensive', score: 95 }]);
  });

  it('importWordlist gets the import reply, which names the list by its key', async () => {
    const res = await api.importWordlist({ name: 'mine', category: 'custom', content: 'CAT\nDOG' });
    expect(res.name).toBe('custom/mine');
  });

  it('a nested key the list mock offers can be fetched and deleted', async () => {
    const got = await api.getWordlist('custom/my_words');
    expect(got.name).toBe('custom/my_words');
    const del = await api.deleteWordlist('custom/my_words');
    expect(del).toMatchObject({ name: 'custom/my_words', deleted: true });
  });
});
