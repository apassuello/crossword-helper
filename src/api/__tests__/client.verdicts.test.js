/**
 * The client of the three verdict routes (word verdicts, source page, O and point 7).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from '../client';

const ANSWER = { success: true, verdicts: [{ word: 'ARONI', score: 0 }] };
let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify(ANSWER) });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the verdict calls', () => {
  it.each([
    ['getVerdicts', () => api.getVerdicts?.(), 'GET', '/api/wordlists/verdicts', undefined],
    [
      'setVerdict',
      () => api.setVerdict?.({ word: 'ARONI', score: 0 }),
      'POST',
      '/api/wordlists/verdicts',
      { word: 'ARONI', score: 0 },
    ],
    ['removeVerdict', () => api.removeVerdict?.('ARONI'), 'DELETE', '/api/wordlists/verdicts/ARONI', undefined],
  ])("%s calls its route and resolves to the route's answer", async (_name, call, method, url, body) => {
    const out = await call();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [asked, options] = fetchMock.mock.calls[0];
    expect([options.method, asked]).toEqual([method, url]);
    expect(options.body === undefined ? undefined : JSON.parse(options.body)).toEqual(body);
    expect(out).toEqual(ANSWER);
  });
});
