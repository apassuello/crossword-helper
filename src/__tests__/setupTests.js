/**
 * Test setup file for Vitest + React Testing Library
 *
 * This file runs before all tests and sets up:
 * - jest-dom matchers for DOM assertions
 * - Mock Service Worker (MSW) for API mocking
 * - Global test utilities
 * - Mock EventSource for SSE testing
 */

import '@testing-library/jest-dom';
import { act, cleanup } from '@testing-library/react';
import { configure } from '@testing-library/dom';
import { afterEach, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { server } from './fixtures/apiMocks';

// @testing-library/react 14 bundles its own @testing-library/dom (9.x), so the dom copy that
// user-event drives (10.x, top level) never gets React's act() event wrapper, and every
// `user.click` that sets state printed "not wrapped in act(...)". Install the wrapper on
// that copy. (Awaiting the resolution in a test cannot fix this: the update is the click's.)
configure({ eventWrapper: (cb) => { let r; act(() => { r = cb(); }); return r; } });

// Establish API mocking before all tests. An unmocked request fails the test (audit S6-2).
// With 'warn' it went to the network and failed, and a test of an error path passed on the
// connection failure instead of the reply it meant to test. The 'error' strategy alone does
// not change that: it prints and rejects the fetch, which is the same failure the test
// already swallowed. So the callback records the request, `print.error()` keeps the printed
// line and the rejection, and the afterEach below fails the test that sent it.
const unhandledRequests = [];
function failOnUnhandledRequests() {
  if (unhandledRequests.length === 0) return;
  const sent = unhandledRequests.splice(0);
  throw new Error(
    `[MSW] request with no matching handler (add one in apiMocks.js or server.use):\n  ${sent.join('\n  ')}`,
  );
}
beforeAll(() => server.listen({
  onUnhandledRequest(request, print) {
    unhandledRequests.push(`${request.method} ${request.url}`);
    print.error();
  },
}));

// The assistant's conversations: a test that opens the same saved grid as the one before it would get them back.
// Before and not after: a test may leave a storage that refuses, until its own file's afterEach.
beforeEach(() => window.sessionStorage.clear());

// Reset any request handlers that we may add during the tests,
// so they don't affect other tests. Clean up first, then fail on an unmocked request, so a
// failing test still leaves the next one a clean slate.
afterEach(() => {
  server.resetHandlers();
  cleanup(); // Cleanup React Testing Library after each test
  failOnUnhandledRequests();
});

// Clean up after the tests are finished; a request still in flight after the file's last
// test fails the file.
afterAll(() => {
  server.close();
  failOnUnhandledRequests();
});

// This jsdom has no PointerEvent, and testing-library then sends a plain Event, without the
// coordinates a drag is read from.
if (!window.PointerEvent) {
  window.PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  };
}

// Mock EventSource for SSE testing
class MockEventSource {
  constructor(url) {
    this.url = url;
    this.readyState = 1; // OPEN
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;

    // Store instance for test control
    MockEventSource.instances.push(this);

    // Simulate immediate connection
    setTimeout(() => {
      if (this.onopen) {
        this.onopen({ type: 'open' });
      }
    }, 0);
  }

  close() {
    this.readyState = 2; // CLOSED
  }

  // Test helper: simulate receiving a message
  // Both helpers skip a closed stream (readyState 2), as a browser delivers nothing to one, so
  // a stream that was never closed is the only kind that still hears them (audit S6-9).
  static sendMessage(data) {
    MockEventSource.instances.forEach(instance => {
      if (instance.readyState !== 2 && instance.onmessage) {
        instance.onmessage({
          data: typeof data === 'string' ? data : JSON.stringify(data)
        });
      }
    });
  }

  // Test helper: simulate error
  static sendError(error) {
    MockEventSource.instances.forEach(instance => {
      if (instance.readyState !== 2 && instance.onerror) {
        instance.onerror(error || { type: 'error' });
      }
    });
  }

  // Test helper: clear all instances
  static clearInstances() {
    MockEventSource.instances = [];
  }
}

MockEventSource.instances = [];

global.EventSource = MockEventSource;

// Clean up EventSource instances after each test
afterEach(() => {
  MockEventSource.clearInstances();
});

// Mock window.matchMedia (for responsive components)
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
global.localStorage = localStorageMock;

// Reset localStorage mocks after each test: mockReset, not mockClear, so a store a test installed
// with mockImplementation does not carry its entries into the next test (audit S6-10).
afterEach(() => {
  localStorageMock.getItem.mockReset();
  localStorageMock.setItem.mockReset();
  localStorageMock.removeItem.mockReset();
  localStorageMock.clear.mockReset();
});

// jsdom does not implement scrollIntoView; PatternMatcher calls it when results arrive
// (novice-readiness spec 0.2.15 §4 item 2, SR2). Tests that assert on it install a spy.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
