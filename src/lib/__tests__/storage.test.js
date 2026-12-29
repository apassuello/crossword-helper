/**
 * Tests for storage — the async persistence transport the save machine reaches
 * through; saved grids are a newest-first list (novice-readiness spec 0.2.7
 * §3.4).
 *
 * The repo's setupTests.js replaces `global.localStorage` with a bag of
 * `vi.fn()` mocks (NOT jsdom's real Storage), so we back those mocks with a real
 * Map so round-trips persist, and override a single mock when a test needs a
 * quota failure.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import storage, {
  save,
  load,
  list,
  remove,
  holds,
  defaultName,
  formatStamp,
  SAVE_KEY,
  LEGACY_SAVE_KEY,
} from '../storage';

let store;
const T = (n) => new Date(Date.UTC(2026, 9, 1, 10, 0, n)).toISOString();
const g = [[{ letter: 'A' }]];
const readArray = () => JSON.parse(store.get(SAVE_KEY));
const legacyBlob = (extra) => JSON.stringify({ size: 5, grid: g, ...extra });

beforeEach(() => {
  store = new Map();
  localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 23, 14, 5, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('storage keys', () => {
  it('SAVE_KEY is the array key and LEGACY_SAVE_KEY the pre-6.5 single blob', () => {
    expect(SAVE_KEY).toBe('crossword_saved_grids');
    expect(LEGACY_SAVE_KEY).toBe('crossword_saved_grid');
  });

  it('the default export carries the whole API', () => {
    expect(Object.keys(storage).sort()).toEqual(
      [
        'LEGACY_SAVE_KEY', 'SAVE_KEY', 'defaultName', 'formatStamp', 'holds', 'list', 'load', 'remove', 'save', 'saveSync',
      ].sort()
    );
  });
});

describe('names', () => {
  it('formatStamp is YYYY-MM-DD HH:MM in local time', () => {
    expect(formatStamp(new Date(2026, 9, 3, 4, 5))).toBe('2026-10-03 04:05');
  });

  it('defaultName joins size, U+00D7 and the stamp', () => {
    const name = defaultName(15, new Date(2026, 9, 23, 14, 5));
    expect(name).toBe('15×15 2026-10-23 14:05');
    expect(name.codePointAt(2)).toBe(0x00d7);
  });
});

describe('list / load', () => {
  it('returns real Promises', () => {
    expect(typeof list().then).toBe('function');
    expect(typeof load().then).toBe('function');
  });

  it('empty storage: list() is [] and load() is null', async () => {
    await expect(list()).resolves.toEqual([]);
    await expect(load()).resolves.toBeNull();
  });

  it('corrupt array blob: list() is [] and load() is null, no throw', async () => {
    store.set(SAVE_KEY, '{ this is not valid json');
    await expect(list()).resolves.toEqual([]);
    await expect(load()).resolves.toBeNull();
  });

  it('a non-array blob reads as empty', async () => {
    store.set(SAVE_KEY, '{"id":"a"}');
    await expect(list()).resolves.toEqual([]);
  });

  it('list() is newest first and load() is the newest', async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 1)));
    await save({ id: 'a', size: 5, grid: g });
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 2)));
    await save({ id: 'b', size: 5, grid: g });
    expect((await list()).map((e) => e.id)).toEqual(['b', 'a']);
    expect((await load()).id).toBe('b');
  });

  describe('load(pred) falls back past entries the predicate refuses (#84)', () => {
    const bad = { id: 'bad', name: 'Broken', grid: null, size: 15, savedAt: T(2) };
    const good = { id: 'good', name: 'Older', grid: g, size: 5, savedAt: T(1) };
    const seedBadGood = () => store.set(SAVE_KEY, JSON.stringify([bad, good]));

    it('resolves the first entry, newest first, the predicate accepts', async () => {
      seedBadGood();
      await expect(load((e) => e.id === 'good')).resolves.toMatchObject({ id: 'good' });
    });

    it('resolves null when the predicate accepts none', async () => {
      store.set(SAVE_KEY, JSON.stringify([bad]));
      await expect(load(() => false)).resolves.toBeNull();
    });

    it('regression pin (passes before the fix): with no predicate the newest entry is returned unchanged', async () => {
      seedBadGood();
      await expect(load()).resolves.toMatchObject({ id: 'bad' });
    });

    it('an entry for which the predicate throws counts as not matching; the search continues', async () => {
      seedBadGood();
      await expect(
        load((e) => {
          if (e.id === 'bad') throw new Error('x');
          return true;
        })
      ).resolves.toMatchObject({ id: 'good' });
    });
  });
});

describe('save', () => {
  it('returns a real Promise', () => {
    const p = save({ id: 'g1', size: 5 });
    expect(typeof p.then).toBe('function');
    return p;
  });

  it('creates an entry under the default name and resolves its identity', async () => {
    const res = await save({ id: 'a', size: 15, grid: g });
    expect(res).toEqual({
      savedAt: new Date().toISOString(),
      id: 'a',
      name: `15×15 ${formatStamp(new Date())}`,
      forked: false,
      kept: null,
    });
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: 'a', size: 15, name: res.name, savedAt: res.savedAt });
  });

  it('writes a JSON array under the array key and not the legacy key', async () => {
    await save({ id: 'a', size: 15, grid: g, symmetryEnabled: true });
    expect(localStorage.setItem).toHaveBeenCalledWith(SAVE_KEY, expect.any(String));
    expect(readArray()[0]).toMatchObject({ id: 'a', size: 15, symmetryEnabled: true });
    expect(store.has(LEGACY_SAVE_KEY)).toBe(false);
  });

  it('upserts: keeps the stored name, refreshes savedAt, moves to front', async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 1)));
    await save({ id: 'a', size: 5, grid: g }, { name: 'Mine' });
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 2)));
    await save({ id: 'b', size: 5, grid: g });
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 3)));
    await save({ id: 'a', size: 5, grid: g, name: 'ignored' });
    const entries = await list();
    expect(entries.map((e) => e.id)).toEqual(['a', 'b']);
    expect(entries[0].name).toBe('Mine');
    expect(entries[0].savedAt).toBe(T(3));
  });

  it('opts.name renames the entry', async () => {
    await save({ id: 'a', size: 5, grid: g });
    await save({ id: 'a', size: 5, grid: g }, { name: 'Puzzle 1' });
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0].name).toBe('Puzzle 1');
  });

  it('replaceEntryId removes that entry in the same write', async () => {
    await save({ id: 'a', size: 5, grid: g });
    await save({ id: 'b', size: 5, grid: g });
    localStorage.setItem.mockClear();
    await save({ id: 'a', size: 5, grid: g }, { name: 'Other', replaceEntryId: 'b' });
    const entries = await list();
    expect(entries.map((e) => [e.id, e.name])).toEqual([['a', 'Other']]);
    expect(localStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it('REJECTS when setItem throws (quota / serialize failure)', async () => {
    const boom = new Error('QuotaExceededError');
    localStorage.setItem.mockImplementation(() => {
      throw boom;
    });
    await expect(save({ id: 'g1', size: 5 })).rejects.toBe(boom);
  });
});

describe('a save under a new name keeps the version it was saved from', () => {
  const g2 = [[{ letter: 'B' }]];

  it('writes the new name under a new id and leaves the named entry as it was', async () => {
    await save({ id: 'a', size: 5, grid: g }, { name: 'first try' });
    const res = await save({ id: 'a', size: 5, grid: g2 }, { name: 'second try' });
    expect(res.id).not.toBe('a');
    expect(res.name).toBe('second try');
    expect(res.forked).toBe(true);
    const entries = await list();
    expect(entries.map((e) => [e.id, e.name])).toEqual([
      [res.id, 'second try'],
      ['a', 'first try'],
    ]);
    expect(entries[0].grid).toEqual(g2);
    expect(entries[1].grid).toEqual(g);
  });

  it('the same name updates the entry in place', async () => {
    await save({ id: 'a', size: 5, grid: g }, { name: 'first try' });
    const res = await save({ id: 'a', size: 5, grid: g2 }, { name: 'first try' });
    expect(res).toMatchObject({ id: 'a', forked: false });
    const entries = await list();
    expect(entries.map((e) => [e.id, e.name])).toEqual([['a', 'first try']]);
    expect(entries[0].grid).toEqual(g2);
  });

  it('the first name of an entry that has only its automatic name renames it', async () => {
    await save({ id: 'a', size: 5, grid: g });
    const res = await save({ id: 'a', size: 5, grid: g2 }, { name: 'first try' });
    expect(res).toMatchObject({ id: 'a', name: 'first try', forked: false });
    expect((await list()).map((e) => e.id)).toEqual(['a']);
  });

  it('a name another entry holds replaces that entry, and the version it was saved from stays', async () => {
    await save({ id: 'a', size: 5, grid: g }, { name: 'first try' });
    await save({ id: 'b', size: 5, grid: g }, { name: 'other' });
    const res = await save({ id: 'a', size: 5, grid: g2 }, { name: 'other', replaceEntryId: 'b' });
    const entries = await list();
    expect(entries.map((e) => [e.id, e.name])).toEqual([
      [res.id, 'other'],
      ['a', 'first try'],
    ]);
  });

  it('an autosave after it writes to the new entry', async () => {
    await save({ id: 'a', size: 5, grid: g }, { name: 'first try' });
    const res = await save({ id: 'a', size: 5, grid: g2 }, { name: 'second try' });
    await save({ id: res.id, size: 5, grid: g }, { expectedSavedAt: res.savedAt });
    const entries = await list();
    expect(entries.map((e) => [e.id, e.name])).toEqual([
      [res.id, 'second try'],
      ['a', 'first try'],
    ]);
  });
});

describe('corrupt elements in the array key', () => {
  const valid = { id: 'a', name: 'A', size: 5, grid: g, savedAt: T(1) };
  const seed = () => store.set(SAVE_KEY, JSON.stringify([null, 5, valid]));

  it('list() returns only the valid entry and load() returns it', async () => {
    seed();
    expect((await list()).map((e) => e.id)).toEqual(['a']);
    expect((await load()).id).toBe('a');
  });

  it('an object without a string id is dropped too', async () => {
    store.set(SAVE_KEY, JSON.stringify([{ name: 'no id' }, { id: 7 }, 'x', valid]));
    expect((await list()).map((e) => e.id)).toEqual(['a']);
  });

  it('save writes back only valid entries', async () => {
    seed();
    await save({ id: 'b', size: 5, grid: g });
    expect(readArray().map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('remove writes back only valid entries', async () => {
    store.set(SAVE_KEY, JSON.stringify([null, 5, valid, { ...valid, id: 'c' }]));
    await remove('c');
    expect(readArray().map((e) => e.id)).toEqual(['a']);
  });
});

describe('remove', () => {
  it('removes the entry; an unknown id resolves and changes nothing', async () => {
    await save({ id: 'a', size: 5, grid: g });
    await remove('a');
    await expect(list()).resolves.toEqual([]);
    await save({ id: 'b', size: 5, grid: g });
    const before = store.get(SAVE_KEY);
    await expect(remove('zzz')).resolves.toBeUndefined();
    expect(store.get(SAVE_KEY)).toBe(before);
  });
});

describe('fork on a stale expectedSavedAt (S4)', () => {
  beforeEach(async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 1)));
    await save({ id: 'a', size: 5, grid: g }, { name: 'Mine' });
  });

  it('a mismatch writes a new entry named "<name> (copy)" and leaves the stored one alone', async () => {
    const stored = (await list())[0];
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 5)));
    const res = await save({ id: 'a', size: 5, grid: g }, { expectedSavedAt: T(0) });
    expect(res.forked).toBe(true);
    expect(res.id).not.toBe('a');
    expect(typeof res.id).toBe('string');
    expect(res.name).toBe('Mine (copy)');
    const entries = await list();
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.id === 'a')).toEqual(stored);
    expect(entries.find((e) => e.id === res.id)).toMatchObject({ name: 'Mine (copy)' });
  });

  it('a matching expectedSavedAt saves normally', async () => {
    const res = await save({ id: 'a', size: 5, grid: g }, { expectedSavedAt: T(1) });
    expect(res.forked).toBe(false);
    expect(res.id).toBe('a');
    expect(await list()).toHaveLength(1);
  });

  it('no stored entry for the id (deleted elsewhere) saves normally', async () => {
    const res = await save({ id: 'zz', size: 5, grid: g }, { expectedSavedAt: T(1) });
    expect(res.forked).toBe(false);
    expect(res.id).toBe('zz');
    expect(await list()).toHaveLength(2);
  });

  it('expectedSavedAt null skips the check', async () => {
    const res = await save({ id: 'a', size: 5, grid: g }, { expectedSavedAt: null });
    expect(res.forked).toBe(false);
  });
});

describe('legacy migration (§3.4, PD-6-G1)', () => {
  const blob = (extra) =>
    JSON.stringify({ id: 2, size: 5, grid: [[{ letter: 'Q' }]], ...extra });

  it('migrates the blob as "Saved grid", keeping its savedAt, then removes the legacy key', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0) }));
    const entries = await list();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ name: 'Saved grid', savedAt: T(0), size: 5 });
    expect(typeof entries[0].id).toBe('string');
    expect(localStorage.removeItem).toHaveBeenCalledWith(LEGACY_SAVE_KEY);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(false);
    expect(await list()).toHaveLength(1);
  });

  it('id and savedAt: the blob savedAt wins when it is a string', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0), timestamp: T(9) }));
    const [e] = await list();
    expect(e.savedAt).toBe(T(0));
    expect(e.id).toBe(`legacy-${T(0)}`);
  });

  it('id and savedAt: falls back to a string timestamp (the pre-save-machine shape)', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ timestamp: '2026-09-01T08:00:00.000Z' }));
    const [e] = await list();
    expect(e.savedAt).toBe('2026-09-01T08:00:00.000Z');
    expect(e.id).toBe('legacy-2026-09-01T08:00:00.000Z');
  });

  it('id and savedAt: falls back to the epoch when neither is a string', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: 5, timestamp: null }));
    const [e] = await list();
    expect(e.savedAt).toBe('1970-01-01T00:00:00.000Z');
    expect(e.id).toBe('legacy-1970-01-01T00:00:00.000Z');
  });

  it('a corrupt legacy blob is not migrated, not removed, and does not throw', async () => {
    store.set(LEGACY_SAVE_KEY, '{ nope');
    await expect(list()).resolves.toEqual([]);
    expect(store.get(LEGACY_SAVE_KEY)).toBe('{ nope');
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  it('is idempotent when the legacy key removal fails once', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0) }));
    localStorage.removeItem.mockImplementationOnce(() => {
      throw new Error('removeItem failed');
    });
    await list().catch(() => undefined);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(true);
    const second = await list();
    expect(second).toHaveLength(1);
    expect(readArray()).toHaveLength(1);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(false);
  });

  it('save() migrates in the same write and merges with the new entry', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0) }));
    await save({ id: 'a', size: 5, grid: g });
    expect(readArray().map((e) => e.id)).toEqual(['a', `legacy-${T(0)}`]);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(false);
  });

  it('save() whose array write fails rejects and leaves the legacy key in place', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0) }));
    localStorage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(save({ id: 'a', size: 5, grid: g })).rejects.toThrow('QuotaExceededError');
    expect(store.has(LEGACY_SAVE_KEY)).toBe(true);
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  it('list() whose array write fails keeps the legacy key and does not reject', async () => {
    store.set(LEGACY_SAVE_KEY, blob({ savedAt: T(0) }));
    localStorage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(list()).resolves.toBeInstanceOf(Array);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(true);
  });
});

describe('storage never throws on read (novice-readiness spec 0.2.8 §3.4, M1)', () => {
  it('getItem throwing SecurityError: list() resolves [] and load() resolves null', async () => {
    localStorage.getItem.mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    await expect(list()).resolves.toEqual([]);
    await expect(load()).resolves.toBeNull();
  });
});

describe('a fork during a named Save keeps the other entry (novice-readiness spec 0.2.8 §3.4, M2)', () => {
  it('does not remove replaceEntryId and names the fork "<chosen name> (copy)"', async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 1)));
    const a = await save({ id: 'A', size: 5, grid: g }, { name: 'Mine' });
    await save({ id: 'B', size: 5, grid: g }, { name: 'Other' });
    vi.setSystemTime(new Date(Date.UTC(2026, 9, 1, 10, 0, 9)));
    await save({ id: 'A', size: 5, grid: g }, {}); // another tab moved A's savedAt on
    const res = await save(
      { id: 'A', size: 5, grid: g },
      { name: 'Other', replaceEntryId: 'B', expectedSavedAt: a.savedAt }
    );
    expect(res.forked).toBe(true);
    expect(res.name).toBe('Other (copy)');
    const entries = await list();
    expect(entries.map((e) => e.id)).toContain('B');
    expect(entries.find((e) => e.id === 'B').name).toBe('Other');
    expect(entries.find((e) => e.id === res.id).name).toBe('Other (copy)');
    expect(entries.find((e) => e.id === 'A').name).toBe('Mine');
  });

  it('without a fork replaceEntryId still removes that entry', async () => {
    await save({ id: 'B', size: 5, grid: g }, { name: 'Other' });
    const res = await save({ id: 'A', size: 5, grid: g }, { name: 'Other', replaceEntryId: 'B' });
    expect(res.forked).toBe(false);
    expect((await list()).map((e) => e.id)).toEqual(['A']);
  });

  it('Q1: a save whose entry no longer exists writes that entry and does not fork', async () => {
    const res = await save({ id: 'X', size: 5, grid: g }, { expectedSavedAt: 't1' });
    expect(res.forked).toBe(false);
    expect(res.id).toBe('X');
    expect(readArray().map((e) => e.id)).toEqual(['X']);
  });
});

describe('cross-tab serialisation via navigator.locks (novice-readiness spec 0.2.8 §3.4; Greptile #77 storage.js:171)', () => {
  let calls;
  let inside;
  beforeEach(() => {
    calls = [];
    inside = false;
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      locks: {
        request: vi.fn(async (name, cb) => {
          calls.push(name);
          inside = true;
          try {
            return await cb();
          } finally {
            inside = false;
          }
        }),
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Records `inside` for every getItem too: a read hoisted out of the lock must fail.
  let reads;
  const readsInsideLock = () => {
    reads = [];
    localStorage.getItem.mockImplementation((k) => {
      reads.push({ k, inside });
      return store.has(k) ? store.get(k) : null;
    });
  };

  const writesInsideLock = () => {
    readsInsideLock();
    const seen = [];
    localStorage.setItem.mockImplementation((k, v) => {
      seen.push(inside);
      store.set(k, String(v));
    });
    return seen;
  };

  it('list({ ordered: true }) reads inside the lock; a plain clean list does not take it', async () => {
    const seen = [];
    localStorage.getItem.mockImplementation((k) => {
      seen.push(inside);
      return store.has(k) ? store.get(k) : null;
    });
    await list();
    expect(calls).toEqual([]);
    seen.length = 0;
    await list({ ordered: true });
    expect(calls).toEqual([SAVE_KEY]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(Boolean)).toBe(true);
  });

  it('save resolves a function-form doc and opts INSIDE the lock, not when called', async () => {
    const where = [];
    await save(
      () => {
        where.push(inside);
        return { id: 'a', size: 5, grid: g };
      },
      () => {
        where.push(inside);
        return { name: 'Late' };
      }
    );
    expect(where).toEqual([true, true]);
    expect(JSON.parse(store.get(SAVE_KEY))[0].name).toBe('Late');
  });

  it('save runs its whole read-and-write inside one lock callback', async () => {
    const seen = writesInsideLock();
    await save({ id: 'a', size: 5, grid: g });
    expect(calls).toEqual([SAVE_KEY]);
    expect(seen).toEqual([true]);
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((r) => r.inside)).toBe(true);
  });

  it('with the lock present a throwing setItem still rejects save', async () => {
    localStorage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(save({ id: 'a', size: 5, grid: g })).rejects.toThrow('QuotaExceededError');
    expect(calls).toEqual([SAVE_KEY]);
  });

  it('remove runs its read-and-write inside one lock callback', async () => {
    await save({ id: 'a', size: 5, grid: g });
    calls.length = 0;
    const seen = writesInsideLock();
    await remove('a');
    expect(calls).toEqual([SAVE_KEY]);
    expect(seen).toEqual([true]);
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((r) => r.inside)).toBe(true);
  });

  it('the legacy migration write runs inside the lock', async () => {
    store.set(LEGACY_SAVE_KEY, legacyBlob({ savedAt: T(0) }));
    const seen = writesInsideLock();
    await list();
    expect(calls).toEqual([SAVE_KEY]);
    expect(seen).toEqual([true]);
    // The first unlocked read only decides whether a migration is pending; the
    // read the write is built from must be re-done inside the lock.
    const inRead = reads.filter((r) => r.inside).map((r) => r.k);
    expect(inRead).toEqual(expect.arrayContaining([SAVE_KEY, LEGACY_SAVE_KEY]));
  });

  it('a plain list() with nothing to migrate takes no lock', async () => {
    await list();
    expect(calls).toEqual([]);
  });
});

describe('a failed migration write still returns the legacy entry (novice-readiness spec 0.2.8 §3.4; Greptile #77 storage.js:126)', () => {
  it('list() returns the legacy entry, load() too, and the legacy key stays', async () => {
    store.set(LEGACY_SAVE_KEY, legacyBlob({ savedAt: T(0) }));
    localStorage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const entries = await list();
    expect(entries.map((e) => e.id)).toEqual([`legacy-${T(0)}`]);
    expect((await load()).name).toBe('Saved grid');
    expect(store.has(LEGACY_SAVE_KEY)).toBe(true);
  });
});

describe('saveSync — the pagehide write, outside the lock (novice-readiness spec 0.2.9 §3.4)', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      locks: { request: vi.fn(() => new Promise(() => {})) }, // never grants
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has written the entry when it returns, with a lock that never grants', () => {
    const res = storage.saveSync({ id: 'a', size: 5, grid: g });
    expect(navigator.locks.request).not.toHaveBeenCalled();
    expect(readArray().map((e) => e.id)).toEqual(['a']);
    expect(res).toMatchObject({ id: 'a', forked: false });
  });

  it('keeps the S4 fork rule: a savedAt mismatch writes "<name> (copy)" under a new id', () => {
    store.set(SAVE_KEY, JSON.stringify([{ id: 'a', name: 'Mine', size: 5, grid: g, savedAt: T(1) }]));
    const res = storage.saveSync({ id: 'a', size: 5, grid: g }, { expectedSavedAt: T(2) });
    expect(res.forked).toBe(true);
    expect(res.id).not.toBe('a');
    expect(readArray().map((e) => e.name).sort()).toEqual(['Mine', 'Mine (copy)']);
  });

  it('throws if the write throws', () => {
    localStorage.setItem.mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => storage.saveSync({ id: 'a', size: 5, grid: g })).toThrow('quota');
  });
});

/** docs/superpowers/plans/2026-12-27-full-grid-kept.md, Decisions 1-6 and 8, and the `kept` field. */
describe('a full grid is never saved over by an emptier one', () => {
  const cellOf = (ch) => ({
    letter: ch === '#' || ch === '.' ? '' : ch,
    isBlack: ch === '#',
    isThemeLocked: false,
    number: null,
    isError: false,
    isAutofilled: false,
  });
  const gridOf = (...rows) => rows.map((row) => [...row].map(cellOf));
  const FULL = gridOf('AB#', 'CDE', '#FG');
  const OTHER_FULL = gridOf('AB#', 'CXE', '#FG');
  const EMPTIER = gridOf('AB#', 'C.E', '#FG');
  const BARE = gridOf('..#', '...', '#..');
  const ALL_BLACK = gridOf('###', '###', '###');
  const AUTO = '3×3 2026-10-01 10:00';

  const entryOf = (id, name, grid = FULL) => ({ id, name, size: 3, grid, savedAt: T(1) });
  const seed = (...entries) => store.set(SAVE_KEY, JSON.stringify(entries));
  const docOf = (grid, id = 'a') => ({ id, size: 3, grid });
  const byId = (id) => readArray().find((e) => e.id === id);
  const names = () => readArray().map((e) => e.name);
  // The options the autosave sends: the savedAt this tab knows, no name.
  const autosave = (grid, id = 'a') => save(docOf(grid, id), { expectedSavedAt: byId(id).savedAt });

  it('an autosave of an emptier grid writes a new entry, first in the list, and leaves the full one as it was', async () => {
    seed(entryOf('z', 'Other', EMPTIER), entryOf('a', 'First version'));
    const res = await autosave(EMPTIER);
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res).toEqual({
      savedAt: new Date().toISOString(),
      id: expect.any(String),
      name: 'First version (2)',
      forked: true,
      kept: 'First version',
    });
    expect(res.id).not.toBe('a');
    expect(readArray()).toHaveLength(3);
    expect(readArray()[0]).toEqual({
      ...docOf(EMPTIER),
      id: res.id,
      name: 'First version (2)',
      savedAt: res.savedAt,
    });
  });

  it.each([
    ['emptied of every letter', BARE],
    ['turned all black, so with no letter', ALL_BLACK],
    ['with one letter fewer and one black square fewer', gridOf('AB.', 'CDE', '#FG')],
  ])('holds for a grid %s', async (_what, grid) => {
    seed(entryOf('a', 'First version'));
    const res = await autosave(grid);
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res.kept).toBe('First version');
    expect(byId(res.id).grid).toEqual(grid);
  });

  it('numbers on from "(2)" to "(3)", not "(2) (2)", once "(2)" is full again', async () => {
    seed(entryOf('a', 'First version'));
    const second = await autosave(EMPTIER);
    expect(second.name).toBe('First version (2)');

    const refilled = await autosave(OTHER_FULL, second.id);
    expect(refilled).toMatchObject({ id: second.id, forked: false, kept: null });

    const third = await autosave(EMPTIER, second.id);
    expect(third).toMatchObject({ name: 'First version (3)', forked: true, kept: 'First version (2)' });
    expect(names()).toEqual(['First version (3)', 'First version (2)', 'First version']);
    expect(byId(second.id).grid).toEqual(OTHER_FULL);
    expect(byId('a').grid).toEqual(FULL);
  });

  it.each([
    ['"(2)" is taken', ['First version (2)'], 'First version (3)'],
    ['"(2)" and "(3)" are taken', ['First version (2)', 'First version (3)'], 'First version (4)'],
    ['only "(3)" is taken', ['First version (3)'], 'First version (2)'],
  ])('takes the first free number when %s', async (_what, taken, expected) => {
    seed(entryOf('a', 'First version'), ...taken.map((name, i) => entryOf(`t${i}`, name, EMPTIER)));
    const res = await autosave(EMPTIER);
    expect(res.name).toBe(expected);
    expect(names()).toEqual([expected, 'First version', ...taken]);
  });

  // The numbers the rule adds are 2 to 99; any other number in brackets belongs to the name.
  it.each(['Birthday (2027)', 'Puzzle (1)'])('keeps the bracketed number of "%s" as part of the name', async (own) => {
    seed(entryOf('a', own));
    const second = await autosave(EMPTIER);
    expect(second.name).toBe(`${own} (2)`);

    await autosave(OTHER_FULL, second.id);
    const third = await autosave(EMPTIER, second.id);
    expect(third).toMatchObject({ name: `${own} (3)`, kept: `${own} (2)` });
    expect(names()).toEqual([`${own} (3)`, `${own} (2)`, own]);
  });

  it("Save grid under the entry's own name follows the rule", async () => {
    seed(entryOf('a', 'First version'));
    const res = await save(docOf(EMPTIER), { name: 'First version' });
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res).toMatchObject({ name: 'First version (2)', forked: true, kept: 'First version' });
    expect(res.id).not.toBe('a');
  });

  it('a different chosen name is the new entry\'s name, and `kept` is null', async () => {
    seed(entryOf('a', 'First version'));
    const res = await save(docOf(EMPTIER), { name: 'Second' });
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res).toMatchObject({ name: 'Second', forked: true });
    expect(res.id).not.toBe('a');
    expect(res.kept).toBeNull();
  });

  it('an automatic name gets a fresh automatic name, which the first chosen name still renames', async () => {
    seed(entryOf('a', AUTO));
    const fresh = defaultName(3, new Date());
    const res = await autosave(EMPTIER);
    expect(byId('a')).toEqual(entryOf('a', AUTO));
    expect(res).toMatchObject({ name: fresh, forked: true, kept: AUTO });

    const named = await save(docOf(EMPTIER, res.id), { name: 'Mine' });
    expect(named).toMatchObject({ id: res.id, name: 'Mine', forked: false, kept: null });
    expect(names()).toEqual(['Mine', AUTO]);
  });

  it('an automatic name with a chosen name: the new entry takes it and `kept` is the automatic name', async () => {
    seed(entryOf('a', AUTO));
    const res = await save(docOf(EMPTIER), { name: 'Mine' });
    expect(byId('a')).toEqual(entryOf('a', AUTO));
    expect(res).toMatchObject({ name: 'Mine', forked: true, kept: AUTO });
    expect(res.id).not.toBe('a');
    expect(names()).toEqual(['Mine', AUTO]);
  });

  it('numbers the automatic name when the fresh one is the same, saved in the same minute', async () => {
    const own = defaultName(3, new Date());
    seed(entryOf('a', own));
    const res = await autosave(EMPTIER);
    expect(byId('a')).toEqual(entryOf('a', own));
    expect(res).toMatchObject({ name: `${own} (2)`, forked: true, kept: own });
  });

  it("when another entry holds the fresh automatic name, numbers the entry's own name", async () => {
    const fresh = defaultName(3, new Date());
    seed(entryOf('a', AUTO), entryOf('z', fresh, EMPTIER));
    const res = await autosave(EMPTIER);
    expect(res).toMatchObject({ name: `${AUTO} (2)`, forked: true, kept: AUTO });
    expect(byId('a')).toEqual(entryOf('a', AUTO));
    expect(byId('z')).toEqual(entryOf('z', fresh, EMPTIER));
  });

  it('a replaced grid is removed, full or not, and the open full one is kept under its own name', async () => {
    seed(entryOf('a', 'First version'), entryOf('B', 'Other', OTHER_FULL));
    const res = await save(docOf(EMPTIER), { name: 'Other', replaceEntryId: 'B' });
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(byId('B')).toBeUndefined();
    expect(names()).toEqual(['Other', 'First version']);
    expect(res.kept).toBeNull();
  });

  it('a replaced grid is removed and the open full one with an automatic name is kept too', async () => {
    seed(entryOf('a', AUTO), entryOf('B', 'Other', OTHER_FULL));
    const res = await save(docOf(EMPTIER), { name: 'Other', replaceEntryId: 'B' });
    expect(byId('a')).toEqual(entryOf('a', AUTO));
    expect(byId('B')).toBeUndefined();
    expect(names()).toEqual(['Other', AUTO]);
    expect(res).toMatchObject({ name: 'Other', forked: true, kept: AUTO });
  });

  it('a savedAt that does not match is read first: "(copy)", and `kept` is null', async () => {
    seed(entryOf('a', 'First version'));
    const res = await save(docOf(EMPTIER), { expectedSavedAt: T(0) });
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res).toMatchObject({ name: 'First version (copy)', forked: true });
    expect(readArray()).toHaveLength(2);
    expect(res.kept).toBeNull();
  });

  it.each([
    ['a full grid over another full grid', FULL, OTHER_FULL],
    ['a full grid over one that was not', EMPTIER, FULL],
    ['a grid that was not full, emptied further', EMPTIER, BARE],
    ['a grid over an all-black one, which is not full', ALL_BLACK, BARE],
    ['a full grid with a letter turned into a black square', FULL, gridOf('AB#', 'C#E', '#FG')],
  ])('saves in place: %s', async (_what, before, after) => {
    seed(entryOf('a', 'First version', before));
    const res = await autosave(after);
    expect(readArray()).toEqual([{ ...entryOf('a', 'First version', after), savedAt: res.savedAt }]);
    expect(res).toMatchObject({ id: 'a', name: 'First version', forked: false });
    expect(res.kept).toBeNull();
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a string', 'AB'],
    ['an object', {}],
    ['without rows', []],
    ['rows that are numbers', [1, 2]],
    ['rows that are strings', ['AB']],
    ['with a null row', [[cellOf('A')], null]],
    ['with a null cell', [[cellOf('A'), null]]],
  ])('a stored grid that is %s is not full: saved in place, nothing thrown', async (_what, grid) => {
    seed({ id: 'a', name: 'First version', size: 3, grid, savedAt: T(1) });
    const res = await save(docOf(EMPTIER), { expectedSavedAt: T(1) });
    expect(res).toMatchObject({ id: 'a', forked: false });
    expect(readArray()).toEqual([{ ...entryOf('a', 'First version', EMPTIER), savedAt: res.savedAt }]);
    expect(res.kept).toBeNull();
  });

  it('saveSync, the write made as the page is left, follows the rule', () => {
    seed(entryOf('a', 'First version'));
    const res = storage.saveSync(docOf(EMPTIER), { expectedSavedAt: T(1) });
    expect(byId('a')).toEqual(entryOf('a', 'First version'));
    expect(res).toMatchObject({ name: 'First version (2)', forked: true, kept: 'First version' });
    expect(byId(res.id).grid).toEqual(EMPTIER);
  });
});

// novice-readiness spec 0.2.40 §3.4: read at once, as the page is left, and without writing.
describe('holds(id): whether a saved grid holds the document', () => {
  const stored = () => store.set(SAVE_KEY, JSON.stringify([{ id: 'a', name: 'A', savedAt: T(1), size: 1, grid: g }]));
  const legacy = () => store.set(LEGACY_SAVE_KEY, legacyBlob({ savedAt: T(1) }));

  it.each([
    ['an id that is stored', stored, 'a', true],
    ['an id that is not stored', stored, 'b', false],
    ['nothing stored', () => {}, 'a', false],
    ['a value that is not JSON', () => store.set(SAVE_KEY, '{ not json'), 'a', false],
    ['a legacy save not yet migrated', legacy, `legacy-${T(1)}`, true],
  ])('%s', (_name, arrange, id, expected) => {
    arrange();
    const before = [...store];
    expect(holds(id)).toBe(expected);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(localStorage.removeItem).not.toHaveBeenCalled();
    expect([...store]).toEqual(before);
  });

  it('a getItem that throws: false, and no throw', () => {
    localStorage.getItem.mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(holds('a')).toBe(false);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });
});
