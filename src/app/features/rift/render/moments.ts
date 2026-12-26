/**
 * What only the events of a tick tell and no number in the world: an attack was announced, a guard
 * or a shield took a hit, a dodge was perfect, a wave began, the room is cleared. Everything here is
 * short and drawn only; words belong to the page.
 */
import { EV, YOU } from '../../../game/rift/events';
import { ART_PX } from '../../../game/rift/fixed';
import { EVENT_SIZE, FOE_CAP, H, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite, PTexture } from '../../rpg/overworld/pixi-types';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED, type Frame } from './frame';

/** Signs that stand somewhere for a moment. */
const FLARES = 12;
const SPARK_MS = 260;
const HALO_MS = 420;
const WAVE_MS = 520;
/** At one figure nothing lights up more than three times a second, however fast the hits come. */
export const CALM_GAP_MS = 340;
/** The signs over your head. */
const SIGN_MS = 1500;
const MOST_WAVES = 5;
/** Between two of them, and how far above your arrow, in art pixels. */
const PIP_STEP = 10;
const ABOVE = 14;
/** From the middle of a foe to where its guard is, in art pixels. */
const FRONT = 9;

export class Moments {
  /** Milliseconds since a foe announced its attack. */
  readonly warned = new Float32Array(FOE_CAP).fill(SIGN_MS);
  /** 1 = the front of this foe took most of a hit since the last picture. */
  readonly guarded = new Uint8Array(FOE_CAP);
  /** What the shield of this foe took since the last picture. */
  readonly blocked = new Int32Array(FOE_CAP);

  private readonly flares: PSprite[];
  private readonly age = new Float32Array(FLARES).fill(Infinity);
  private readonly life = new Float32Array(FLARES);
  private readonly from = new Float32Array(FLARES);
  private readonly to = new Float32Array(FLARES);
  private next = 0;
  /** Until the next spark at a foe; the last one is yours. */
  private readonly rest = new Float32Array(FOE_CAP + 1);

  private readonly pips: PSprite[];
  private readonly check: PSprite;
  private waves = 0;
  private waveAge = SIGN_MS;
  private clearedAge = SIGN_MS;

  constructor(
    PIXI: Pixi,
    layers: { readonly effects: PContainer; readonly top: PContainer },
    private readonly sheet: EffectSheet,
  ) {
    const sprite = (layer: PContainer, texture: PTexture): PSprite => {
      const s = new PIXI.Sprite(texture);
      s.anchor.set(0.5);
      s.scale.set(1 / DETAIL);
      s.position.set(PARKED);
      return layer.addChild(s);
    };
    this.flares = Array.from({ length: FLARES }, () => sprite(layers.effects, sheet.guard));
    this.pips = Array.from({ length: MOST_WAVES }, () => sprite(layers.top, sheet.waves[0]));
    for (const s of this.pips) s.scale.set(0.8 / DETAIL);
    this.check = sprite(layers.top, sheet.tick);
  }

  /** After every tick, because the next one starts the list of events anew. */
  ticked(w: World): void {
    const { ev } = w;
    for (let n = 0; n < w.evN; n++) {
      const at = n * EVENT_SIZE;
      const who = ev[at + 1]!;
      switch (ev[at]!) {
        case EV.warn:
          this.warned[who] = 0;
          break;
        case EV.guard:
          this.guarded[who] = 1;
          this.spark(w, who);
          break;
        case EV.block:
          if (who !== YOU) this.blocked[who] = this.blocked[who]! + ev[at + 2]!;
          this.spark(w, who);
          break;
        case EV.perfect:
          this.halo(w, 1);
          break;
        case EV.sash:
        case EV.revive:
          this.spark(w, YOU);
          this.halo(w, 1.6);
          break;
        case EV.wave:
          this.showWave(ev[at + 2]!, w.room.waves.length);
          break;
        case EV.cleared:
          // The sign of the end takes the place of the waves.
          this.waveAge = SIGN_MS;
          for (const s of this.pips) s.position.set(PARKED);
          this.clearedAge = 0;
          this.halo(w, 2);
          break;
      }
    }
  }

