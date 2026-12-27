/** How the player wants to see everything; it can change at any time. */
export interface Look {
  /** No shaking, flashing, hopping or particles. */
  readonly calm: boolean;
  /** Thick lines around everything that matters, so that nobody needs the colours. */
  readonly strong: boolean;
  /** Stick on the right, HP and buttons on the other side. */
  readonly swap: boolean;
}

/** What every part of the picture needs to know about the frame that is being drawn. */
export interface Frame extends Look {
  /** Milliseconds since the last frame, limited, for effects only. */
  dt: number;
  /** From the tick before the last (0) to the last one (1). */
  alpha: number;
  /** Device pixels per art pixel. */
  scale: number;
}

/** Sprites without a job wait here. Hiding them would make the library sort its lists again. */
export const PARKED = -9999;

/** The nearest whole device pixel, so that art does not shimmer while it moves. */
export function snap(value: number, frame: Frame): number {
  return Math.round(value * frame.scale) / frame.scale;
}
