/** Boss phases: what a guardian's ace does once it drops to half HP. */
import { estimateDamage, type AiContext } from './ai';
import type { BattleCore } from './battle-core';
import type { BattleEvent, BattleMove, BattleSide, Field } from './battle-types';
import { sideLabel } from './core-shared';
import { screenSetMessage, type ScreenKind } from './field-effects';
import type { HazardKind } from './hazards';
import { hasOmen } from './omens';
import type { BattleRules } from './rules';
import { hitChance, isStatusMove } from './move-checks';
import type { BoostableStat } from './stat-stages';
import type { Weather } from './weather';
import type { PokemonType } from '../../core/utils/type-chart';

export type BossScriptId = 'fury' | 'snare' | 'storm' | 'bastion' | 'renew';

export interface BossState {
  readonly script: BossScriptId;
  fired: boolean;
  /** The announced heavy attack; `turn` is the turn it lands. */
  strike: { moveIndex: number; turn: number } | null;
  /**
   * The barrier has been reached. Kept apart from the HP: Leftovers or a berry can lift the ace
   * above half again before the phase starts, which would leave the barrier up for good.
   */
  reached: boolean;
}

export type BossEffect =
  | { readonly kind: 'boost'; readonly stats: readonly BoostableStat[] }
  | { readonly kind: 'hazard'; readonly hazard: HazardKind }
  /** Weather from the ace's first type. */
  | { readonly kind: 'weather' }
  /** Reflect or Light Screen, whichever blunts the foe. */
  | { readonly kind: 'screen'; readonly turns: number }
  | { readonly kind: 'cleanse' }
  | { readonly kind: 'heal'; readonly fraction: number };

export interface BossScript {
  /** The HP fraction of the barrier and of the trigger. */
  readonly at: number;
  /** Power factor of the announced strike. */
  readonly strikeScale: number;
  readonly effects: readonly BossEffect[];
  /** The log line; `{name}` is the ace. */
  readonly text: (name: string) => string;
}

function script(effects: readonly BossEffect[], text: (name: string) => string): BossScript {
  return { at: 0.5, strikeScale: 1.5, effects, text };
}

export const BOSS_SCRIPTS: Readonly<Record<BossScriptId, BossScript>> = {
  fury: script(
    [{ kind: 'boost', stats: ['attack', 'special-attack'] }],
    (name) => `${name} flies into a fury!`,
  ),
  snare: script(
    [{ kind: 'hazard', hazard: 'stealth-rock' }],
    (name) => `${name} sets a snare under your feet!`,
  ),
  storm: script([{ kind: 'weather' }], (name) => `${name} calls up a storm!`),
  bastion: script([{ kind: 'screen', turns: 3 }], (name) => `${name} raises its bastion!`),
  renew: script(
    [{ kind: 'cleanse' }, { kind: 'heal', fraction: 0.15 }],
    (name) => `${name} gathers new strength!`,
  ),
};

/** The HP the ace cannot be pushed below before its phase. */
export function barrierHp(ace: BattleSide, boss: BossState): number {
  return Math.floor(ace.maxHp * BOSS_SCRIPTS[boss.script].at);
}

/** How much of `amount` the ace really takes. */
export function capBossDamage(boss: BossState, ace: BattleSide, amount: number): number {
  if (boss.fired) return amount;
  const floor = barrierHp(ace, boss);
  // Below the barrier without ever touching it (carried-in HP): nothing to hold back.
  if (ace.currentHp < floor) return amount;
  const taken = Math.min(amount, ace.currentHp - floor);
  if (ace.currentHp - taken <= floor) boss.reached = true;
  return taken;
}

export function phaseDue(boss: BossState, ace: BattleSide): boolean {
  if (boss.fired || ace.currentHp <= 0) return false;
  return boss.reached || ace.currentHp <= barrierHp(ace, boss);
}

/** Moves whose damage the strike's power factor can raise, without a turn or a KO of its own. */
function canStrike(move: BattleMove): boolean {
  return (
    !isStatusMove(move) &&
    !move.charge &&
    !move.recharge &&
    !move.selfKo &&
    !move.pivot &&
    !move.ohko &&
    // Weight-, Speed- and HP-based moves set their own power, so the strike factor would be lost.
    !move.powerFn &&
    move.fixedDamage === undefined &&
    move.fractionDamage === undefined
  );
}

/** The usable move with the best expected damage, or null. Draws no random numbers. */
export function pickStrike(ctx: AiContext, usable: readonly number[]): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (const i of usable) {
    const move = ctx.attacker.battler.moves[i]!;
    if (!canStrike(move)) continue;
    const score = estimateDamage(move, ctx) * hitChance(move, ctx.attacker, ctx.defender);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

function stormWeather(type: PokemonType | undefined): Weather {
  if (type === 'fire') return 'sun';
  if (type === 'water') return 'rain';
  if (type === 'ice') return 'snow';
  return 'sand';
}

export interface BossPhaseHost {
  readonly core: BattleCore;
  readonly field: Field;
  readonly rules?: BattleRules;
  readonly ace: BattleSide;
  /** The ace is the one on the field; benched, only its own condition can change. */
  readonly aceActive: boolean;
  /** The player's Pokémon on the field. */
  readonly opponent: BattleSide;
}

/** Announce the phase and apply its effects for side 1. */
export function applyBossPhase(boss: BossState, host: BossPhaseHost, events: BattleEvent[]): void {
  const { core, ace, aceActive } = host;
  const def = BOSS_SCRIPTS[boss.script];
  const name = ace.battler.name;
  events.push({ kind: 'phase', side: 1, script: boss.script, text: def.text(name) });
  for (const effect of def.effects) {
    switch (effect.kind) {
      case 'boost':
        // Stages of a benched Pokémon are wiped when it returns, so there is nothing to raise.
        if (aceActive) for (const stat of effect.stats) core.changeStage(1, stat, 1, events);
        break;
      case 'hazard':
        core.layHazard(0, effect.hazard, events);
        break;
      case 'weather':
        core.setWeather(stormWeather(ace.battler.types[0]), ace, events);
        break;
      case 'screen': {
        const { attack, 'special-attack': special } = host.opponent.battler.stats;
        const kind: ScreenKind = attack >= special ? 'reflect' : 'light-screen';
        if (host.field.screens[1][kind] > 0) break;
        host.field.screens[1][kind] = effect.turns;
        events.push({ kind: 'field', text: screenSetMessage(kind, sideLabel(1)) });
        break;
      }
      case 'cleanse':
        if (ace.status === 'none') break;
        ace.status = 'none';
        ace.sleepTurns = 0;
        ace.toxicCounter = 0;
        if (aceActive) {
          events.push({ kind: 'cure', side: 1, text: `${name} was cured of its status!` });
        }
        break;
      case 'heal': {
        if (hasOmen(host.rules, 'no-healing') || ace.currentHp >= ace.maxHp) break;
        const amount = Math.floor(ace.maxHp * effect.fraction);
        ace.currentHp = Math.min(ace.maxHp, ace.currentHp + amount);
        if (aceActive) {
          events.push({
            kind: 'heal',
            side: 1,
            amount,
            remainingHp: ace.currentHp,
            maxHp: ace.maxHp,
            text: `${name} regained health!`,
          });
        }
        break;
      }
    }
  }
}
