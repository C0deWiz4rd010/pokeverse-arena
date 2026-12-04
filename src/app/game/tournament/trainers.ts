/**
 * Pure trainer helpers for tournaments: CPU identities, DiceBear avatars, the loadout CPU
 * Pokémon fight with (real moves, item and Tera type — without fetching any move data), and
 * small team-math utilities.
 */
import type { StatKey } from '../../core/utils/stat-calculator';
import { POKEMON_TYPES, singleEffectiveness, type PokemonType } from '../../core/utils/type-chart';
import {
  HELD_ITEMS,
  pickMoveset,
  pickTeraType,
  type Battler,
  type BattleMove,
  type ItemId,
} from '../engine';
import type { Trainer } from './types';

export const TRAINER_TITLES = [
  'Ace Trainer',
  'Veteran',
  'Gym Hopeful',
  'Elite Hopeful',
  'Ranger',
  'Hex Maniac',
  'Black Belt',
  'Cooltrainer',
  'Dragon Tamer',
  'Psychic',
  'Bug Catcher',
  'Champion-in-Training',
  'Ruin Maniac',
  'Beauty',
  'Guitarist',
];

export const TRAINER_NAMES = [
  'Rowan',
  'Sable',
  'Iris',
  'Cyrus',
  'Lyra',
  'Volk',
  'Mira',
  'Ezra',
  'Nova',
  'Kael',
  'Wren',
  'Drake',
  'Suki',
  'Bram',
  'Faye',
  'Onyx',
  'Vesper',
  'Cleo',
  'Roan',
  'Thea',
];

/**
 * Deterministic trainer portrait via the DiceBear avatar library (HTTP API, no
 * bundled assets). The same seed always yields the same character, so a trainer
 * looks identical across the bracket, the match and the champion screen.
 */
export function trainerAvatar(seed: string, accent = false): string {
  const params = new URLSearchParams({
    seed,
    radius: '50',
    backgroundType: 'gradientLinear',
    backgroundColor: accent ? 'ffd166,ffb703,fb8500' : 'b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf,c8f7c5',
  });
  return `https://api.dicebear.com/9.x/adventurer/svg?${params.toString()}`;
}

type Attack = Omit<BattleMove, 'type' | 'damageClass'>;

/**
 * One real, widely distributed attack per type and class (name, power, accuracy, PP and rider
 * as in the games). CPU Pokémon get their moves from here instead of ~180 move requests per
 * tournament.
 */
