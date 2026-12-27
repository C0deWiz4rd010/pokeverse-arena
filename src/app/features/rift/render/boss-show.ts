/**
 * What only the room of a boss has: a glance at the rift it comes from, an arrow at the edge while it
 * is out of the picture, dust and a jolt when it lands, and sparks around it in its second phase.
 */
import { bossOf } from '../../../game/rift/bosses';
import { FOE_STATE, RIFT_SHAPE, isBoss } from '../../../game/rift/codes';
import { EV } from '../../../game/rift/events';
import { ART_PX } from '../../../game/rift/fixed';
import { EVENT_SIZE, H, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED, type Frame } from './frame';
import type { Moments } from './moments';
import type { Puffs } from './puffs';
import { ARROW, GLANCE, SIGN, glanceOf, isBelowBars, pointerTo } from './rift-camera';

/** From the feet of a boss to its middle and to its eyes, in art pixels. */
const MIDDLE = 24;
const EYES = 48;
const DUST = 0xe8dcc4;
const RAGE = 0xff6a7c;
const RAGE_EVERY_MS = 90;

/** Shakes of the picture: art pixels and milliseconds. */
const LANDS = [3, 260] as const;
const COMES = [3.5, 480] as const;

export class BossShow {
  /** What the picture shall shake for, once: art pixels and milliseconds. */
  jolt: readonly [strength: number, ms: number] | null = null;
  /** Where the picture looks, in art pixels, after {@link look}. */
  eyeX = 0;
  eyeY = 0;

  private readonly arrow: PSprite;
  private readonly sign: PSprite;
  /** The boss was in the air in the last tick. */
  private flying = false;
  /** Where dust has to fly up in the next picture. */
  private readonly dust: number[] = [];
  private rage = 0;
  private time = 0;

  constructor(
    PIXI: Pixi,
    top: PContainer,
    private readonly sheet: EffectSheet,
    private readonly moments: Moments,
    private readonly puffs: Puffs,
  ) {
    const sprite = (texture: PSprite['texture']): PSprite => {
      const s = new PIXI.Sprite(texture);
      s.anchor.set(0.5);
      s.position.set(PARKED);
      return top.addChild(s);
    };
    this.arrow = sprite(sheet.bossArrow);
    this.sign = sprite(sheet.alert);
  }

  clear(): void {
    this.jolt = null;
    this.flying = false;
    this.dust.length = 0;
    this.park();
  }

  /** After every tick, because the next one starts the list of events anew. */
  ticked(w: World): void {
    if (!w.room.boss) return;
    const { ev, foe } = w;
    for (let n = 0; n < w.evN; n++) {
      const at = n * EVENT_SIZE;
      const code = ev[at]!;
      if (code !== EV.phase && !(code === EV.defeat && isBoss(ev[at + 2]!))) continue;
      this.wave(ev[at + 3]! / ART_PX, ev[at + 4]! / ART_PX, 13);
      this.jolt = COMES;
    }
    const i = bossOf(w);
    const flying = i >= 0 && foe.state[i] === FOE_STATE.leaping;
    if (this.flying && !flying && i >= 0) {
      this.wave(foe.x[i]! / ART_PX, foe.y[i]! / ART_PX, 8);
      this.jolt = LANDS;
    }
    this.flying = flying;
  }

  private wave(x: number, y: number, size: number): void {
    this.moments.wave(x, y, size);
    this.dust.push(x, y);
  }

  /** Where the picture looks: at you, and in the beginning over to the rift of the boss. */
  look(w: World, frame: Frame, heroX: number, heroY: number): void {
    this.eyeX = heroX;
    this.eyeY = heroY;
    const time = w.h[H.tick]! + frame.alpha;
    // Calm motion does without the flight; the arrow shows the way instead.
    if (!w.room.boss || frame.calm || time >= GLANCE[3]) return;
    const part = glanceOf(time);
    // Its rift first, then the boss itself.
    const boss = bossOf(w);
    const from = boss >= 0 ? w.foe : w.area;
    const at = boss >= 0 ? boss : w.area.shape.indexOf(RIFT_SHAPE);
    if (at < 0) return;
    this.eyeX += (from.x[at]! / ART_PX - heroX) * part;
    this.eyeY += (from.y[at]! / ART_PX - heroY) * part;
  }

  /**
   * `left`, `top`: where the world begins on the screen, `heroX`, `heroY`: where you are in it.
   * `puffs`: whether they may be used.
   */
  draw(
    w: World,
    frame: Frame,
    screen: { readonly width: number; readonly height: number },
    zoom: number,
    left: number,
    top: number,
    heroX: number,
    heroY: number,
    puffs: boolean,
  ): void {
    this.time += frame.dt;
    if (puffs) for (let n = 0; n < this.dust.length; n += 2) this.stir(n);
    this.dust.length = 0;
    const i = w.room.boss ? bossOf(w) : -1;
    if (i < 0) return this.park();
    const { foe } = w;
    const x = foe.x[i]! / ART_PX;
    const y = foe.y[i]! / ART_PX;
    if (puffs && foe.phase[i] === 2 && (this.rage += frame.dt) >= RAGE_EVERY_MS) {
      this.rage = 0;
      this.puffs.burst(x + (Math.random() - 0.5) * 50, y - Math.random() * 46, 1, RAGE);
    }
    const { width, height } = screen;
    const seenX = left + x * zoom;
    const seenY = top + (y - MIDDLE) * zoom;
    // Behind the bars at the top it is as good as gone.
    const isSeen =
      seenX >= 0 &&
      seenX <= width &&
      isBelowBars(top + y * zoom, width, height) &&
      seenY - (EYES - MIDDLE) * zoom <= height;
    if (isSeen) return this.park();
    const fromX = left + heroX * zoom;
    const fromY = top + heroY * zoom;
    const [dx, dy] = [seenX - fromX, seenY - fromY];
    const to = pointerTo(fromX, fromY, dx, dy, width, height, zoom, frame.swap);
    const warns = foe.state[i]! >= FOE_STATE.warning;
    // It beats, faster when the boss attacks; standing still, the sign alone tells that.
    const beat = frame.calm ? 1 : 1 + 0.1 * Math.sin(this.time / (warns ? 55 : 170));
    const { arrow, sign } = this;
    arrow.position.set((to.x - left) / zoom, (to.y - top) / zoom);
    arrow.rotation = Math.atan2(dy, dx);
    arrow.scale.set((ARROW * beat) / (16 * DETAIL) / zoom);
    sign.texture = warns ? this.sheet.alert : this.sheet.signs[foe.kind[i]!]!;
    sign.position.set((to.signX - left) / zoom, (to.signY - top) / zoom);
    sign.scale.set(((warns ? 1.5 : 1) * SIGN * beat) / (16 * DETAIL) / zoom);
  }

  private stir(n: number): void {
    const [x, y] = [this.dust[n]!, this.dust[n + 1]!];
    for (let k = 0; k < 14; k++) {
      const turn = (k / 14) * Math.PI * 2;
      this.puffs.burst(x + Math.cos(turn) * 20, y + Math.sin(turn) * 11, 1, DUST);
    }
  }

  private park(): void {
    this.arrow.position.set(PARKED);
    this.sign.position.set(PARKED);
  }
}
