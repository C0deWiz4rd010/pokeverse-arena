/**
 * Runs `work` while no other tab does the same. Where locks are missing or refused (a sandboxed
 * frame) it runs all the same, so it has to check by itself what is done already.
 */
export async function underLock(name: string, work: () => void): Promise<void> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return work();
  try {
    await locks.request(name, work);
  } catch {
    work();
  }
}
