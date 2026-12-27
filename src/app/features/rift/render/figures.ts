/** You and the foes: picture, shadow and the signs above them, sorted from back to front. */
import { FOE_RADIUS, HERO_RADIUS } from '../../../game/rift/collide';
import { isBoss } from '../../../game/rift/codes';
import { ART_PX, TURN } from '../../../game/rift/fixed';
import { FOE_CAP, H, KIND, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite, PTexture } from '../../rpg/overworld/pixi-types';
import { airOf, crouchOf, grownOf, liftOf, squashOf } from './boss-moves';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { BESIDE_MARKS, EliteMarks } from './elite-marks';
import type { FigureAtlas } from './figure-atlas';
import { PARKED, snap, type Frame } from './frame';
import { CALM_GAP_MS, type Moments } from './moments';
import type { Numbers } from './numbers';
import type { Puffs } from './puffs';

/** You come after the foes. */
const HERO = FOE_CAP;
const COUNT = FOE_CAP + 1;

const FLASH_MS = 90;
/** Height of a hop in art pixels. */
const HOP = 2;
/** How far somebody leans towards the target before an attack, in radians. */
const LEAN = 0.16;
/** Radius of the shadow on the sheet, in art pixels. */
const SHADOW_RADIUS = 30 / DETAIL;
const DUST = 0xe8dcc4;
const SPARK = 0xfff2c0;

/** World size of a sprite pixel: two fit into an art pixel, a guard is larger, a boss double. */
const SIZE = new Float32Array(FOE_RADIUS.length).fill(0.5);
SIZE[KIND.guard] = 0.66;
SIZE[KIND.snorlax] = SIZE[KIND.steelix] = SIZE[KIND.giratina] = 1;
/** An elite is so much larger than its kind, the first thing that tells it apart. */
const ELITE_SIZE = 1.25;
/** Size of the "!", and how much larger it is when it appears, for so long. */
const ALERT = 0.9;
const ALERT_POP = 0.7;
const ALERT_POP_MS = 160;
/** The "!" of a boss is so many times as large. */
const BOSS_ALERT = 1.7;
/** A heavy body takes longer steps and lifts itself higher. */
const BOSS_PACE = 0.5;
const BOSS_HOP = 1.5;
/** The second phase shows in its colour too; words and bar say it first. */
const ANGRY = 0xffb4a8;
/** How strongly you show through whoever stands in front of you. */
const THROUGH = 0.7;
/** You are never drawn larger than this (art pixels), whatever species you are. */
const HERO_LONGEST = 26;

export interface FigureLayers {
  readonly shadows: PContainer;
  readonly bodies: PContainer;
  /** Above the crowd, the room and strong rims, below shots and the other rims. */
  readonly front: PContainer;
  /** Above everything that stands around. */
  readonly signs: PContainer;
  /** Above everything there is, numbers too. */
  readonly top: PContainer;
}

export class Figures {
  atlas: FigureAtlas | null = null;
  /** Where you are drawn, in art pixels; the camera follows it. */
  heroX = 0;
  heroY = 0;
  /** The top of your head. */
  heroTop = 0;
  /** You were hurt since the last frame. */
  heroHurt = false;

  /**
   * Sprites are places from back to front, not persons: whoever stands furthest back gets the
   * first one. So the order of the sprites never changes, which would cost far more.
   */
  private readonly bodies: PSprite[];
  private readonly shadows: PSprite[];
  private readonly alerts: PSprite[];
  private readonly badges: PSprite[];
  private readonly elites: EliteMarks;
  /**
   * You once more, over the crowd: a boss or a few foes in front would hide you completely, and you
   * could not tell which warning you stand in. Where nobody covers you it changes nothing, because
   * it lies exactly on the picture below.
   */
  private readonly heroBody: PSprite;
  private readonly heroFront: PSprite;
  private readonly heroArrow: PSprite;
  private readonly order = Int16Array.from({ length: COUNT }, (_, i) => i);

