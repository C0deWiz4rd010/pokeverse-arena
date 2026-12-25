/**
 * What every page between two fights has in common: the focus begins at the heading, nothing can be
 * pressed by accident in the first moment, and arrow keys, gamepad, mouse and fingers all choose. The
 * pages fill the layer of the game but are no dialogs: they cover nothing that could be reached, and
 * an open overlay would take the gamepad away from them.
 */
import {
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  effect,
  inject,
  untracked,
  type Signal,
} from '@angular/core';
import type { PadState } from '../../../core/input/gamepad';
import { INPUT_HUB, isControl, type InputPress } from '../../../core/input/input-hub';
import { OverlayService } from '../../../core/ui/modal/overlay.service';
import { driveControls } from '../../rpg/ui/pad-navigation';
import { PAD_START } from '../controls/rift-input';
import { Settling } from '../offer/settle';
import { CardMenu } from './card-menu';

/** A frame of the pad in which nothing is pressed. */
const STILL: PadState = {
  up: false,
  down: false,
  left: false,
  right: false,
  run: false,
  aPressed: false,
  bPressed: false,
  nav: null,
};

/** The page: its element, its heading, and what makes it a new page to read. */
export interface CardPageParts {
  /** Every new value begins the page anew. */
  readonly news: () => unknown;
  readonly heading: Signal<ElementRef<HTMLElement>>;
}

export class CardPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hub = inject(INPUT_HUB);
  /** Missing where there is no run to pause. */
  private readonly menu = inject(CardMenu, { optional: true });
  /** The wait before the cards count, and once more after a choice: nobody takes two. */
  private readonly settling = new Settling();
  readonly ready = this.settling.ready;
  /** Start may still be down from the menu it has just closed. */
  private startDown = true;

  /** Only while a component is being created. */
  constructor(private readonly parts: CardPageParts) {
    afterRenderEffect(() => {
      parts.news();
      untracked(() => this.begin());
    });
    this.watchOverlays();
    this.listen();
    const offInput = this.hub.push({
      level: 'menu',
      press: (press) => this.press(press),
      pad: (state) => this.drive(state),
    });
    inject(DestroyRef).onDestroy(() => {
      offInput();
      this.settling.stop();
    });
  }

  /** Whether a choice counts; if so, the next one has to wait. */
  done(): boolean {
    if (!this.settling.allows()) return false;
    this.settling.begin();
    return true;
  }

  /** The heading and not the first card, or a hammering key would take it. */
  private begin(): void {
    this.settling.begin();
    if (this.hub.level() === 'overlay') return;
    const layer = this.host.closest('pv-rift-layer');
    if (layer) layer.scrollTop = 0;
    this.parts.heading().nativeElement.focus({ preventScroll: true });
  }

  /** The press that closed the menu or the search is no choice, and its focus comes back to a card. */
  private watchOverlays(): void {
    const { depth } = inject(OverlayService);
    let before = 0;
    effect(() => {
      const now = depth();
      if (now === 0 && before > 0) untracked(() => this.settling.begin());
      before = now;
    });
  }

  /**
   * Not in the templates: nothing on the cards changes with a press, so nothing has to be checked.
   * On the way down, before a button makes a click of it.
   */
  private listen(): void {
    const { host, settling } = this;
    host.addEventListener('pointerdown', (e) => settling.pointerDown(e.pointerId), true);
    host.addEventListener('pointerup', (e) => settling.pointerUp(e.pointerId), true);
    host.addEventListener('pointercancel', (e) => settling.pointerGone(e.pointerId), true);
    host.addEventListener(
      'keydown',
      (event) => {
        settling.keyDown();
        // A button clicks for every repeat of a held Enter, but one press is one choice.
        if (event.repeat && event.key === 'Enter') event.preventDefault();
      },
      true,
    );
    // A press would move the focus before its click is refused.
    host.addEventListener('mousedown', (event) => {
      if (!settling.open) event.preventDefault();
    });
  }

  /* ------------------------------------------------------------ keys and pad */

  /**
   * Arrow keys move the focus like the d-pad. Enter and Space belong to the button itself. A key that is
   * held moves nothing: it may have been down since the fight.
   */
  private press({ action, key, repeat }: InputPress): boolean {
    if (key === 'Escape' && this.menu) {
      if (!repeat) this.menu.open.set(true);
      return true;
    }
    const nav =
      action === 'up' || action === 'down' || action === 'left' || action === 'right'
        ? action
        : null;
    if (!this.ready()) {
      if (!repeat) this.settling.disturb();
      // Neither the focus nor the page moves; keys of the browser and the app still work.
      return nav !== null || action === 'confirm' || key === 'Tab';
    }
    if (nav && !repeat) driveControls(this.host, { ...STILL, nav });
    return nav !== null;
  }

  /**
   * A only takes what the d-pad has chosen: it is attack 1, and must not start on the first card by
   * itself. B does nothing here: it is the dodge, and nobody should lose a card by dodging.
   */
  private drive(state: PadState | null): boolean {
    const steers = this.settling.pad(state);
    const startDown = !state || ((state.held ?? 0) & PAD_START) !== 0;
    if (state && startDown && !this.startDown) this.menu?.open.set(true);
    this.startDown = startDown;
    if (!state || !this.ready()) return true;
    const nav = steers ? state.nav : null;
    const { activeElement } = document;
    const aPressed =
      state.aPressed && isControl(activeElement) && this.host.contains(activeElement);
    if (nav || aPressed) driveControls(this.host, { ...STILL, nav, aPressed });
    return true;
  }
}
