/**
 * What the HUD shows, read from the world at most ten times per second: the numbers of a fight
 * change with every tick, and nobody can read that fast.
 */
import { signal } from '@angular/core';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { bossOf } from '../../../game/rift/bosses';
import { TICK_RATE, idiv } from '../../../game/rift/fixed';
import { DODGE_COOLDOWN } from '../../../game/rift/hero';
import type { BossId } from '../../../game/rift/types';
import { H, outcome, type World } from '../../../game/rift/world';

/** Ticks between two looks. */
const EVERY = TICK_RATE / 10;
/** From here on the heart breaks. */
const LOW_PCT = 25;

export function isLow(hp: number, maxHp: number): boolean {
  return hp * 100 <= maxHp * LOW_PCT;
}

export interface StatusView {
  readonly icon: IconName;
  /** English text with slots, for the `t` pipe. */
  readonly text: string;
  readonly params: readonly number[];
  readonly good: boolean;
}

export interface ButtonView {
  /** Percent of the cooldown that is still left; 0 = ready. */
  readonly left: number;
  /** Whole seconds left; 0 when it is less than one, which nobody could read. */
  readonly seconds: number;
}

export interface BossView {
  readonly id: BossId;
  readonly hp: number;
  readonly maxHp: number;
  /** In the second one two of its attacks follow each other. */
  readonly phase: 1 | 2;
}

export interface HudState {
  readonly hp: number;
  readonly maxHp: number;
  readonly statuses: readonly StatusView[];
  /** Dodge, then attacks 1–4, numbered as in the input. */
  readonly buttons: readonly ButtonView[];
  /** Only while it stands in its room. */
  readonly boss: BossView | null;
}

export function readHud(w: World): HudState {
  const { h, hero } = w;
  const hp = h[H.hp]!;
  const maxHp = h[H.maxHp]!;
  const cooldowns = hero.moves.map((move, slot) =>
    buttonView(h[H.cd0 + slot]!, idiv(move.cooldown * hero.mods.cooldownPct, 100)),
  );
  return {
    hp,
    maxHp,
    statuses: statusesOf(h),
    buttons: [buttonView(h[H.dodgeCd]!, DODGE_COOLDOWN), ...cooldowns],
    boss: readBoss(w),
  };
}

function readBoss(w: World): BossView | null {
  const { foe, room } = w;
  const i = room.boss ? bossOf(w) : -1;
  if (!room.boss || i < 0) return null;
  return { id: room.boss, hp: foe.hp[i]!, maxHp: foe.maxHp[i]!, phase: foe.phase[i] === 2 ? 2 : 1 };
}

function buttonView(ticks: number, all: number): ButtonView {
  return {
    left: Math.min(100, Math.ceil((ticks * 100) / Math.max(1, all))),
    seconds: ticks < TICK_RATE ? 0 : Math.ceil(ticks / TICK_RATE),
  };
}

function statusesOf(h: Int32Array): StatusView[] {
  const list: StatusView[] = [];
  const add = (icon: IconName, text: string, value?: number): void => {
    list.push({ icon, text, params: value === undefined ? [] : [value], good: icon === 'shield' });
  };
  if (h[H.shield]! > 0) add('shield', 'Shield {0}', h[H.shield]);
  if (h[H.burnT]! > 0) add('flame', 'Burned');
  if (h[H.poisonT]! > 0) add('flask-conical', h[H.toxic] ? 'Badly Poisoned' : 'Poisoned');
  if (h[H.slowT]! > 0) add('cloud-fog', 'Slowed');
  // The third one slows you down, so it helps to know how many there are.
  if (h[H.chill]! > 0) add('snowflake', 'Chilled {0}/3', h[H.chill]);
  return list;
}

/** The latest look at the world, as a signal that only changes when something else is to be seen. */
export class HudFeed {
  private readonly latest = signal<HudState | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  readonly state = this.latest.asReadonly();

  /** After every tick. The one that ends the room is the last, so it always counts. */
  ticked(w: World): void {
    if (w.h[H.tick]! % EVERY === 0 || outcome(w) !== 'running') this.look(w);
  }

  look(w: World): void {
    this.latest.set(readHud(w));
  }
}
