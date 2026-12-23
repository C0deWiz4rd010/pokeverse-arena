/**
 * Resume support for the roguelike modes (Ascension Spire, Odyssey). A snapshot is written
 * whenever a floor / wave starts and read back — defensively, since it comes from storage — so
 * a reload offers "Continue run". Pure parsing only; the services own the storage calls.
 */
import { HELD_ITEMS, parseOmenId, type Battler, type ItemId } from '../engine';
import { relicById, type RelicId } from '../spire/relics';
import type { SpireNode } from '../spire/spire-types';
import { sanitizePacts, type PactId } from './pacts';
import { RUN_RULESET } from './run-rules';

/** State both modes share. */
export interface RunCore {
  readonly seed: string;
  readonly coins: number;
  readonly relics: RelicId[];
  readonly party: Battler[];
  /** Carried HP per party member as a 0..1 fraction. */
  readonly hpFraction: number[];
}

/** A held item that was picked up but has no holder yet. */
export interface PendingItem {
  readonly item: ItemId;
  /** 'advance': the floor / wave ends once it is placed · 'stay': the trader stays open. */
  readonly then: 'advance' | 'stay';
}

/** Fields both modes use for an open trader and an unplaced item (all optional in old saves). */
export interface RunExtras {
  /** Remaining trader stock when saved in the shop (payload ids, re-validated on resume). */
  readonly shopStock?: unknown[];
  /** Relics owned when the trader opened — the stock is regenerated from these. */
  readonly shopOwned?: RelicId[];
  readonly pendingItem?: PendingItem;
  /** Absent in older saves: no boss phases, omens or pacts until that run ends. */
  readonly ruleset?: typeof RUN_RULESET;
  /** Pacts sworn at the start (never on daily runs). */
  readonly pacts?: PactId[];
}

/**
 * Where a saved Spire run stands on its floor: choosing a node, inside a fight (resuming
 * counts that fight as lost — no free retries), picking the reward of a won fight or trading.
 */
export type SpireStage = 'map' | 'battle' | 'reward' | 'shop';

export interface SpireRunSnapshot extends RunCore, RunExtras {
  readonly floor: number;
  readonly choices: SpireNode[];
  /** Absent in older saves (treated as 'map'). */
  readonly stage?: SpireStage;
  /** The node type of the fight that was won (to rebuild its reward draft on resume). */
  readonly rewardFor?: 'battle' | 'elite' | 'boss';
  /** A daily climb (fixed seed, ascension 0, one counted attempt). */
  readonly isDaily?: boolean;
  /** Day key of the daily climb. */
  readonly dailyKey?: string;
  /** Ascension tier the run is played at. */
  readonly ascension?: number;
  /** A beaten chimera that can still be tamed in the reward draft. */
  readonly chimera?: Battler;
}

/**
 * Where a saved Odyssey run stands on its wave: before the fight, inside it (resuming counts
 * it as lost — no free retries), won but still levelling up ('levelup'), on the reward draft
 * after a win, or at the trader.
 */
export type OdysseyStage = 'wave' | 'battle' | 'levelup' | 'reward' | 'shop';

/** The beaten lead foe, kept while the team levels up so the catch window can still open. */
export interface DazedFoe {
  readonly dexId: number;
  readonly name: string;
  readonly sprite: string;
}

export interface OdysseyRunSnapshot extends RunCore, RunExtras {
  readonly wave: number;
  readonly balls: number;
  readonly isDaily: boolean;
  readonly runUnlocks: number[];
  /** Absent in older saves (treated as 'wave'). */
  readonly stage?: OdysseyStage;
  readonly dazed?: DazedFoe;
  /** Day key of a daily march. */
  readonly dailyKey?: string;
}

const MAX_PARTY = 6;

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

/** A stored object that has everything the battle engine reads from a {@link Battler}. */
export function isBattlerLike(x: unknown): x is Battler {
  if (!isRecord(x)) return false;
  const stats = x['stats'];
  return (
    typeof x['id'] === 'number' &&
    typeof x['name'] === 'string' &&
    isCount(x['level']) &&
    Array.isArray(x['types']) &&
    Array.isArray(x['moves']) &&
    x['moves'].length > 0 &&
    isRecord(stats) &&
    isCount(stats['hp']) &&
    stats['hp'] > 0
  );
}

