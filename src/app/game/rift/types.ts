/**
 * All types of Rift Hunter (`docs/rift-contract.md`, section 3). Types only: later steps add logic,
 * not types.
 */
import type { StatKey } from '../../core/utils/stat-calculator';
import type { PokemonType } from '../../core/utils/type-chart';

export type AilmentId =
  | 'burn'
  | 'poison'
  | 'toxic'
  | 'paralysis'
  | 'freeze'
  | 'sleep'
  | 'confusion';
export type ArchetypeId = 'swarmer' | 'runner' | 'shooter' | 'thrower' | 'guard' | 'caller';
export type BossId = 'snorlax' | 'steelix' | 'giratina';
/** What is special about an elite foe, apart from its HP. */
export type EliteId = 'swift' | 'shield' | 'split';
export type FamilyId = 'fire' | 'electric' | 'ice' | 'water' | 'grass' | 'rock';
export type BoonId = `${FamilyId}-${'first' | 'others' | 'dodge' | 'passive'}`;
export type ItemId =
  | 'life-orb'
  | 'leftovers'
  | 'scope-lens'
  | 'focus-sash'
  | 'quick-claw'
  | 'wide-lens'
  | 'shell-bell'
  | 'metronome';
export type MoveShape = 'shot' | 'fan' | 'cone' | 'lane' | 'blast' | 'ring' | 'dash' | 'patch';
export type RoomKind = 'fight' | 'elite' | 'boss' | 'shop' | 'rest' | 'riddle';
export type RiskLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type Outcome = 'running' | 'cleared' | 'down';

export type Offer =
  | { readonly t: 'boon'; readonly id: BoonId; readonly rank: 1 | 2 }
  | { readonly t: 'item'; readonly id: ItemId }
  | { readonly t: 'heal'; readonly pct: number };

/** A move as the data generator writes it. */
export interface RawMove {
  readonly slug: string;
  readonly type: PokemonType;
  readonly special: boolean;
  readonly power: number;
  readonly accuracy: number;
  readonly priority: number;
  /** Mean number of hits × 100. */
  readonly hits100: number;
  /** Percent of the damage; negative = recoil. */
  readonly drain: number;
  readonly ailment?: AilmentId;
  readonly chance: number;
}

/** A move as the simulation uses it; times in ticks. */
export interface RiftMove {
  readonly slug: string;
  readonly type: PokemonType;
  readonly special: boolean;
  readonly power: number;
  readonly shape: MoveShape;
  readonly cooldown: number;
  readonly windup: number;
  readonly homing: boolean;
  readonly ailment?: { readonly id: AilmentId; readonly chance: number };
  readonly drain: number;
  readonly recoil: number;
}

export interface Kit {
  readonly species: number;
  readonly types: readonly PokemonType[];
  readonly stats: Readonly<Record<StatKey, number>>;
  readonly moves: readonly RiftMove[];
}

/** Everything boons, items, comforts and assists add up to. Percentages: 100 = unchanged. */
export interface Mods {
  readonly boons: Readonly<Partial<Record<BoonId, 1 | 2>>>;
  readonly sets: Readonly<Partial<Record<FamilyId, 2 | 4>>>;
  readonly items: readonly ItemId[];
  readonly hpPct: number;
  readonly damagePct: number;
  readonly cooldownPct: number;
  readonly areaPct: number;
  readonly takenPct: number;
  readonly healPct: number;
  readonly critPct: number;
}

export interface HeroSpec extends Kit {
  readonly mods: Mods;
  /** HP on entering the room. */
  readonly hp: number;
  readonly revived: boolean;
}

export interface Wave {
  readonly foes: readonly {
    readonly kind: ArchetypeId;
    readonly species: number;
    /** Index into {@link RoomSpec.holes}. */
    readonly hole: number;
    /** Only the strong foe of an elite room has this. */
    readonly elite?: EliteId;
  }[];
}

export interface RoomSpec {
  readonly room: number;
  readonly zone: 0 | 1 | 2;
  readonly kind: 'fight' | 'elite' | 'boss';
  /** Size in tiles. */
  readonly w: number;
  readonly h: number;
  /** Row by row, `w * h` entries; anything but 0 is a wall. Outside the room everything is wall. */
  readonly solid: Uint8Array;
  /** Tile (column, row); you start in its middle. */
  readonly spawn: readonly [number, number];
  /** Tiles where foes appear. */
  readonly holes: readonly (readonly [number, number])[];
  readonly waves: readonly Wave[];
  readonly boss?: BossId;
  readonly risk: RiskLevel;
  readonly warnPct: number;
}

export interface Build {
  readonly boons: readonly { readonly id: BoonId; readonly rank: 1 | 2 }[];
  readonly items: readonly ItemId[];
}

export interface Assist {
  readonly tempo: 70 | 85 | 100;
  readonly warnPct: 100 | 130 | 160;
  readonly damagePct: 100 | 70 | 40;
}

/** What the camp adds to a run. */
export interface Perks {
  readonly hp: 0 | 1 | 2 | 3;
  readonly rerolls: 0 | 1 | 2 | 3;
  readonly sparks: 0 | 1 | 2 | 3;
  readonly items: readonly ItemId[];
}

export interface RiftState {
  readonly rev: number;
  readonly daily: boolean;
  readonly phase: 'fork' | 'room' | 'offer' | 'shop' | 'rest' | 'riddle' | 'end';
  readonly room: number;
  readonly path: readonly number[];
  readonly species: number;
  readonly hp: number;
  readonly sparks: number;
  readonly build: Build;
  readonly risk: RiskLevel;
  readonly perks: Perks;
  readonly assist: Assist;
  /** The strongest help used in this run. */
  readonly eased: Assist;
  readonly revived: boolean;
  readonly rerolled: number;
  readonly restarts: number;
  readonly roomRestarts: number;
  readonly ticks: number;
  readonly kills: number;
  readonly shards: number;
  readonly won: boolean;
}

export type RiftAction =
  | {
      readonly t: 'cleared';
      readonly hp: number;
      readonly revived: boolean;
      readonly ticks: number;
      readonly kills: number;
    }
  | { readonly t: 'down'; readonly ticks: number; readonly kills: number }
  | { readonly t: 'door' | 'pick' | 'buy' | 'rest' | 'answer'; readonly i: number }
  /** In a fight with what happened in it so far. */
  | { readonly t: 'quit'; readonly ticks?: number; readonly kills?: number }
  | { readonly t: 'reroll' | 'skip' | 'resume' }
  | { readonly t: 'assist'; readonly assist: Assist };

export interface RiftMap {
  readonly families: readonly FamilyId[];
  readonly doors: readonly (readonly RoomKind[])[];
}
