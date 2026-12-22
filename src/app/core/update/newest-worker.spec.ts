import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NEWEST_WORKER_TIMEOUT_MS,
  fetchNewestWorker,
  reloadThroughNewestWorker,
} from './newest-worker';

class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

function setup(update: () => Promise<unknown> = () => Promise.resolve()) {
  const reg = {
    installing: null as FakeWorker | null,
    waiting: null as FakeWorker | null,
    update: vi.fn(update),
  };
  const container = Object.assign(new EventTarget(), {
    getRegistration: vi.fn(() => Promise.resolve(reg)),
  });
  return {
    reg,
    container,
    asReg: reg as unknown as ServiceWorkerRegistration,
    asContainer: container as unknown as ServiceWorkerContainer,
  };
}

describe('newest worker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('installs and activates a newer worker before the start-error screen reloads', async () => {
    const { reg, container, asContainer } = setup();
    const worker = new FakeWorker();
    reg.installing = worker;
    const reload = vi.fn();
    void reloadThroughNewestWorker(asContainer, reload);
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.postMessage).not.toHaveBeenCalled();

    reg.installing = null;
    reg.waiting = worker;
    worker.become('installed');
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    container.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads plainly without a worker, without support and when the lookup fails', async () => {
    const reload = vi.fn();
    const { container, asContainer } = setup();
    await reloadThroughNewestWorker(undefined, reload);
    await reloadThroughNewestWorker(asContainer, reload);
    container.getRegistration.mockRejectedValueOnce(new Error('blocked'));
    await reloadThroughNewestWorker(asContainer, reload);
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it('gives up on an update that never answers', async () => {
    const { asReg } = setup(() => new Promise(() => undefined));
    const done = vi.fn();
    void fetchNewestWorker(asReg).then(done);
    await vi.advanceTimersByTimeAsync(NEWEST_WORKER_TIMEOUT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});
