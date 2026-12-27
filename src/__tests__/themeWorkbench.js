/**
 * Shared test support for Task 10 (milestone-1 spec, section 6: the theme workbench). Not a test
 * file: `ThemeWordsPanel.test.jsx` and the `App.theme*.test.jsx` files import it.
 *
 *  - `reportFor` builds what the CLI's `theme report` answers for a request body, with a status table
 *    the test writes by hand (the default msw handler answers `orphan` for every entry).
 *  - `routeReport` and `routePlacements` install msw routes that record every request body in order
 *    and answer through a function the test gives, which may hold the answer on a deferred.
 *  - `routeImport` does the same for `/api/grid/import`, the check that reads a JSON file chosen under
 *    the theme panel's From file; `importAnswer` and `refusedImport` build its answers.
 *  - `holdFileReads` replaces the global `FileReader` with one whose read ends only when the test
 *    says so, so a late read can be staged (Decision 31).
 */
import { vi } from 'vitest';
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from './fixtures/apiMocks';

export const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

/** A set of one `{ text }` entry per text, as the add operation of Task 8 builds one from null. */
export const setOf = (...texts) => ({ entries: texts.map((text) => ({ text })) });

const gridForm = (text) => String(text).toUpperCase().replace(/[^A-Z]/g, '');

/**
 * The CLI's `theme report` answer (`ThemeReportResponse` in docs/api/openapi.yaml) for a request
 * body `{ size, theme }`. `statuses` maps an entry's text, or its index, to a status; an entry it
 * does not name is `aside` when set aside, `centre` when marked centre, else `orphan`. `fits` is
 * the report's `centre.fits`. As the CLI does, `lengths` and `orphans` list only entries whose
 * status is `orphan` or `paired` (orphans: `orphan` alone), so a test that names a status gets
 * a report that agrees with it. `theme_size` counts the entries whose status is `orphan`, `paired` or
 * `centre` and their letters; `guides` is the list a test gives, by default GUIDES.
 */
export const GUIDES = [
  { source: 'Berry', says: 'at least 3 entries, at least 39 to 40 letters' },
  { source: 'Universal', says: 'mostly 4 or 5 entries' },
];

export function reportFor(body, { statuses = {}, fits = true, guides = GUIDES } = {}) {
  const theme = body.theme || {};
  const entries = (theme.entries || []).map((e, index) => {
    const aside = e.aside === true;
    const centre = e.centre === true;
    const normalized = gridForm(e.text);
    // As the CLI's status table: a set-aside entry is `aside` first, whatever else is said of it.
    const status = aside ? 'aside' : statuses[index] ?? statuses[e.text] ?? (centre ? 'centre' : 'orphan');
    return {
      index,
      text: e.text,
      normalized,
      length: normalized.length,
      centre,
      revealer: e.revealer === true,
      aside,
      status,
    };
  });
  const byLength = new Map();
  entries
    .filter((e) => e.status === 'orphan' || e.status === 'paired')
    .forEach((e) => byLength.set(e.length, [...(byLength.get(e.length) || []), e.index]));
  const centred = entries.find((e) => e.centre);
  const counted = entries.filter((e) => ['orphan', 'paired', 'centre'].includes(e.status));
  return {
    success: true,
    size: body.size,
    title: theme.title ?? null,
    entries,
    lengths: [...byLength.entries()]
      .sort(([a], [b]) => a - b)
      .map(([length, indexes]) => ({ length, indexes })),
    orphans: entries.filter((e) => e.status === 'orphan').map((e) => e.index),
    centre: centred ? { index: centred.index, fits } : null,
    theme_size: { entries: counted.length, letters: counted.reduce((sum, e) => sum + e.length, 0), guides },
  };
}

/** The texts of the entries a report request carried, in order. */
export const textsOf = (body) => ((body.theme && body.theme.entries) || []).map((e) => e.text);

const asResponse = (result) => (result instanceof Response ? result : HttpResponse.json(result));

/**
 * Route `/api/theme/report`. Each request body is recorded, in order, as `{ body, at }` (`at` is
 * `Date.now()` when the request arrived). `respond(body, n)` answers the n-th request (0-based) with
 * a plain object (a 200 JSON body), a `Response`, or a promise of either; it defaults to `reportFor`.
 * With `log` (an array), the route also pushes `'report'` when a request arrives, so a test can read
 * the order of reports and placement requests.
 */
