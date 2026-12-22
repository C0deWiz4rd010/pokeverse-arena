/** Longest wait for the newest worker before a reload goes ahead without it. */
export const NEWEST_WORKER_TIMEOUT_MS = 10_000;

/**
 * Ask the server for a newer service worker and wait until it is installed. Never rejects and
 * never waits longer than {@link NEWEST_WORKER_TIMEOUT_MS} (dead Wi-Fi, a stuck download).
 */
export async function fetchNewestWorker(reg: ServiceWorkerRegistration): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, NEWEST_WORKER_TIMEOUT_MS);
  });
  await Promise.race([installNewest(reg), timeout]);
  clearTimeout(timer);
}

async function installNewest(reg: ServiceWorkerRegistration): Promise<void> {
  await reg.update().catch(() => undefined);
  const incoming = reg.installing;
  if (!incoming) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (incoming.state !== 'installing') resolve();
    };
    incoming.addEventListener('statechange', done);
    done();
  });
}

/**
 * Reload for the start-error screen, where no Angular service exists: the shell is served
 * from the cache, so a plain reload would boot the same broken build again.
 */
export async function reloadThroughNewestWorker(
  container: ServiceWorkerContainer | undefined,
  reload: () => void,
): Promise<void> {
  try {
    const reg = await container?.getRegistration();
    if (container && reg) {
      await fetchNewestWorker(reg);
      if (reg.waiting) {
        const { waiting } = reg;
        await new Promise<void>((resolve) => {
          container.addEventListener('controllerchange', () => resolve(), { once: true });
          setTimeout(resolve, 3000); // e.g. an uncontrolled page never sees the change
          waiting.postMessage({ type: 'SKIP_WAITING' });
        });
      }
    }
  } catch {
    /* no worker to be had: a plain reload is all that is left */
  }
  reload();
}
