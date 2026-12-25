import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { PadState } from '../../../core/input/gamepad';
import { INPUT_HUB, isControl, type InputPress } from '../../../core/input/input-hub';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { Build, Offer } from '../../../game/rift/types';
import { driveControls } from '../../rpg/ui/pad-navigation';
import { AnyFingerDirective } from '../controls/any-finger';
import { offerCard, type OfferCard, type SetView } from './offer-card';
import { Settling } from './settle';

/** Whether there can be other cards: so many times for nothing, or for Sparks. */
export type Reroll =
  | { readonly left: number }
  | { readonly price: number; readonly sparks: number };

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

/**
 * Three cards, and one of them comes with you. It fills the layer of the game but is no dialog: it
 * covers nothing that could be reached, and an open overlay would take the gamepad away from it. It
 * only reports what was chosen; the run decides what follows and brings the next cards.
 */
@Component({
  selector: 'pv-rift-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, TranslatePipe],
  templateUrl: './offer.html',
  styleUrl: './offer.scss',
})
export class RiftOfferComponent {
  readonly offers = input.required<readonly Offer[]>();
  /** What you have already, for sets and ranks. */
  readonly build = input.required<Build>();
  readonly rerolls = input<Reroll | null>(null);
  /** Index of the chosen card. */
  readonly pick = output<number>();
  readonly reroll = output<void>();
  readonly skip = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hub = inject(INPUT_HUB);
  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** The wait before the cards count, and once more after a choice: nobody takes two. */
  private readonly settling = new Settling();
  protected readonly ready = this.settling.ready;
  protected readonly cards = computed(() =>
    this.offers().map((offer) => offerCard(offer, this.build())),
  );

  constructor() {
    // Every offer is a new page to read, also when only the cards are new.
    afterRenderEffect(() => {
      this.offers();
      untracked(() => this.settle());
    });
    // Not in the template: nothing on the cards changes with a press, so nothing has to be checked.
    // On the way down, before a button makes a click of it.
    const { host, settling } = this;
    host.addEventListener('pointerdown', (e) => settling.pointerDown(e.pointerId), true);
    host.addEventListener('pointerup', (e) => settling.pointerUp(e.pointerId), true);
    host.addEventListener('pointercancel', (e) => settling.pointerGone(e.pointerId), true);
    host.addEventListener('keydown', () => settling.keyDown(), true);
    // A press would move the focus before its click is refused.
    host.addEventListener('mousedown', (event) => {
      if (!settling.open) event.preventDefault();
    });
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

  /** The heading and not the first card, or a hammering key would take it. */
  private settle(): void {
    this.settling.begin();
    if (this.hub.level() === 'overlay') return;
    this.host.scrollTop = 0;
    this.heading().nativeElement.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------ keys and pad */

  /**
   * Arrow keys move the focus like the d-pad. Enter and Space belong to the button itself. A key that is
   * held moves nothing: it may have been down since the fight.
   */
  private press({ action, key, repeat }: InputPress): boolean {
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
    if (!state || !this.ready()) return true;
    const nav = steers ? state.nav : null;
    const { activeElement } = document;
    const aPressed =
      state.aPressed && isControl(activeElement) && this.host.contains(activeElement);
    if (nav || aPressed) driveControls(this.host, { ...STILL, nav, aPressed });
    return true;
  }

  /* ----------------------------------------------------------------- choices */

  protected choose(index: number): void {
    if (!this.done()) return;
    this.sfx.play(this.cards()[index]?.set?.step === 'new' ? 'levelup' : 'item');
    this.pick.emit(index);
  }

  protected anew(canPay: boolean): void {
    if (!canPay || !this.done()) return;
    this.sfx.play('tap');
    this.reroll.emit();
  }

  protected leave(): void {
    if (!this.done()) return;
    this.sfx.play('tap');
    this.skip.emit();
  }

  /** Whether a choice counts; if so, the next one has to wait. */
  private done(): boolean {
    if (!this.settling.allows()) return false;
    this.settling.begin();
    return true;
  }

  /* ------------------------------------------------------------------ looks */

  protected colorOf({ family, kind }: OfferCard): string {
    if (family) return typeColorVar(family);
    return kind === 'heal' ? 'var(--success)' : 'var(--accent-2)';
  }

  protected dotsOf({ have, goal }: SetView): readonly boolean[] {
    return Array.from({ length: goal }, (_, i) => i < have);
  }
}
