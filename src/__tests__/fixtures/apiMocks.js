/**
 * Mock Service Worker (MSW) handlers for API mocking
 *
 * This file defines mock responses for all 30+ API endpoints.
 * Tests can override these defaults for specific scenarios.
 */

import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { gridToCliFormat } from './gridFixtures';

// Base API URL — relative paths to match jsdom URL resolution
const API_BASE = '/api';

/** A `:name+` param is the list of path segments; the route's name is them joined (Flask <path:name>). */
const wordlistName = (params) => [].concat(params.name).join('/');

/**
 * Mock API handlers
 */
export const handlers = [
  // Health check
  http.get(`${API_BASE}/health`, () => {
    return HttpResponse.json({
      status: 'healthy',
      version: '0.2.0',
      architecture: 'cli-backend',
      components: {
        cli_adapter: 'ok',
        api_server: 'ok',
      },
    });
  }),

  // Pattern search
  http.post(`${API_BASE}/pattern`, async ({ request }) => {
    const body = await request.json();
    const pattern = body.pattern || 'C?T';

    return HttpResponse.json({
      results: [
        { word: 'CAT', score: 95, source: 'comprehensive' },
        { word: 'COT', score: 92, source: 'comprehensive' },
        { word: 'CUT', score: 90, source: 'comprehensive' },
      ],
      meta: {
        total: 3,
        pattern,
        algorithm: body.algorithm || 'trie',
      },
    });
  }),

  // Pattern search with progress (SSE)
  http.post(`${API_BASE}/pattern/with-progress`, async () => {
    return HttpResponse.json({
      task_id: 'test-pattern-123',
      progress_url: '/api/progress/test-pattern-123',
    }, { status: 202 });
  }),

  // Grid numbering
  http.post(`${API_BASE}/number`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      grid: body.grid,
      numbered: true,
      word_count: 42,
    });
  }),

  // Text normalization
  http.post(`${API_BASE}/normalize`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      normalized: (body.text || '').toUpperCase().replace(/[^A-Z]/g, ''),
      original: body.text,
    });
  }),

  // Grid fill (direct)
  http.post(`${API_BASE}/fill`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      success: true,
      grid: body.grid, // Return same grid (in real scenario, would be filled)
      slots_filled: 42,
      total_slots: 50,
      time_elapsed: 12.5,
    });
  }),

  // Grid fill with progress (SSE)
  http.post(`${API_BASE}/fill/with-progress`, async ({ request }) => {
    const body = await request.json();
    const taskId = `test-fill-${Date.now()}`;

    return HttpResponse.json({
      task_id: taskId,
      progress_url: `/api/progress/${taskId}`,
    }, { status: 202 });
  }),

  // Pause autofill
  http.post(`${API_BASE}/fill/pause/:taskId`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      task_id: params.taskId,
      message: 'Pause signal sent',
    });
  }),

  // Cancel autofill
  http.post(`${API_BASE}/fill/cancel/:taskId`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      task_id: params.taskId,
      state_saved: true,
      state_path: `/tmp/state-${params.taskId}.json.gz`,
    });
  }),

  // Resume autofill
  http.post(`${API_BASE}/fill/resume`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      task_id: `test-resume-${Date.now()}`,
      progress_url: '/api/progress/test-resume-123',
      resumed_from: body.state_path,
    }, { status: 202 });
  }),

  // Get saved state
  http.get(`${API_BASE}/fill/state/:taskId`, ({ params }) => {
    return HttpResponse.json({
      task_id: params.taskId,
      slots_filled: 25,
      total_slots: 50,
      progress: 50,
      timestamp: new Date().toISOString(),
    });
  }),

  // Delete saved state
  http.delete(`${API_BASE}/fill/state/:taskId`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      task_id: params.taskId,
      deleted: true,
    });
  }),

  // List saved states
  http.get(`${API_BASE}/fill/states`, () => {
    return HttpResponse.json({
      states: [
        {
          task_id: 'state-1',
          slots_filled: 30,
          total_slots: 50,
          age_hours: 2,
        },
      ],
    });
  }),

  // Cleanup old states
  http.post(`${API_BASE}/fill/states/cleanup`, () => {
    return HttpResponse.json({
      deleted_count: 5,
      freed_mb: 12.5,
    });
  }),

  // Edit summary
  http.post(`${API_BASE}/fill/edit-summary`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      edits: {
        added: 3,
        removed: 1,
        changed: 2,
      },
      conflicts: [],
      warnings: [],
    });
  }),

  // Progress stream (SSE)
  http.get(`${API_BASE}/progress/:taskId`, ({ params }) => {
    // Return SSE-formatted data
    const messages = [
      { type: 'start', progress: 0, message: 'Starting...' },
      { type: 'progress', progress: 50, message: 'Filling slots...' },
      { type: 'complete', progress: 100, message: 'Complete', success: true },
    ];

    const sseData = messages.map(msg =>
      `data: ${JSON.stringify(msg)}\n\n`
    ).join('');

    return new HttpResponse(sseData, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  }),

  // Validate grid
  http.post(`${API_BASE}/grid/validate`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      valid: true,
      word_count: 42,
      black_square_percentage: 15.5,
      errors: [],
      warnings: [],
    });
  }),

  // Grid file import (#114). Stands in for `crossword import-grid` on a well-formed file: the
  // file's size and grid ('' read as '.'), and its `clues` exactly when the key is present. The
  // CLI's refusals are pinned by the CLI and route tests; a test that needs one overrides this.
  // The live fill check runs half a second after every edit: by default it finds nothing.
  http.post(`${API_BASE}/grid/check-fill`, () =>
    HttpResponse.json({ success: true, refuted: false, entry: null })
  ),

  // The assistant's next-step line, read while its panel is open: by default the one step with no button.
  http.post(`${API_BASE}/assistant/next-step`, () =>
    HttpResponse.json({
      step: 'theme',
      text: 'Next: a theme. Add its entries under Theme, or start on the black squares.',
      note: null,
    })
  ),

  // The ranked words of an entry: none, unless a test says otherwise
  http.post(`${API_BASE}/grid/rank-words`, () =>
    HttpResponse.json({ success: true, entry: null, refuted: false, dead_entry: null, total: 0, words: [], next: null })
  ),

  http.post(`${API_BASE}/grid/import`, async ({ request }) => {
    const { text } = await request.json();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return HttpResponse.json(
        { error: { code: 'INVALID_GRID', message: `Invalid JSON: ${e.message}` } },
        { status: 400 }
      );
    }
    const reply = {
      size: data.size,
      grid: data.grid.map((row) => row.map((cell) => (cell === '' ? '.' : cell))),
    };
    if ('clues' in data) reply.clues = data.clues;
    // Milestone 1, Task 2: the route answers with the file's `theme` exactly when the file has the key.
    if ('theme' in data) reply.theme = data.theme;
    return HttpResponse.json(reply);
  }),

  // Grid file export (#114). Stands in for `crossword export --format json -o -`: the document
  // in the CLI's key order. `numbering` is left empty here; the CLI tests pin its values.
  http.post(`${API_BASE}/grid/export`, async ({ request }) => {
    const body = await request.json();
    const { size, grid, clues } = body;
    // Milestone 1, Task 2: `theme` is written last, and only when the request had the key.
    const doc = { size, grid, numbering: {}, clues: clues ?? {}, ...('theme' in body ? { theme: body.theme } : {}) };
    const content = `${JSON.stringify(doc, null, 2)}\n`;
    return HttpResponse.json({ content });
  }),

  // Theme placement suggestions
  http.post(`${API_BASE}/theme/suggest-placements`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      placements: [
        {
          word: 'BIRTHDAY',
          row: 0,
          col: 0,
          direction: 'across',
          score: 90,
          conflicts: [],
        },
      ],
    });
  }),

  // Apply theme placement
  http.post(`${API_BASE}/theme/apply-placement`, async ({ request }) => {
    const body = await request.json();
    return HttpResponse.json({
      success: true,
      grid: body.grid, // Return grid with theme word
      word: body.word,
      locked_cells: 8,
    });
  }),

  // List wordlists (real backend items carry a `key` used for selection)
  http.get(`${API_BASE}/wordlists`, () => {
    return HttpResponse.json({
      wordlists: [
        {
          key: 'comprehensive',
          name: 'Comprehensive',
          category: 'uncategorized',
          word_count: 44024,
          description: 'Comprehensive word list',
        },
        {
          key: 'themed/foreign_words',
          name: 'Foreign Words',
          category: 'themed',
          word_count: 5749,
          description: 'Themed words',
        },
        {
          key: 'custom/my_words',
          name: 'My Words',
          category: 'custom',
          word_count: 120,
          description: 'Custom user wordlist',
        },
      ],
    });
  }),

  // Clue check (clue_routes.check_clues): no CLI statuses, so callers keep the browser's own.
  http.post(`${API_BASE}/clues/check`, () => HttpResponse.json({ success: true, statuses: {} })),

  // Theme report (theme_routes, `ThemeReportResponse` in docs/api/openapi.yaml): an entry set
  // aside is `aside`, one marked centre is `centre` and every other one an orphan, so a test that needs
  // another status overrides this with `server.use`.
  http.post(`${API_BASE}/theme/report`, async ({ request }) => {
    const body = await request.json();
    const theme = body.theme || {};
    const entries = (theme.entries || []).map((e, index) => {
      const normalized = String(e.text).toUpperCase().replace(/[^A-Z]/g, '');
      const aside = e.aside === true;
      return {
        index,
        text: e.text,
        normalized,
        length: normalized.length,
        centre: e.centre === true,
        revealer: e.revealer === true,
        aside,
        status: aside ? 'aside' : e.centre === true ? 'centre' : 'orphan',
      };
    });
    const orphans = entries.filter((e) => e.status === 'orphan');
    const byLength = new Map();
    orphans.forEach((e) => byLength.set(e.length, [...(byLength.get(e.length) || []), e.index]));
    const centred = entries.find((e) => e.centre);
    return HttpResponse.json({
      success: true,
      size: body.size,
      title: theme.title ?? null,
      entries,
      lengths: [...byLength.entries()]
        .sort(([a], [b]) => a - b)
        .map(([length, indexes]) => ({ length, indexes })),
      orphans: orphans.map((e) => e.index),
      centre: centred
        ? {
            index: centred.index,
            fits: centred.status === 'centre' && body.size % 2 === 1 && centred.length % 2 === 1,
          }
        : null,
      theme_size: {
        entries: entries.filter((e) => e.status !== 'aside').length,
        letters: entries.filter((e) => e.status !== 'aside').reduce((sum, e) => sum + e.length, 0),
        guides: [],
      },
    });
  }),

  // The theme list file (theme_routes.write_theme_list): never answered. A name answered would be stored in
  // the set of every test that holds one, and leave its document unsaved; a test of the file gives its own.
  http.put(`${API_BASE}/theme/list`, () => new Promise(() => {})),

  // The partner slot (theme_routes.partner): no entry faces the word, unless a test says otherwise
  http.post(`${API_BASE}/theme/partner`, () =>
    HttpResponse.json({ success: true, word: '', place: null, entries: [] })
  ),

  // The entries the grid reads (theme_routes, `theme placed`): none, unless a test says otherwise
  http.post(`${API_BASE}/theme/placed`, () => HttpResponse.json({ success: true, on_grid: [], places: [] })),

  // Short entries beside added black squares (theme_routes.short_entries): none.
  http.post(`${API_BASE}/theme/short-entries`, () => HttpResponse.json({ short_entries: [] })),

  // The static /wordlists/search and /wordlists/import routes come before the /wordlists/:name+
  // handlers: MSW answers with the first match, so `:name` took "search" and "import" as list
  // names (audit S6-1). `:name+` also matches a nested key such as custom/my_words, as Flask's
  // <path:name> does; a plain `:name` stops at the slash, so those requests reached the network.
  // Search wordlists
  http.post(`${API_BASE}/wordlists/search`, () => {
    return HttpResponse.json({
      results: [
        { word: 'CAT', source: 'comprehensive', score: 95 },
      ],
    });
  }),

  // Import wordlist
  http.post(`${API_BASE}/wordlists/import`, async ({ request }) => {
    const body = await request.json();
    if (body.dry_run) return HttpResponse.json({ words: [{ word: 'CAT', score: 50 }], skipped: [] });
    // The key the list is stored and ticked under, not the bare name.
    return HttpResponse.json({
      message: 'Wordlist imported successfully',
      name: `${body.category || 'imports'}/${body.name}`,
      word_count: 100,
    }, { status: 201 });
  }),
  // The verdict routes, ahead of the `:name+` handlers that would take them for list names. The answers are
  // those of an install with no verdicts file.
  http.get(`${API_BASE}/wordlists/verdicts`, () => HttpResponse.json({ success: true, verdicts: [] })),
  http.post(`${API_BASE}/wordlists/verdicts`, async ({ request }) =>
    HttpResponse.json({ success: true, verdicts: [await request.json()] })
  ),
  http.delete(`${API_BASE}/wordlists/verdicts/:word`, () => HttpResponse.json({ success: true, verdicts: [] })),

  // Get wordlist
  http.get(`${API_BASE}/wordlists/:name+`, ({ params }) => {
    return HttpResponse.json({
      name: wordlistName(params),
      words: ['CAT', 'DOG', 'BIRD'],
      word_count: 3,
      category: 'core',
    });
  }),

  // Create wordlist
  http.post(`${API_BASE}/wordlists/:name+`, async ({ params, request }) => {
    const body = await request.json();
    return HttpResponse.json({
      success: true,
      name: wordlistName(params),
      word_count: body.words?.length || 0,
    }, { status: 201 });
  }),

  // Update wordlist
  http.put(`${API_BASE}/wordlists/:name+`, async ({ params, request }) => {
    const body = await request.json();
    return HttpResponse.json({
      success: true,
      name: wordlistName(params),
      word_count: 100,
    });
  }),

  // Delete wordlist
  http.delete(`${API_BASE}/wordlists/:name+`, ({ params }) => {
    return HttpResponse.json({
      success: true,
      name: wordlistName(params),
      deleted: true,
    });
  }),

];

/**
 * Create MSW server instance
 */
export const server = setupServer(...handlers);

/**
 * Helper to add custom handlers in tests
 */
export function mockApiEndpoint(method, path, response, status = 200) {
  const fullPath = path.startsWith('http') ? path : `${API_BASE}${path}`;

  const httpMethod = http[method.toLowerCase()];
  if (!httpMethod) {
    throw new Error(`Invalid HTTP method: ${method}`);
  }

  server.use(
    httpMethod(fullPath, () => {
      return HttpResponse.json(response, { status });
    })
  );
}

/**
 * Helper to simulate API errors
 */
export function mockApiError(method, path, status = 500, message = 'Internal Server Error') {
  const fullPath = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const httpMethod = http[method.toLowerCase()];

  server.use(
    httpMethod(fullPath, () => {
      return HttpResponse.json(
        { error: message, code: status },
        { status }
      );
    })
  );
}

export default { server, handlers, mockApiEndpoint, mockApiError };
