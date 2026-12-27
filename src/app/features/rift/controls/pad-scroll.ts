/**
 * The d-pad goes from button to button, and would jump over everything that lies between two of them.
 * A page that is long to read marks what scrolls with `data-pad-scroll`: there the d-pad first scrolls
 * until the next button is in sight, and only then moves the focus.
 */
import type { PadState } from '../../../core/input/gamepad';

/** So much of what is in sight goes by with one press; the rest still shows where you were. */
const STEP = 0.6;
const CONTROLS = 'button, summary';

/** Whether this press was used up by scrolling. */
export function scrollInstead(menu: HTMLElement, nav: PadState['nav']): boolean {
  const box = nav === 'up' || nav === 'down' ? menu.querySelector('[data-pad-scroll]') : null;
  if (!box) return false;
  const controls = [...box.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (one) => one.checkVisibility?.() ?? true,
  );
  const now = controls.indexOf(document.activeElement as HTMLElement);
  const { top, bottom, height } = box.getBoundingClientRect();
  const isDown = nav === 'down';
  // From outside the first press leads in, as everywhere.
  if (now < 0 && document.activeElement?.closest('button')) return false;
  const next = controls[now + (isDown ? 1 : -1)]?.getBoundingClientRect();
  if (next && (isDown ? next.bottom <= bottom : next.top >= top)) return false;
  const before = box.scrollTop;
  box.scrollTop += (isDown ? STEP : -STEP) * height;
  // At the end there is nothing more to read, so the focus moves on.
  return Math.abs(box.scrollTop - before) >= 1;
}
