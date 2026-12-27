/**
 * The gamepad in lists and dialogs. Pressing, going back and stepping sideways are the shared
 * `driveControls`; up and down go to what lies there on screen, because one step at a time through
 * 30 cards takes too long. From one section to the next they follow the order of reading: with two
 * columns, places alone would jump to and fro between them and never reach some of the buttons.
 */
import type { PadState } from '../../core/input/gamepad';
// Only pure focus driving; the Adventure's panels stay out of this chunk.
import { driveControls } from '../rpg/ui/pad-navigation';

/** Bits of `PadState.held`. */
export const PAD = { a: 1, b: 1 << 1, x: 1 << 2, y: 1 << 3, lb: 1 << 4, start: 1 << 9 } as const;

const CONTROLS = 'button, a[href], [tabindex]:not([tabindex="-1"])';
/** Parts that stay in place while the rest scrolls: whoever steps down does not mean them. */
const FIXED = '.bar, .foot, .panel > header';
/**
 * A group of radio buttons whose choice counts for good: whoever walks past must not make one. Here
 * every button is a stop like any other, and only A chooses.
 */
const LOOKS = '[data-pad-looks]';
/** Of the other groups only the chosen button is a stop. */
const NO_STOP = `:disabled, [role="radio"][tabindex="-1"]:not(${LOOKS} *)`;
/** Tops of one row may differ this much. */
const SAME_ROW = 12;
/** Share of its height by which a text moves with one press. */
const PAGE = 0.6;

export const focusByPad = (el: HTMLElement | null | undefined): void =>
  // Draws the ring although no key was pressed.
  el?.focus({ focusVisible: true });

export function drivePanel(layer: HTMLElement, state: PadState, close?: () => void): void {
  const { nav } = state;
  if (nav && !state.aPressed && !state.bPressed) {
    const isRow = nav === 'left' || nav === 'right';
    const isBack = nav === 'left' || nav === 'up';
    const active = document.activeElement;
    if (active instanceof HTMLElement && layer.contains(active)) {
      const isRadio = active.matches('[role="radio"]') && !active.closest(LOOKS);
      if (isRadio && turnRadio(active, isBack, isRow)) return;
      if (!isRow && stepOver(layer, active, isBack)) return;
    }
  }
  driveControls(layer, state, close);
}

/**
 * Of a group of radio buttons only the chosen one takes the focus, so a step chooses the next. In a
 * list up and down do that too, until its end. False = the step leads out of the group.
 */
function turnRadio(active: HTMLElement, isBack: boolean, isRow: boolean): boolean {
  const group = active.closest('[role="radiogroup"]');
  if (!isRow && group?.getAttribute('aria-orientation') !== 'vertical') return false;
  const all = [...(group?.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)') ?? [])];
  const next = all[all.indexOf(active) + (isBack ? -1 : 1)];
  next?.click();
  focusByPad(next);
  return isRow || !!next;
}

/** Up or down from `active`. False = nothing is known about places here (tests have no layout). */
function stepOver(layer: HTMLElement, active: HTMLElement, isUp: boolean): boolean {
  const here = active.getBoundingClientRect();
  if (!here.height) return false;
  const controls = [...layer.querySelectorAll<HTMLElement>(CONTROLS)].filter(
    (el) =>
      el === active ||
      (!el.matches(NO_STOP) && !el.closest('[inert]') && el.getClientRects().length > 0),
  );
  const part = active.closest(FIXED);
  const own = controls.filter((el) => el.closest(FIXED) === part);
  const side = isUp ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const section = active.closest('section');
  const inside = own.filter((el) => {
    const box = el.getBoundingClientRect();
    const isPast = isUp ? box.bottom <= here.top + 4 : box.top >= here.bottom - 4;
    return isPast && el !== active && !active.contains(el) && el.closest('section') === section;
  });
  if (inside.length) {
    focusByPad(nearest(inside, here, isUp));
    return true;
  }
  const others = own.filter(
    (el) => el.closest('section') !== section && active.compareDocumentPosition(el) & side,
  );
  const next = (isUp ? others.at(-1) : others[0])?.closest('section');
  if (next !== undefined) {
    const there = others.filter((el) => el.closest('section') === next);
    focusByPad(nearest(there, here, isUp));
    return true;
  }
  const page = active.closest<HTMLElement>('.content');
  if (page && scrolls(page, isUp)) return true;
  // Out of this part: to the last control before it or the first one after it.
  const from = (isUp ? own[0] : own.at(-1)) ?? active;
  const beyond = controls.filter((el) => from.compareDocumentPosition(el) & side);
  focusByPad((isUp ? beyond.at(-1) : beyond[0]) ?? (isUp ? controls.at(-1) : controls[0]));
  return true;
}

/** Of the first row on the way, what lies closest to the middle of `here`. */
function nearest(all: readonly HTMLElement[], here: DOMRect, isUp: boolean): HTMLElement {
  const boxes = all.map((el) => ({ el, box: el.getBoundingClientRect() }));
  const tops = boxes.map(({ box }) => box.top);
  const edge = isUp ? Math.max(...tops) : Math.min(...tops);
  const middle = here.left + here.width / 2;
  const [best] = boxes
    .filter(({ box }) => Math.abs(box.top - edge) <= SAME_ROW)
    .map(({ el, box }) => ({ el, off: Math.abs(box.left + box.width / 2 - middle) }))
    .sort((a, b) => a.off - b.off);
  return best!.el;
}

function scrolls(page: HTMLElement, isUp: boolean): boolean {
  const before = page.scrollTop;
  page.scrollTop += (isUp ? -PAGE : PAGE) * page.clientHeight;
  return Math.abs(page.scrollTop - before) >= 1;
}
