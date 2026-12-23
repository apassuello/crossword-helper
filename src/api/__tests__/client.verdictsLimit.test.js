/**
 * The time limit of the two verdict changes: a stubbed fetch under fake timers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as client from '../client';

const { api, ApiError } = client;
const ANSWER = { success: true, verdicts: [{ word: 'ARONI', score: 0 }] };
const CHANGES = [
  ['setVerdict', () => api.setVerdict({ word: 'ARONI', score: 0 })],
  ['removeVerdict', () => api.removeVerdict('ARONI')],
];

/** `value` after `ms`; never with no `ms`. Ends with an AbortError when `signal` is aborted first, as fetch does. */
const after = (ms, value, signal) =>
  new Promise((resolve, reject) => {
    if (ms !== undefined) setTimeout(() => resolve(value), ms);
    signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });

let signal;
/** fetch whose headers come after `headers` ms and whose body comes after `body` ms from the call. */
function answering({ headers, body, status = 200, data = ANSWER }) {
  const fetchMock = vi.fn((_url, options = {}) => {
    signal = options.signal;
    const bodyAt = body === undefined ? undefined : body - (headers ?? 0);
    const response = {
      ok: status < 400,
      status,
      text: () => after(bodyAt, JSON.stringify(data), options.signal),
    };
    return after(headers, response, options.signal);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
/** What has become of `promise` so far. */
function watch(promise) {
  const seen = { state: 'pending' };
  promise.then(
    (value) => Object.assign(seen, { state: 'answered', value }),
    (error) => Object.assign(seen, { state: 'failed', error })
  );
  return seen;
}
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);
const TIMED_OUT = { state: 'failed', error: { status: 0, code: 'TIMEOUT' } };

beforeEach(() => {
  signal = undefined;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the limit', () => {
  it('is exported as 10000 ms', () => {
    expect(client.VERDICT_LIMIT_MS).toBe(10000);
  });
});

describe.each(CHANGES)('%s', (_name, call) => {
  it('rejects with TIMEOUT when no answer has come 10 seconds after the call', async () => {
    answering({});
    const seen = watch(call());

    await pass(9999);
    expect(seen.state).toBe('pending');
    await pass(1);

    expect(seen).toMatchObject(TIMED_OUT);
    expect(seen.error).toBeInstanceOf(ApiError);
  });

  it('aborts the fetch through its signal at the limit', async () => {
    answering({});
    watch(call());

    await pass(9999);
    expect(signal?.aborted ?? false).toBe(false);
    await pass(1);

    expect(signal?.aborted).toBe(true);
  });

  it.each([200, 500])('rejects with TIMEOUT when the headers (%i) have come and the body has not', async (status) => {
    answering({ headers: 100, status });
    const seen = watch(call());

    await pass(10000);

    expect(seen).toMatchObject(TIMED_OUT);
  });

  it('counts the limit from the call, not from the headers', async () => {
    answering({ headers: 6000, body: 12000 });
    const seen = watch(call());

    await pass(10000);

    expect(seen).toMatchObject(TIMED_OUT);
  });

  it('resolves an answer complete just in time, and leaves no timer behind (guard)', async () => {
    answering({ headers: 5000, body: 9999 });
    const seen = watch(call());

    await pass(9999);

    expect(seen).toEqual({ state: 'answered', value: ANSWER });
    expect(vi.getTimerCount()).toBe(0);
    await pass(60000);
    expect(signal?.aborted ?? false).toBe(false);
  });

  it('gives an error answered in time as its own, and leaves no timer behind (guard)', async () => {
    answering({ headers: 100, body: 200, status: 500, data: { error: 'disk full' } });
    const seen = watch(call());

    await pass(200);

    expect(seen).toMatchObject({ state: 'failed', error: { status: 500, message: 'disk full' } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives NETWORK for a failure before the limit, and leaves no timer behind (guard)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise((_, reject) => setTimeout(() => reject(new TypeError('Failed to fetch')), 3000)))
    );
    const seen = watch(call());

    await pass(3000);

    expect(seen).toMatchObject({ state: 'failed', error: { status: 0, code: 'NETWORK' } });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the other calls', () => {
  it.each([
    ['getVerdicts', () => api.getVerdicts()],
    ['getWordlists', () => api.getWordlists()],
    ['normalize', () => api.normalize('aroni')],
  ])('%s has no limit (guard)', async (_name, call) => {
    answering({});
    const seen = watch(call());

    await pass(60000);

    expect(seen.state).toBe('pending');
    expect(vi.getTimerCount()).toBe(0);
    expect(signal?.aborted ?? false).toBe(false);
  });
});
