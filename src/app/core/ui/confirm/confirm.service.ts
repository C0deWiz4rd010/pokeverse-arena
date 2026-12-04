import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  /** English source text; translated (with `params`) by the dialog. */
  readonly title: string;
  readonly text?: string;
  /** Parameters for `{0}`, `{1}` … in title and text. */
  readonly params?: readonly (string | number)[];
  /** Label of the confirming button (default "Confirm"). */
  readonly confirm?: string;
  /** Label of the cancelling button (default "Cancel"). */
  readonly cancel?: string;
  /** Destructive action: the confirm button turns red and the cancel button gets the focus. */
  readonly danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  readonly resolve: (answer: boolean) => void;
}

/**
 * App-wide, accessible replacement for `window.confirm`: `await confirm.ask({...})` shows a
 * translated `pvModal` dialog (rendered once by `pv-confirm-host` in the shell) and resolves
 * to the trainer's answer. Escape, the backdrop and a newer question all count as "no".
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly _current = signal<PendingConfirm | null>(null);
  readonly current = this._current.asReadonly();

  ask(options: ConfirmOptions): Promise<boolean> {
    this._current()?.resolve(false);
    return new Promise<boolean>((resolve) => this._current.set({ ...options, resolve }));
  }

  answer(yes: boolean): void {
    const pending = this._current();
    if (!pending) return;
    this._current.set(null);
    pending.resolve(yes);
  }
}
