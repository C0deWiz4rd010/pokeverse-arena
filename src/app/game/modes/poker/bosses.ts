/** The ten bosses and which of them a run meets (`docs/poker-contract.md`, section 2.7). */
import type { Trait } from '../../../core/api/trait-index';
import { streamRng } from '../../../core/utils/rng';
import type { CharmId } from './charms';
import type { DeckId, Feature } from './types';

export interface Boss {
  /** May be the first boss (round 3) or the last one (round 15). The others come in between. */
  readonly first?: true;
  readonly last?: true;
  /** Features that do not count. */
  readonly mutes?: readonly Feature[];
  /** Cards that lose a quarter of their chips. */
  readonly cuts?: (mon: Trait) => boolean;
  /** At most so many hands and swaps in the round. */
  readonly hands?: number;
  readonly swaps?: number;
}

/** Never reorder: the bosses of a seed are drawn from this list. */
export const BOSSES = {
  fog: { last: true, mutes: ['color'] },
  jumble: { last: true, mutes: ['type'] },
  mirrors: { last: true, mutes: ['shape', 'egg'] },
  /** 1 m or taller. */
  ceiling: { first: true, last: true, cuts: (mon) => mon.height >= 10 },
  nest: { last: true, cuts: (mon) => mon.evolvesFrom !== null },
  short: { first: true, last: true, hands: 3 },
  /** Half the combo when the best feature is that of the hand before (`score.ts`). */
  echo: { last: true },
  /** Every bonus after the best one counts half (`score.ts`). */
  tunnel: { last: true },
  sticky: { first: true, swaps: 1 },
  /** The oldest charm does nothing ({@link awake}). */
  sleepy: {},
} as const satisfies Record<string, Boss>;

export type BossId = keyof typeof BOSSES;

export const BOSS_IDS = Object.keys(BOSSES) as readonly BossId[];

/** One boss with its optional parts, which the exact type of the table hides. */
export const bossOf = (id: BossId): Boss => BOSSES[id];

/** Last bosses that would decide the run for a deck: it could hardly win against them. */
export const NEVER_LAST: Readonly<Partial<Record<DeckId, readonly BossId[]>>> = {
  dusk: ['fog'],
  ember: ['mirrors'],
};

/** Every third round is a boss round. */
export const BOSS_EVERY = 3;

/** The bosses of rounds 3, 6, 9, 12 and 15. The last one is drawn first, because it matters most. */
export function bossesFor(seed: string, deckId: DeckId): readonly BossId[] {
  const rng = streamRng(seed, 'bosses', 0);
  const barred = NEVER_LAST[deckId] ?? [];
  const last = rng.pick(BOSS_IDS.filter((id) => bossOf(id).last && !barred.includes(id)));
  const first = rng.pick(BOSS_IDS.filter((id) => bossOf(id).first && id !== last));
  const rest = rng.shuffle(BOSS_IDS.filter((id) => id !== last && id !== first));
  return [first, ...rest.slice(0, 3), last];
}

/** The boss of a round, or null in a normal one. */
export const bossAt = (seed: string, deckId: DeckId, round: number): BossId | null =>
  bossesFor(seed, deckId)[round / BOSS_EVERY - 1] ?? null;

/** The charms that work against this boss; the first one is the oldest. */
export const awake = (charms: readonly CharmId[], boss: BossId | null): readonly CharmId[] =>
  boss === 'sleepy' ? charms.slice(1) : charms;