export function parseRunCore(raw: unknown): RunCore | null {
  if (!isRecord(raw)) return null;
  const { seed, coins, relics, party, hpFraction } = raw;
  if (typeof seed !== 'string' || !seed || !isCount(coins)) return null;
  if (!Array.isArray(party) || party.length === 0 || party.length > MAX_PARTY) return null;
  if (!party.every(isBattlerLike)) return null;
  const hp: unknown[] = Array.isArray(hpFraction) ? (hpFraction as unknown[]) : [];
  return {
    seed,
    coins,
    relics: parseRelics(relics),
    party,
    // One entry per member, clamped; a missing entry means full health.
    hpFraction: party.map((_, i) => {
      const f = hp[i];
      return typeof f === 'number' && Number.isFinite(f) ? Math.max(0, Math.min(1, f)) : 1;
    }),
  };
}

/** Known relic ids only. */
function parseRelics(raw: unknown): RelicId[] {
  return Array.isArray(raw)
    ? (raw as unknown[]).filter(
        (r): r is RelicId => typeof r === 'string' && !!relicById(r as RelicId),
      )
    : [];
}

function parseExtras(raw: Record<string, unknown>): RunExtras {
  const { shopStock, shopOwned, pendingItem } = raw;
  const ruleset = raw['ruleset'] === RUN_RULESET ? RUN_RULESET : undefined;
  const pacts = ruleset && raw['isDaily'] !== true ? sanitizePacts(raw['pacts']) : [];
  const item = isRecord(pendingItem)
    ? HELD_ITEMS.find((i) => i.id === pendingItem['item'])?.id
    : undefined;
  return {
    ...(ruleset ? { ruleset } : {}),
    ...(pacts.length ? { pacts } : {}),
    ...(Array.isArray(shopStock) ? { shopStock: shopStock as unknown[] } : {}),
    ...(Array.isArray(shopOwned) ? { shopOwned: parseRelics(shopOwned) } : {}),
    ...(item && isRecord(pendingItem)
      ? {
          pendingItem: { item, then: pendingItem['then'] === 'stay' ? 'stay' : 'advance' } as const,
        }
      : {}),
  };
}

/** A stored omen this version does not know is dropped. */
function knownOmen(node: SpireNode): SpireNode {
  const foe = node.foe;
  if (!foe?.omen || parseOmenId(foe.omen)) return node;
  const { omen: _unknown, ...rest } = foe;
  return { ...node, foe: rest };
}

export function parseSpireRun(raw: unknown): SpireRunSnapshot | null {
  const core = parseRunCore(raw);
  if (!core || !isRecord(raw)) return null;
  const { floor, choices } = raw;
  if (!isCount(floor) || floor < 1) return null;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const valid = choices.every(
    (c) => isRecord(c) && typeof c['id'] === 'string' && typeof c['type'] === 'string',
  );
  if (!valid) return null;
  const stage: SpireStage =
    raw['stage'] === 'battle' || raw['stage'] === 'reward' || raw['stage'] === 'shop'
      ? raw['stage']
      : 'map';
  const chimera = raw['chimera'];
  const rewardFor = raw['rewardFor'];
  const ascension = raw['ascension'];
  const dailyKey = raw['dailyKey'];
  return {
    ...core,
    floor,
    choices: (choices as SpireNode[]).map(knownOmen),
    stage,
    ...(rewardFor === 'battle' || rewardFor === 'elite' || rewardFor === 'boss'
      ? { rewardFor }
      : {}),
    isDaily: raw['isDaily'] === true,
    ...(typeof dailyKey === 'string' ? { dailyKey } : {}),
    ...(isCount(ascension) ? { ascension: Math.min(10, Math.floor(ascension)) } : {}),
    ...(isBattlerLike(chimera) ? { chimera } : {}),
    ...parseExtras(raw),
  };
}

export function parseOdysseyRun(raw: unknown): OdysseyRunSnapshot | null {
  const core = parseRunCore(raw);
  if (!core || !isRecord(raw)) return null;
  const { wave, balls, isDaily, runUnlocks, stage, dazed, dailyKey } = raw;
  if (!isCount(wave) || wave < 1 || !isCount(balls)) return null;
  const validStage: OdysseyStage =
    stage === 'battle' || stage === 'levelup' || stage === 'reward' || stage === 'shop'
      ? stage
      : 'wave';
  return {
    ...core,
    wave,
    balls,
    isDaily: isDaily === true,
    runUnlocks: Array.isArray(runUnlocks) ? runUnlocks.filter(isCount) : [],
    stage: validStage,
    ...(isRecord(dazed) &&
    isCount(dazed['dexId']) &&
    typeof dazed['name'] === 'string' &&
    typeof dazed['sprite'] === 'string'
      ? { dazed: { dexId: dazed['dexId'], name: dazed['name'], sprite: dazed['sprite'] } }
      : {}),
    ...(typeof dailyKey === 'string' ? { dailyKey } : {}),
    ...parseExtras(raw),
  };
}
