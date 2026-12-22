import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '../ui/toast/toast.service';
import { UPDATE_CHECK_MS, UpdateService } from './update.service';
import { PAGE_RELOAD } from './page-reload';

/** Minimal EventTarget-backed fakes for the Service Worker API. */
class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  setState(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(() => Promise.resolve());
}

describe('UpdateService', () => {
  let reg: FakeRegistration;
  let container: EventTarget & { ready: Promise<FakeRegistration>; controller: object | null };
  let reload: ReturnType<typeof vi.fn>;

  const configure = () =>
    TestBed.configureTestingModule({ providers: [{ provide: PAGE_RELOAD, useValue: reload }] });

  beforeEach(() => {
    TestBed.resetTestingModule();
    reg = new FakeRegistration();
    container = Object.assign(new EventTarget(), {
      ready: Promise.resolve(reg),
      controller: {} as object | null,
    });
    Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
    reload = vi.fn();
    configure();
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.useRealTimers();
  });

  const flush = () => new Promise((r) => setTimeout(r));

  it('offers a version that is already waiting, once', async () => {
    reg.waiting = new FakeWorker();
    const svc = TestBed.inject(UpdateService);
    const toast = TestBed.inject(ToastService);
    svc.start();
    svc.start();
    await flush();
    expect(svc.available()).toBe(true);
    expect(toast.toasts()).toHaveLength(1);
    expect(toast.toasts()[0]!.action?.label).toBe('Reload');
  });

  it('offers an update found while running, but not the very first install', async () => {
    const svc = TestBed.inject(UpdateService);
    svc.start();
    await flush();
    const incoming = new FakeWorker();
    reg.installing = incoming;
    reg.dispatchEvent(new Event('updatefound'));
    incoming.setState('installed');
    expect(svc.available()).toBe(true);

    TestBed.resetTestingModule();
    configure();
    container.controller = null; // first install: nothing to update
    const fresh = TestBed.inject(UpdateService);
    fresh.start();
    await flush();
    const first = new FakeWorker();
    reg.installing = first;
    reg.dispatchEvent(new Event('updatefound'));
    first.setState('installed');
    expect(fresh.available()).toBe(false);
  });

  it('apply() activates the waiting worker and reloads when it takes control', async () => {
    reg.waiting = new FakeWorker();
    const svc = TestBed.inject(UpdateService);
    svc.start();
    await flush();
    TestBed.inject(ToastService).act(TestBed.inject(ToastService).toasts()[0]!.id);
    expect(reg.waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('another tab updating offers a reload but never reloads by itself', async () => {
    TestBed.inject(UpdateService).start();
    await flush();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    const toast = TestBed.inject(ToastService);
    expect(toast.toasts()).toHaveLength(1);
    toast.act(toast.toasts()[0]!.id);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('the first install taking control is silent', async () => {
    container.controller = null;
    TestBed.inject(UpdateService).start();
    await flush();
    container.dispatchEvent(new Event('controllerchange'));
    expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
  });

  it('reloadIntoNewest() activates a version found by the update check', async () => {
    const svc = TestBed.inject(UpdateService);
    svc.start();
    await flush();
    const waiting = new FakeWorker();
    reg.update.mockImplementation(() => {
      reg.waiting = waiting;
      return Promise.resolve();
    });
    await svc.reloadIntoNewest();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('checks for a new deploy periodically while visible', async () => {
    vi.useFakeTimers();
    TestBed.inject(UpdateService).start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    expect(reg.update).toHaveBeenCalledTimes(1);
  });

  it('does nothing without service worker support', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(() => TestBed.inject(UpdateService).start()).not.toThrow();
  });
});
