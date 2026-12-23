import { signal } from '@angular/core';
import type { Direction } from '../../../game/rpg/rpg-types';
import type { HapticPattern } from '../../../core/haptics/haptics.service';
import type { PadState } from '../../../core/input/gamepad';
import { InputHub, type InputContext, type InputPress } from '../../../core/input/input-hub';

export { isControl, isTyping } from '../../../core/input/input-hub';

/** What the input layer needs from whichever renderer hosts it (canvas or Pixi). */
export interface OverworldInputHost {
  phase(): string;
  interact(): void;
  openMenu(): void;
  openMap?(): void;
  fire(pattern: HapticPattern): void;
}

const DRAG_DEAD = 22;
const TAP_MS = 260;

/**
 * Every way of steering the overworld — keyboard, on-screen pad, swipe-drag, tap-to-interact and
 * gamepad — shared by the canvas and the Pixi renderer so they behave identically. It is the
 * {@link InputHub}'s `overworld` context; the hub does the listening and keeps layers apart.
 * Held directions are cleared whenever the browser could swallow the "up" event (blur, tab hidden,
 * pointer cancel), so the walker never keeps going on its own. The most recently pressed direction wins.
 */
export class OverworldInput {
  private readonly held = new Set<Direction>();
  private readonly pad = new Set<Direction>();
  private padRun = false;
  /** Sticky run toggle for touch players (keyboard holds Shift, gamepad holds X). */
  readonly touchRun = signal(false);

  private target: HTMLElement | null = null;
  private dragId = -1;
  private dragActive = false;
  private dragX = 0;
  private dragY = 0;
  private dragT = 0;
  private dragDir: Direction | null = null;
  private dragMoved = false;
  private unregister: (() => void) | null = null;

  constructor(
    private readonly host: OverworldInputHost,
    private readonly hub: InputHub = new InputHub(),
  ) {}

  private readonly context: InputContext = {
    level: 'overworld',
    press: (p) => this.onPress(p),
    release: (a) => {
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') this.held.delete(a);
    },
    pad: (state) => this.applyPad(state),
    reset: () => this.clear(),
  };

  /** Start listening; `surface` is the element a swipe/tap on the map is read from. */
  attach(surface: HTMLElement): void {
    this.target = surface;
    this.unregister = this.hub.push(this.context);
    surface.addEventListener('pointerdown', this.onPointerDown);
    surface.addEventListener('pointermove', this.onPointerMove);
    surface.addEventListener('pointerup', this.onPointerUp);
    surface.addEventListener('pointercancel', this.onPointerCancel);
  }

  detach(): void {
    this.unregister?.();
    this.unregister = null;
    const s = this.target;
    if (s) {
      s.removeEventListener('pointerdown', this.onPointerDown);
      s.removeEventListener('pointermove', this.onPointerMove);
      s.removeEventListener('pointerup', this.onPointerUp);
      s.removeEventListener('pointercancel', this.onPointerCancel);
    }
    this.target = null;
    this.clear();
  }

  /** Forget every held input. */
  readonly clear = (): void => {
    this.held.clear();
    this.pad.clear();
    this.padRun = false;
    this.dragActive = false;
    this.dragDir = null;
  };

  /** True while any run input is active. */
  isRunning(): boolean {
    return this.hub.running || this.padRun || this.touchRun();
  }

  /** The direction to walk this frame (latest key wins; the gamepad only when nothing else is held). */
  next(): Direction | null {
    let last: Direction | null = null;
    for (const d of this.held) last = d;
    if (last) return last;
    for (const d of this.pad) last = d;
    return last;
  }

  /* ------------------------------------------------------- on-screen buttons */

  press(dir: Direction, ev?: Event): void {
    ev?.preventDefault();
    this.hub.touch(dir);
  }
  release(dir: Direction): void {
    this.held.delete(dir);
  }
  toggleRun(ev?: Event): void {
    ev?.preventDefault();
    this.hub.touch('run');
  }
  interact(ev?: Event): void {
    ev?.preventDefault();
    this.hub.touch('confirm');
  }
  menu(ev?: Event): void {
    ev?.preventDefault();
    this.hub.touch('menu');
  }

