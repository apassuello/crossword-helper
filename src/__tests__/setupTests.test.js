/**
 * Audit S6-2, S6-9, S6-10 (docs/dev/audit/ledger.md): the shared test doubles in
 * setupTests.js isolate tests, model a closed stream, and fail a test that sends
 * a request no handler matches. Tests within each describe run in order: the
 * first localStorage test installs a store, the second must not see it; the
 * first unmocked-request test records why it failed, the second reads that.
 */
import { describe, it, expect, vi, onTestFailed } from 'vitest';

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

describe('an unmocked request (S6-2)', () => {
  let failure = null;

  // `it.fails` passes only if the test fails, and vitest decides that after the afterEach
  // hooks have run, setupTests.js's among them. The body swallows the rejected fetch, as an
  // error-path test does when it asserts on the error the UI shows, so nothing in the body
  // fails: only the setup file's check can.
  it.fails('fails the test even when the test swallows the rejection', async () => {
    onTestFailed((result) => {
      failure = (result.errors || []).map((e) => e.message).join('\n');
    });
    await fetch('/api/definitely-not-mocked').catch(() => {});
  });

  it('and the failure names the request', () => {
    expect(failure).toMatch(/GET \S*\/api\/definitely-not-mocked/);
  });
});
