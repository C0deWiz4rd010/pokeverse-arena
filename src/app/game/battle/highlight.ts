/** Play of the Battle: the one action of a fight worth showing again. */
import type { PokemonType } from '../../core/utils/type-chart';
import type { BattleEvent, SideIndex } from '../engine';
import { isIndirectDamage } from './damage-kind';

export type MomentReason =
  | 'clutch'
  | 'comeback'
  | 'one-hit'
  | 'final-blow'
  | 'critical'
  | 'super'
  | 'knockout'
  | 'big-hit';

export interface MomentFighter {
  readonly id: number;
  readonly name: string;
  readonly level: number;
  readonly types: readonly PokemonType[];
  readonly sprite: string;
  readonly hue?: number;
  readonly moves: readonly { readonly name: string; readonly type: PokemonType }[];
}

export interface FighterState {
  readonly fighter: MomentFighter;
  hp: number;
  readonly maxHp: number;
}

export interface Moment {
  readonly side: SideIndex;
  readonly turn: number;
  readonly order: number;
  readonly attacker: MomentFighter;
  readonly target: MomentFighter;
  readonly move: string;
  readonly moveType: PokemonType;
  readonly hits: number;
  readonly maxHp: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly share: number;
  readonly effectiveness: number;
  readonly crit: boolean;
  readonly ko: boolean;
  readonly clutch: boolean;
  readonly comeback: boolean;
  readonly finalBlow: boolean;
}

export interface ScoredMoment extends Moment {
  readonly score: number;
  readonly reason: MomentReason;
}

export const WEIGHTS = {
  ko: 40,
  finalBlow: 15,
  crit: 15,
  superEffective: 10,
  clutch: 40,
  comeback: 25,
  winner: 25,
  /** The attacker's HP fraction at or below which its knockout counts as clutch. */
  clutchAt: 0.25,
  /** Below this score no action is worth a card. */
  minScore: 60,
} as const;

export const REASON_LABELS: Readonly<Record<MomentReason, string>> = {
  clutch: 'Clutch knockout',
  comeback: 'Comeback knockout',
  'one-hit': 'One-hit knockout',
  'final-blow': 'Final blow',
  critical: 'Critical hit',
  super: 'Super effective',
  knockout: 'Knockout',
  'big-hit': 'Heavy hit',
};

/** The one battle side the player controls; only its actions make the card. */
const PLAYER: SideIndex = 0;

export function scoreMoment(m: Moment, winner: SideIndex): number {
  return (
    Math.round(100 * m.share) +
    (m.ko ? WEIGHTS.ko : 0) +
    (m.finalBlow ? WEIGHTS.finalBlow : 0) +
    (m.crit ? WEIGHTS.crit : 0) +
    (m.effectiveness >= 2 ? WEIGHTS.superEffective : 0) +
    (m.ko && m.clutch ? WEIGHTS.clutch : 0) +
    (m.ko && m.comeback ? WEIGHTS.comeback : 0) +
    (m.side === winner ? WEIGHTS.winner : 0)
  );
}

export function momentReason(m: Moment): MomentReason {
  if (m.ko && m.clutch) return 'clutch';
  if (m.ko && m.comeback) return 'comeback';
  if (m.ko && m.hpBefore === m.maxHp) return 'one-hit';
  if (m.ko && m.finalBlow) return 'final-blow';
  if (m.crit) return 'critical';
  if (m.effectiveness >= 2) return 'super';
  return m.ko ? 'knockout' : 'big-hit';
}

/** One move and what it has done to the other side so far. */
interface Action {
  readonly side: SideIndex;
  readonly turn: number;
  readonly order: number;
  readonly attacker: MomentFighter;
  readonly move: string;
  readonly moveType: PokemonType;
  readonly clutch: boolean;
  readonly comeback: boolean;
  target: MomentFighter | null;
  maxHp: number;
  hpBefore: number;
  hpAfter: number;
  lost: number;
  hits: number;
  effectiveness: number;
  crit: boolean;
  ko: boolean;
  finalBlow: boolean;
}

/**
 * Follows the events of one battle and keeps every move that landed. It only reads the events,
 * so it must see each batch once, in order, before or after they are animated.
 */
export class HighlightRecorder {
  private readonly active: [FighterState, FighterState];
  private readonly standing: [number, number];
  private readonly actions: Action[] = [];
  private current: Action | null = null;
  /** Per side: the action whose direct hit was the last thing to take its HP. */
  private lastHit: [Action | null, Action | null] = [null, null];
  private turn = 0;
  private order = 0;

  constructor(active: readonly [FighterState, FighterState], standing: readonly [number, number]) {
    this.active = [{ ...active[0] }, { ...active[1] }];
    this.standing = [standing[0], standing[1]];
  }

