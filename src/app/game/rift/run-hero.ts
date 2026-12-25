/** Your Pokémon between two rooms: its maximum HP, what a heal is worth, and how it enters a room. */
import { idiv } from './fixed';
import { heroFromKit, kitOf } from './kit';
import { foldMods } from './mods';
import type { HeroSpec, Kit, RiftState } from './types';

/** `parseRun` lets no unknown species in, so this can only be a mistake in the code. */
function kitFor(species: number): Kit {
  const kit = kitOf(species);
  if (!kit) throw new Error(`Rift has no kit for species ${species}`);
  return kit;
}

const NO_HELP = { tempo: 100, warnPct: 100, damagePct: 100 } as const;

/** The same number that `createWorld` works out. Help and risk have no part in it. */
export function maxHpOf({
  species,
  build,
  perks,
}: Pick<RiftState, 'species' | 'build' | 'perks'>): number {
  const { hpPct } = foldMods({ build, perks, assist: NO_HELP, risk: 0 });
  return idiv(kitFor(species).stats.hp * hpPct, 100);
}

/**
 * HP that a heal of `pct` percent of the maximum really gives: with the healing bonus, at least 1,
 * and never more than are missing. Every heal between two rooms goes through here.
 */
export function healOf(s: RiftState, pct: number): number {
  const max = maxHpOf(s);
  const heal = Math.max(1, idiv(max * pct * foldMods(s).healPct, 10_000));
  return Math.max(0, Math.min(heal, max - s.hp));
}

export function heroSpec(s: RiftState): HeroSpec {
  return heroFromKit(kitFor(s.species), foldMods(s), s.hp, s.revived);
}
