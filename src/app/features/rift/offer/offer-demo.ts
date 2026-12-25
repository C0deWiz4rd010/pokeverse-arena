/** The cards without a run around them (`?offer=`), to look at every kind of offer without a fight. */
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { SeededRng } from '../../../core/utils/rng';
import { FAMILIES } from '../../../game/rift/boons';
import { KITS } from '../../../game/rift/data/kits';
import { applyOffer, rollOffer } from '../../../game/rift/offers';
import type { FamilyId, RiftState } from '../../../game/rift/types';
import { RiftLayerComponent } from '../cards/layer';
import { RiftOfferComponent, type Reroll } from './offer';

const FREE_REROLLS = 2;
const PRICE = 10;
/** The last boss gives no offer. */
const LAST_ROOM = 13;

interface DemoState {
  readonly families: readonly FamilyId[];
  readonly run: RiftState;
}

/**
 * A made-up run in the middle of nowhere: as many rooms played as the seed says, with a card taken
 * after each. Three words set the scene instead: `start` (nothing yet), `boss` (after the first
 * boss) and `hurt` (little HP).
 */
export function demoState(seed: string): DemoState {
  const rng = new SeededRng(`${seed}:demo`);
  const families = rng.shuffle(FAMILIES).slice(0, 4);
  const help = { tempo: 100, warnPct: 100, damagePct: 100 } as const;
  let run: RiftState = {
    rev: 0,
    daily: false,
    phase: 'offer',
    room: 0,
    path: [],
    species: rng.pick(KITS).species,
    hp: seed === 'hurt' ? 1 : 999,
    sparks: 0,
    build: { boons: [], items: [] },
    risk: 0,
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    assist: help,
    eased: help,
    revived: false,
    rerolled: 0,
    restarts: 0,
    roomRestarts: 0,
    ticks: 0,
    kills: 0,
    shards: 0,
    won: false,
  };
  const room = seed === 'start' ? 0 : seed === 'boss' ? 4 : rng.int(1, LAST_ROOM);
  while (run.room < room) run = taken(run, families, seed, rng.int(0, 2));
  return { families, run };
}

/** The next room, with card `index` of this one or with none. */
function taken(
  run: RiftState,
  families: readonly FamilyId[],
  seed: string,
  index: number | null,
): RiftState {
  const card = index === null ? null : rollOffer(run, families, seed)[index]!;
  return {
    ...run,
    room: (run.room + 1) % (LAST_ROOM + 1),
    rerolled: 0,
    build: card ? applyOffer(run.build, card) : run.build,
  };
}

@Component({
  selector: 'pv-rift-offer-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RiftLayerComponent, RiftOfferComponent],
  template: `
    <pv-rift-layer>
      <pv-rift-offer
        [offers]="offers()"
        [state]="state().run"
        [rerolls]="rerolls()"
        (pick)="next($event)"
        (reroll)="again()"
        (skip)="next(null)"
      />
    </pv-rift-layer>
  `,
})
export class RiftOfferDemoComponent {
  readonly seed = input.required<string>();

  protected readonly state = linkedSignal(() => demoState(this.seed()));
  protected readonly offers = computed(() => {
    const { run, families } = this.state();
    return rollOffer(run, families, this.seed());
  });
  /** Two for nothing, one for Sparks, and then the Sparks are gone. */
  protected readonly rerolls = computed((): Reroll => {
    const left = FREE_REROLLS - this.state().run.rerolled;
    return left > 0 ? { left } : { price: PRICE, sparks: left === 0 ? PRICE + 4 : 4 };
  });

  protected next(index: number | null): void {
    this.state.update(({ run, families }) => ({
      families,
      run: taken(run, families, this.seed(), index),
    }));
  }

  protected again(): void {
    this.state.update(({ run, families }) => ({
      families,
      run: { ...run, rerolled: run.rerolled + 1 },
    }));
  }
}