  /** A press the hub gave to the overworld (it is the top layer). */
  private onPress(p: InputPress): boolean {
    const { action, source } = p;
    if (source === 'touch') {
      if (action === 'run') {
        this.host.fire('select');
        this.touchRun.update((v) => !v);
      } else if (action === 'menu') {
        this.host.fire('tap');
        this.host.openMenu();
      } else if (action && this.host.phase() === 'overworld') {
        this.host.fire('tap');
        if (action === 'confirm') this.host.interact();
        else if (action !== 'cancel' && action !== 'map') this.hold(action);
      }
      return true;
    }
    if (this.host.phase() !== 'overworld') return false;
    if (action === 'confirm') {
      if (p.key === ' ') return false; // Space scrolls the page; Z and Enter talk
      if (!p.repeat) this.host.interact();
      return true;
    }
    if (action === 'map') {
      if (!p.repeat) this.host.openMap?.();
      return true;
    }
    if (action === 'cancel' || action === 'menu') {
      if (!p.repeat) this.host.openMenu();
      return true;
    }
    if (!action || action === 'run') return false;
    this.hold(action);
    return true;
  }

  /** (Re-)insert so the direction becomes the newest. */
  private hold(dir: Direction): void {
    this.held.delete(dir);
    this.held.add(dir);
  }

  /* ------------------------------------------------------------- gamepad */

  /** One gamepad frame (null: no pad, or another layer owns it). False: not walking now. */
  applyPad(state: PadState | null): boolean {
    this.pad.clear();
    this.padRun = state?.run ?? false;
    if (!state || this.host.phase() !== 'overworld') return false;
    if (state.up) this.pad.add('up');
    if (state.down) this.pad.add('down');
    if (state.left) this.pad.add('left');
    if (state.right) this.pad.add('right');
    if (state.aPressed) this.host.interact();
    else if (state.bPressed) this.host.openMenu();
    else if (state.selectPressed) this.host.openMap?.();
    return true;
  }

  /* ------------------------- swipe to steer, quick tap to interact (touch) */

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.dragActive) return;
    // the on-screen buttons, the menu and the party HUD handle their own taps
    if ((e.target as HTMLElement | null)?.closest('.pad, .ab, .ow-menu, .ow-map, .party-hud, button')) return;
    this.dragActive = true;
    this.dragId = e.pointerId;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
    this.dragT = performance.now();
    this.dragDir = null;
    this.dragMoved = false;
  };
  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.dragActive || e.pointerId !== this.dragId) return;
    const dx = e.clientX - this.dragX;
    const dy = e.clientY - this.dragY;
    if (Math.abs(dx) < DRAG_DEAD && Math.abs(dy) < DRAG_DEAD) return;
    this.dragMoved = true;
    const dir: Direction = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    if (dir !== this.dragDir) {
      if (this.dragDir) this.held.delete(this.dragDir);
      this.dragDir = dir;
      this.held.add(dir);
      this.host.fire('tap');
    }
  };
  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.dragId || !this.dragActive) return;
    this.endDrag();
    // a tap (barely moved, brief) interacts with what is in front of the player
    const quick = performance.now() - this.dragT < TAP_MS;
    if (!this.dragMoved && quick && this.host.phase() === 'overworld') {
      this.host.fire('tap');
      this.host.interact();
    }
  };
  /** The system took the touch away (scroll, palm, notification): stop, but never count it as a tap. */
  private readonly onPointerCancel = (e: PointerEvent): void => {
    if (e.pointerId === this.dragId) this.endDrag();
  };
  private endDrag(): void {
    this.dragActive = false;
    if (this.dragDir) this.held.delete(this.dragDir);
    this.dragDir = null;
  }
}
