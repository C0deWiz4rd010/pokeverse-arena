/**
 * What you hear of a fight. After every tick it reads the same events as the picture, and there is
 * nothing to hear that cannot be seen too. A fight has far more events than ears can sort, so what
 * decides whether you lose HP comes first, and only a few sounds may run at the same time.
 *
 * The sounds are made of tones and noise and live here instead of in the service, because only this
 * page needs them.
 */
import { TYPE_PITCH, type VoiceLayer } from '../../game/battle/impact-voice';
import { bossOf } from '../../game/rift/bosses';
import { FOE_STATE, isBoss } from '../../game/rift/codes';
import { TILE, idiv } from '../../game/rift/fixed';
import { EV, YOU } from '../../game/rift/events';
import type { HeroSpec } from '../../game/rift/types';
import { EVENT_SIZE, H, KIND, type World } from '../../game/rift/world';

/** The part of the service for effects that is needed here; it knows mute, volume and hidden tabs. */
export interface Speaker {
  layered(key: string, layers: readonly VoiceLayer[]): void;
}

type Layers = readonly VoiceLayer[];
type Tone = Extract<VoiceLayer, { kind: 'tone' }>;

const tone = (
  wave: Tone['wave'],
  from: number,
  to: number,
  dur: number,
  gain: number,
  at = 0,
): VoiceLayer => ({ kind: 'tone', wave, from, to, at, dur, gain });
const noise = (from: number, to: number, dur: number, gain: number): VoiceLayer => ({
  kind: 'noise',
  from,
  to,
  at: 0,
  dur,
  gain,
});

/* ----------------------------------------------------------------- the sounds */

/** The first note of a warning. Small foes sound high, heavy ones low; everybody else is a boss. */
const WARN_NOTE: Readonly<Record<number, number>> = {
  [KIND.swarmer]: 880,
  [KIND.runner]: 740,
  [KIND.shooter]: 988,
  [KIND.thrower]: 622,
  [KIND.guard]: 494,
  [KIND.caller]: 659,
};
const BOSS_NOTE = 392;
/** What a boss announces is heard and felt: a low tone lies under the two notes. */
const BOSS_BASS = tone('sine', 98, 98, 0.17, 0.22);

/**
 * Two short soft notes, the second higher: nothing else here rises like that, and it stays under
 * 1.3 kHz, or it would hurt after a few minutes.
 */
function warning(kind: number, loud: number): Layers {
  const note = WARN_NOTE[kind] ?? BOSS_NOTE;
  return [
    tone('triangle', note, note, 0.07, 0.13 * loud),
    tone('triangle', note * 1.26, note * 1.26, 0.1, 0.15 * loud, 0.065),
    ...(isBoss(kind) ? [BOSS_BASS] : []),
  ];
}
/** Up to here a warning is loud, further away it is about half as loud. */
const NEAR = 3 * TILE;
const FAR_LOUD = 0.55;
/** So soon after another warning a far one is not worth a sound of its own. */
const FAR_GAP_MS = 300;
const KINDS = [0, ...Object.values(KIND)];
const WARN_NEAR = KINDS.map((kind) => warning(kind, 1));
const WARN_FAR = KINDS.map((kind) => warning(kind, FAR_LOUD));

