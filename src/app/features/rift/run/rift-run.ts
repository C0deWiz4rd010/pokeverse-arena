/**
 * One run as the pages see it: seed, map and state as signals, and one way to change them. The rules
 * are in `game/rift/run.ts`; whoever wants to know whether something is possible asks them too. Who
 * saves it, if anybody, is up to {@link Apply}; `rift.service.ts` does.
 */
import { computed, signal, untracked, type Signal, type WritableSignal } from '@angular/core';
import { NO_HELP } from '../../../game/rift/help';
import { kitOf } from '../../../game/rift/kit';
import { buildMap, kindOf } from '../../../game/rift/map';
import { EMPTY_RIFT_META, FREE_HEROES } from '../../../game/rift/meta';
import { perksOf } from '../../../game/rift/perks';
import { riddleOf } from '../../../game/rift/riddle';
import { newRun, offersOf, reduceRun } from '../../../game/rift/run';
import type { RiftAction, RiftMap, RiftState, RiskLevel } from '../../../game/rift/types';

/** Beginners do best with Pikachu, see `start/heroes.ts`. */
export const FIRST_HERO = FREE_HEROES[0]!;

/** Does an action. Null = it could not be done to this state, for example because it is old. */
export type Apply = (state: RiftState, action: RiftAction) => RiftState | null;

/** Free runs get a seed nobody can guess; the rules never make one themselves. */
export function randomSeed(): string {
  const parts = crypto.getRandomValues(new Uint32Array(2));
  return Array.from(parts, (part) => part.toString(36)).join('');
}

/**
 * How a free run begins; Pikachu plays for a species without a kit. What the `camp` gives
 * is asked for here and never again: the state keeps it. Help comes in with the first room, see
 * `RunCourse`.
 */
export function freshState(
  species = FIRST_HERO,
  camp = EMPTY_RIFT_META.camp,
  risk: RiskLevel = 0,
): RiftState {
  return newRun({
    species: kitOf(species) ? species : FIRST_HERO,
    risk,
    assist: NO_HELP,
    perks: perksOf(camp),
    daily: false,
  });
}

/** A new run that nobody saves. */
export function startRun(seed = randomSeed(), species = FIRST_HERO): RiftRun {
  return new RiftRun(seed, freshState(species));
}

export class RiftRun {
  readonly map: RiftMap;
  private readonly now: WritableSignal<RiftState>;
  readonly state: Signal<RiftState>;

  constructor(
    readonly seed: string,
    start: RiftState,
    private readonly apply: Apply = (state, action) => reduceRun(state, action, seed),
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
    const after = this.apply(before, action);
    if (!after || after === before) return false;
    this.now.set(after);
    return true;
  }

  /** Whether the rules would accept it now. */
  can(action: RiftAction): boolean {
    return reduceRun(this.state(), action, this.seed) !== this.state();
  }
}
