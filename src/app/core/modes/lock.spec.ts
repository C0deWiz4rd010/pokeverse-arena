import { LOCK_REST_MS, underLock } from './lock';

describe('A lock between tabs', () => {
  const setLocks = (request: (name: string, work: () => unknown) => Promise<unknown>) =>
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
  /** One after the other, as a browser does it. */
  const queued = () => {
    let last: Promise<unknown> = Promise.resolve();
    setLocks((_, work) => (last = last.then(work)));
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('has the result at once, but lets the next tab in only when it can see what was written', async () => {
    queued();
    // What a tab writes is there for the other one a little later than the free lock.
    let seen = 0;
    const add = () => {
      const next = seen + 1;
      setTimeout(() => (seen = next), 15);
      return next;
    };
    const both = [underLock('a', add), underLock('a', add)];
    expect(await both[0]).toBe(1);
    await vi.advanceTimersByTimeAsync(LOCK_REST_MS - 1);
    expect(seen).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await both[1]).toBe(2);
    await vi.advanceTimersByTimeAsync(15);
    expect(seen).toBe(2);
  });

  it.each([
    ['are missing', () => undefined],
    ['are refused', () => setLocks(() => Promise.reject(new DOMException('no', 'SecurityError')))],
  ])('does the work once where locks %s', async (_, prepare) => {
    prepare();
    const work = vi.fn(() => 7);
    expect(await underLock('a', work)).toBe(7);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('does not do the work again when the lock is lost afterwards', async () => {
    setLocks((_, work) => {
      void work();
      return Promise.reject(new DOMException('stolen', 'AbortError'));
    });
    const work = vi.fn(() => 7);
    expect(await underLock('a', work)).toBe(7);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
