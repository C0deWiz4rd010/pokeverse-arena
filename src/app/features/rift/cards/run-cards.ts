import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { rerollPrice } from '../../../game/rift/run';
import type { RiftAction } from '../../../game/rift/types';
import type { InputMode } from '../controls/rift-input';
import { RiftEndComponent } from '../end/end';
import { RiftForkComponent } from '../fork/fork';
import { RiftOfferComponent, type Reroll } from '../offer/offer';
import { RiftRestComponent } from '../rest/rest';
import { RiftRiddleComponent, type Answered } from '../riddle/riddle';
import type { RiftRun } from '../run/rift-run';
import { RiftRunLineComponent } from '../run/run-line';
import { RiftShopComponent } from '../shop/shop';
import { CardMenu } from './card-menu';
import { RiftLayerComponent } from './layer';

/**
 * Everything of a run that is no fight: the page that fits the phase, with the line of the run above
 * it. It passes on what was chosen and says when the next room is due.
 */
@Component({
  selector: 'pv-rift-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RiftEndComponent,
    RiftForkComponent,
    RiftLayerComponent,
    RiftOfferComponent,
    RiftRestComponent,
    RiftRiddleComponent,
    RiftRunLineComponent,
    RiftShopComponent,
  ],
  template: `
    <pv-rift-layer>
      @if (page() !== 'end') {
        <pv-rift-line [state]="state()" [mode]="mode()" (menu)="menu.open.set(true)" />
      }
      @switch (page()) {
        @case ('fork') {
          <pv-rift-fork [doors]="doors()" [state]="state()" (door)="act('door', $event)" />
        }
        @case ('offer') {
          <pv-rift-offer
            [offers]="run().offers()"
            [state]="state()"
            [rerolls]="rerolls()"
            [skippable]="skippable()"
            (pick)="act('pick', $event)"
            (reroll)="act('reroll')"
            (skip)="act('skip')"
          />
        }
        @case ('shop') {
          <pv-rift-shop
            [state]="state()"
            [offers]="run().offers()"
            (buy)="act('buy', $event)"
            (reroll)="act('reroll')"
            (leave)="act('skip')"
          />
        }
        @case ('rest') {
          <pv-rift-rest [state]="state()" (rest)="act('rest', $event)" (skip)="act('skip')" />
        }
        @case ('riddle') {
          <pv-rift-riddle
            [riddle]="answered()?.riddle ?? run().riddle()"
            [result]="answered()"
            (answer)="solve($event)"
            (goOn)="goOn()"
          />
        }
        @case ('end') {
          <pv-rift-end [state]="state()" (playAgain)="playAgain.emit()" />
        }
      }
    </pv-rift-layer>
  `,
})
export class RiftCardsComponent {
  readonly run = input.required<RiftRun>();
  readonly mode = input.required<InputMode>();
  /** Nothing is left to choose: into the next room. */
  readonly enter = output<void>();
  readonly playAgain = output<void>();

  protected readonly menu = inject(CardMenu);
  protected readonly state = computed(() => this.run().state());
  /** The run goes on with the answer itself; what came of it stays until it was read. */
  protected readonly answered = signal<Answered | null>(null);
  protected readonly page = computed(() => (this.answered() ? 'riddle' : this.state().phase));

  protected readonly doors = computed(() => this.run().map.doors[this.state().room + 1] ?? []);
  protected readonly rerolls = computed((): Reroll => {
    const state = this.state();
    const price = rerollPrice(state);
    if (price > 0) return { price, sparks: state.sparks };
    return { left: state.perks.rerolls - state.rerolled };
  });
  protected readonly skippable = computed(() => this.run().can({ t: 'skip' }));

  protected act(t: 'door' | 'pick' | 'buy' | 'rest', i: number): void;
  protected act(t: 'reroll' | 'skip'): void;
  protected act(t: string, i?: number): void {
    this.run().act((i === undefined ? { t } : { t, i }) as RiftAction);
    this.follow();
  }

  protected solve(index: number): void {
    const riddle = this.run().riddle();
    const before = this.state().sparks;
    if (!this.run().act({ t: 'answer', i: index })) return;
    this.answered.set({ riddle, index, sparks: this.state().sparks - before });
  }

  protected goOn(): void {
    this.answered.set(null);
    this.follow();
  }

  private follow(): void {
    if (this.state().phase === 'room') this.enter.emit();
  }
}
