/**
 * API client. Only this folder may call fetch / EventSource: this module, and assistant.js for the
 * one answer that is a stream.
 * Every function corresponds to a real backend endpoint (see the plan's
 * "Authoritative endpoint contracts" table). Each returns parsed JSON or
 * throws `ApiError{status, code, message, details}`.
 *
 * All URL literals and payload shapes live in this folder and nowhere else.
 */

export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(message || '');
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Drop keys whose value is `undefined` so optional fields aren't serialized. */
export function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Rule 2: unparseable/empty body is swallowed to {} — never throws on parse. */
export async function parseBody(response) {
  try {
    const text = await response.text();
    if (!text) return {};
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/**
 * Normalize an error response into an ApiError.
 * Rule 3: flat-string (`{error:"msg"}`) and envelope (`{error:{code,message}}`)
 *         bodies both yield a coherent ApiError.
 * Rule 4: non-envelope code synthesis — 409 -> "UNSOLVABLE_EDITS", else "HTTP_<status>".
 * Rule 5: `details` precedence chain — top-level `data.details`, else nested
 *         `err.details`, else `data.conflicts` (the apply-placement 400 shape,
 *         which has no `details` key of its own), else `{skipped, reasons}`
 *         when `data.reasons` is present (the word-list import 400). Whichever
 *         is present first wins; the others are never consulted.
 */
export function normalizeError(status, data) {
  const body = data || {};
  const err = body.error;
  let code;
  let message;
  let details = body.details; // top-level first (rule 5)

  if (err && typeof err === 'object') {
    code = err.code;
    message = err.message;
    if (details === undefined) details = err.details; // nested fallback (rule 5)
  } else if (typeof err === 'string') {
    message = err;
  }

  if (details === undefined) details = body.conflicts; // conflicts channel (rule 5)

  // Import "No valid words found" 400: skipped count + per-reason counts have no
  // `details` key of their own either.
  if (details === undefined && body.reasons !== undefined) {
    details = { skipped: body.skipped, reasons: body.reasons };
  }

  if (!code) {
    code = status === 409 ? 'UNSOLVABLE_EDITS' : `HTTP_${status}`; // rule 4
  }

  return new ApiError({ status, code, message, details });
}

/** Core request. `body === undefined` -> no body, no Content-Type header. */
async function request(method, path, body, { signal } = {}) {
  const opts = { method, ...(signal ? { signal } : {}) };
  if (body !== undefined) {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, opts);
  } catch (e) {
    // Rule 1: network failure (fetch rejects)
    throw new ApiError({
      status: 0,
      code: 'NETWORK',
      message: (e && e.message) || 'Network request failed',
    });
  }

  const data = await parseBody(response);
  if (!response.ok) throw normalizeError(response.status, data);
  return data;
}

const get = (path) => request('GET', path);
const post = (path, body, options) => request('POST', path, body, options);
const put = (path, body, options) => request('PUT', path, body, options);
const del = (path, options) => request('DELETE', path, undefined, options);

// Longer than the backend's own limit on the command it runs before it writes a verdict (`normalize` in
// cli_adapter.py), so that a change given up here is not written after the next one.
export const VERDICT_LIMIT_MS = 10000;

// Likewise longer than the backend's limit on `crossword theme list-file` (60 s): a write given up here has ended.
const THEME_LIST_LIMIT_MS = 65000;

/** The answer of `send(signal)`, or an ApiError `TIMEOUT` once `limitMs` have passed without all of it. */
async function withinLimit(limitMs, send) {
  const controller = new AbortController();
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new ApiError({ status: 0, code: 'TIMEOUT', message: `No answer after ${limitMs / 1000} seconds` }));
      controller.abort();
    }, limitMs);
  });
  try {
    return await Promise.race([send(controller.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

// The Interfaces block is the single binding reference for exported names.
// One contracts-table row is intentionally NOT surfaced here (no consumer in
// M1; the name would be invented): constraintsImpact (/api/constraints/impact).
// Add when a task needs it.
export const api = {
  /** GET /api/health — returns the body even on 503 (rule 6: degraded is data). */
  async health() {
    let response;
    try {
      response = await fetch('/api/health');
    } catch (e) {
      throw new ApiError({
        status: 0,
        code: 'NETWORK',
        message: (e && e.message) || 'Network request failed',
      });
    }
    return parseBody(response);
  },

  // ---- grid numbering / validation ----
  numberGrid({ size, grid }) {
    return post('/api/number', clean({ size, grid }));
  },

  // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.6: clue validation goes through the
  // CLI. `clean()` drops only `undefined`, so `clues: {}` and `clues: null` are sent.
  checkClues({ size, grid, clues }) {
    return post('/api/clues/check', clean({ size, grid, clues }));
  },

  // #114: the CLI owns the grid file. Import sends the file's text unparsed; export returns
  // `{ content }`, the file's text as the CLI wrote it.
  importGrid({ text }) {
    return post('/api/grid/import', { text });
  },

  // Decision 6 (milestone-1 spec, section 3): `theme` is sent when the document has a set; `clean()`
  // drops an `undefined`, so no key goes out otherwise.
  // `theme_cells`, the theme marks, likewise (novice-readiness spec 0.2.35, section 3.10).
  // `format` 'html' asks for a printable page, with `solution` picking which.
  exportGrid({ size, grid, clues, theme, theme_cells, format, solution }) {
    return post('/api/grid/export', clean({ size, grid, clues, theme, theme_cells, format, solution }));
  },

  validateGrid({ grid, gridSize, symmetry }) {
    return post('/api/grid/validate', clean({ grid, grid_size: gridSize, symmetry }));
  },

  // ---- pattern search ----
  searchPattern({ pattern, wordlists, maxResults = 40, algorithm = 'trie' }) {
    return post('/api/pattern', {
      pattern,
      wordlists: wordlists || ['comprehensive'],
      max_results: maxResults,
      algorithm,
    });
  },

  /**
   * Asynchronous pattern search: returns { task_id, progress_url } and streams
   * results over SSE. NOT interchangeable with searchPattern above, which posts
   * to the synchronous /api/pattern and returns results directly.
   */
  startPatternSearch({ pattern, wordlists, maxResults = 50, algorithm = 'regex' }) {
    return post('/api/pattern/with-progress', {
      pattern,
      wordlists: wordlists || ['comprehensive'],
      max_results: maxResults,
      algorithm,
    });
  },

  // ---- autofill lifecycle ----
  // options carries REAL fill fields (size, grid, wordlists, timeout, ...).
  // resumeTaskId (Task 15) maps to resume_task_id.
  startFill(options = {}) {
    const { resumeTaskId, ...rest } = options;
    return post('/api/fill/with-progress', clean({ ...rest, resume_task_id: resumeTaskId }));
  },

  /** SSE. No named server events — uses the onmessage property handler. */
  openProgress(taskId, { onEvent, onError } = {}) {
    const source = new EventSource('/api/progress/' + taskId);
    source.onmessage = (e) => {
      if (!onEvent) return;
      let parsed;
      try {
        parsed = JSON.parse(e.data);
      } catch {
        return; // ignore non-JSON data lines
      }
      onEvent(parsed);
    };
    source.onerror = (e) => {
      if (onError) onError(e);
    };
    let closed = false;
    return {
      close() {
        if (closed) return;
        closed = true;
        source.close();
      },
    };
  },

  pauseFill(taskId) {
    return post('/api/fill/pause/' + taskId);
  },

  cancelFill(taskId) {
    return post('/api/fill/cancel/' + taskId);
  },

  resumeFill({ taskId, editedGrid, options }) {
    return post(
      '/api/fill/resume',
      clean({ task_id: taskId, edited_grid: editedGrid, options })
    );
  },

  getFillState(taskId) {
    return get('/api/fill/state/' + taskId);
  },

  listFillStates(maxAgeDays) {
    const q = maxAgeDays !== undefined ? `?max_age_days=${maxAgeDays}` : '';
    return get('/api/fill/states' + q);
  },

  deleteFillState(taskId) {
    return del('/api/fill/state/' + taskId);
  },

  cleanupFillStates(maxAgeDays = 7) {
    return post('/api/fill/states/cleanup', { max_age_days: maxAgeDays });
  },

  editSummary({ taskId, editedGrid }) {
    return post('/api/fill/edit-summary', { task_id: taskId, edited_grid: editedGrid });
  },

  // ---- verify / clean ----
  verifyWords({ grid, size, wordlists }) {
    return post('/api/grid/verify-words', clean({ grid, size, wordlists }));
  },

  // The review (docs/specs/CLI_SPEC.md, `review`): the finished entries, worst first, the repeated words
  // and the obscure crossings. `theme`, the document's set, marks its entries; it is left out when there is none.
  reviewGrid({ grid, size, wordlists, theme }) {
    return post('/api/grid/review', clean({ grid, size, wordlists, theme }));
  },

  // The live fill check: `refuted: false` means no dead end was found, never "fillable".
  // `takeBack` also asks for the placed words whose removal would free the grid (`take_back`
  // in the answer); it costs one more check per placed word, so it is a question of its own.
  // `freeSquares`, asked with it, adds the squares that would free the grid if they were black.
  // `lettersAt`, an empty square as [row, col], asks for the letters it can hold; up to 26 checks more.
  // `minScore` counts only the words scoring that or more; `anyScoreUpTo` makes the entries of that many
  // letters or fewer count every word. `null` and `undefined` send nothing. `written`, the squares written
  // since the grid had no dead end as [row, col, letter before], asks which of them made it. `corners`
  // also searches each corner for a fill of its own.
  checkFill({ grid, size, wordlists, takeBack, freeSquares, lettersAt, minScore, anyScoreUpTo, written, corners }) {
    return post(
      '/api/grid/check-fill',
      clean({
        grid,
        size,
        wordlists,
        take_back: takeBack ? true : undefined,
        free_squares: freeSquares ? true : undefined,
        letters_at: lettersAt,
        min_score: minScore ?? undefined,
        any_score_up_to: anyScoreUpTo ?? undefined,
        written,
        corners: corners ? true : undefined,
      })
    );
  },

  // The words that fit the entry running `direction` through (row, col), best first, a page at a time
  // from `offset`. `dropBlocking` tries each word and leaves out the ones no fill could follow; only words
  // tried within the time are listed, `not_tried` counting the rest. With `theme`, the set's words that fit
  // come first, marked `theme`.
  rankWords({ grid, size, wordlists, row, col, direction, offset, dropBlocking, theme, minScore, anyScoreUpTo }) {
    return post(
      '/api/grid/rank-words',
      clean({
        grid,
        size,
        wordlists,
        row,
        col,
        direction,
        offset,
        drop_blocking: dropBlocking ? true : undefined,
        theme,
        min_score: minScore ?? undefined,
        any_score_up_to: anyScoreUpTo ?? undefined,
      })
    );
  },

  // The words of one entry that have a fill of a marked area behind them (`differ_in_words`), with the fills.
  // `cells` is the area's empty squares as [row, col] pairs; `differIn` the entry, as the row, the column and the
  // direction it starts with. The search takes up to ten seconds; aborting `signal` drops the request.
  searchArea({ grid, size, wordlists, cells, differIn, minScore, anyScoreUpTo }, { signal } = {}) {
    return post(
      '/api/fill/search-area',
      clean({
        grid,
        size,
        wordlists,
        cells,
        differ_in: differIn,
        min_score: minScore ?? undefined,
        any_score_up_to: anyScoreUpTo ?? undefined,
      }),
      { signal }
    );
  },

  // One area of the grid filled a few ways (plan of 2026-12-18, item B). Answers at once with
  // `{ task_id, progress_url, ceiling_seconds }`: each alternative then arrives on the task's stream
  // (`openProgress`) as a running event with `data.alternative`, and `cancelFill` ends the command.
  // Every letter of `grid` is held, so the grid goes as it is.
  startAreaFill({ grid, size, wordlists, cells, minScore, algorithm }) {
    return post(
      '/api/grid/fill-area/with-progress',
      clean({ grid, size, wordlists, cells, min_score: minScore, algorithm })
    );
  },

  // `wordlists` is not optional in practice: omitting it makes the backend
  // validate against the default list (comprehensive) alone, while verifyWords
  // validates against the ones passed here. Clean would then spare words that the grid
  // is painting red (present in a raw/ list, a themed list, ...), leaving red
  // cells behind after a "successful" clean. Pass the same selection to both.
  cleanGrid({ grid, size, wordlists }) {
    return post('/api/grid/clean', clean({ grid, size, wordlists }));
  },

  normalize(text) {
    return post('/api/normalize', { text });
  },

  // ---- wordlists ----
  getWordlists() {
    return get('/api/wordlists');
  },

  getWordlist(name, { stats } = {}) {
    return get('/api/wordlists/' + name + (stats ? '?stats=true' : ''));
  },

  updateWordlist(name, body) {
    return put('/api/wordlists/' + name, body);
  },

  deleteWordlist(name) {
    return del('/api/wordlists/' + name);
  },

  importWordlist({ name, content, category, metadata, dryRun }) {
    return post(
      '/api/wordlists/import',
      clean({ name, content, category, metadata, dry_run: dryRun })
    );
  },

  searchWordlists({ pattern, wordlists }) {
    return post('/api/wordlists/search', clean({ pattern, wordlists }));
  },

  // ---- verdicts ----
  // `My verdicts`, his own list of `WORD;N` lines: each call answers `{ success, verdicts }`, all the lines
  // after it. A score of 0 means the word is never offered. The two changes go through `changeVerdicts`
  // (verdictChanges.js); one that ends with `TIMEOUT` may still have been written.
  getVerdicts() {
    return get('/api/wordlists/verdicts');
  },

  setVerdict({ word, score }) {
    return withinLimit(VERDICT_LIMIT_MS, (signal) => post('/api/wordlists/verdicts', { word, score }, { signal }));
  },

  removeVerdict(word) {
    return withinLimit(VERDICT_LIMIT_MS, (signal) => del('/api/wordlists/verdicts/' + encodeURIComponent(word), { signal }));
  },

  // ---- theme ----
  // Places for the entries of the set that can go on the grid (`crossword theme suggest`).
  themeSuggestPlacements({ grid, size, theme, maxSuggestions = 3 }) {
    return post('/api/theme/suggest-placements', { grid, size, theme, max_suggestions: maxSuggestions });
  },

  // `mirrorEnds`: the black squares that stand at the word's ends already get their mirror squares too.
  themeApplyPlacement({ grid, placement, mirrorEnds = false }) {
    return post('/api/theme/apply-placement', { grid, placement, ...(mirrorEnds && { mirror_ends: true }) });
  },

  // Decision 25 (milestone-1 spec, section 6): the report on `theme` for a document of `size`.
  themeReport({ size, theme }) {
    return post('/api/theme/report', { size, theme });
  },

  // Writes the set as a custom word list (`crossword theme list-file`) and answers the list's name, `{ list }`.
  // `saveName` is null for a grid never saved.
  writeThemeList({ size, theme, saveName }) {
    return withinLimit(THEME_LIST_LIMIT_MS, (signal) =>
      put('/api/theme/list', { size, theme, save_name: saveName }, { signal })
    );
  },

  // The place that faces the word at (row, col), and the entries of the set that fit there (`crossword theme partner`).
  themePartner({ grid, size, theme, row, col, direction }) {
    return post('/api/theme/partner', { grid, size, theme, row, col, direction });
  },

  // Which entries of the set are on the grid, by index (`crossword theme placed`).
  themePlaced({ grid, size, theme }) {
    return post('/api/theme/placed', { grid, size, theme });
  },

  // The theme entries not on the grid, each with the places it could go and what each place leaves
  // (`crossword theme fit`). `minScore` counts and flags with the words of that score or more; `anyScoreUpTo`
  // makes the entries of that many letters or fewer count every word. With `word` the answer is for that word
  // alone, whether or not `theme` has it, and each place says what the corners would still do.
  themeFit({ grid, size, theme, word, wordlists, minScore, anyScoreUpTo }) {
    return post(
      '/api/theme/fit',
      clean({ grid, size, theme, word, wordlists, min_score: minScore, any_score_up_to: anyScoreUpTo })
    );
  },

  // #111: the empty 1-2 cell entries beside `blackSquares` in the grid the panel kept.
  themeShortEntries({ grid, blackSquares }) {
    return post('/api/theme/short-entries', { grid, black_squares: blackSquares });
  },

  // ---- theme assistant ----
  // Section 4.2 (theme-assistant spec): `{ available, missing, commands }`. Its turns are in assistant.js.
  assistantStatus() {
    return get('/api/assistant/status');
  },

  // The next step of the construction as `{ step, text, note, steps }`, `note` null for the one step the assistant
  // is not asked about, `steps` the current step, the one after it and the theme pool. It comes from the CLI, so it
  // needs no key and sends nothing to Anthropic.
  nextStep({ grid, size, theme, wordlists, minScore, anyScoreUpTo }) {
    return post(
      '/api/assistant/next-step',
      clean({ grid, size, theme, wordlists, min_score: minScore, any_score_up_to: anyScoreUpTo })
    );
  },

  // ---- constraints ----
  getConstraints({ grid, wordlists }) {
    return post('/api/constraints', { grid, wordlists: wordlists || ['comprehensive'] });
  },
};
