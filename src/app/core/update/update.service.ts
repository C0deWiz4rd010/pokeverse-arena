import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { ToastService } from '../ui/toast/toast.service';
import { fetchNewestWorker } from './newest-worker';
import { PAGE_RELOAD } from './page-reload';

/** How often a long-lived tab asks the server whether a new version was deployed. */
export const UPDATE_CHECK_MS = 30 * 60 * 1000;

/**
 * Safe app updates. The service worker no longer takes over on its own (that used to swap
 * the cached chunks under a running tab — mid-battle); a new version waits until the player
 * accepts the "Update available" toast. Accepting tells the waiting worker to activate and
 * reloads once it controls the page. Other open tabs are only offered a reload (their old
 * caches are gone, but they may be mid-battle). Long-lived tabs check for a new deploy every 30 minutes
 * while visible.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = inject(PAGE_RELOAD);

  /** True while a new version is installed and waiting for the player's go. */
  readonly available = signal(false);

  private registration: ServiceWorkerRegistration | null = null;
  private offered: ServiceWorker | null = null;
  private reloading = false;
  private started = false;

  start(): void {
    if (this.started || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    this.started = true;
    const sw = navigator.serviceWorker;

    // Without a controller, the first change is just the very first install claiming the page.
    let controlled = !!sw.controller;
    const onControllerChange = () => {
      if (this.reloading) this.reload();
      else if (controlled) this.offerReload();
      controlled = true;
    };
    sw.addEventListener('controllerchange', onControllerChange);

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible')
        void this.registration?.update().catch(() => undefined);
    }, UPDATE_CHECK_MS);

    this.destroyRef.onDestroy(() => {
      sw.removeEventListener('controllerchange', onControllerChange);
      clearInterval(timer);
    });

    void sw.ready.then((reg) => this.watch(reg)).catch(() => undefined);
  }

  /** Activate the waiting version and reload into it. */
  apply(): void {
    const waiting = this.registration?.waiting;
    if (!waiting) {
      this.reload();
      return;
    }
    this.reloading = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  /**
   * A lazy chunk is gone, so a new version was deployed: fetch its worker first, or the
   * reload would just boot the cached old version again.
   */
  async reloadIntoNewest(): Promise<void> {
    const reg = this.registration;
    if (!reg) {
      this.reload();
      return;
    }
    await fetchNewestWorker(reg);
    this.apply();
  }

  private watch(reg: ServiceWorkerRegistration): void {
    this.registration = reg;
    // A version installed while this tab was closed is already waiting.
    if (reg.waiting && navigator.serviceWorker.controller) this.offer();
    reg.addEventListener('updatefound', () => {
      const incoming = reg.installing;
      incoming?.addEventListener('statechange', () => {
        // "installed" with a controller = an update (without one it is the very first install).
        if (incoming.state === 'installed' && navigator.serviceWorker.controller) this.offer();
      });
    });
  }

  private offer(): void {
    this.available.set(true);
    // Once per waiting version: a dismissed prompt returns with the next deploy.
    const waiting = this.registration?.waiting ?? this.registration?.installing ?? null;
    if (this.offered && this.offered === waiting) return;
    this.offered = waiting;
    this.toast.show(
      {
        title: 'Update available',
        text: 'A new version of PokéVerse Arena is ready.',
        icon: 'download',
        kind: 'info',
        action: { label: 'Reload', run: () => this.apply() },
      },
      0,
    );
  }

  /** Another tab switched versions under this one — never reload on our own. */
  private offerReload(): void {
    this.available.set(true);
    this.toast.show(
      {
        title: 'Updated in another tab',
        text: 'Reload when you are ready to use the new version.',
        icon: 'download',
        kind: 'info',
        action: { label: 'Reload', run: () => this.reload() },
      },
      0,
    );
  }
}
