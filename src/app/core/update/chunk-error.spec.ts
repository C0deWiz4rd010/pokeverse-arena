import { TestBed } from '@angular/core/testing';
import { NavigationError } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '../ui/toast/toast.service';
import { chunkAwareNavigationErrorHandler, isChunkLoadError } from './chunk-error';
import { PAGE_RELOAD } from './page-reload';

describe('chunkAwareNavigationErrorHandler', () => {
  const chunkError = new NavigationError(
    1,
    '/x',
    new TypeError('Failed to fetch dynamically imported module: chunk.js'),
  );
  let reload: ReturnType<typeof vi.fn>;
  const run = (e: NavigationError) =>
    TestBed.runInInjectionContext(() => chunkAwareNavigationErrorHandler(e));

  beforeEach(() => {
    reload = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: PAGE_RELOAD, useValue: reload }] });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'onLine');
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('offline: explains the page is not cached yet instead of claiming a deploy', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    run(chunkError);
    expect(reload).not.toHaveBeenCalled();
    expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({
      title: 'This page is not available offline yet',
      kind: 'error',
    });
  });

  it('online: reloads once, then offers a reload button', () => {
    run(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);
    run(chunkError);
    expect(reload).toHaveBeenCalledTimes(1);
    const toast = TestBed.inject(ToastService).toasts()[0]!;
    expect(toast.title).toBe('Update available');
    TestBed.inject(ToastService).act(toast.id);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('logs other navigation errors', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    run(new NavigationError(1, '/x', new Error('Cannot match any routes')));
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('isChunkLoadError', () => {
  it('recognises browser dynamic-import failures', () => {
    expect(
      isChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'),
      ),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 12 failed'))).toBe(true);
  });

  it('ignores unrelated errors', () => {
    expect(isChunkLoadError(new Error('Cannot match any routes'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});
