/**
 * So long the lock is kept after the work, in milliseconds. A lock can reach the next tab before what
 * was written under it: in Chrome a write took up to 15 ms to be seen there. Without this rest the
 * next tab would read the old value and write over the new one.
 */
export const LOCK_REST_MS = 50;

/**
 * Runs `work` while no other tab does the same, and has its result as soon as it is done. Where locks
 * are missing or refused (a sandboxed frame) it runs all the same, so it has to check by itself what
 * is done already.
 */
export async function underLock<T>(name: string, work: () => T): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return work();
  try {
    return await new Promise<T>((done, failed) => {
      locks
        .request(name, () => {
          done(work());
          return new Promise<void>((free) => setTimeout(free, LOCK_REST_MS));
        })
        .catch(failed);
    });
  } catch {
    return work();
  }
}
