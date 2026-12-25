import { InjectionToken, inject } from '@angular/core';
import { OverlayService } from '../ui/modal/overlay.service';
import type { PadState } from './gamepad';

export type InputAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'confirm'
  | 'cancel'
  | 'menu'
  | 'run'
  | 'map';

/** Who may own the input, lowest first. `overlay` is any app dialog: it takes everything away. */
export type InputLevel = 'overworld' | 'dialogue' | 'menu' | 'battle' | 'overlay';
const RANK: Record<InputLevel, number> = {
  overworld: 0,
  dialogue: 1,
  menu: 2,
  battle: 3,
  overlay: 4,
};

/** One press from the keyboard or the touch controls. */
export interface InputPress {
  /** Null for keys without an action of their own (number keys of choices and moves). */
  readonly action: InputAction | null;
  readonly key: string;
  readonly repeat: boolean;
  readonly source: 'key' | 'touch';
}

export interface InputContext {
  readonly level: InputLevel;
  /** False while the layer has nothing to take input for (it is then skipped). */
  active?(): boolean;
  /** Only the top context is asked. Return true when the press was used. */
  press(press: InputPress): boolean;
  /** Every context hears releases, so nothing stays held under a layer above. */
  release?(action: InputAction): void;
  /** The same for every key, with the name it had when it went down. */
  releaseKey?(key: string): void;
  /** One gamepad frame; null means "not yours, forget what is held". True when handled. */
  pad?(state: PadState | null): boolean;
  /** Forget held input (window blur, tab hidden). */
  reset?(): void;
}

const KEY_ACTION: Record<string, InputAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
  z: 'confirm',
  Z: 'confirm',
  Escape: 'cancel',
  x: 'cancel',
  X: 'cancel',
  m: 'map',
  M: 'map',
};

/**
 * The one listener for the Adventure's keys, touch buttons and gamepad. Layers register a context;
 * every press goes to the top one only, so no press is handled twice. Browser shortcuts, text
 * fields, Enter/Space on a focused control and keys someone else already used stay untouched.
 * It listens only while a context is registered.
 */
export class InputHub {
  private readonly contexts: InputContext[] = [];
  private shift = false;
  /** An overlay was open when the key went down, even if it has closed itself since. */
  private shielded = false;
  /** Physical key → what it was called when it went down: with Shift, "1" comes up as "!". */
  private readonly names = new Map<string, string>();

  constructor(private readonly overlayOpen: () => boolean = () => false) {}

  /** True while Shift is held. */
  get running(): boolean {
    return this.shift;
  }

  /** Register a context; returns its removal. */
  push(context: InputContext): () => void {
    this.contexts.push(context);
    if (this.contexts.length === 1) this.listen();
    return () => {
      const i = this.contexts.indexOf(context);
      if (i < 0) return;
      this.contexts.splice(i, 1);
      if (!this.contexts.length) this.unlisten();
    };
  }

  /** The context that receives input: highest level, the latest among equals. */
  top(): InputContext | null {
    let best: InputContext | null = null;
    for (const c of this.contexts) {
      if (c.active && !c.active()) continue;
      if (!best || RANK[c.level] >= RANK[best.level]) best = c;
    }
    return best;
  }

  /** The level that owns the input now; null when nobody does. */
  level(): InputLevel | null {
    return this.overlayOpen() ? 'overlay' : (this.top()?.level ?? null);
  }

  /** A press of an on-screen control. */
  touch(action: InputAction): boolean {
    if (this.overlayOpen()) return false;
    return this.top()?.press({ action, key: '', repeat: false, source: 'touch' }) ?? false;
  }

  /** One gamepad frame. False when the top layer is focus-driven (the caller moves the focus). */
  pad(state: PadState | null): boolean {
    const top = this.overlayOpen() ? null : this.top();
    for (const c of this.contexts) if (c !== top) c.pad?.(null);
    return top?.pad?.(state) ?? false;
  }

  /** Forget everything held. */
  readonly reset = (): void => {
    this.shift = false;
    this.names.clear();
    for (const c of this.contexts) c.reset?.();
  };

  private listen(): void {
    window.addEventListener('keydown', this.onCapture, true);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.reset);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private unlisten(): void {
    window.removeEventListener('keydown', this.onCapture, true);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.reset);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.shift = false;
    this.names.clear();
  }

  private readonly onCapture = (): void => {
    this.shielded = this.overlayOpen();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.shift = e.shiftKey;
    const shielded = this.shielded;
    this.shielded = false;
    // another handler used this press (a tab list, a modal …), or it is a browser shortcut
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (shielded || this.overlayOpen() || isTyping(e.target)) return;
    // Enter/Space on a focused button or link belongs to that control
    if ((e.key === 'Enter' || e.key === ' ') && isControl(e.target)) return;
    if (e.code && !e.repeat) this.names.set(e.code, e.key);
    const used = this.top()?.press({
      action: KEY_ACTION[e.key] ?? null,
      key: e.key,
      repeat: e.repeat,
      source: 'key',
    });
    if (used) e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.shift = e.shiftKey;
    const action = KEY_ACTION[e.key];
    if (action) for (const c of this.contexts) c.release?.(action);
    const key = this.names.get(e.code) ?? e.key;
    this.names.delete(e.code);
    for (const c of this.contexts) c.releaseKey?.(key);
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.reset();
  };
}

/** The app-wide hub: an open dialog (command palette, confirm …) takes the input away. */
export const INPUT_HUB = new InjectionToken<InputHub>('rpg input hub', {
  providedIn: 'root',
  factory: () => {
    const overlays = inject(OverlayService);
    return new InputHub(() => overlays.anyOpen());
  },
});

/** True when the key press belongs to a text field (never steer or interact from there). */
export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return (
    !!el &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable)
  );
}

/** True when the key press lands on a control that reacts to Enter/Space itself. */
export function isControl(t: EventTarget | null): boolean {
  return (
    t instanceof Element &&
    !!t.closest('button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]')
  );
}
