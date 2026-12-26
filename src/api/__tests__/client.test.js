import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, ApiError } from '../client';

/** Build a minimal Response-like object for the mocked fetch. */
function res(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

describe('api client', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('searchPattern posts to /api/pattern with signature defaults and returns results untouched', async () => {
    const results = [{ word: 'CAT', score: 90, source: 'comprehensive', length: 3 }];
    fetchMock.mockResolvedValue(res({ meta: {}, results }));

    const out = await api.searchPattern({ pattern: 'C?T' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/pattern');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(opts.body);
    expect(body.pattern).toBe('C?T');
    expect(body.max_results).toBe(40);
    expect(body.algorithm).toBe('trie');
    expect(body.wordlists).toEqual(['comprehensive']);
    // results passed through untouched (client does not transform them)
    expect(out.results).toEqual(results);
  });

  it('reviewGrid posts the grid, size, lists and theme set to /api/grid/review', async () => {
    const answer = { success: true, open: 0, entries: [], repeats: [] };
    fetchMock.mockResolvedValue(res(answer));
    const theme = { entries: [{ text: 'OAK' }] };

    const out = await api.reviewGrid({ grid: [['A']], size: 1, wordlists: ['comprehensive'], theme });

    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/grid/review');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toEqual({ grid: [['A']], size: 1, wordlists: ['comprehensive'], theme });
    expect(out).toEqual(answer);
  });

  it('themePlaced posts the grid, size and theme to /api/theme/placed', async () => {
    const answer = { success: true, on_grid: [0] };
    fetchMock.mockResolvedValue(res(answer));
    const theme = { entries: [{ text: 'ZAF' }] };

    const out = await api.themePlaced({ grid: [['A']], size: 1, theme });

    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/theme/placed');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toEqual({ grid: [['A']], size: 1, theme });
    expect(out).toEqual(answer);
  });

  it('reviewGrid sends no theme key without a set', async () => {
    fetchMock.mockResolvedValue(res({ success: true, open: 0, entries: [], repeats: [] }));
    await api.reviewGrid({ grid: [['A']], size: 1, wordlists: ['comprehensive'] });
    expect(Object.keys(JSON.parse(fetchMock.mock.calls[0][1].body))).toEqual(['grid', 'size', 'wordlists']);
  });

  it.each([true, false])('validateGrid sends symmetry %s in the body of /api/grid/validate', async (symmetry) => {
    fetchMock.mockResolvedValue(res({ valid: true, warnings: [], suggestions: [] }));

    await api.validateGrid({ grid: [['A']], gridSize: 1, symmetry });

    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/grid/validate');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toEqual({ grid: [['A']], grid_size: 1, symmetry });
  });

  it('pauseFill POSTs to /api/fill/pause/<id> with no body', async () => {
    fetchMock.mockResolvedValue(res({ success: true, task_id: 't1' }));

    await api.pauseFill('t1');

    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/fill/pause/t1');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBeUndefined();
    expect(opts.headers).toBeUndefined();
  });

  it('resumeFill 409 throws ApiError with UNSOLVABLE_EDITS code and top-level details', async () => {
    fetchMock.mockResolvedValue(
      res(
        {
          error: 'User edits create unsolvable configuration',
          details: { conflicting_slots: ['3-across'] },
        },
        409
      )
    );

    let caught;
    try {
      await api.resumeFill({ taskId: 't1', editedGrid: [['A']] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(409);
    expect(caught.code).toBe('UNSOLVABLE_EDITS');
    expect(caught.message).toBe('User edits create unsolvable configuration');
    expect(caught.details).toEqual({ conflicting_slots: ['3-across'] });
  });

  it('normalizes flat-string error bodies (rule 3/4)', async () => {
    fetchMock.mockResolvedValue(res({ error: 'Missing grid' }, 400));

    let caught;
    try {
      await api.numberGrid({ grid: [] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(400);
    expect(caught.code).toBe('HTTP_400');
    expect(caught.message).toBe('Missing grid');
  });

  it('normalizes envelope error bodies (rule 3/5)', async () => {
    fetchMock.mockResolvedValue(
      res({ error: { code: 'TIMEOUT', message: 'took too long', details: { t: 300 } } }, 504)
    );

    let caught;
    try {
      await api.numberGrid({ grid: [] });
    } catch (e) {
      caught = e;
    }
    expect(caught.code).toBe('TIMEOUT');
    expect(caught.message).toBe('took too long');
    expect(caught.details).toEqual({ t: 300 });
  });

  it('network failure -> ApiError status 0 code NETWORK (rule 1)', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    let caught;
    try {
      await api.health();
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(0);
    expect(caught.code).toBe('NETWORK');
  });

  it('swallows unparseable/empty response bodies to {} (rule 2)', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => 'not json' });
    const out = await api.normalize('hi');
    expect(out).toEqual({});
  });

  it('health returns the body on HTTP 503 (rule 6)', async () => {
    fetchMock.mockResolvedValue(res({ status: 'degraded', components: {} }, 503));
    const out = await api.health();
    expect(out.status).toBe('degraded');
  });

  it('openProgress parses SSE data JSON via MockEventSource and forwards to onEvent', () => {
    const events = [];
    const conn = api.openProgress('t1', { onEvent: (e) => events.push(e) });

    // MockEventSource (setupTests) broadcasts via the static helper
    global.EventSource.sendMessage({ progress: 42, status: 'running' });

    expect(events).toEqual([{ progress: 42, status: 'running' }]);
    conn.close();
  });

  it('openProgress close() is idempotent', () => {
    const conn = api.openProgress('t2', {});
    conn.close();
    expect(() => conn.close()).not.toThrow();
  });

  it('RED-3: empty-body 500 yields an empty message, code unchanged (rule 1/4)', async () => {
    fetchMock.mockResolvedValue(res(undefined, 500));

    let caught;
    try {
      await api.numberGrid({ grid: [] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.message).toBe('');
    expect(caught.code).toBe('HTTP_500');
  });

  it('RED-4: flat-string 400 + conflicts array surfaces as caught.details (rule 5 extended)', async () => {
    fetchMock.mockResolvedValue(
      res(
        {
          error: 'Placement conflicts detected',
          conflicts: ['Boundary black square at (7, 4) requires a symmetric black square'],
          applied: false,
        },
        400
      )
    );

    let caught;
    try {
      await api.themeApplyPlacement({ grid: [], placement: {} });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.message).toBe('Placement conflicts detected');
    expect(caught.details).toEqual([
      'Boundary black square at (7, 4) requires a symmetric black square',
    ]);
  });

  it('importWordlist sends dry_run (true and false) and omits it when undefined', async () => {
    fetchMock.mockResolvedValue(res({ words: [], skipped: [] }));
    await api.importWordlist({ name: 'n', content: 'A', dryRun: true });
    await api.importWordlist({ name: 'n', content: 'A', dryRun: false });
    await api.importWordlist({ name: 'n', content: 'A' });
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies[0].dry_run).toBe(true);
    expect(bodies[1].dry_run).toBe(false);
    expect('dry_run' in bodies[2]).toBe(false);
  });

  it('checkFill sends take_back only when the words to take back are asked for', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill(question);
    await api.checkFill({ ...question, takeBack: true });
    const [plain, withWords] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(fetchMock.mock.calls[1][0]).toBe('/api/grid/check-fill');
    expect(plain).toEqual(question);
    expect(withWords).toEqual({ ...question, take_back: true });
  });

  it('checkFill sends free_squares only when the squares that would free the grid are asked for', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill({ ...question, freeSquares: true });
    await api.checkFill({ ...question, freeSquares: false });
    const [asked, plain] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(asked).toEqual({ ...question, free_squares: true });
    expect(plain).toEqual(question);
  });

  it('checkFill sends corners only when the corners are to be searched', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill({ ...question, corners: true });
    await api.checkFill({ ...question, corners: false });
    await api.checkFill(question);
    const [asked, unwanted, plain] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(asked).toEqual({ ...question, corners: true });
    expect(unwanted).toEqual(question);
    expect(plain).toEqual(question);
  });

  it('checkFill sends letters_at only when the letters of a square are asked for', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill({ ...question, lettersAt: [0, 0] });
    await api.checkFill({ ...question, lettersAt: undefined });
    const [asked, plain] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(asked).toEqual({ ...question, letters_at: [0, 0] });
    expect(plain).toEqual(question);
  });

  it('checkFill sends the squares written only when there are some to send', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill({ ...question, written: [[0, 0, 'Q']] });
    await api.checkFill({ ...question, written: undefined });
    const [some, none] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(some).toEqual({ ...question, written: [[0, 0, 'Q']] });
    expect(none).toEqual(question);
  });

  it('rankWords sends the cell and the page, and drop_blocking only when asked', async () => {
    fetchMock.mockResolvedValue(res({ success: true, words: [] }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], row: 0, col: 0, direction: 'down', offset: 0 };
    await api.rankWords(question);
    await api.rankWords({ ...question, dropBlocking: true });
    const [plain, checked] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(fetchMock.mock.calls[1][0]).toBe('/api/grid/rank-words');
    expect(plain).toEqual(question);
    expect(checked).toEqual({ ...question, drop_blocking: true });
  });

  it('checkFill sends min_score when there is a minimum, and nothing for null or undefined', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    await api.checkFill({ ...question, minScore: 50 });
    await api.checkFill({ ...question, minScore: 0 });
    await api.checkFill({ ...question, minScore: null });
    await api.checkFill({ ...question, minScore: undefined });
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies[0]).toEqual({ ...question, min_score: 50 });
    expect(bodies[1]).toEqual({ ...question, min_score: 0 });
    expect(bodies[2]).toEqual(question);
    expect(bodies[3]).toEqual(question);
  });

  it('rankWords sends min_score when there is a minimum, and nothing for null', async () => {
    fetchMock.mockResolvedValue(res({ success: true, words: [] }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], row: 0, col: 0, direction: 'down', offset: 0 };
    await api.rankWords({ ...question, minScore: 50 });
    await api.rankWords({ ...question, minScore: null });
    const [withMin, without] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(withMin).toEqual({ ...question, min_score: 50 });
    expect(without).toEqual(question);
  });

  it('checkFill and rankWords send any_score_up_to when there is a cut-off, and nothing for null or undefined', async () => {
    fetchMock.mockResolvedValue(res({ success: true, refuted: false, entry: null, words: [] }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };
    const ranked = { ...question, row: 0, col: 0, direction: 'down', offset: 0 };
    await api.checkFill({ ...question, minScore: 50, anyScoreUpTo: 4 });
    await api.checkFill({ ...question, minScore: 50, anyScoreUpTo: null });
    await api.checkFill({ ...question, minScore: 50 });
    await api.rankWords({ ...ranked, minScore: 50, anyScoreUpTo: 3 });
    await api.rankWords({ ...ranked, minScore: 50, anyScoreUpTo: null });
    const [cut, none, absent, rankedCut, rankedNone] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(cut).toEqual({ ...question, min_score: 50, any_score_up_to: 4 });
    expect(none).toEqual({ ...question, min_score: 50 });
    expect(absent).toEqual({ ...question, min_score: 50 });
    expect(rankedCut).toEqual({ ...ranked, min_score: 50, any_score_up_to: 3 });
    expect(rankedNone).toEqual({ ...ranked, min_score: 50 });
  });

  it('rankWords sends the theme set when there is one', async () => {
    fetchMock.mockResolvedValue(res({ success: true, words: [] }));
    const theme = { entries: [{ text: 'Fog' }] };
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], row: 0, col: 0, direction: 'down', offset: 0 };
    await api.rankWords({ ...question, theme });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ...question, theme });
  });

  it('searchArea posts the area and the entry to /api/fill/search-area and returns the answer as it is', async () => {
    const answer = { success: true, fills: [], differ_in_words: [], differ_in_complete: true, shared_letters: [] };
    fetchMock.mockResolvedValue(res(answer));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], cells: [[0, 0]] };

    const out = await api.searchArea({ ...question, differIn: [0, 0, 'across'], minScore: 50, anyScoreUpTo: 4 });

    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/fill/search-area');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toEqual({
      ...question, differ_in: [0, 0, 'across'], min_score: 50, any_score_up_to: 4,
    });
    expect(out).toEqual(answer);
  });

  it('searchArea sends min_score and any_score_up_to for a number, 0 too, and nothing for null or undefined', async () => {
    fetchMock.mockResolvedValue(res({ success: true, fills: [] }));
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], cells: [[0, 0]] };
    const sent = { ...question, differ_in: [0, 0, 'down'] };
    const asked = { ...question, differIn: [0, 0, 'down'] };

    await api.searchArea({ ...asked, minScore: 0, anyScoreUpTo: 0 });
    await api.searchArea({ ...asked, minScore: null, anyScoreUpTo: null });
    await api.searchArea(asked);

    const [zero, none, absent] = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(zero).toEqual({ ...sent, min_score: 0, any_score_up_to: 0 });
    expect(none).toEqual(sent);
    expect(absent).toEqual(sent);
  });

  it('searchArea hands the signal of its second argument to fetch, and keeps it out of the body', async () => {
    fetchMock.mockResolvedValue(res({ success: true, fills: [] }));
    const { signal } = new AbortController();
    const question = { grid: [['.']], size: 1, wordlists: ['comprehensive'], cells: [[0, 0]] };

    await api.searchArea(question, { signal });

    const [, opts] = fetchMock.mock.calls[0];
    expect(opts.signal).toBe(signal);
    expect(JSON.parse(opts.body)).toEqual(question);
  });

  it('import 400 "No valid words found" surfaces skipped count and reasons as details', async () => {
    fetchMock.mockResolvedValue(
      res({ error: 'No valid words found', skipped: 3, reasons: { 'too short': 3 } }, 400)
    );
    let caught;
    try {
      await api.importWordlist({ name: 'n', content: 'x', dryRun: true });
    } catch (e) {
      caught = e;
    }
    expect(caught.message).toBe('No valid words found');
    expect(caught.details).toEqual({ skipped: 3, reasons: { 'too short': 3 } });
  });
});