export function routeReport(respond = (body) => reportFor(body), log = null) {
  const calls = [];
  server.use(
    http.post('/api/theme/report', async ({ request }) => {
      const body = await request.json();
      const n = calls.push({ body, at: Date.now() }) - 1;
      if (log) log.push('report');
      return asResponse(await respond(body, n));
    })
  );
  return calls;
}

/**
 * Route `/api/theme/placed`. Each request's body is recorded, in order, as `{ body, at }`;
 * `respond(body, n)` answers like `routeReport`'s, by default that no entry is on the grid.
 */
export function routePlaced(respond = () => ({ success: true, on_grid: [], places: [] })) {
  const calls = [];
  server.use(
    http.post('/api/theme/placed', async ({ request }) => {
      const body = await request.json();
      const n = calls.push({ body, at: Date.now() }) - 1;
      return asResponse(await respond(body, n));
    })
  );
  return calls;
}

/** One suggestion per word, so what a panel shows says which list it was asked about. */
export const suggestionsFor = (words) =>
  words.map((word) => ({
    word,
    length: word.length,
    suggestions: [{ word, row: 0, col: 0, direction: 'across', score: 90, reasoning: `Fits ${word}` }],
  }));

/** The grid forms a placement request asks about, in order: none set aside, repeated, under 3 letters or too long. */
export const askedWords = (body) => {
  const kept = ((body.theme && body.theme.entries) || []).filter((e) => e.aside !== true);
  return [...new Set(kept.map((e) => gridForm(e.text)))].filter((word) => word.length >= 3 && word.length <= body.size);
};

/**
 * Route `/api/theme/suggest-placements`. Each request's body is recorded, in order, as
 * `{ body, at }`; `respond(body, n)` answers like `routeReport`'s, by default with
 * `suggestionsFor(askedWords(body))`.
 */
export function routePlacements(
  respond = (body) => ({ suggestions: suggestionsFor(askedWords(body)) }),
  log = null
) {
  const calls = [];
  server.use(
    http.post('/api/theme/suggest-placements', async ({ request }) => {
      const body = await request.json();
      const n = calls.push({ body, at: Date.now() }) - 1;
      if (log) log.push('placement');
      return asResponse(await respond(body, n));
    })
  );
  return calls;
}

/** What the placement route answers when `crossword theme suggest` runs out of time. */
export const timedOutPlacement = () =>
  HttpResponse.json({ error: { code: 'TIMEOUT', message: 'Finding placements timed out' } }, { status: 504 });

/**
 * The CLI's answer to an import: `{size, grid}` (rows of single characters, '.' empty), and `theme`,
 * `clues` and `theme_cells` when given.
 */
export const importAnswer = ({ size = 3, grid, ...rest } = {}) => ({
  size,
  grid: grid ?? Array.from({ length: size }, () => Array(size).fill('.')),
  ...rest,
});

/** The route's answer when the import refuses a file (400 `INVALID_GRID`), or fails in another way. */
export const refusedImport = (message, { code = 'INVALID_GRID', status = 400 } = {}) =>
  HttpResponse.json({ error: { code, message } }, { status });

/**
 * Route `/api/grid/import`. Each request's body is recorded, in order, as `{ body, at }`;
 * `respond(body, n)` answers like `routeReport`'s, by default with a file that holds no theme.
 */
export function routeImport(respond = () => importAnswer()) {
  const calls = [];
  server.use(
    http.post('/api/grid/import', async ({ request }) => {
      const body = await request.json();
      const n = calls.push({ body, at: Date.now() }) - 1;
      return asResponse(await respond(body, n));
    })
  );
  return calls;
}

/**
 * Replace the global `FileReader` with one whose read never ends by itself. `finish(i, text)` ends
 * the i-th read with `text`: it sets `result` and calls `onload({ target: reader })`. Restore with
 * `vi.unstubAllGlobals()` (`vi.restoreAllMocks()` does not).
 */
export function holdFileReads() {
  const readers = [];
  class HeldFileReader {
    constructor() {
      this.onload = null;
      this.onerror = null;
      this.result = null;
      readers.push(this);
    }
    readAsText(file) {
      this.file = file;
    }
  }
  vi.stubGlobal('FileReader', HeldFileReader);
  return {
    readers,
    finish: (i, text) =>
      act(async () => {
        const reader = readers[i];
        reader.result = text;
        reader.onload({ target: reader });
      }),
  };
}
