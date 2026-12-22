import { Injectable, signal } from '@angular/core';
import type { IconName } from '../icon/icons.data';

export interface ToastAction {
  /** English source text of the button (translated when rendered). */
  readonly label: string;
  readonly run: () => void;
}

export interface Toast {
  readonly id: number;
  readonly title: string;
  readonly text?: string;
  readonly icon: IconName;
  /** Visual flavour — achievements get the celebratory gradient, errors a red accent. */
  readonly kind: 'achievement' | 'info' | 'error';
  /** Optional call to action (e.g. "Reload"); the toast then has its own dismiss button. */
  readonly action?: ToastAction;
}

const DEFAULT_MS = 6000;
const MAX_VISIBLE = 4;

/**
 * Global, app-wide toast stack (rendered by `pv-toasts` in the shell).
 * Feature-local inline toasts (spire, world, RPG dialogue) stay as they are —
 * this is for cross-cutting notifications like achievement unlocks or updates.
 * `ms <= 0` keeps a toast until it is dismissed or acted on; such toasts, and toasts with an
 * action, are never pushed out by newer ones.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  private readonly _toasts = signal<readonly Toast[]>([]);
  readonly toasts = this._toasts.asReadonly();

  /** Auto-dismiss bookkeeping per toast, so hovering/focusing can pause the countdown. */
  private readonly timers = new Map<
    number,
    { handle: ReturnType<typeof setTimeout>; endAt: number }
  >();
  private readonly remaining = new Map<number, number>();
  private readonly stickyIds = new Set<number>();

  /** Shows a toast and returns its id (for {@link dismiss}); `ms <= 0` keeps it until dismissed. */
  show(toast: Omit<Toast, 'id'>, ms = DEFAULT_MS): number {
    const entry: Toast = { ...toast, id: ++this.seq };
    const sticky = ms <= 0;
    if (sticky) {
      // The same prompt again replaces the old one instead of piling up.
      for (const old of this._toasts()) {
        if (this.stickyIds.has(old.id) && old.title === toast.title && old.text === toast.text) {
          this.dismiss(old.id);
        }
      }
      this.stickyIds.add(entry.id);
    }
    const next = [...this._toasts(), entry];
    // Oldest plain toasts give way; the newest one is always shown.
    let excess = next.length - MAX_VISIBLE;
    const kept = next.filter((t) => {
      if (excess <= 0 || t === entry || t.action || this.stickyIds.has(t.id)) return true;
      excess--;
      this.clearTimer(t.id);
      return false;
    });
    this._toasts.set(kept);
    if (!sticky) this.schedule(entry.id, ms);
    return entry.id;
  }

  dismiss(id: number): void {
    this.clearTimer(id);
    this.stickyIds.delete(id);
    this._toasts.update((list) => list.filter((x) => x.id !== id));
  }

  /** Run a toast's action and remove the toast. */
  act(id: number): void {
    const toast = this._toasts().find((t) => t.id === id);
    this.dismiss(id);
    toast?.action?.run();
  }

  /** Hold a toast on screen while it is being read (pointer over it / keyboard focus). */
  pause(id: number): void {
    const t = this.timers.get(id);
    if (!t) return;
    clearTimeout(t.handle);
    this.timers.delete(id);
    this.remaining.set(id, Math.max(1500, t.endAt - Date.now()));
  }

  resume(id: number): void {
    const left = this.remaining.get(id);
    if (left === undefined) return;
    this.remaining.delete(id);
    this.schedule(id, left);
  }

  private clearTimer(id: number): void {
    const t = this.timers.get(id);
    if (t) clearTimeout(t.handle);
    this.timers.delete(id);
    this.remaining.delete(id);
  }

  private schedule(id: number, ms: number): void {
    this.timers.set(id, { handle: setTimeout(() => this.dismiss(id), ms), endAt: Date.now() + ms });
  }
}
