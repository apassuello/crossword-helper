/** `api.writeThemeList`: PUT /api/theme/list (docs/api/openapi.yaml, `writeThemeList`). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from '../client';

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
