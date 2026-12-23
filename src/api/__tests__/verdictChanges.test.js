/**
 * The page's one queue of changes to `My verdicts`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { changeVerdicts } from '../verdictChanges';
import { api, ApiError } from '../client';

const ANSWER = { success: true, verdicts: [{ word: 'ARONI', score: 0 }] };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

let open = [];
/** A change whose answer the test gives. */
function held() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  promise.catch(() => {});
  const change = { resolve, reject, send: vi.fn(() => promise) };
  open.push(change);
  return change;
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

afterEach(async () => {
  open.forEach((change) => change.resolve());
  open = [];
  await tick();
});

describe('changeVerdicts', () => {
  it('gives the value send resolved to', async () => {
    await expect(changeVerdicts(() => Promise.resolve(ANSWER))).resolves.toBe(ANSWER);
  });

  it('rejects with what send rejected with', async () => {
    const failure = new Error('disk full');

    await expect(changeVerdicts(() => Promise.reject(failure))).rejects.toBe(failure);
  });

  it('calls send only once the change before it has been answered', async () => {
    const first = held();
    const second = held();
    changeVerdicts(first.send);
    const outcome = watch(changeVerdicts(second.send));
    await tick();
    expect(first.send).toHaveBeenCalledTimes(1);
    expect(second.send).not.toHaveBeenCalled();

    first.resolve(ANSWER);
    await tick();

    expect(second.send).toHaveBeenCalledTimes(1);
    expect(outcome.state).toBe('pending');
    second.resolve('second');
    await tick();
    expect(outcome).toEqual({ state: 'answered', value: 'second' });
  });

  it('calls send once the change before it has failed, each keeping its own outcome', async () => {
    const failure = new Error('disk full');
    const first = held();
    const second = held();
    const one = watch(changeVerdicts(first.send));
    const other = watch(changeVerdicts(second.send));
    await tick();
    expect(second.send).not.toHaveBeenCalled();

    first.reject(failure);
    await tick();

    expect(one).toEqual({ state: 'failed', error: failure });
    expect(second.send).toHaveBeenCalledTimes(1);
    second.resolve(ANSWER);
    await tick();
    expect(other).toEqual({ state: 'answered', value: ANSWER });
  });

  it('holds a change behind every earlier one, not only the first', async () => {
    const [first, second, third] = [held(), held(), held()];
    for (const change of [first, second, third]) changeVerdicts(change.send);
    await tick();

    first.resolve();
    await tick();
    expect(second.send).toHaveBeenCalledTimes(1);
    expect(third.send).not.toHaveBeenCalled();

    second.resolve();
    await tick();
    expect(third.send).toHaveBeenCalledTimes(1);
  });

  it('still sends a change made after an earlier one has failed', async () => {
    await expect(changeVerdicts(() => Promise.reject(new Error('disk full')))).rejects.toThrow('disk full');

    await expect(changeVerdicts(() => Promise.resolve(ANSWER))).resolves.toBe(ANSWER);
  });
});

describe('the queue and the time limit of the client', () => {
  let answers = [];
  /** A request that is answered only by the test, and ends when its signal is aborted. */
  const silent = (_url, { signal } = {}) =>
    new Promise((resolve, reject) => {
      answers.push(() => resolve({ ok: true, status: 200, text: async () => JSON.stringify(ANSWER) }));
      signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  const send = (word) => watch(changeVerdicts(() => api.setVerdict({ word, score: 0 })));

  afterEach(async () => {
    // Twice: the first answers free the queue, and what it then sends is answered too.
    for (let round = 0; round < 2; round += 1) {
      answers.splice(0).forEach((answer) => answer());
      await vi.advanceTimersByTimeAsync(0);
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('a change waiting in the queue does not use up its own time', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(silent);
    vi.stubGlobal('fetch', fetchMock);
    const first = send('ARONI');
    const second = send('CROCI');

    await vi.advanceTimersByTimeAsync(10000);
    expect(first).toMatchObject({ state: 'failed', error: { status: 0, code: 'TIMEOUT' } });
    expect(first.error).toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(9999);
    expect(second.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(second).toMatchObject({ state: 'failed', error: { status: 0, code: 'TIMEOUT' } });
  });

  it('a change without an answer frees the queue for the next', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(silent);
    vi.stubGlobal('fetch', fetchMock);
    send('ARONI');
    const second = send('CROCI');
    await vi.advanceTimersByTimeAsync(10000);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    answers[1]();
    await vi.advanceTimersByTimeAsync(0);

    expect(second).toEqual({ state: 'answered', value: ANSWER });
  });
});
