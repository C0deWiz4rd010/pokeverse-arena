import { Injectable, inject, signal } from '@angular/core';
import { SaveService } from '../storage/save.service';
import { asBoolean } from '../storage/guards';

const SHORTCUTS_KEY = 'settings:single-key-shortcuts';

/** Whether an event comes from a place where keys mean text (inputs, selects, editors). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return true;
  return target.isContentEditable || !!target.closest('[contenteditable="true"]');
}

/** Ctrl, Alt or Meta held — those combinations belong to the browser and the OS. */
export function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.altKey || event.metaKey;
}

/** Whether a dialog is open (shortcuts must not act on the page behind it). */
export function dialogOpen(): boolean {
  return (
    typeof document !== 'undefined' &&
    !!document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')
  );
}

/**
 * Page shortcuts (Pokédex `s`/`/`, detail ←/→/`s`, Showcase ←/→): one switch to turn the
 * single-key ones off (WCAG 2.1.4) and one guard every handler shares, so no shortcut fires
 * with a modifier, on key repeat, while typing or behind a dialog.
 */
@Injectable({ providedIn: 'root' })
export class ShortcutsService {
  private readonly save = inject(SaveService);
  readonly enabled = signal(this.save.read(SHORTCUTS_KEY, true, asBoolean));

  setEnabled(on: boolean): void {
    this.enabled.set(on);
    this.save.write(SHORTCUTS_KEY, on);
  }

  /** True when a page-wide shortcut may handle this key event. */
  accepts(event: KeyboardEvent, opts: { allowRepeat?: boolean } = {}): boolean {
    if (!this.enabled()) return false;
    if (hasModifier(event)) return false;
    if (event.repeat && !opts.allowRepeat) return false;
    if (isTypingTarget(event.target)) return false;
    return !dialogOpen();
  }
}
