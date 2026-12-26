/** `api.writeThemeList`: PUT /api/theme/list (docs/api/openapi.yaml, `writeThemeList`). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, ApiError } from '../client';

const res = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
});

describe('api.writeThemeList', () => {
  let fetchMock;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const theme = { title: 'Thirty Rock', entries: [{ text: 'Tina Fey', centre: true }] };

  it.each([
    ['the save’s name', 'Thirty Rock v2'],
    ['null for a grid never saved', null],
  ])('PUTs size, the theme object and save_name: %s', async (_name, saveName) => {
    fetchMock.mockResolvedValue(res({ list: 'custom/theme_thirty_rock' }));
    const out = await api.writeThemeList({ size: 15, theme, saveName });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/theme/list');
    expect(opts.method).toBe('PUT');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toStrictEqual({ size: 15, theme, save_name: saveName });
    expect(out).toEqual({ list: 'custom/theme_thirty_rock' });
  });

  it('rejects with the route’s code and message', async () => {
    fetchMock.mockResolvedValue(
      res({ error: { code: 'THEME_LIST_NAME_TAKEN', message: 'Name is taken' } }, 409)
    );
    await expect(api.writeThemeList({ size: 15, theme, saveName: null })).rejects.toMatchObject({
      status: 409,
      code: 'THEME_LIST_NAME_TAKEN',
      message: 'Name is taken',
    });
  });
});

describe('the time limit of api.writeThemeList', () => {
  const LIST = { list: 'custom/theme_thirty_rock' };
  let signal;
  let seen;

  /** `value` after `ms`; never with no `ms`. Ends with an AbortError when `signal` is aborted first, as fetch does. */
  const after = (ms, value, abortSignal) =>
    new Promise((resolve, reject) => {
      if (ms !== undefined) setTimeout(() => resolve(value), ms);
      abortSignal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  /** A write whose headers come after `headers` ms and whose body comes `body` ms later, watched in `seen`. */
  const write = ({ headers, body } = {}) => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url, options) => {
        signal = options.signal;
        const response = {
          ok: true,
          status: 200,
          text: () => after(body, JSON.stringify(LIST), options.signal),
        };
        return after(headers, response, options.signal);
      })
    );
    seen = { state: 'pending' };
    api.writeThemeList({ size: 15, theme: { entries: [{ text: 'Tina Fey' }] }, saveName: null }).then(
      (value) => Object.assign(seen, { state: 'answered', value }),
      (error) => Object.assign(seen, { state: 'failed', error })
    );
  };
  const pass = (ms) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    signal = undefined;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    ['no answer has come', {}],
    ['the headers have come and the body has not', { headers: 100 }],
  ])('gives up 65 seconds after the call, and aborts the request, when %s', async (_name, answer) => {
    write(answer);
    await pass(64000);
    expect(seen.state).toBe('pending');
    expect(signal?.aborted ?? false).toBe(false);
    await pass(1000);
    expect(seen).toMatchObject({
      state: 'failed',
      error: { status: 0, code: 'TIMEOUT', message: 'No answer after 65 seconds' },
    });
    expect(seen.error).toBeInstanceOf(ApiError);
    expect(signal?.aborted).toBe(true);
  });

  it('resolves an answer complete at 64 seconds, leaves no timer behind and aborts nothing (guard)', async () => {
    write({ headers: 60000, body: 4000 });
    await pass(64000);
    expect(seen).toEqual({ state: 'answered', value: LIST });
    expect(vi.getTimerCount()).toBe(0);
    await pass(60000);
    expect(signal?.aborted ?? false).toBe(false);
  });
});
