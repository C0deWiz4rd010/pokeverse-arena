/**
 * Runs before every spec file (see `setupFiles` in angular.json). Spec files share one window, so
 * whatever a test replaces globally is put back after each test. Set up stubs in `beforeEach` or
 * inside the test, not at the top of a file or `describe` block, or they only last for one test.
 */
import { afterEach, beforeEach, vi } from 'vitest';

// A busy machine can take seconds to compile a component; the default of 5 s fails at random there.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 });

// Node 25+ has web storage of its own. It hides the one of jsdom and is empty without a file, so the
// tests get the window's objects back (nothing to do on older versions).
const dom = (globalThis as { jsdom?: { window: Window & typeof globalThis } }).jsdom;
if (dom) {
  for (const key of ['Storage', 'localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, {
      value: dom.window[key],
      configurable: true,
      writable: true,
    });
  }
}

// English unless a test asks for German, whatever the machine's language is.
beforeEach(() => localStorage.setItem('pv:locale', 'en'));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // Before the storage cleanup: a test may have replaced `localStorage` itself.
  vi.unstubAllGlobals();
  // Tests define these on the real navigator, where jsdom has neither.
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(navigator, 'share');
  localStorage.clear();
  sessionStorage.clear();
});
