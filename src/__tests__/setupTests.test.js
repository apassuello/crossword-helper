/**
 * Audit S6-9, S6-10 (docs/dev/audit/ledger.md): the shared test doubles in
 * setupTests.js isolate tests and model a closed stream. The two localStorage
 * tests run in order: the first installs a store, the second must not see it.
 */
import { describe, it, expect, vi } from 'vitest';

describe('localStorage mock isolation (S6-10)', () => {
  it('a test may install a store', () => {
    const store = new Map([['k', 'from the first test']]);
    localStorage.getItem.mockImplementation((k) => store.get(k) ?? null);
    expect(localStorage.getItem('k')).toBe('from the first test');
  });

  it('the next test starts without it', () => {
    expect(localStorage.getItem('k')).toBeUndefined();
  });
});

describe('MockEventSource (S6-9)', () => {
  it('sendMessage and sendError reach an open stream and skip a closed one', () => {
    const open = new EventSource('/a');
    const closed = new EventSource('/b');
    for (const es of [open, closed]) {
      es.onmessage = vi.fn();
      es.onerror = vi.fn();
    }
    closed.close();
    EventSource.sendMessage({ status: 'complete' });
    EventSource.sendError();
    expect(open.onmessage).toHaveBeenCalledTimes(1);
    expect(open.onerror).toHaveBeenCalledTimes(1);
    expect(closed.onmessage).not.toHaveBeenCalled();
    expect(closed.onerror).not.toHaveBeenCalled();
  });
});
