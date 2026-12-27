/** Where the picture looks. Plain numbers, so that it can be tested without a screen. */

/** Whole art pixels keep the room sharp; about ten tiles fit across the smallest phone. */
export function zoomFor(width: number, height: number): number {
  return Math.min(4, Math.max(2, Math.floor(Math.min(width, height) / 160)));
}

/** Upright, thumbs cover the lower part of the screen, so you stand above the middle. */
export function eyeLevel(width: number, height: number): number {
  return height > width ? 0.4 : 0.5;
}

/**
 * Screen position of the world's origin along one axis. `focus` (art pixels) is held at `at`
 * (screen pixels), unless that would show what lies beyond the painted scenery from `from` to `to`.
 */
export function cameraAxis(
  focus: number,
  at: number,
  screen: number,
  zoom: number,
  from: number,
  to: number,
): number {
  const most = -from * zoom;
  const least = screen - to * zoom;
  // The scenery is smaller than the screen: put it in the middle.
  if (least > most) return (least + most) / 2;
  return Math.min(most, Math.max(least, at - focus * zoom));
}

/* ------------------------------------------------------------- the boss room */

/**
 * Ticks of the glance at the rift of the boss: there, stay until it has stepped out, and back. It
 * is over before the first attack can be announced (`ARRIVAL` + `LOOK` ticks after the start).
 */
export const GLANCE = [6, 34, 84, 112] as const;

/** How far the picture looks away from you towards the rift, 0 to 1, `time` ticks after the start. */
export function glanceOf(time: number): number {
  const [go, there, back, over] = GLANCE;
  const part =
    time < there ? (time - go) / (there - go) : 1 - Math.max(0, (time - back) / (over - back));
  const at = Math.max(0, Math.min(1, part));
  return at * at * (3 - 2 * at);
}

/** Room for bars and buttons around the arrow to the boss, in screen pixels. */
const SIDE = 30;
const TOP = 76;
/** On its side: your HP and the progress of the run in the upper left corner. */
const CORNER_WIDTH = 288;
const CORNER_HEIGHT = 98;
/** Upright, the bar of the boss lies below your HP. */
const TOP_UPRIGHT = 146;
/** The round buttons in the lower right corner. */
const BUTTONS_WIDTH = 196;
const BUTTONS_HEIGHT = 232;

function isUpright(width: number, height: number): boolean {
  return height > width && width < 640;
}

/** Below this line no bar covers the arrow. */
export function topOf(width: number, height: number): number {
  return isUpright(width, height) ? TOP_UPRIGHT : TOP;
}

/** Upright, this much of a boss from its feet up tells you where it is; otherwise its shadow does. */
const SEEN_UPRIGHT = 48;
/** The bar of the boss ends here. */
const BAR_END = 56;

/** Whether a boss with its feet at this height on the screen stands lower than the bars at the top. */
export function isBelowBars(feet: number, width: number, height: number): boolean {
  return feet >= (isUpright(width, height) ? TOP_UPRIGHT - 46 + SEEN_UPRIGHT : BAR_END);
}

/** Screen pixels of the arrow and of the sign behind it, on every screen. */
export const ARROW = 46;
export const SIGN = 34;
/** Half of its height while the boss attacks. */
const SIGN_HALF = 22;
const SIGN_BEHIND = 27;
/** From your feet to the top of the tag over your head, in art pixels. */
const YOU_HIGH = 34;
/** From you to the arrow beside your head: past your picture and its tag. */
const BESIDE = 52;

export interface Pointer {
  /** Screen position of the arrow and of the sign that belongs to it. */
  readonly x: number;
  readonly y: number;
  readonly signX: number;
  readonly signY: number;
}

/**
 * Where the arrow and its sign stand for a boss that is (dx, dy) away from you at (x, y). On a low
 * screen there is no room for both between your head and the bars, so they step aside: next to your
 * head, the sign further out, and neither covers you or your tag. `swap`: HP and buttons are on the
 * other side, so everything is worked out in a mirror.
 */
export function pointerTo(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
  zoom: number,
  swap = false,
): Pointer {
  if (swap) {
    const to = pointerTo(width - x, y, -dx, dy, width, height, zoom);
    return { ...to, x: width - to.x, signX: width - to.signX };
  }
  const way = wayToEdge(x, y, dx, dy, width, height);
  const far = Math.max(1, Math.hypot(dx, dy));
  const [toX, toY] = [x + dx * way, y + dy * way];
  const signX = toX - (dx / far) * SIGN_BEHIND;
  const signY = toY - (dy / far) * SIGN_BEHIND;
  const isOnYou = Math.abs(signX - x) < BESIDE && signY + SIGN_HALF > y - YOU_HIGH * zoom;
  if (isUpright(width, height) || dy >= 0 || !isOnYou) return { x: toX, y: toY, signX, signY };
  // To the left, your HP and the progress of the run hang lower than the bar of the boss.
  const side = dx < 0 ? -1 : 1;
  const besideX = x + side * BESIDE;
  const besideY =
    (besideX < CORNER_WIDTH + ARROW / 2 ? CORNER_HEIGHT : TOP) + (side < 0 ? ARROW / 2 : 0);
  return {
    x: besideX,
    y: besideY,
    signX: besideX + side * (ARROW + SIGN) * 0.5,
    signY: besideY,
  };
}

/**
 * Where the arrow to somebody out of the picture stands: as far from (x, y) towards (dx, dy) as
 * neither the edge nor the round buttons are in the way. Returns the part of the way, 0 to 1.
 */
export function wayToEdge(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  height: number,
): number {
  const top = topOf(width, height);
  const cut = (from: number, by: number, low: number, high: number): number =>
    by > 0 ? (high - from) / by : by < 0 ? (low - from) / by : Infinity;
  let edge = Math.min(cut(x, dx, SIDE, width - SIDE), cut(y, dy, top, height - SIDE), 1);
  const left = width - BUTTONS_WIDTH;
  const over = height - BUTTONS_HEIGHT;
  if (top === TOP && x + dx * edge < CORNER_WIDTH && y + dy * edge < CORNER_HEIGHT && dy < 0) {
    edge = Math.max(0, (CORNER_HEIGHT - y) / dy);
  }
  // Into the corner of the buttons it goes over their left or upper side, whichever comes last.
  const enters = Math.max(
    x >= left ? 0 : dx > 0 ? (left - x) / dx : Infinity,
    y >= over ? 0 : dy > 0 ? (over - y) / dy : Infinity,
  );
  return Math.max(0, enters > 0 ? Math.min(edge, enters) : edge);
}
