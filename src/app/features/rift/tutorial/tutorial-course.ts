/**
 * The room of the tutorial: a small meadow, Pikachu and one foe that does nothing. It is no run, so
 * nothing is saved and nothing can be lost. Every step waits until you have done it, however long that
 * takes: the only warned area stands still until you leave it.
 */
import { signal } from '@angular/core';
import { startFoeArea, touches } from '../../../game/rift/areas';
import { AREA_SHAPE, typeCode } from '../../../game/rift/codes';
import { HERO_RADIUS } from '../../../game/rift/collide';
import { EV, YOU } from '../../../game/rift/events';
import { TICK_RATE, TILE, idiv } from '../../../game/rift/fixed';
import { NO_HELP } from '../../../game/rift/help';
import { heroFromKit, kitOf } from '../../../game/rift/kit';
import { foldMods } from '../../../game/rift/mods';
import type { HeroSpec, RoomSpec } from '../../../game/rift/types';
import {
  EVENT_SIZE,
  H,
  KIND,
  addFoe,
  createWorld,
  tileCentre,
  type World,
} from '../../../game/rift/world';
import type { Course } from '../course';
import { FIRST_HERO } from '../run/rift-run';
import type { Lesson, LessonNote, LessonStep } from './lesson';

/** Tiles from wall to wall: small, so that you never lose sight of the foe for long. */
const SIDE = 13;
/** Rattata, whose attacks are of type Normal: nothing burns or poisons you while you read. */
const FOE = 19;
const FOE_HP = 500;
/**
 * So far away it appears: on every screen. No place there is out of reach for the first attack, so
 * only a hit from {@link CLOSE} counts, or it would be over before you have read what to do.
 */
const FOE_AWAY = 3.5 * TILE;
/** From here all three shots of the first attack hit. */
const CLOSE = 1.75 * TILE;
/** You have walked. */
const WALKED = 2 * TILE;
const AREA_RADIUS = 1.25 * TILE;
const AREA_POWER = 10;
const WARNING = 1.25 * TICK_RATE;
/** Here the warned area stands still until you are on your way: time enough to roll out of it. */
const WAITS_AT = 0.75 * TICK_RATE;
/** Between two of them, so that the second one is seen as a new one. */
const BREATHER = 0.75 * TICK_RATE;
/** So long you see what your second attack did. */
const LOOK_BACK = TICK_RATE;

function meadow(): RoomSpec {
  const last = SIDE - 1;
  const solid = Uint8Array.from({ length: SIDE * SIDE }, (_, tile) => {
    const [x, y] = [tile % SIDE, idiv(tile, SIDE)];
    return x === 0 || y === 0 || x === last || y === last ? 1 : 0;
  });
  return {
    ...{ room: 0, zone: 0, kind: 'fight', w: SIDE, h: SIDE, solid, spawn: [last / 2, last / 2] },
    // Nobody comes by itself, and whoever is put there does not attack.
    ...{ holes: [], waves: [], risk: 0, warnPct: 100 },
  };
}

function pikachu(): HeroSpec {
  const kit = kitOf(FIRST_HERO)!;
  const perks = { hp: 0, rerolls: 0, sparks: 0, items: [] } as const;
  const mods = foldMods({ build: { boons: [], items: [] }, perks, assist: NO_HELP, risk: 0 });
  return heroFromKit(kit, mods, kit.stats.hp, false);
}

export class TutorialCourse implements Course {
  readonly zone = 0;
  readonly kit = pikachu();
  readonly species = [FIRST_HERO, FOE];

  private readonly now = signal<LessonStep>('walk');
  private readonly said = signal<LessonNote>(null);
  readonly lesson: Lesson = { step: this.now.asReadonly(), note: this.said.asReadonly() };

  private walked = 0;
  /** Where the foe stands and is put back to; its index in the pool. */
  private foe = -1;
  private foeX = 0;
  private foeY = 0;
  /** The warned area, -1 = none; whether you are on your way out of it, and whether by rolling. */
  private area = -1;
  private leaving = false;
  private rolled = false;
  private wait = 0;
  private left = LOOK_BACK;

