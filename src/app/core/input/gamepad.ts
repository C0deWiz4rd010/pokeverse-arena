import type { Direction } from '../../game/rpg/rpg-types';

/** One polled gamepad frame. The object is reused between frames — read it, don't keep it. */
export interface PadState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  run: boolean;
  /** True only on the frame the button went down. */
  aPressed: boolean;
  bPressed: boolean;
  /** Select / View, only on the frame it went down. */
  selectPressed?: boolean;
  /** Left stick, -1 to 1 each, as the pad reports it: whoever reads it needs a dead zone. */
  ax?: number;
  ay?: number;
  /** Every button that is down: bit `i` = button `i` of the standard layout. */
  held?: number;
  /** A direction to move focus in: newly pressed, then auto-repeating while held. */
  nav: Direction | null;
}

const NAV_DELAY_MS = 400;
const NAV_REPEAT_MS = 160;

/**
 * Polls the first connected gamepad once per animation frame. The loop only runs while a
 * pad is connected; button edges are tracked here, across every layer, so a button still
 * held when a menu opens or closes never fires a second time.
 */
export class GamepadPoller {
  private raf = 0;
  private running = false;
  private prevA = false;
  private prevB = false;
  private prevSelect = false;
  private navDir: Direction | null = null;
  private navAt = 0;
  private readonly state: PadState = {
    up: false,
    down: false,
    left: false,
    right: false,
    run: false,
    aPressed: false,
    bPressed: false,
    ax: 0,
    ay: 0,
    held: 0,
    nav: null,
  };

  constructor(private readonly onFrame: (state: PadState | null) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    window.addEventListener('gamepadconnected', this.wake);
    this.wake();
  }

  stop(): void {
    this.running = false;
    window.removeEventListener('gamepadconnected', this.wake);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly wake = (): void => {
    if (this.running && !this.raf && this.pad()) this.raf = requestAnimationFrame(this.loop);
  };

  private readonly loop = (now: number): void => {
    this.raf = 0;
    if (!this.running) return;
    const connected = this.poll(now);
    if (connected) this.raf = requestAnimationFrame(this.loop);
  };

  private pad(): Gamepad | null {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads?.();
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) if (pads[i]?.connected) return pads[i]!;
    return null;
  }

  /** Read one frame and report it; returns false (and reports null) once no pad is left. */
  poll(now: number): boolean {
    const gp = this.pad();
    if (!gp) {
      this.prevA = this.prevB = this.prevSelect = false;
      this.navDir = null;
      this.onFrame(null);
      return false;
    }
    const s = this.state;
    const ax = gp.axes[0] ?? 0;
    const ay = gp.axes[1] ?? 0;
    s.ax = ax;
    s.ay = ay;
    s.held = 0;
    for (let i = 0; i < Math.min(gp.buttons.length, 31); i++)
      if (gp.buttons[i]!.pressed) s.held |= 1 << i;
    s.up = ay < -0.5 || !!gp.buttons[12]?.pressed;
    s.down = ay > 0.5 || !!gp.buttons[13]?.pressed;
    s.left = ax < -0.5 || !!gp.buttons[14]?.pressed;
    s.right = ax > 0.5 || !!gp.buttons[15]?.pressed;
    s.run = !!gp.buttons[2]?.pressed;
    const a = !!gp.buttons[0]?.pressed;
    const b = !!gp.buttons[1]?.pressed;
    s.aPressed = a && !this.prevA;
    s.bPressed = b && !this.prevB;
    this.prevA = a;
    this.prevB = b;
    const select = !!gp.buttons[8]?.pressed;
    s.selectPressed = select && !this.prevSelect;
    this.prevSelect = select;
    const dir: Direction | null = s.up
      ? 'up'
      : s.down
        ? 'down'
        : s.left
          ? 'left'
          : s.right
            ? 'right'
            : null;
    s.nav = null;
    if (dir !== this.navDir) {
      this.navDir = dir;
      this.navAt = now + NAV_DELAY_MS;
      s.nav = dir;
    } else if (dir && now >= this.navAt) {
      this.navAt = now + NAV_REPEAT_MS;
      s.nav = dir;
    }
    this.onFrame(s);
    return true;
  }
}