// Task 9 (clue-authoring spec 0.1.4, sections 3.5 and 3.6): the grid-file import checks `clues` through
// POST /api/clues/check. Appended as its own block; no existing line above is touched.
describe('api.checkClues (spec 3.6)', () => {
  let fetchMock;
  const grid = [
    ['C', 'A', 'T'],
    ['.', '#', '.'],
    ['.', '.', '.'],
  ];

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('POSTs {size, grid, clues} as JSON to /api/clues/check and returns the body', async () => {
    const clues = { '0,0,across': { text: 'Feline', answer: 'CAT' } };
    const reply = { success: true, statuses: { '0,0,across': 'ok' } };
    fetchMock.mockResolvedValue(res(reply));

    const out = await api.checkClues({ size: 3, grid, clues });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/clues/check');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toEqual({ size: 3, grid, clues });
    expect(Object.keys(JSON.parse(opts.body)).sort()).toEqual(['clues', 'grid', 'size']);
    expect(out).toEqual(reply);
  });

  it('sends clues of {} as {}', async () => {
    fetchMock.mockResolvedValue(res({ success: true, statuses: {} }));
    await api.checkClues({ size: 3, grid, clues: {} });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).clues).toEqual({});
  });

  it('sends clues of null as null, not dropped', async () => {
    fetchMock.mockResolvedValue(res({ error: { code: 'INVALID_CLUES', message: 'x' } }, 400));
    await api.checkClues({ size: 3, grid, clues: null }).catch(() => {});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect('clues' in body).toBe(true);
    expect(body.clues).toBeNull();
  });

  it('a 400 envelope rejects with an ApiError carrying the envelope message', async () => {
    fetchMock.mockResolvedValue(
      res(
        { error: { code: 'INVALID_CLUES', message: 'Invalid clues: must be an object.' } },
        400
      )
    );

    let caught;
    try {
      await api.checkClues({ size: 3, grid, clues: null });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(400);
    expect(caught.code).toBe('INVALID_CLUES');
    expect(caught.message).toBe('Invalid clues: must be an object.');
  });
});