  private readonly x = new Float32Array(COUNT);
  private readonly y = new Float32Array(COUNT);
  /** 1 = looks right; kept while somebody walks straight up or down. */
  private readonly right = new Uint8Array(COUNT);
  private readonly id = new Int32Array(COUNT);
  private readonly hp = new Int32Array(COUNT);
  private readonly flash = new Float32Array(COUNT);
  /** Until somebody may flash again. */
  private readonly rest = new Float32Array(COUNT);
  /** Milliseconds since a boss stepped out of its rift; there is never more than one. */
  private bossAge = 0;
  /** `y` of a free place is infinite, so where somebody fell is kept here. */
  private readonly lastY = new Float32Array(COUNT);
  private wasDodging = false;
  private readonly nobody: PTexture;

  constructor(
    PIXI: Pixi,
    layers: FigureLayers,
    private readonly sheet: EffectSheet,
    private readonly numbers: Numbers,
    private readonly puffs: Puffs,
  ) {
    this.nobody = PIXI.Texture.EMPTY;
    const pool = (layer: PContainer, texture = PIXI.Texture.EMPTY): PSprite[] =>
      Array.from({ length: COUNT }, () => {
        const s = new PIXI.Sprite(texture);
        s.anchor.set(0.5);
        s.position.set(PARKED);
        layer.addChild(s);
        return s;
      });
    this.bodies = pool(layers.bodies);
    for (const s of this.bodies) s.anchor.set(0.5, 1);
    this.shadows = pool(layers.shadows, sheet.shadow);
    this.badges = pool(layers.signs, sheet.signs[1]);
    this.elites = new EliteMarks(PIXI, layers.signs, sheet);
    this.alerts = pool(layers.signs, sheet.alert);
    for (const s of this.badges) s.scale.set(0.6 / DETAIL);
    const single = (layer: PContainer, texture = PIXI.Texture.EMPTY): PSprite => {
      const s = new PIXI.Sprite(texture);
      s.anchor.set(0.5);
      s.position.set(PARKED);
      return layer.addChild(s);
    };
    this.heroBody = single(layers.front);
    this.heroBody.anchor.set(0.5, 1);
    this.heroBody.alpha = THROUGH;
    this.heroFront = single(layers.front, sheet.hero.front);
    this.heroArrow = single(layers.top, sheet.hero.arrow);
    this.heroArrow.scale.set(1 / DETAIL);
  }

  /**
   * A new room: nobody in it was there before. Parked sprites are drawn too, so none may keep a
   * texture of an atlas that is about to go.
   */
  clear(): void {
    for (const body of this.bodies) body.texture = this.nobody;
    this.heroBody.texture = this.nobody;
    this.id.fill(0);
    this.flash.fill(0);
    this.rest.fill(0);
    this.elites.clear();
    this.wasDodging = false;
  }