const HURT: Layers = [noise(900, 300, 0.12, 0.2), tone('sine', 190, 70, 0.17, 0.28)];
const DOWN: Layers = [tone('triangle', 440, 110, 0.6, 0.16), tone('sine', 220, 55, 0.7, 0.16)];
const PERFECT: Layers = [
  tone('sine', 784, 784, 0.08, 0.13),
  tone('sine', 1175, 1175, 0.2, 0.12, 0.07),
];
/** You should have been down: the falling tone turns around. */
const SAVED: Layers = [
  tone('triangle', 330, 196, 0.14, 0.14),
  tone('triangle', 196, 659, 0.34, 0.14, 0.13),
];
const DEFEAT: Layers = [noise(900, 300, 0.12, 0.07), tone('triangle', 330, 140, 0.13, 0.07)];
const WAVE: Layers = [
  tone('triangle', 294, 294, 0.16, 0.11),
  tone('triangle', 392, 392, 0.26, 0.11, 0.14),
];
const CLEARED: Layers = [
  tone('triangle', 523, 523, 0.14, 0.12),
  tone('triangle', 659, 659, 0.14, 0.12, 0.11),
  tone('triangle', 784, 784, 0.3, 0.12, 0.22),
];
/** It steps out of its rift: the ground shakes, and something large draws breath. */
const BOSS_COMES: Layers = [
  noise(260, 90, 0.7, 0.24),
  tone('sine', 62, 41, 0.8, 0.3),
  tone('sawtooth', 98, 147, 0.5, 0.07, 0.12),
];
/** Half its HP are gone: the same, but it rises. */
const BOSS_RAGES: Layers = [
  noise(200, 1100, 0.55, 0.2),
  tone('sine', 55, 110, 0.6, 0.3),
  tone('sawtooth', 110, 233, 0.55, 0.08, 0.05),
];
const BOSS_FALLS: Layers = [
  noise(700, 80, 0.8, 0.22),
  tone('sine', 147, 37, 0.9, 0.3),
  tone('triangle', 294, 73, 0.7, 0.12),
];
const LANDS: Layers = [noise(420, 90, 0.22, 0.24), tone('sine', 110, 40, 0.26, 0.32)];
const HEAL: Layers = [tone('sine', 523, 784, 0.16, 0.07)];
const SHIELD: Layers = [tone('sine', 392, 587, 0.14, 0.07)];

/** Attack 1 goes off more than once a second for minutes, so it is no more than a breath. */
function casts({ moves }: HeroSpec): readonly Layers[] {
  return moves.map((move, slot) => {
    if (slot === 0) return [noise(900, 1700, 0.07, 0.035)];
    const note = 330 * TYPE_PITCH[move.type];
    return [noise(500, 1700, 0.16, 0.08), tone('sine', note, note * 1.5, 0.15, 0.06)];
  });
}

/* ------------------------------------------------------------------ the order */

/**
 * From what matters most to what matters least. `gap`: milliseconds until the same sound may come
 * again. `room`: it only starts while fewer sounds than this are running, so the small ones never
 * take the place of a warning.
 */
const ORDER = [
  { key: 'boss', gap: 90, room: 4 },
  { key: 'warn', gap: 90, room: 4 },
  { key: 'hurt', gap: 90, room: 4 },
  { key: 'down', gap: 90, room: 4 },
  { key: 'saved', gap: 90, room: 4 },
  { key: 'perfect', gap: 90, room: 4 },
  { key: 'land', gap: 90, room: 4 },
  { key: 'defeat', gap: 90, room: 2 },
  { key: 'cast', gap: 90, room: 2 },
  { key: 'wave', gap: 90, room: 3 },
  { key: 'cleared', gap: 90, room: 3 },
  // Drains and shields can come with every hit.
  { key: 'heal', gap: 1000, room: 2 },
  { key: 'shield', gap: 600, room: 2 },
] as const;
type Key = (typeof ORDER)[number]['key'];
const AT = Object.fromEntries(ORDER.map(({ key }, i) => [key, i])) as Readonly<Record<Key, number>>;

export const VOICES_MOST = 4;
/**
 * The last defeat of a room, or the one that brings the next wave, comes in the same tick with a sound
 * of its own. These two are heard once per room or wave, so they wait for their turn this long.
 */
const PATIENCE_MS = 600;
/** New sounds per tick. */
const NEW_MOST = 2;
/** Heals below this percentage of your maximum HP are silent: they would never stop. */
const HEAL_FROM_PCT = 5;

const lengthOf = (layers: Layers): number =>
  1000 * layers.reduce((end, { at, dur }) => Math.max(end, at + dur), 0);

export class RiftSound {
  /** What this tick asks for, by {@link ORDER}. */
  private readonly due = new Array<Layers | null>(ORDER.length).fill(null);
  private readonly last = new Float64Array(ORDER.length).fill(-Infinity);
  /** Until when a sound that found no room may still start. */
  private readonly until = new Float64Array(ORDER.length);
  private waiting = false;
  /** When the sounds that run now are over. */
  private readonly ends = new Float64Array(VOICES_MOST);
  private hero: HeroSpec | null = null;
  private casts: readonly Layers[] = [];
  /** The boss was in the air in the last tick. */
  private flying = false;

