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