  record(
    events: readonly BattleEvent[],
    entering: (ev: BattleEvent) => FighterState | undefined,
  ): void {
    events.forEach((ev, i) => {
      if (ev.kind === 'turn') {
        this.turn = ev.turn;
        this.current = null;
      } else if (ev.kind === 'move') {
        this.current = this.open(ev.side, ev.move);
      } else if (ev.kind === 'miss') {
        this.current = null;
      } else if (ev.kind === 'switch') {
        this.current = null;
        const next = entering(ev);
        if (next) this.active[ev.side] = { ...next };
        this.lastHit[ev.side] = null;
      } else if (ev.kind === 'damage') {
        this.damage(ev, events[i + 1]);
      } else if (ev.kind === 'heal') {
        this.active[ev.side].hp = ev.remainingHp;
      } else if (ev.kind === 'faint') {
        this.faint(ev.side);
      }
    });
  }

  private faint(side: SideIndex): void {
    this.standing[side] = Math.max(0, this.standing[side] - 1);
    const hit = this.lastHit[side];
    if (hit) {
      hit.ko = true;
      hit.finalBlow = this.standing[side] === 0;
    }
    this.lastHit[side] = null;
  }

  /** The player's best action of a battle it won, or null when none is worth showing. */
  best(winner: SideIndex): ScoredMoment | null {
    if (winner !== PLAYER) return null;
    let best: ScoredMoment | null = null;
    for (const a of this.actions) {
      if (a.side !== PLAYER || !a.target) continue;
      const m: Moment = {
        side: a.side,
        turn: a.turn,
        order: a.order,
        attacker: a.attacker,
        target: a.target,
        move: a.move,
        moveType: a.moveType,
        hits: a.hits,
        maxHp: a.maxHp,
        hpBefore: a.hpBefore,
        hpAfter: a.hpAfter,
        share: a.maxHp > 0 ? Math.min(1, a.lost / a.maxHp) : 0,
        effectiveness: a.effectiveness,
        crit: a.crit,
        ko: a.ko,
        clutch: a.clutch,
        comeback: a.comeback,
        finalBlow: a.finalBlow,
      };
      const score = scoreMoment(m, winner);
      // `>=`: of two equal actions the later one decided more.
      if (score >= WEIGHTS.minScore && (!best || score >= best.score)) {
        best = { ...m, score, reason: momentReason(m) };
      }
    }
    return best;
  }

  private open(side: SideIndex, move: string): Action {
    const me = this.active[side];
    const foe = side === 0 ? 1 : 0;
    return {
      side,
      turn: this.turn,
      order: this.order++,
      attacker: me.fighter,
      move,
      moveType: me.fighter.moves.find((m) => m.name === move)?.type ?? 'normal',
      clutch: me.hp <= me.maxHp * WEIGHTS.clutchAt,
      comeback: this.standing[side] < this.standing[foe],
      target: null,
      maxHp: 0,
      hpBefore: 0,
      hpAfter: 0,
      lost: 0,
      hits: 0,
      effectiveness: 1,
      crit: false,
      ko: false,
      finalBlow: false,
    };
  }

  private damage(
    ev: Extract<BattleEvent, { kind: 'damage' }>,
    next: BattleEvent | undefined,
  ): void {
    const state = this.active[ev.side];
    const before = state.hp;
    state.hp = ev.remainingHp;
    const action = this.current;
    if (!action || isIndirectDamage(ev, action.side, next)) {
      this.lastHit[ev.side] = null;
      return;
    }
    // The amount can exceed what was left; a hit a barrier swallowed whole took nothing.
    const lost = Math.min(ev.amount, before);
    if (ev.effectiveness === 0 || lost <= 0) return;
    if (!action.target) {
      action.target = state.fighter;
      action.maxHp = ev.maxHp;
      action.hpBefore = before;
      this.actions.push(action);
    }
    action.hpAfter = ev.remainingHp;
    action.lost += lost;
    action.hits += 1;
    action.effectiveness = ev.effectiveness;
    action.crit ||= ev.crit;
    this.lastHit[ev.side] = action;
  }
}

/** Names already in the player's language. */
export interface ShareContext {
  readonly mode: string;
  readonly attacker: string;
  readonly target: string;
  readonly move: string;
  /** Set for the Daily battle: everyone gets the same matchup, so nothing of it is told. */
  readonly daily?: { readonly number: number; readonly date: string };
}

export interface ShareWording {
  t(key: string, params?: readonly (string | number)[]): string;
}

export function buildHighlightShare(m: ScoredMoment, ctx: ShareContext, say: ShareWording): string {
  const title = say.t('PokéVerse Arena · Play of the Battle');
  const reason = `⭐ ${say.t(REASON_LABELS[m.reason])}`;
  if (ctx.daily) {
    return [
      `${title} #${ctx.daily.number} · ${ctx.daily.date}`,
      reason,
      say.t('Turn {0}', [m.turn]),
    ].join('\n');
  }
  const facts = [say.t('{0}% of max HP', [Math.round(m.share * 100)])];
  if (m.ko) facts.push(say.t('K.O.'));
  if (m.effectiveness >= 2) facts.push(say.t('Super effective'));
  return [
    title,
    reason,
    `${ctx.attacker}: ${ctx.move} → ${ctx.target}`,
    facts.join(' · '),
    say.t('{0}, turn {1}', [ctx.mode, m.turn]),
  ].join('\n');
}
