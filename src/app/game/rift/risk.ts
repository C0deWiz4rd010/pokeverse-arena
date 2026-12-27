/**
 * What the risk levels do (`docs/rift-contract.md`, section 12). Each level adds one thing to those
 * below it, and level 0 changes nothing at all.
 */
import { idiv } from './fixed';
import type { RiftState, RiskLevel } from './types';

export const RISKS = [0, 1, 2, 3, 4, 5] as const;
export const RISK_MOST: RiskLevel = 5;

/** The level from which on each rule holds. */
const FROM = { foeHp: 1, warnings: 2, attackers: 3, healing: 4, bosses: 5 } as const;
const FOE_HP_PCT = 115;
const WARNING_PCT = 85;
const PAUSE_PCT = 85;
const HEALING_PCT = 50;
/** More Rift shards per level, percent. */
export const SHARDS_PCT = 10;
/**
 * The first shards of a run bring no bonus: as many as the first zone can give. With a bonus on them it
 * paid beginners best to end every run after the first boss (`rewards.spec.ts`).
 */
export const SHARDS_PLAIN = 15;

/** HP of a foe or a boss that has `hp` without risk. */
export function foeHpAt(hp: number, risk: RiskLevel): number {
  return risk >= FROM.foeHp ? idiv(hp * FOE_HP_PCT, 100) : hp;
}

/**
 * Length of the warnings in percent, together with the help of the player. The least length of each
 * warning is kept where it begins, so no level can make one too short to dodge.
 */
export function warnPctAt(helpPct: number, risk: RiskLevel): number {
  return risk >= FROM.warnings ? idiv(helpPct * WARNING_PCT, 100) : helpPct;
}

/** So many foes more than usual may announce an attack at once. */
export function moreAttackers(risk: RiskLevel): number {
  return risk >= FROM.attackers ? 1 : 0;
}

/**
 * Ticks between two attacks of a foe. It belongs to the attacker more: there are seldom so many foes
 * around you that the limit holds them back, so alone it changed nothing that could be measured.
 */
export function pauseAt(pause: number, risk: RiskLevel): number {
  return risk >= FROM.attackers ? idiv(pause * PAUSE_PCT, 100) : pause;
}

export function healPctAt(risk: RiskLevel): number {
  return risk >= FROM.healing ? HEALING_PCT : 100;
}

/** Whether bosses come as they otherwise are after half their HP. */
export function bossesBeginAngry(risk: RiskLevel): boolean {
  return risk >= FROM.bosses;
}

/**
 * The Rift shards of a run so far, with the bonus of its level: what is counted at its end and what
 * every page shows. The save keeps the number without the bonus, so nothing is ever rounded twice.
 * Rounded down, a level can only give the same as the one below it or more.
 */
export function shardsOf({ shards, risk }: Pick<RiftState, 'shards' | 'risk'>): number {
  return shards + idiv(Math.max(0, shards - SHARDS_PLAIN) * SHARDS_PCT * risk, 100);
}

/**
 * What a room that gives `more` shards adds to {@link shardsOf}. So the numbers on the doors always
 * add up to the one at the end.
 */
export function shardsMore(s: Pick<RiftState, 'shards' | 'risk'>, more: number): number {
  return shardsOf({ risk: s.risk, shards: s.shards + more }) - shardsOf(s);
}

/** The highest level that is open after a win at `risk`. */
export function openedBy(risk: RiskLevel): RiskLevel {
  return risk < RISK_MOST ? ((risk + 1) as RiskLevel) : RISK_MOST;
}