const CPU_ATTACKS: Record<PokemonType, { physical: Attack; special: Attack }> = {
  normal: {
    physical: {
      name: 'body-slam',
      power: 85,
      accuracy: 100,
      pp: 15,
      flags: { contact: true },
      secondary: { chance: 30, status: 'paralysis' },
    },
    special: { name: 'hyper-voice', power: 90, accuracy: 100, pp: 10, flags: { sound: true } },
  },
  fire: {
    physical: {
      name: 'fire-punch',
      power: 75,
      accuracy: 100,
      pp: 15,
      flags: { contact: true, punch: true },
      secondary: { chance: 10, status: 'burn' },
    },
    special: {
      name: 'flamethrower',
      power: 90,
      accuracy: 100,
      pp: 15,
      secondary: { chance: 10, status: 'burn' },
    },
  },
  water: {
    physical: {
      name: 'waterfall',
      power: 80,
      accuracy: 100,
      pp: 15,
      flags: { contact: true },
      secondary: { chance: 20, flinch: true },
    },
    special: { name: 'surf', power: 90, accuracy: 100, pp: 15 },
  },
  electric: {
    physical: {
      name: 'thunder-punch',
      power: 75,
      accuracy: 100,
      pp: 15,
      flags: { contact: true, punch: true },
      secondary: { chance: 10, status: 'paralysis' },
    },
    special: {
      name: 'thunderbolt',
      power: 90,
      accuracy: 100,
      pp: 15,
      secondary: { chance: 10, status: 'paralysis' },
    },
  },
  grass: {
    physical: { name: 'seed-bomb', power: 80, accuracy: 100, pp: 15 },
    special: {
      name: 'energy-ball',
      power: 90,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 10, boosts: { 'special-defense': -1 } },
    },
  },
  ice: {
    physical: {
      name: 'ice-punch',
      power: 75,
      accuracy: 100,
      pp: 15,
      flags: { contact: true, punch: true },
      secondary: { chance: 10, status: 'freeze' },
    },
    special: {
      name: 'ice-beam',
      power: 90,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 10, status: 'freeze' },
    },
  },
  fighting: {
    physical: { name: 'brick-break', power: 75, accuracy: 100, pp: 15, flags: { contact: true } },
    special: { name: 'aura-sphere', power: 80, accuracy: 0, pp: 20 },
  },
  poison: {
    physical: {
      name: 'poison-jab',
      power: 80,
      accuracy: 100,
      pp: 20,
      flags: { contact: true },
      secondary: { chance: 30, status: 'poison' },
    },
    special: {
      name: 'sludge-bomb',
      power: 90,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 30, status: 'poison' },
    },
  },
  ground: {
    physical: { name: 'earthquake', power: 100, accuracy: 100, pp: 10 },
    special: {
      name: 'earth-power',
      power: 90,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 10, boosts: { 'special-defense': -1 } },
    },
  },
  flying: {
    physical: { name: 'drill-peck', power: 80, accuracy: 100, pp: 20, flags: { contact: true } },
    special: {
      name: 'air-slash',
      power: 75,
      accuracy: 95,
      pp: 15,
      secondary: { chance: 30, flinch: true },
    },
  },
  psychic: {
    physical: {
      name: 'zen-headbutt',
      power: 80,
      accuracy: 90,
      pp: 15,
      flags: { contact: true },
      secondary: { chance: 20, flinch: true },
    },
    special: {
      name: 'psychic',
      power: 90,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 10, boosts: { 'special-defense': -1 } },
    },
  },
  bug: {
    physical: { name: 'x-scissor', power: 80, accuracy: 100, pp: 15, flags: { contact: true } },
    special: {
      name: 'bug-buzz',
      power: 90,
      accuracy: 100,
      pp: 10,
      flags: { sound: true },
      secondary: { chance: 10, boosts: { 'special-defense': -1 } },
    },
  },
  rock: {
    physical: {
      name: 'rock-slide',
      power: 75,
      accuracy: 90,
      pp: 10,
      secondary: { chance: 30, flinch: true },
    },
    special: { name: 'power-gem', power: 80, accuracy: 100, pp: 20 },
  },
  ghost: {
    physical: {
      name: 'shadow-claw',
      power: 70,
      accuracy: 100,
      pp: 15,
      critStage: 1,
      flags: { contact: true },
    },
    special: {
      name: 'shadow-ball',
      power: 80,
      accuracy: 100,
      pp: 15,
      secondary: { chance: 20, boosts: { 'special-defense': -1 } },
    },
  },
  dragon: {
    physical: { name: 'dragon-claw', power: 80, accuracy: 100, pp: 15, flags: { contact: true } },
    special: { name: 'dragon-pulse', power: 85, accuracy: 100, pp: 10 },
  },
  dark: {
    physical: {
      name: 'crunch',
      power: 80,
      accuracy: 100,
      pp: 15,
      flags: { contact: true, bite: true },
      secondary: { chance: 20, boosts: { defense: -1 } },
    },
    special: {
      name: 'dark-pulse',
      power: 80,
      accuracy: 100,
      pp: 15,
      secondary: { chance: 20, flinch: true },
    },
  },
  steel: {
    physical: {
      name: 'iron-head',
      power: 80,
      accuracy: 100,
      pp: 15,
      flags: { contact: true },
      secondary: { chance: 30, flinch: true },
    },
    special: {
      name: 'flash-cannon',
      power: 80,
      accuracy: 100,
      pp: 10,
      secondary: { chance: 10, boosts: { 'special-defense': -1 } },
    },
  },
  fairy: {
    physical: {
      name: 'play-rough',
      power: 90,
      accuracy: 90,
      pp: 10,
      flags: { contact: true },
      secondary: { chance: 10, boosts: { attack: -1 } },
    },
    special: {
      name: 'moonblast',
      power: 95,
      accuracy: 100,
      pp: 15,
      secondary: { chance: 30, boosts: { 'special-attack': -1 } },
    },
  },
};

/** Role-based utility moves a CPU Pokémon may carry. */
const CPU_UTILITY: readonly BattleMove[] = [
  {
    name: 'swords-dance',
    type: 'normal',
    power: 0,
    accuracy: 0,
    damageClass: 'status',
    pp: 20,
    target: 'self',
    boosts: { attack: 2 },
  },
  {
    name: 'nasty-plot',
    type: 'dark',
    power: 0,
    accuracy: 0,
    damageClass: 'status',
    pp: 20,
    target: 'self',
    boosts: { 'special-attack': 2 },
  },
  {
    name: 'toxic',
    type: 'poison',
    power: 0,
    accuracy: 90,
    damageClass: 'status',
    pp: 10,
    target: 'opponent',
    inflictStatus: 'toxic',
  },
];

/** The real attack of a type in the given class. */
export function cpuAttack(type: PokemonType, special: boolean): BattleMove {
  const entry = CPU_ATTACKS[type];
  const base = special ? entry.special : entry.physical;
  return { ...base, type, damageClass: special ? 'special' : 'physical' };
}

