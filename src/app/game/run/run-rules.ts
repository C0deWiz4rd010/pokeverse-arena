/**
 * What the run modes add on top of a plain fight since ruleset 1: which guardians have a
 * boss phase, which fights carry an omen. Runs saved without a ruleset get none of it.
 * Every draw uses its own seed string, so map, foe and reward rolls stay as they were.
 */
import { SeededRng } from '../../core/utils/rng';
import { omenFor, type BossScriptId, type OmenId } from '../engine';
import type { PactId } from './pacts';

/** Written into new run saves. */
export const RUN_RULESET = 1;

/** Level bonus of a guardian with a phase (instead of +4): the phase makes up for it. */
export const PHASED_BOSS_BONUS = 2;

/** The Champion's level with a phase (one below the team's listed level of 76). */
export const PHASED_CHAMPION_LEVEL = 75;
export const CHAMPION_BOSS: BossScriptId = 'fury';

/** A Spire run of this ascension has omens on its guardians too. */
const GUARDIAN_OMEN_ASCENSION = 3;

const SPIRE_SCRIPTS: Readonly<Record<number, readonly BossScriptId[]>> = {
  5: ['fury', 'snare', 'storm'],
  10: ['fury', 'snare', 'storm', 'renew'],
  15: ['fury', 'renew', 'bastion'],
};

/** No storm here: the biomes already hold their weather. */
const ODYSSEY_SCRIPTS: Readonly<Record<string, BossScriptId>> = {
  meadow: 'renew',
  forest: 'snare',
  cavern: 'bastion',
  coast: 'fury',
  volcano: 'snare',
  tundra: 'bastion',
  ruins: 'renew',
  roost: 'fury',
};

export function spireBossScript(
  seed: string | number,
  floor: number,
  chimera: boolean,
): BossScriptId {
  if (chimera) return 'renew';
  return new SeededRng(`boss-${seed}-${floor}`).pick(SPIRE_SCRIPTS[floor] ?? SPIRE_SCRIPTS[15]!);
}

export function odysseyBossScript(biomeId: string): BossScriptId {
  return ODYSSEY_SCRIPTS[biomeId] ?? 'fury';
}

/** Omens that would contradict the fight's own phase or one of the run's pacts. */
export function excludedOmens(
  script: BossScriptId | undefined,
  pacts: readonly PactId[],
): OmenId[] {
  return [
    ...(script === 'renew' ? (['no-healing'] as const) : []),
    ...(pacts.includes('unlit-crystal') ? (['open-crystals'] as const) : []),
  ];
}

export interface SpireOmenInput {
  readonly node: 'elite' | 'boss';
  readonly ascension: number;
  readonly script?: BossScriptId;
  readonly pacts: readonly PactId[];
}

export function spireOmen(
  seed: string | number,
  floor: number,
  input: SpireOmenInput,
): OmenId | undefined {
  if (input.node === 'boss' && input.ascension < GUARDIAN_OMEN_ASCENSION) return undefined;
  return omenFor(`omen-${seed}-${floor}`, excludedOmens(input.script, input.pacts)) ?? undefined;
}

export interface OdysseyOmenInput {
  readonly kind: 'wild' | 'elite' | 'boss';
  /** Completed loops of the biome cycle. */
  readonly loop: number;
  readonly script?: BossScriptId;
  readonly pacts: readonly PactId[];
}

export function odysseyOmen(
  seed: string,
  wave: number,
  input: OdysseyOmenInput,
): OmenId | undefined {
  const omened = input.kind === 'elite' || (input.kind === 'boss' && input.loop > 0);
  if (!omened) return undefined;
  return omenFor(`omen-${seed}-${wave}`, excludedOmens(input.script, input.pacts)) ?? undefined;
}

/** The strongest member by base stats moves to the end: the ace is the last one sent out. */
export function aceLast<T extends { readonly stats: object }>(team: readonly T[]): T[] {
  const total = (m: T) => Object.values(m.stats).reduce((sum: number, v) => sum + Number(v), 0);
  let ace = 0;
  team.forEach((m, i) => {
    if (total(m) > total(team[ace]!)) ace = i;
  });
  return [...team.filter((_, i) => i !== ace), ...(team.length ? [team[ace]!] : [])];
}