// #114: the grid file goes through the CLI. Appended as its own block.
describe('api.importGrid and api.exportGrid (#114)', () => {
  let fetchMock;
  const grid = [
    ['C', 'A', 'T'],
    ['.', '#', '.'],
    ['.', '.', '.'],
  ];

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('importGrid POSTs exactly {text} to /api/grid/import, the text unparsed', async () => {
    const text = '{"size": 3,  "grid": []}\n';
    fetchMock.mockResolvedValue(res({ size: 3, grid }));
    const out = await api.importGrid({ text });
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/grid/import');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toEqual({ text });
    expect(out).toEqual({ size: 3, grid });
  });

  it('importGrid rejects with the 400 message as an ApiError', async () => {
    fetchMock.mockResolvedValue(
      res({ error: { code: 'INVALID_GRID', message: 'Invalid grid size: 2.' } }, 400)
    );
    await expect(api.importGrid({ text: '{}' })).rejects.toMatchObject({
      status: 400,
      message: 'Invalid grid size: 2.',
    });
  });

  it('exportGrid POSTs exactly {size, grid, clues} to /api/grid/export and returns {content}', async () => {
    const clues = { '0,0,across': { text: 'Feline', answer: 'CAT' } };
    fetchMock.mockResolvedValue(res({ content: '{}\n' }));
    const out = await api.exportGrid({ size: 3, grid, clues });
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/grid/export');
    expect(JSON.parse(opts.body)).toEqual({ size: 3, grid, clues });
    expect(out).toEqual({ content: '{}\n' });
  });

  // Milestone 1, Task 3 (spec section 3, Decision 6): the JSON export sends `theme` when the
  // document has a set, and no `theme` key when it has none.
  it('exportGrid sends `theme` in the body when given one, unchanged', async () => {
    const theme = { entries: [{ text: 'TINAFEY' }, { text: 'AMYPOEHLER' }] };
    fetchMock.mockResolvedValue(res({ content: '{}\n' }));
    await api.exportGrid({ size: 3, grid, clues: {}, theme });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toHaveProperty('theme');
    expect(body.theme).toStrictEqual(theme);
    expect(body).toStrictEqual({ size: 3, grid, clues: {}, theme });
  });

  it.each([
    ['no theme argument', {}],
    ['theme undefined', { theme: undefined }],
  ])('exportGrid sends no `theme` key with %s', async (_n, extra) => {
    fetchMock.mockResolvedValue(res({ content: '{}\n' }));
    await api.exportGrid({ size: 3, grid, clues: {}, ...extra });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect('theme' in body).toBe(false);
  });

  it('importGrid returns the reply\'s `theme` untouched, and no key when the reply has none', async () => {
    const theme = { entries: [{ text: 'TINAFEY' }] };
    fetchMock.mockResolvedValueOnce(res({ size: 3, grid, theme }));
    const withTheme = await api.importGrid({ text: '{}' });
    expect(withTheme).toHaveProperty('theme');
    expect(withTheme.theme).toStrictEqual(theme);
    fetchMock.mockResolvedValueOnce(res({ size: 3, grid }));
    const without = await api.importGrid({ text: '{}' });
    expect('theme' in without).toBe(false);
  });
});