  /** `aiming`: see `Areas.aiming`. `numbers` and `puffs`: whether they may be used. */
  draw(
    w: World,
    frame: Frame,
    aiming: Int16Array,
    moments: Moments,
    numbers: boolean,
    puffs: boolean,
  ): void {
    this.place(w, frame);
    this.notice(w, frame, moments, numbers, puffs);
    this.sort();
    this.elites.begin();
    const { h, foe } = w;
    const step = (h[H.tick]! + frame.alpha) * 0.34;
    for (let place = 0; place < COUNT; place++) {
      const i = this.order[place]!;
      const body = this.bodies[place]!;
      const shadow = this.shadows[place]!;
      const hero = i === HERO;
      const kind = hero ? 0 : foe.kind[i]!;
      const figure =
        hero || kind ? this.atlas?.get(hero ? w.hero.species : foe.species[i]!) : undefined;
      if (!figure) {
        this.park(place);
        if (hero) this.parkHero();
        continue;
      }
      const x = this.x[i]!;
      const y = this.y[i]!;
      const radius = (hero ? HERO_RADIUS : FOE_RADIUS[kind]!) / ART_PX;
      const moves = hero
        ? h[H.x] !== h[H.px] || h[H.y] !== h[H.py]
        : foe.x[i] !== foe.px[i] || foe.y[i] !== foe.py[i];
      // Everybody hops at another moment, or the crowd would look like one creature.
      const boss = !hero && isBoss(kind);
      const pace = boss ? step * BOSS_PACE : step;
      const air = boss ? airOf(w, i, frame.alpha) : 0;
      const hop =
        moves && !frame.calm && !air
          ? Math.abs(Math.sin(pace + i * 1.7)) * HOP * (boss ? BOSS_HOP : 1)
          : 0;
      const lift = boss ? liftOf(air, frame.calm) : 0;
      const { width, height } = figure.body;
      const elite = hero ? 0 : foe.elite[i]!;
      const size = hero
        ? Math.min(0.5, HERO_LONGEST / Math.max(width, height))
        : SIZE[kind]! *
          (elite ? ELITE_SIZE : 1) *
          (boss && !frame.calm ? grownOf(this.bossAge) : 1);
      const tall = boss && !frame.calm ? squashOf(crouchOf(w, i, frame.alpha), air) : 1;
      const wide = size * (2 - tall);
      const feet = snap(y + radius * 0.6, frame);
      const isLined = frame.strong && this.flash[i]! <= 0;
      body.texture = this.flash[i]! > 0 ? figure.white : isLined ? figure.outlined : figure.body;
      // The line reaches below the feet, which stay where they are.
      body.anchor.set(0.5, isLined ? figure.feet : 1);
      body.tint = boss && foe.phase[i] === 2 ? ANGRY : 0xffffff;
      body.scale.set(this.right[i] ? -wide : wide, size * tall);
      body.position.set(snap(x, frame), feet - snap(hop + lift, frame));
      const target = hero ? 0 : aiming[i]!;
      // Leaning is part of the warning, so calm motion keeps it.
      body.rotation = target && !air ? (this.right[i] ? LEAN : -LEAN) : 0;
      const marks = frame.strong ? this.sheet.strongHero : this.sheet.hero;
      shadow.texture = hero ? marks.spot : this.sheet.shadow;
      shadow.position.set(x, feet);
      shadow.scale.set(((radius * 1.3) / SHADOW_RADIUS / DETAIL) * (1 - air * 0.35));
      const top = feet - lift - height * size * tall;
      if (hero) {
        this.heroFront.texture = marks.front;
        this.heroArrow.texture = marks.arrow;
        this.showHero(body, shadow, top);
      }
      if (elite) this.elites.show(w, i, x, top, height * size);
      const alert = this.alerts[place]!;
      if (target) {
        alert.position.set(elite ? x + BESIDE_MARKS : x, top - 5);
        const fresh = frame.calm ? 0 : Math.max(0, 1 - moments.warned[i]! / ALERT_POP_MS);
        alert.scale.set(((ALERT + ALERT_POP * fresh) * (boss ? BOSS_ALERT : 1)) / DETAIL);
      } else {
        alert.position.set(PARKED);
      }
      const badge = this.badges[place]!;
      if ((figure.standIn || frame.strong) && kind) {
        badge.texture = this.sheet.signs[kind]!;
        badge.position.set(x + (width * size) / 2, feet - 3);
      } else {
        badge.position.set(PARKED);
      }
    }
    this.elites.end();
  }

  /** Your marks over the crowd, taken from the picture of you in it. */
  private showHero(body: PSprite, spot: PSprite, top: number): void {
    this.heroTop = top;
    const { heroBody, heroFront } = this;
    heroBody.texture = body.texture;
    heroBody.anchor.copyFrom(body.anchor);
    heroBody.scale.copyFrom(body.scale);
    heroBody.position.copyFrom(body.position);
    heroFront.scale.copyFrom(spot.scale);
    heroFront.position.copyFrom(spot.position);
    this.heroArrow.position.set(body.x, top - 5);
  }

  private parkHero(): void {
    for (const s of [this.heroBody, this.heroFront, this.heroArrow]) s.position.set(PARKED);
  }

