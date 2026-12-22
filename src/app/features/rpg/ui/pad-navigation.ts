import type { PadState } from '../overworld/gamepad';
import type { RpgPhase } from '../rpg.service';

/** The panel that owns the gamepad in each phase (an open dialogue box wins over all). */
const LAYERS: Partial<Record<RpgPhase, string>> = {
  title: '.title',
  starter: '.starter',
  menu: '.fm',
  shop: '.shop',
  battle: 'pv-rpg-battle',
  evolve: '.evo',
};

const CONTROLS = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function controlsIn(layer: HTMLElement): HTMLElement[] {
  return Array.from(layer.querySelectorAll<HTMLElement>(CONTROLS)).filter(
    (el) =>
      !el.matches(':disabled') &&
      !el.closest('[inert]') &&
      (el.checkVisibility?.({ visibilityProperty: true }) ?? true),
  );
}

/**
 * Drive the active UI layer with the pad: d-pad moves focus, A activates the focused
 * control (or advances a dialogue), B goes back / closes.
 */
export function drivePadLayer(
  root: HTMLElement,
  phase: RpgPhase,
  state: PadState,
  close: () => void,
): void {
  if (!state.nav && !state.aPressed && !state.bPressed) return;
  const dialogue = root.querySelector<HTMLElement>('.dbox');
  const selector = LAYERS[phase];
  const layer = dialogue ?? (selector ? root.querySelector<HTMLElement>(selector) : null);
  if (!layer) return;
  const controls = controlsIn(layer);
  const current = controls.indexOf(document.activeElement as HTMLElement);
  /** Layers that are advanced by clicking the panel itself. */
  const clickable = layer === dialogue || phase === 'evolve';

  if (state.bPressed) {
    if (clickable) {
      if (!controls.length) layer.click();
      return;
    }
    const back = layer.querySelector<HTMLElement>('[data-pad-back], .rb .back');
    if (back) back.click();
    else if (phase === 'menu' || phase === 'shop') close();
    return;
  }
  if (state.aPressed) {
    if (current >= 0) controls[current]!.click();
    else if (controls.length) focus(controls[0]!);
    else if (clickable) layer.click();
    return;
  }
  if (!controls.length) return;
  const step = state.nav === 'down' || state.nav === 'right' ? 1 : -1;
  const next = current < 0 ? 0 : (current + step + controls.length) % controls.length;
  focus(controls[next]!);
}

function focus(el: HTMLElement): void {
  // focusVisible: draw the ring although no key was pressed
  el.focus({ focusVisible: true } as FocusOptions);
}