  /** `x`, `top`: the middle of your head as it is drawn. After the figures, which read the cues. */
  draw(frame: Frame, x: number, top: number): void {
    const { dt } = frame;
    this.guarded.fill(0);
    this.blocked.fill(0);
    for (let i = 0; i < FOE_CAP; i++) this.warned[i] = Math.min(SIGN_MS, this.warned[i]! + dt);
    for (let i = 0; i < this.rest.length; i++) this.rest[i] = Math.max(0, this.rest[i]! - dt);
    for (let n = 0; n < FLARES; n++) this.drawFlare(n, frame);
    if (this.waveAge < SIGN_MS) {
      this.waveAge += dt;
      const shown = this.waveAge < SIGN_MS;
      for (let n = 0; n < this.waves; n++) {
        const at = x + (n - (this.waves - 1) / 2) * PIP_STEP;
        this.pips[n]!.position.set(shown ? at : PARKED, shown ? top - ABOVE : PARKED);
      }
    }
    if (this.clearedAge < SIGN_MS) {
      this.clearedAge += dt;
      const shown = this.clearedAge < SIGN_MS;
      this.check.position.set(shown ? x : PARKED, shown ? top - ABOVE - 2 : PARKED);
    }
  }

  clear(): void {
    this.guarded.fill(0);
    this.blocked.fill(0);
    this.rest.fill(0);
    this.warned.fill(SIGN_MS);
    this.age.fill(Infinity);
    this.waveAge = this.clearedAge = SIGN_MS;
    for (const s of [...this.flares, ...this.pips, this.check]) s.position.set(PARKED);
  }

  private showWave(wave: number, waves: number): void {
    this.waveAge = 0;
    this.waves = Math.min(MOST_WAVES, waves);
    this.pips.forEach((s, n) => {
      s.texture = this.sheet.waves[n < wave ? 1 : 0];
      s.position.set(PARKED);
    });
  }

  /** On the side of whoever was hit that looks at you; on yourself in the middle. */
  private spark({ h, foe }: World, who: number): void {
    const place = who === YOU ? FOE_CAP : who;
    if (this.rest[place]! > 0) return;
    this.rest[place] = CALM_GAP_MS;
    const heroX = h[H.x]! / ART_PX;
    const heroY = h[H.y]! / ART_PX;
    if (who === YOU) {
      this.flare(this.sheet.guard, heroX, heroY - 8, 0.7, 0.9, SPARK_MS);
      return;
    }
    const x = foe.x[who]! / ART_PX;
    const y = foe.y[who]! / ART_PX;
    const away = Math.max(1, Math.hypot(heroX - x, heroY - y));
    const part = FRONT / away;
    const [dx, dy] = [(heroX - x) * part, (heroY - y) * part];
    this.flare(this.sheet.guard, x + dx, y + dy - 7, 0.6, 0.8, SPARK_MS);
  }

  private halo({ h }: World, size: number): void {
    const { halo } = this.sheet;
    this.flare(halo, h[H.x]! / ART_PX, h[H.y]! / ART_PX - 6, size, size * 3, HALO_MS);
  }

  /** A ring that runs over the floor when a boss comes, lands or falls; it hurts nobody. */
  wave(x: number, y: number, size: number): void {
    this.flare(this.sheet.halo, x, y, size / 5, size, WAVE_MS);
  }

  private flare(
    texture: PTexture,
    x: number,
    y: number,
    from: number,
    to: number,
    life: number,
  ): void {
    const n = this.next;
    this.next = (n + 1) % FLARES;
    this.age[n] = 0;
    this.life[n] = life;
    this.from[n] = from;
    this.to[n] = to;
    const s = this.flares[n]!;
    s.texture = texture;
    s.position.set(x, y);
  }

  /** Calm motion shows the same sign in one size until it is over. */
  private drawFlare(n: number, { dt, calm }: Frame): void {
    if (this.age[n] === Infinity) return;
    const s = this.flares[n]!;
    const age = (this.age[n] = this.age[n]! + dt);
    if (age >= this.life[n]!) {
      this.age[n] = Infinity;
      s.position.set(PARKED);
      return;
    }
    const part = calm ? 0.5 : age / this.life[n]!;
    s.scale.set((this.from[n]! + (this.to[n]! - this.from[n]!) * part) / DETAIL);
    s.alpha = calm ? 0.9 : 1 - part * part;
  }
}
