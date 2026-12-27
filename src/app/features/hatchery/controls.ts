/**
 * Keys and gamepad of the Hatchery. Both press the buttons on screen, so the short locks, the
 * questions and the answers are the same as for a finger.
 */
import { DestroyRef, ElementRef, inject } from '@angular/core';
import { GamepadPoller, type PadState } from '../../core/input/gamepad';
import { INPUT_HUB, type InputPress } from '../../core/input/input-hub';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { PAD as SHARED, drivePanel } from '../poker/pad';

const PAD = { ...SHARED, rb: 1 << 5 } as const;

/** Letter keys and what they press; while the animals are chosen the same keys do the like. */
const KEYS: Readonly<Record<string, string>> = {
  t: '[data-tip], [data-suggest]',
  n: '[data-week], [data-go]',
};

/** What the page does itself. */
export interface Controlled {
  /** Presses do nothing now. */
  locked(): boolean;
  /** The tabs are on screen. */
  hasTabs(): boolean;
  /** Turn to a tab, by its place or `step` places further, and take the focus along. */
  turnTab(to: { readonly at: number } | { readonly step: 1 | -1 }): void;
  /** Close the dialog that is open. */
  closeDialog(): void;
  /** B with no dialog open. */
  back(): void;
  /** Show all about the animal under the focus. */
  details(focused: Element | null): void;
  /** Escape with no dialog open. False = there is nothing to leave. */
  leave(): boolean;
  /** Up or down on a screen that is only read. False = the step goes to the next button. */
  scrolls(isUp: boolean): boolean;
}

/** Needs an injection context; ends with it. */
export function connectControls(page: Controlled): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const hub = inject(INPUT_HUB);
  const confirm = inject(ConfirmService);
  const shortcuts = inject(ShortcutsService);
  const { byPad } = inject(OverlayService);
  const click = (selector: string): boolean => {
    const button = host.querySelector<HTMLElement>(selector);
    button?.click();
    return !!button;
  };

  // The hub itself keeps away what is typed, held with Ctrl, or meant for an open dialog.
  const key = ({ key: name, repeat }: InputPress): boolean => {
    if (repeat) return false;
    if (name === 'Escape') return page.leave();
    if (!shortcuts.enabled()) return false;
    if (/^[123]$/.test(name) && page.hasTabs()) {
      page.turnTab({ at: Number(name) - 1 });
      return true;
    }
    const selector = KEYS[name.toLowerCase()];
    return !!selector && click(selector);
  };

  let held = 0;
  const pad = (state: PadState | null): void => {
    const now = state?.held ?? 0;
    // Only the moment a button goes down counts, so a held one turns one tab.
    const pressed = now & ~held;
    held = now;
    // Its battery is empty: the buttons have to name the keys again.
    if (!state) return byPad.set(false);
    if (!pressed && !state.nav) return;
    byPad.set(true);
    if (pressed && page.locked()) return;
    if (hub.level() === 'overlay') {
      const question = document.querySelector<HTMLElement>('[role="alertdialog"]');
      if (question) return drivePanel(question, state, () => confirm.answer(false));
      const dialog = host.querySelector<HTMLElement>('[role="dialog"]');
      const details = dialog?.querySelector<HTMLElement>('[data-menu="details"]');
      if (pressed & PAD.y && details) details.click();
      else if (dialog) drivePanel(dialog, state, () => page.closeDialog());
      return;
    }
    if (pressed & (PAD.lb | PAD.rb)) {
      if (page.hasTabs()) page.turnTab({ step: pressed & PAD.rb ? 1 : -1 });
    } else if (pressed & PAD.x) click(KEYS['t']!);
    else if (pressed & PAD.start) click(KEYS['n']!);
    else if (pressed & PAD.y) page.details(document.activeElement);
    else if ((state.nav === 'up' || state.nav === 'down') && page.scrolls(state.nav === 'up'))
      return;
    else drivePanel(host, state, () => page.back());
  };

  const offInput = hub.push({ level: 'menu', press: key });
  const poller = new GamepadPoller(pad);
  poller.start();
  const putPadDown = () => byPad.set(false);
  document.addEventListener('keydown', putPadDown, true);
  document.addEventListener('pointerdown', putPadDown, true);
  inject(DestroyRef).onDestroy(() => {
    offInput();
    poller.stop();
    byPad.set(false);
    document.removeEventListener('keydown', putPadDown, true);
    document.removeEventListener('pointerdown', putPadDown, true);
  });
}
