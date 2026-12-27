/**
 * One run in memory: seed, map and state as signals, and one way to change them. The rules are in
 * `game/rift/run.ts`; whoever wants to know whether something is possible asks them too.
 */
import { computed, signal, untracked, type Signal, type WritableSignal } from '@angular/core';
import { NO_HELP } from '../../../game/rift/help';
import { kitOf } from '../../../game/rift/kit';
import { buildMap, kindOf } from '../../../game/rift/map';
import { riddleOf } from '../../../game/rift/riddle';
import { newRun, offersOf, reduceRun } from '../../../game/rift/run';
import type { RiftAction, RiftMap, RiftState } from '../../../game/rift/types';

/** Until the start page lets you choose (D-7). */
const FIRST_HERO = 25;

/** Free runs get a seed nobody can guess; the rules never make one themselves. */
export function randomSeed(): string {
  const parts = crypto.getRandomValues(new Uint32Array(2));
  return Array.from(parts, (part) => part.toString(36)).join('');
}

/**
 * A new run without comforts or risk; Pikachu plays for a species without a kit. Help comes in with
 * the first room, see `RunCourse`.
 */
export function startRun(seed = randomSeed(), species = FIRST_HERO): RiftRun {
  return new RiftRun(
    seed,
    newRun({
      species: kitOf(species) ? species : FIRST_HERO,
      risk: 0,
      assist: NO_HELP,
      perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
      daily: false,
    }),
  );
}

export class RiftRun {
  readonly map: RiftMap;
  private readonly now: WritableSignal<RiftState>;
  readonly state: Signal<RiftState>;

  constructor(
    readonly seed: string,
    start: RiftState,
  ) {
    this.map = buildMap(seed);
    this.now = signal(start);
    this.state = this.now.asReadonly();
  }

  /** What kind of room you are in; before a door, the one you have just done. */
  readonly kind = computed(() => kindOf(this.state(), this.map));

  /** Which cards lie on the table. Healing at the trader leaves them where they are. */
  private readonly table = computed(() => {
    const { room, phase, rerolled } = this.state();
    return `${room} ${phase} ${rerolled}`;
  });
  readonly offers = computed(() => {
    this.table();
    return offersOf(untracked(this.state), this.seed);
  });

  readonly riddle = computed(() => riddleOf(this.state(), this.seed));

  /** False when the rules refuse it; then nothing has changed. */
  act(action: RiftAction): boolean {
    const before = this.now();
    this.now.set(reduceRun(before, action, this.seed));
    return this.now() !== before;
  }

  /** Whether the rules would accept it now. */
  can(action: RiftAction): boolean {
    return reduceRun(this.state(), action, this.seed) !== this.state();
  }
}
