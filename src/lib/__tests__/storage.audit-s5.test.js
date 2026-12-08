/**
 * Audit S5-1 (docs/dev/audit/ledger.md): a write replaces the whole stored
 * value, so a value no read can use is copied to a backup key first.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { save, list, SAVE_KEY, LEGACY_SAVE_KEY } from '../storage';

let store;
const doc = (id) => ({ id, size: 5, grid: [[{ letter: 'A' }]] });
const backups = () => [...store.keys()].filter((k) => k.startsWith(`${SAVE_KEY}.unreadable-`));

beforeEach(() => {
  store = new Map();
  localStorage.getItem.mockImplementation((k) => (store.has(k) ? store.get(k) : null));
  localStorage.setItem.mockImplementation((k, v) => {
    store.set(k, String(v));
  });
  localStorage.removeItem.mockImplementation((k) => {
    store.delete(k);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a save over a value storage cannot read', () => {
  it('keeps an unparseable value under a backup key', async () => {
    store.set(SAVE_KEY, '[{"id":"a"');
    await save(doc('new'));
    expect(backups().map((k) => store.get(k))).toEqual(['[{"id":"a"']);
    expect(JSON.parse(store.get(SAVE_KEY)).map((e) => e.id)).toEqual(['new']);
  });

  it('keeps a non-array value under a backup key', async () => {
    store.set(SAVE_KEY, '{"grids":[1,2]}');
    await save(doc('new'));
    expect(backups().map((k) => store.get(k))).toEqual(['{"grids":[1,2]}']);
  });

  it('rejects, and changes nothing, when the backup cannot be written', async () => {
    store.set(SAVE_KEY, 'not json');
    localStorage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(save(doc('new'))).rejects.toThrow('QuotaExceededError');
    expect(store.get(SAVE_KEY)).toBe('not json');
  });

  it('retries after a failed write reuse the backup instead of adding one each time', async () => {
    store.set(SAVE_KEY, 'not json');
    const real = localStorage.setItem.getMockImplementation();
    localStorage.setItem.mockImplementation((k, v) => {
      if (k === SAVE_KEY) throw new Error('QuotaExceededError');
      real(k, v);
    });
    for (let i = 0; i < 3; i++) await expect(save(doc('new'))).rejects.toThrow('QuotaExceededError');
    expect(backups().map((k) => store.get(k))).toEqual(['not json']);
  });

  it('gives a different unreadable value a backup of its own', async () => {
    store.set(SAVE_KEY, 'not json');
    await save(doc('a'));
    store.set(SAVE_KEY, 'also not json');
    await save(doc('b'));
    expect(backups().map((k) => store.get(k)).sort()).toEqual(['also not json', 'not json']);
  });

  it('makes no backup for a readable array', async () => {
    store.set(SAVE_KEY, JSON.stringify([{ id: 'a', savedAt: 'x' }]));
    await save(doc('new'));
    expect(backups()).toEqual([]);
  });
});

describe('the legacy migration write', () => {
  it('backs up an unreadable array value before it writes', async () => {
    store.set(SAVE_KEY, 'not json');
    store.set(LEGACY_SAVE_KEY, JSON.stringify({ size: 5, grid: [], savedAt: '2025-01-01T00:00:00.000Z' }));
    const entries = await list();
    expect(entries.map((e) => e.id)).toEqual(['legacy-2025-01-01T00:00:00.000Z']);
    expect(backups().map((k) => store.get(k))).toEqual(['not json']);
    expect(store.has(LEGACY_SAVE_KEY)).toBe(false);
  });
});
