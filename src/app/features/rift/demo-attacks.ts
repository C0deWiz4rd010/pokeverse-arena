/**
 * Fills the pools of areas and shots, so that their picture and its speed can be judged before the
 * foes attack. D-4 replaces it. Its entries have type 0, which the simulation leaves alone (see
 * `game/rift/codes.ts`); in return every entry with a type is left to the simulation here.
 */
import { SeededRng } from '../../core/utils/rng';
import { AREA_SHAPE, OWNER, SHOT_KIND } from '../../game/rift/codes';
import { HERO_RADIUS } from '../../game/rift/collide';
import { TILE, TURN, along, cos256, headingOf, sin256 } from '../../game/rift/fixed';
import { AREA, FOE_CAP, H, KIND, SHOT, type World } from '../../game/rift/world';

/** Sizes of the contract: circles, ring, cone, lane. Few, as in the game: each is drawn once. */
const AREAS: readonly (readonly [shape: number, a: number, b: number, windup: number])[] = [
  [AREA_SHAPE.circle, 0.8 * TILE, 0, 36],
  [AREA_SHAPE.lane, 5 * TILE, 0.5 * TILE, 42],
  [AREA_SHAPE.cone, 2.5 * TILE, TURN / 8, 48],
  [AREA_SHAPE.circle, 1.5 * TILE, 0, 54],
  [AREA_SHAPE.ring, 3 * TILE, 1.5 * TILE, 54],
];
/** Ticks an area stays after its hit. */
const LINGER = 6;
const SHOT_SPEED = 85;
const SHOT_RADIUS = 160;
const SHOT_LIFE = 90;

export class DemoAttacks {
  private readonly rng = new SeededRng('demo attacks');
  /** Ticks until a free place is used again. */
  private readonly areaWait: Int32Array;
  private readonly shotWait: Int32Array;

  /** At most so many of each at once; every fourth is yours. `pause`: ticks between two attacks. */
  constructor(
    areas: number,
    shots: number,
    private readonly pause: number,
  ) {
    // The first ones start one after the other, or all would hit at the same moment.
    this.areaWait = Int32Array.from({ length: areas }, (_, i) => (i * 7) % 90);
    this.shotWait = Int32Array.from({ length: shots }, (_, i) => (i * 5) % 90);
  }

  /** After every tick of the simulation. */
  tick(w: World): void {
    for (let i = 0; i < this.areaWait.length; i++) this.tickArea(w, i);
    for (let i = 0; i < this.shotWait.length; i++) this.tickShot(w, i);
  }

  private tickArea(w: World, i: number): void {
    const { area } = w;
    if (area.shape[i] === 0) {
      if (this.areaWait[i]!-- <= 0) this.startArea(w, i);
    } else if (area.type[i] !== 0) {
      return;
    } else if (area.windup[i]! > 0) {
      area.windup[i] = area.windup[i]! - 1;
      if (area.windup[i] === 0) this.hit(w, i);
    } else if (area.active[i]!-- <= 0) {
      area.shape[i] = 0;
      this.areaWait[i] = this.pause;
    }
  }

  private startArea(w: World, i: number): void {
    const { area, foe, h } = w;
    const source = this.foe(w);
    if (source < 0) return;
    const [shape, a, b, windup] = AREAS[this.rng.int(0, AREAS.length - 1)]!;
    const mine = i % 4 === 3;
    const thrown = shape === AREA_SHAPE.circle;
    const [fromX, fromY] = [foe.x[source]!, foe.y[source]!];
    // A real attack may have been here, and what it left would make this one real too.
    for (const column of AREA) area[column][i] = 0;
    area.shape[i] = shape;
    area.owner[i] = mine ? OWNER.hero : OWNER.foe;
    area.source[i] = source;
    // Circles land on the other side, everything else starts where the attacker stands.
    area.x[i] = mine === thrown ? fromX : h[H.x]!;
    area.y[i] = mine === thrown ? fromY : h[H.y]!;
    const heading = headingOf(h[H.x]! - fromX, h[H.y]! - fromY);
    area.heading[i] = mine ? (heading + TURN / 2) % TURN : heading;
    area.a[i] = a;
    area.b[i] = b;
    area.windup[i] = area.windupMax[i] = windup;
    area.active[i] = LINGER;
  }

  /** Circles hurt whoever stands in them, so that numbers and flashes can be seen. */
  private hit({ area, foe, h }: World, i: number): void {
    if (area.shape[i] !== AREA_SHAPE.circle) return;
    const within = (x: number, y: number): boolean => {
      const [dx, dy, reach] = [x - area.x[i]!, y - area.y[i]!, area.a[i]! + HERO_RADIUS];
      return dx * dx + dy * dy < reach * reach;
    };
    if (area.owner[i] === OWNER.foe) {
      // Nobody can lose here: at the end the HP are full again.
      if (within(h[H.x]!, h[H.y]!)) h[H.hp] = h[H.hp]! > 8 ? h[H.hp]! - 8 : h[H.maxHp]!;
      return;
    }
    for (let f = 0; f < FOE_CAP; f++) {
      if (foe.kind[f] !== 0 && within(foe.x[f]!, foe.y[f]!))
        foe.hp[f] = foe.hp[f]! > 14 ? foe.hp[f]! - 14 : foe.maxHp[f]!;
    }
  }

  private tickShot(w: World, i: number): void {
    const { shot } = w;
    if (shot.kind[i] === 0) {
      if (this.shotWait[i]!-- <= 0) this.startShot(w, i);
      return;
    }
    if (shot.type[i] !== 0) return;
    shot.px[i] = shot.x[i]!;
    shot.py[i] = shot.y[i]!;
    shot.x[i] = shot.x[i]! + shot.vx[i]!;
    shot.y[i] = shot.y[i]! + shot.vy[i]!;
    if (shot.life[i]!-- <= 0) {
      shot.kind[i] = 0;
      this.shotWait[i] = this.pause;
    }
  }

  private startShot(w: World, i: number): void {
    const { shot, foe, h } = w;
    const source = this.foe(w);
    if (source < 0) return;
    const mine = i % 4 === 3;
    const [fromX, fromY] = [foe.x[source]!, foe.y[source]!];
    const heading =
      (headingOf(h[H.x]! - fromX, h[H.y]! - fromY) + (mine ? TURN / 2 : 0) + this.rng.int(0, 16)) %
      TURN;
    for (const column of SHOT) shot[column][i] = 0;
    shot.kind[i] = SHOT_KIND.lead;
    shot.owner[i] = mine ? OWNER.hero : OWNER.foe;
    shot.x[i] = shot.px[i] = mine ? h[H.x]! : fromX;
    shot.y[i] = shot.py[i] = mine ? h[H.y]! : fromY;
    shot.vx[i] = along(SHOT_SPEED, cos256(heading));
    shot.vy[i] = along(SHOT_SPEED, sin256(heading));
    shot.r[i] = SHOT_RADIUS;
    shot.life[i] = SHOT_LIFE;
  }

  /** Any foe except the boss, whose attacks would come from under the crowd; -1 without one. */
  private foe({ foe }: World): number {
    const start = this.rng.int(0, FOE_CAP - 1);
    for (let n = 0; n < FOE_CAP; n++) {
      const i = (start + n) % FOE_CAP;
      if (foe.kind[i]! > 0 && foe.kind[i]! < KIND.snorlax) return i;
    }
    return -1;
  }
}