/** Defending types an attacking type hits super-effectively. */
function superEffective(type: PokemonType): PokemonType[] {
  return POKEMON_TYPES.filter((def) => singleEffectiveness(type, def) >= 2);
}

/** Up to `n` coverage types, each hitting the most types nothing picked so far hits hard. */
export function coverageTypes(stabs: readonly PokemonType[], n: number): PokemonType[] {
  const covered = new Set(stabs.flatMap(superEffective));
  const picked: PokemonType[] = [];
  for (let k = 0; k < n; k++) {
    let best: PokemonType | undefined;
    let bestHits = 0;
    for (const type of POKEMON_TYPES) {
      if (stabs.includes(type) || picked.includes(type)) continue;
      const hits = superEffective(type).filter((def) => !covered.has(def)).length;
      if (hits > bestHits) {
        bestHits = hits;
        best = type;
      }
    }
    if (!best) break;
    picked.push(best);
    for (const def of superEffective(best)) covered.add(def);
  }
  return picked;
}

/** Defensive Pokémon: noticeably more bulk than offence. */
function isBulky(stats: Record<StatKey, number>): boolean {
  const bulk = stats.hp + stats.defense + stats['special-defense'];
  const offence = Math.max(stats.attack, stats['special-attack']) + stats.speed;
  return bulk > offence * 1.5;
}

/** A held item by role: Leftovers for walls, Life Orb for fast attackers, else a STAB booster. */
function cpuItem(
  types: readonly PokemonType[],
  stats: Record<StatKey, number>,
): ItemId | undefined {
  if (isBulky(stats)) return 'leftovers';
  if (stats.speed >= Math.max(stats.attack, stats['special-attack'])) return 'life-orb';
  return HELD_ITEMS.find((i) => i.typeBoost?.type === types[0])?.id;
}

/** Everything a CPU tournament Pokémon fights with, besides its stats and ability. */
export interface CpuLoadout {
  readonly moves: BattleMove[];
  readonly item?: ItemId;
  readonly teraType?: PokemonType;
}

/**
 * Real moves (one STAB per type in the class of the higher attacking stat, coverage moves for
 * what the STABs miss, and a role move: Toxic for walls, Swords Dance / Nasty Plot for attackers
 * — ordered like the factory's sets), a held item and a Tera type for a CPU tournament Pokémon.
 * Deterministic and request-free.
 */
export function cpuLoadout(
  types: readonly PokemonType[],
  stats: Record<StatKey, number>,
): CpuLoadout {
  const special = stats['special-attack'] > stats.attack;
  const stabs: readonly PokemonType[] = types.length ? types : ['normal'];
  const candidates = stabs.map((t) => cpuAttack(t, special));
  // STABs plus coverage fill three attack slots; the fourth is a role move.
  for (const t of coverageTypes(stabs, Math.max(1, 3 - stabs.length))) {
    candidates.push(cpuAttack(t, special));
  }
  // Walls poison, attackers set up in the class they attack with.
  const role = isBulky(stats) ? 'toxic' : special ? 'nasty-plot' : 'swords-dance';
  candidates.push(...CPU_UTILITY.filter((m) => m.name === role));
  const owner = { types: [...stabs], stats };
  const moves = pickMoveset(candidates, owner);
  return { moves, item: cpuItem(stabs, stats), teraType: pickTeraType(owner, moves) };
}

/** Scale every stat by `factor` (level boosts for rivals and Boss Ascent foes). */
export function scaleStats(
  stats: Record<StatKey, number>,
  factor: number,
): Record<StatKey, number> {
  const out = {} as Record<StatKey, number>;
  for (const key of Object.keys(stats) as StatKey[]) out[key] = Math.round(stats[key] * factor);
  return out;
}

/** Sum of every stat on every team member — the seeding / rival-pick yardstick. */
export function teamStrength(t: Trainer): number {
  return t.team.reduce((sum, m) => sum + Object.values(m.stats).reduce((a, b) => a + b, 0), 0);
}

/** The player or the CPU trainer at `index`, with a stable identity. */
export function makeTrainer(index: number, isPlayer: boolean, team: Battler[]): Trainer {
  if (isPlayer) {
    return {
      id: 'player',
      name: 'You',
      title: 'Challenger',
      avatar: trainerAvatar('Champion-Ace', true),
      team,
      isPlayer: true,
    };
  }
  const name = TRAINER_NAMES[(index * 7) % TRAINER_NAMES.length]!;
  return {
    id: `cpu-${index}`,
    name,
    title: TRAINER_TITLES[index % TRAINER_TITLES.length]!,
    avatar: trainerAvatar(`${name}-${index}`),
    team,
  };
}