  constructor(
    private readonly speaker: Speaker,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** After every tick, because the next one starts the list of events anew. */
  ticked(w: World): void {
    const landed = this.hasLanded(w);
    if ((w.evN === 0 && !this.waiting && !landed) || !mayPlay()) return;
    const now = this.now();
    if (this.hero !== w.hero) {
      this.hero = w.hero;
      this.casts = casts(w.hero);
    }
    for (let i = 0; i < ORDER.length; i++) if (this.until[i]! <= now) this.due[i] = null;
    if (landed) this.due[AT.land] = LANDS;
    let nearest = Infinity;
    for (let n = 0; n < w.evN; n++) {
      const at = n * EVENT_SIZE;
      const code = w.ev[at]!;
      const who = w.ev[at + 1]!;
      const value = w.ev[at + 2]!;
      if (code === EV.warn) {
        const far = Math.hypot(w.ev[at + 3]! - w.h[H.x]!, w.ev[at + 4]! - w.h[H.y]!);
        if (far >= nearest) continue;
        nearest = far;
        // Whatever a boss announces begins at your feet or passes them.
        const near = far <= NEAR || isBoss(value);
        if (near || now - this.last[AT.warn]! >= FAR_GAP_MS)
          this.due[AT.warn] = (near ? WARN_NEAR : WARN_FAR)[value] ?? null;
      } else if (code === EV.defeat) {
        if (isBoss(value)) this.due[AT.boss] = BOSS_FALLS;
        else this.due[AT.defeat] = DEFEAT;
      } else if (code === EV.phase) {
        this.due[AT.boss] = value === 2 ? BOSS_RAGES : BOSS_COMES;
      } else if (who === YOU) {
        this.yours(w, code, value, now);
      }
    }
    this.play(now);
    this.waiting = this.until[AT.wave]! > now || this.until[AT.cleared]! > now;
  }

  /** No event tells it, because it changes nothing in the game. The picture shakes for it. */
  private hasLanded(w: World): boolean {
    const i = w.room.boss ? bossOf(w) : -1;
    const flew = this.flying;
    this.flying = i >= 0 && w.foe.state[i] === FOE_STATE.leaping;
    return flew && !this.flying && i >= 0;
  }

  private yours({ h }: World, code: number, value: number, now: number): void {
    const { due } = this;
    if (code === EV.hit || code === EV.crit) due[AT.hurt] = HURT;
    else if (code === EV.down) due[AT.down] = DOWN;
    else if (code === EV.sash || code === EV.revive) due[AT.saved] = SAVED;
    else if (code === EV.perfect) due[AT.perfect] = PERFECT;
    else if (code === EV.cast) due[AT.cast] = this.casts[value] ?? null;
    else if (code === EV.wave) {
      due[AT.wave] = WAVE;
      this.until[AT.wave] = now + PATIENCE_MS;
    } else if (code === EV.cleared) {
      due[AT.cleared] = CLEARED;
      this.until[AT.cleared] = now + PATIENCE_MS;
    } else if (code === EV.shield) due[AT.shield] = SHIELD;
    else if (code === EV.heal && value >= idiv(h[H.maxHp]! * HEAL_FROM_PCT, 100))
      due[AT.heal] = HEAL;
  }

  private play(now: number): void {
    let started = 0;
    for (let i = 0; i < ORDER.length && started < NEW_MOST; i++) {
      const layers = this.due[i];
      const { key, gap, room } = ORDER[i]!;
      if (!layers || now - this.last[i]! < gap) continue;
      let running = 0;
      let free = -1;
      for (let v = 0; v < VOICES_MOST; v++) {
        if (this.ends[v]! > now) running++;
        else free = v;
      }
      if (running >= room) continue;
      this.last[i] = now;
      this.until[i] = 0;
      this.ends[free] = now + lengthOf(layers);
      this.speaker.layered(`rift-${key}`, layers);
      started++;
    }
  }
}

/**
 * Whoever opens the address directly has not touched the page yet. The browser would keep all sounds
 * back until then and play them in one go.
 */
function mayPlay(): boolean {
  const { userActivation } = navigator as { userActivation?: { hasBeenActive: boolean } };
  return userActivation?.hasBeenActive ?? true;
}
