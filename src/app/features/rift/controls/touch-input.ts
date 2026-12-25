/**
 * Fingers on the screen: a floating stick and five buttons. Every finger holds one control until it
 * is lifted or lost, so two thumbs never disturb each other. Knows nothing of the page: positions
 * are pixels, however they were measured.
 */
import { signal } from '@angular/core';

/** Diameter of the ring around the thumb. */
export const STICK_RING = 112;
/** So close to the middle of the ring the thumb only rests. */
export const STICK_DEAD = 10;
const REACH = STICK_RING / 2;

export interface StickView {
  /** Middle of the ring. */
  readonly x: number;
  readonly y: number;
  /** From there to the thumb. */
  readonly dx: number;
  readonly dy: number;
}

/** Where the stick may be grabbed. */
export interface Zone {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export class TouchInput {
  private readonly view = signal<StickView | null>(null);
  private readonly mask = signal(0);
  /** Null while no thumb is on the stick. */
  readonly stick = this.view.asReadonly();
  /** Bit `i` = button `i` is held (0 = dodge, 1–4 = attacks). */
  readonly buttons = this.mask.asReadonly();

  private readonly fingers = new Map<number, number>();
  private thumb: number | null = null;
  private zone: Zone = { left: 0, top: 0, right: 0, bottom: 0 };

  /** `pressed` hears every new press, also one that is over before anybody asks for `buttons`. */
  constructor(private readonly pressed: (button: number) => void) {}

  press(finger: number, button: number): void {
    if (this.knows(finger)) return;
    this.fingers.set(finger, button);
    this.count();
    this.pressed(button);
  }

  /** The ring appears around the thumb, so that a touch alone never makes you walk. */
  grab(finger: number, x: number, y: number, zone: Zone): void {
    if (this.thumb !== null || this.knows(finger)) return;
    this.thumb = finger;
    this.zone = zone;
    this.view.set({ x, y, dx: 0, dy: 0 });
  }

  move(finger: number, x: number, y: number): void {
    const ring = this.view();
    if (finger !== this.thumb || !ring) return;
    const dx = x - ring.x;
    const dy = y - ring.y;
    const far = Math.hypot(dx, dy);
    if (far <= REACH) {
      this.view.set({ ...ring, dx, dy });
      return;
    }
    // A thumb that wanders off pulls the ring along; the way back would be too long otherwise.
    const pull = (far - REACH) / far;
    const { left, right, top, bottom } = this.zone;
    const middleX = follow(ring.x, ring.x + dx * pull, left, right);
    const middleY = follow(ring.y, ring.y + dy * pull, top, bottom);
    this.view.set({ x: middleX, y: middleY, dx: x - middleX, dy: y - middleY });
  }

  /** Lifted, or taken away by the system: both let go. */
  release(finger: number): void {
    if (finger === this.thumb) {
      this.thumb = null;
      this.view.set(null);
    } else if (this.fingers.delete(finger)) {
      this.count();
    }
  }

  /** Lets go of everything. A finger that is still down counts again after it was lifted. */
  reset(): void {
    this.thumb = null;
    this.view.set(null);
    this.fingers.clear();
    this.count();
  }

  private knows(finger: number): boolean {
    return finger === this.thumb || this.fingers.has(finger);
  }

  private count(): void {
    let mask = 0;
    for (const button of this.fingers.values()) mask |= 1 << button;
    this.mask.set(mask);
  }
}

/** Moves the middle of the ring towards `to`, but never further out of the zone than it began. */
function follow(from: number, to: number, start: number, end: number): number {
  const least = Math.min(from, start + REACH);
  const most = Math.max(from, end - REACH);
  return Math.min(most, Math.max(least, to));
}
