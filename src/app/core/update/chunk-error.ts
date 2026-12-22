import { inject } from '@angular/core';
import type { NavigationError } from '@angular/router';
import { ToastService } from '../ui/toast/toast.service';
import { UpdateService } from './update.service';

const RELOAD_KEY = 'pv:chunk-reload';
const RELOAD_COOLDOWN_MS = 60_000;

/** True for the errors a browser throws when a lazy chunk vanished after a deploy. */
export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(
    msg,
  );
}

/** Reload at most once per cooldown so a genuinely broken deploy can't loop. */
function reloadAllowed(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY));
    if (last && Date.now() - last < RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  return true;
}

/** `navigator.onLine` is only trustworthy when it says "offline". */
function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Router navigation-error handler. A failed lazy import has two causes:
 * - **offline** and the page was never cached → say so (reloading would only show the
 *   browser's offline page) and let the player retry once they are back online;
 * - **a new deploy** replaced the hashed chunks under an old tab → reload once to pick up the
 *   new version; if that already happened recently, offer a reload instead of looping.
 */
export function chunkAwareNavigationErrorHandler(e: NavigationError): void {
  // The router runs navigation-error handlers inside an injection context.
  const toast = inject(ToastService);
  const updates = inject(UpdateService);
  const reload = () => void updates.reloadIntoNewest();
  if (!isChunkLoadError(e.error)) {
    console.error('Navigation error', e.error);
    return;
  }
  if (isOffline()) {
    toast.show({
      title: 'This page is not available offline yet',
      text: 'Open it once while you are online and it will work offline afterwards.',
      icon: 'triangle-alert',
      kind: 'error',
    });
    return;
  }
  if (reloadAllowed()) {
    reload();
    return;
  }
  toast.show(
    {
      title: 'Update available',
      text: 'A newer version was deployed — reload to use it.',
      icon: 'download',
      kind: 'info',
      action: { label: 'Reload', run: reload },
    },
    0,
  );
}
