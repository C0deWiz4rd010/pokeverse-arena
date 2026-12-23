/** The battle coach: what it records, what it may choose between and what it answers. */
import type {
  AiTier,
  Battler,
  BattleRules,
  BossScriptId,
  SideIndex,
  Terrain,
  TeamAction,
  Weather,
} from '../engine';

export const COACH = {
  /** Playouts per candidate in the first pass. */
  screen: 8,
  /** Fresh paired playouts for a candidate that passed the first pass. */
  confirm: 32,
  /** How many decisions get the second pass. */
  top: 3,
  /** The least gain in win probability worth naming. */
  minGain: 0.25,
  z: 2,
  maxTurnsPlayout: 40,
  maxDecisions: 40,
  maxSteps: 150,
  /** A start position won this rarely is a bad matchup. */
  matchupAt: 0.15,
  /** A fall of the win chance this large, with bad dice, was luck. */
  luckDrop: 0.35,
  /** Chance of a random decision in every second playout, so advice does not need perfect play. */
  careless: 0.35,
} as const;

export type RecordStep =
  | { readonly t: 'turn'; readonly a: TeamAction; readonly b: TeamAction }
  | { readonly t: 'send'; readonly side: SideIndex; readonly to: number };

/** Everything the match was built from; must mirror the options given to `TeamBattle`. */
export interface BattleSetupRecord {
  readonly seed: string;
  readonly teams: readonly [readonly Battler[], readonly Battler[]];
  readonly rules?: BattleRules;
  readonly aiTier: AiTier;
  readonly startHpA?: readonly number[];
  readonly startHpB?: readonly number[];
  readonly field?: { readonly weather?: Weather; readonly terrain?: Terrain };
  readonly boss?: BossScriptId;
  readonly teraLocked?: boolean;
  readonly noSwitch?: boolean;
}

export interface BattleRecord extends BattleSetupRecord {
  readonly v: 1;
  readonly steps: readonly RecordStep[];
  /** FNV hash of all events, so a replay that drifts is noticed. */
  readonly check: string;
}

export type CoachChoice =
  | {
      readonly kind: 'move';
      readonly index: number;
      readonly tera: boolean;
      /** Move slug. */
      readonly move: string;
      readonly pivotTo?: number;
      readonly pivotName?: string;
    }
  | { readonly kind: 'switch'; readonly to: number; readonly name: string }
  | { readonly kind: 'send'; readonly to: number; readonly name: string };

export type CoachReason =
  | { readonly kind: 'ko-sure'; readonly accuracy: number }
  | { readonly kind: 'ko-chance'; readonly rolls: number }
  | { readonly kind: 'more-damage'; readonly alt: number; readonly actual: number }
  | {
      readonly kind: 'takes-less';
      readonly altPct: number;
      readonly actualPct: number;
      /** The foe has shown no attack yet: the numbers rest on an assumed one. */
      readonly assumed: boolean;
    }
  | { readonly kind: 'hits-weakness' }
  | { readonly kind: 'replays-only' };

export type LuckKind = 'crit' | 'miss' | 'flinch';

export type CoachResult =
  | {
      readonly kind: 'advice';
      readonly turn: number;
      readonly replacement: boolean;
      readonly actual: CoachChoice;
      readonly better: CoachChoice;
      readonly winsActual: number;
      readonly winsBetter: number;
      readonly samples: number;
      /** Species slugs of the two active Pokémon at the turning point. */
      readonly me: string;
      readonly foe: string;
      readonly reason: CoachReason;
    }
  | { readonly kind: 'matchup'; readonly wins: number; readonly samples: number }
  | { readonly kind: 'luck'; readonly turn: number; readonly event: LuckKind }
  | { readonly kind: 'none' }
  | { readonly kind: 'unavailable' };