// Milestone 1, Task 8 (milestone-1 spec, Decision 25, first sentence): the interface posts the
// document's size and `theme` to /api/theme/report through a function in this module.
describe('api.themeReport (Decision 25)', () => {
  let fetchMock;
  const theme = { title: 'T', entries: [{ text: 'A', aside: true }], note: 1 };

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('POSTs exactly {size, theme} as JSON to /api/theme/report and returns the body untouched', async () => {
    const reply = { entries: [], lengths: [], orphans: [], centre: null };
    fetchMock.mockResolvedValue(res(reply));

    const out = await api.themeReport({ size: 15, theme });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/theme/report');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toStrictEqual({ size: 15, theme });
    expect(out).toStrictEqual(reply);
  });

  it('a 400 envelope rejects with an ApiError carrying the envelope code and message', async () => {
    fetchMock.mockResolvedValue(
      res(
        {
          error: {
            code: 'INVALID_THEME',
            message: 'Invalid theme: "aside" must be true or false',
          },
        },
        400
      )
    );

    let caught;
    try {
      await api.themeReport({ size: 15, theme });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught.status).toBe(400);
    expect(caught.code).toBe('INVALID_THEME');
    expect(caught.message).toBe('Invalid theme: "aside" must be true or false');
  });
});

// The default handler in src/__tests__/fixtures/apiMocks.js (no fetch stub: setupTests runs MSW).
describe('api.themeReport against the default handler', () => {
  it('reports each entry, the lengths of the entries not set aside, the orphans, and no centre', async () => {
    const out = await api.themeReport({
      size: 15,
      theme: {
        title: 'T',
        entries: [{ text: 'Tina Fey' }, { text: 'Amy Poehler', aside: true }, { text: '30 Rock' }],
      },
    });

    expect(out.entries).toHaveLength(3);
    expect(out.entries[0]).toMatchObject({
      index: 0, text: 'Tina Fey', normalized: 'TINAFEY', length: 7, aside: false, status: 'orphan',
    });
    expect(out.entries[1]).toMatchObject({
      index: 1, text: 'Amy Poehler', normalized: 'AMYPOEHLER', length: 10, aside: true, status: 'aside',
    });
    expect(out.entries[2]).toMatchObject({
      index: 2, text: '30 Rock', normalized: 'ROCK', length: 4, aside: false, status: 'orphan',
    });
    expect(out.lengths).toEqual([
      { length: 4, indexes: [2] },
      { length: 7, indexes: [0] },
    ]);
    expect(out.orphans).toEqual([0, 2]);
    expect(out.centre).toBeNull();
  });

  it('gives the entry marked centre its own status, as the CLI does: not an orphan, not among the lengths', async () => {
    const out = await api.themeReport({
      size: 15,
      theme: { entries: [{ text: 'Tina Fey' }, { text: '30 Rock', centre: true }] },
    });

    expect(out.centre).toEqual({ index: 1, fits: false });
    expect(out.entries[1]).toMatchObject({ centre: true, status: 'centre' });
    expect(out.orphans).toEqual([0]);
    expect(out.lengths).toEqual([{ length: 7, indexes: [0] }]);
  });
});

// Places for a word (docs/superpowers/plans/2026-12-25-places-for-a-word.md): /api/theme/fit reads `word`.
describe('api.themeFit and the word', () => {
  let fetchMock;
  const asked = { grid: [['.']], size: 1, wordlists: ['comprehensive'] };

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(res({ success: true, entries: [] }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts the word to /api/theme/fit when there is one', async () => {
    await api.themeFit({ ...asked, word: 'Tina Fey' });
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/theme/fit');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body)).toStrictEqual({ ...asked, word: 'Tina Fey' });
  });

  it('sends no word key without one', async () => {
    const theme = { entries: [{ text: 'OAK' }] };
    await api.themeFit({ ...asked, theme });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toStrictEqual({ ...asked, theme });
  });
});