  /** Places between the last two ticks, and who looks where. */
  private place({ h, foe }: World, frame: Frame): void {
    const { alpha } = frame;
    for (let i = 0; i < FOE_CAP; i++) {
      if (foe.kind[i] === 0) {
        // Behind everybody in the order, where the sprites are parked.
        this.y[i] = Infinity;
        continue;
      }
      this.x[i] = (foe.px[i]! + (foe.x[i]! - foe.px[i]!) * alpha) / ART_PX;
      this.y[i] = (foe.py[i]! + (foe.y[i]! - foe.py[i]!) * alpha) / ART_PX;
      this.look(i, foe.heading[i]!);
    }
    this.x[HERO] = (h[H.px]! + (h[H.x]! - h[H.px]!) * alpha) / ART_PX;
    this.y[HERO] = (h[H.py]! + (h[H.y]! - h[H.py]!) * alpha) / ART_PX;
    this.look(HERO, h[H.heading]!);
    this.heroX = snap(this.x[HERO], frame);
    this.heroY = snap(this.y[HERO], frame);
  }

  /** The sprites look left. Straight up or down keeps the side, so nobody flickers. */
  private look(i: number, heading: number): void {
    const upright = TURN / 4;
    const off = Math.abs((heading % (TURN / 2)) - upright);
    if (off < 6) return;
    this.right[i] = heading < upright || heading > 3 * upright ? 1 : 0;
  }

  /**
   * Compares HP with the last frame: lost HP flash and show a number, whoever fell bursts. What a
   * guard or a shield took shows in smaller numbers.
   */
  private notice(
    { h, foe }: World,
    frame: Frame,
    { guarded, blocked }: Moments,
    numbers: boolean,
    puffs: boolean,
  ): void {
    this.heroHurt = false;
    this.bossAge += frame.dt;
    for (let i = 0; i < COUNT; i++) {
      const hero = i === HERO;
      const id = hero ? 1 : foe.kind[i] ? foe.id[i]! : 0;
      const hp = hero ? h[H.hp]! : foe.hp[i]!;
      const known = this.id[i] !== 0;
      if (this.flash[i]! > 0) this.flash[i] = this.flash[i]! - frame.dt;
      if (this.rest[i]! > 0) this.rest[i] = this.rest[i]! - frame.dt;
      if (!hero && id && blocked[i]! > 0 && numbers)
        this.numbers.show(this.x[i]! + 11, this.y[i]! - 14, blocked[i]!, false, true);
      if (known && id === 0 && puffs) this.puffs.burst(this.x[i]!, this.lastY[i]!, 8, SPARK);
      if (known && id === this.id[i] && hp < this.hp[i]!) {
        if (!frame.calm && this.rest[i]! <= 0) {
          this.flash[i] = FLASH_MS;
          // A large white body flickers more than a small one.
          this.rest[i] = CALM_GAP_MS * (!hero && isBoss(foe.kind[i]!) ? 3 : 1);
        }
        if (hero) this.heroHurt = true;
        const small = !hero && guarded[i] !== 0;
        if (numbers) this.numbers.show(this.x[i]!, this.y[i]! - 22, this.hp[i]! - hp, hero, small);
        if (puffs) this.puffs.burst(this.x[i]!, this.y[i]! - 8, 3, SPARK);
      } else if (id !== this.id[i]) {
        this.flash[i] = this.rest[i] = 0;
        if (!hero && isBoss(foe.kind[i]!)) this.bossAge = 0;
      }
      this.id[i] = id;
      this.hp[i] = hp;
      if (id) this.lastY[i] = this.y[i]!;
    }
    const dodging = h[H.dodgeT]! > 0;
    if (dodging && !this.wasDodging && puffs)
      this.puffs.burst(this.x[HERO]!, this.y[HERO]! + 3, 7, DUST);
    this.wasDodging = dodging;
  }

  /** By insertion: from one frame to the next hardly anybody changes places. */
  private sort(): void {
    const { order, y } = this;
    for (let n = 1; n < COUNT; n++) {
      const i = order[n]!;
      const own = y[i]!;
      let at = n - 1;
      while (at >= 0 && y[order[at]!]! > own) {
        order[at + 1] = order[at]!;
        at--;
      }
      order[at + 1] = i;
    }
  }

  private park(place: number): void {
    this.bodies[place]!.position.set(PARKED);
    this.shadows[place]!.position.set(PARKED);
    this.alerts[place]!.position.set(PARKED);
    this.badges[place]!.position.set(PARKED);
  }
}