  get resting(): boolean {
    return this.now() === 'card' && this.over;
  }

  get over(): boolean {
    return this.left <= 0;
  }

  next(): World {
    return createWorld(meadow(), this.kit, 'tutorial');
  }

  ticked(w: World): void {
    if (this.foe >= 0 && this.now() !== 'card') this.holdFoe(w);
    switch (this.now()) {
      case 'walk':
        this.walked += Math.abs(w.h[H.x]! - w.h[H.px]!) + Math.abs(w.h[H.y]! - w.h[H.py]!);
        if (this.walked < WALKED) return;
        this.bringFoe(w);
        return this.now.set('attack');
      case 'attack':
        if (!this.isClose(w)) return;
        if (!happened(w, (code, who) => isHit(code) && who === this.foe)) return;
        this.wait = BREATHER;
        return this.now.set('dodge');
      case 'dodge':
        return this.warn(w);
      case 'second':
        if (!happened(w, (code, _, value) => code === EV.cast && value > 0)) return;
        // Now it may fall.
        w.foe.hp[this.foe] = 1;
        return this.now.set('card');
      case 'card':
        this.left--;
    }
  }

  private bringFoe(w: World): void {
    const { h } = w;
    const middle = tileCentre((SIDE - 1) / 2);
    this.foeX = h[H.x]! + (h[H.x]! < middle ? FOE_AWAY : -FOE_AWAY);
    this.foeY = h[H.y]!;
    this.foe = addFoe(w, KIND.runner, FOE, this.foeX, this.foeY, FOE_HP);
  }

  private isClose({ h }: World): boolean {
    return Math.hypot(this.foeX - h[H.x]!, this.foeY - h[H.y]!) <= CLOSE;
  }

  /** It takes every hit but neither moves nor falls. */
  private holdFoe({ foe, h }: World): void {
    foe.x[this.foe] = this.foeX;
    foe.y[this.foe] = this.foeY;
    foe.hp[this.foe] = FOE_HP;
    h[H.hp] = h[H.maxHp]!;
  }

  /* --------------------------------------------------------------- the dodge */

  private warn(w: World): void {
    if (this.area < 0) {
      if (this.wait-- <= 0) this.startArea(w);
      return;
    }
    const { area, h } = w;
    const i = this.area;
    // A hit of yours has broken it off.
    if (area.shape[i] === 0) return this.endArea();
    if (happened(w, (code, who) => code === EV.dodge && who === YOU)) this.rolled = true;
    const isIn = touches(w, i, h[H.x]!, h[H.y]!, HERO_RADIUS);
    if (this.rolled || !isIn) this.leaving = true;
    if (!this.leaving) {
      area.windup[i] = Math.max(area.windup[i]!, WAITS_AT);
      return;
    }
    if (area.windup[i]! > 0) return;
    const wasHit = happened(w, (code, who) => isHit(code) && who === YOU);
    if (this.rolled && !wasHit) {
      this.said.set(null);
      this.now.set('second');
      return;
    }
    this.said.set(wasHit ? 'hit' : 'walked');
    this.endArea();
  }

  private startArea(w: World): void {
    const { h } = w;
    const { circle } = AREA_SHAPE;
    const [x, y] = [h[H.x]!, h[H.y]!];
    const normal = typeCode('normal');
    // prettier-ignore
    this.area = startFoeArea(w, this.foe, circle, x, y, 0, AREA_RADIUS, 0, WARNING, AREA_POWER, normal);
    this.leaving = this.rolled = false;
  }

  private endArea(): void {
    this.area = -1;
    this.wait = BREATHER;
  }
}

const isHit = (code: number): boolean => code === EV.hit || code === EV.crit;

function happened(
  { ev, evN }: World,
  is: (code: number, who: number, value: number) => boolean,
): boolean {
  for (let at = 0; at < evN * EVENT_SIZE; at += EVENT_SIZE) {
    if (is(ev[at]!, ev[at + 1]!, ev[at + 2]!)) return true;
  }
  return false;
}
