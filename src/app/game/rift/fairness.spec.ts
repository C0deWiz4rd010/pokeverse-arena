/**
 * The promises of a fight, checked in rooms of all zones from the first tick to the last: nothing
 * hurts you that you could not see coming, only a few attack at once, and every room comes to an
 * end. The checks look at the world from outside, tick by tick, and trust no column that says how
 * long a warning lasted.
 *
 * More rooms than usual: RIFT_SEEDS=200 npx ng test --no-watch --include "src/app/game/rift/fairness.spec.ts"
 */
import { NO_MODS, createBot, playRoom, type BotId } from '../../../testing/rift-bot';
import { ATTACKERS, FAIR_X, FAIR_Y, FOE_SHOT_SPEED } from './ai';
import { touches } from './areas';
import { AREA_SHAPE, OWNER, RIFT_SHAPE, isBoss } from './codes';
import { HERO_RADIUS } from './collide';
import { KITS } from './data/kits';
import { EV, YOU } from './events';
import { along, cos256, sin256 } from './fixed';
import { heroFromKit, kitOf } from './kit';
import { RIFT_AWAY, RIFT_TICKS } from './rifts';
import { roomSpec } from './rooms';
import type { HeroSpec, RoomSpec } from './types';
import { aliveLimit } from './waves';
import { AREA_CAP, EVENT_SIZE, FOE_CAP, H, KIND, SHOT_CAP, cloneWorld, type World } from './world';

const env = (
  globalThis as unknown as { process?: { env?: Readonly<Record<string, string | undefined>> } }
).process?.env;
/** Rooms per zone, kind of room and bot. */
const SEEDS = Number(env?.['RIFT_SEEDS'] ?? 10);
/** The contract: no warning is shorter, and none of a boss. */
const SHORTEST = 30;
const SHORTEST_OF_BOSS = 50;

/** What the checks have met, so that none of them passes because nothing happened. */
interface Tally {
  rooms: number;
  blows: number;
  shots: number;
  losses: number;
  warnings: number;
  rifts: number;
  /** Shortest time a hit could be seen coming. */
  least: number;
  /** Shortest flight of a shot that hit. */
  leastFlight: number;
}

/** Follows one room and fails as soon as a promise is broken. */
class Watcher {
  /** What stood in each place of the pool of areas, and the tick after which it was first drawn. */
  private readonly keys = Array<string>(AREA_CAP).fill('');
  private readonly since = new Int32Array(AREA_CAP);
  /** For shots of foes: when they left, and when their line was first drawn. */
  private readonly left = new Int32Array(SHOT_CAP);
  private readonly lineSince = new Int32Array(SHOT_CAP);
  /** The last picture before this tick. */
  private before: World | null = null;
  private wasHit = false;

  constructor(
    private readonly tally: Tally,
    private readonly name: string,
    private readonly recoils: boolean,
  ) {}

  /** After every tick. */
  look(w: World): void {
    // What hits in this tick was drawn before it, and whoever fell since has taken it along.
    if (this.before) this.lookAtHits(w, this.before);
    this.lookAtShots(w);
    this.lookAtAreas(w);
    this.countAttackers(w);
    const { h, foe } = w;
    const alive = foe.kind.reduce((sum, kind) => sum + (kind === 0 ? 0 : 1), 0);
    this.expect(alive === h[H.alive] && alive <= aliveLimit(w.room), `${alive} foes alive`);
    this.expect(h[H.pointsLeft]! >= 0, 'fewer than no points left');
    this.before = cloneWorld(w);
  }

  private expect(isTrue: boolean, what: string): void {
    if (!isTrue) throw new Error(`${this.name}: ${what}`);
  }

  private lookAtShots({ h, shot }: World): void {
    for (let i = 0; i < SHOT_CAP; i++) {
      if (shot.kind[i] === 0 || shot.owner[i] !== OWNER.foe) continue;
      const old = this.before?.shot;
      const flew = old && old.kind[i] !== 0 && old.owner[i] === OWNER.foe;
      // One that flies longer than the last is a new one.
      if (flew && shot.life[i]! < old.life[i]!) continue;
      this.left[i] = h[H.tick]!;
      this.lineSince[i] = this.lineOf(shot, i);
    }
  }

  /** When the line along which this new shot flies was first drawn. */
  private lineOf(shot: World['shot'], i: number): number {
    const [x, y] = [shot.px[i]!, shot.py[i]!];
    for (let n = 0; n < AREA_CAP; n++) {
      const [shape, , ax, ay, heading] = this.keys[n]!.split(' ').map(Number);
      if (shape !== AREA_SHAPE.lane || ax !== x || ay !== y) continue;
      const vx = along(FOE_SHOT_SPEED, cos256(heading!));
      const vy = along(FOE_SHOT_SPEED, sin256(heading!));
      if (vx === shot.vx[i] && vy === shot.vy[i]) return this.since[n]!;
    }
    throw new Error(`${this.name}: a shot from ${x}, ${y} that nobody had announced`);
  }

  private lookAtAreas(w: World): void {
    const { h, area, room } = w;
    for (let i = 0; i < AREA_CAP; i++) {
      const isTheirs = area.shape[i] !== 0 && area.owner[i] === OWNER.foe;
      const key = isTheirs
        ? [area.shape, area.source, area.x, area.y, area.heading, area.a, area.b]
            .map((column) => column[i])
            .join(' ')
        : '';
      // A second attack in the same place looks alike, but it starts anew.
      const isNew = key !== this.keys[i] || area.hit0[i] === h[H.tick];
      if (!isNew) continue;
      this.keys[i] = key;
      this.since[i] = h[H.tick]!;
      if (area.shape[i] !== RIFT_SHAPE || !isTheirs) continue;
      this.tally.rifts++;
      // Whoever calls decides before you make your step in this tick, waves come after it.
      const [youX, youY] = area.source[i]! < 0 ? [h[H.x]!, h[H.y]!] : [h[H.px]!, h[H.py]!];
      const [dx, dy] = [area.x[i]! - youX, area.y[i]! - youY];
      this.expect(Math.hypot(dx, dy) >= RIFT_AWAY, 'a rift opens beside you');
      this.expect(area.windup[i]! >= RIFT_TICKS, 'a rift is open too short');
      const tile = Math.floor(area.y[i]! / 1024) * room.w + Math.floor(area.x[i]! / 1024);
      this.expect(room.solid[tile] === 0, 'a rift opens in a wall');
    }
  }

  private lookAtHits(w: World, before: World): void {
    const { h, ev } = w;
    let hits = 0;
    let losses = 0;
    for (let e = 0; e < w.evN * EVENT_SIZE; e += EVENT_SIZE) {
      // What a boss does starts at your place or passes it, so you see it from wherever it comes.
      const isFoe = ev[e] === EV.warn && !isBoss(ev[e + 2]!);
      if (isFoe) this.lookAtStart(w, ev[e + 3]!, ev[e + 4]!);
      if (ev[e + 1] !== YOU) continue;
      if (ev[e] === EV.hit || ev[e] === EV.crit) hits++;
      if (ev[e] === EV.loss) losses++;
    }
    if (hits > 0) this.explain(w, before);
    if (losses > 0) {
      this.tally.losses++;
      this.expect(this.wasHit || this.recoils, 'HP lost to a status that nobody gave you');
    }
    const lost = h[H.taken]! - before.h[H.taken]!;
    this.expect(lost === 0 || hits + losses > 0, 'HP lost for no reason');
  }

  /** You were hit: by what, and for how long could you see it? If in doubt, the shorter time. */
  private explain({ h, room }: World, before: World): void {
    const { area, shot } = before;
    const [x, y, tick] = [h[H.x]!, h[H.y]!, h[H.tick]!];
    const reach = (r: number) => r + HERO_RADIUS + 1;
    this.wasHit = true;
    let seen = Infinity;
    for (let i = 0; i < AREA_CAP; i++) {
      if (area.shape[i] === 0 || area.owner[i] !== OWNER.foe || area.windup[i] !== 1) continue;
      if (area.shape[i] === RIFT_SHAPE) continue;
      const isLine = area.power[i] === 0;
      // The shot of a line can hit whoever stands right in front of it at once.
      const isNear =
        Math.hypot(area.x[i]! - x, area.y[i]! - y) <= FOE_SHOT_SPEED + reach(area.b[i]!);
      if (isLine ? !isNear : !touches(before, i, x, y, HERO_RADIUS)) continue;
      seen = Math.min(seen, tick - this.since[i]!);
    }
    if (seen < Infinity) this.tally.blows++;
    for (let i = 0; i < SHOT_CAP && seen === Infinity; i++) {
      if (shot.kind[i] === 0 || shot.owner[i] !== OWNER.foe) continue;
      const [dx, dy] = [shot.x[i]! + shot.vx[i]! - x, shot.y[i]! + shot.vy[i]! - y];
      if (Math.hypot(dx, dy) > reach(shot.r[i]!)) continue;
      seen = tick - this.lineSince[i]!;
      this.tally.shots++;
      this.tally.leastFlight = Math.min(this.tally.leastFlight, tick - this.left[i]!);
    }
    this.expect(seen < Infinity, `tick ${tick}: hit by something nobody could see`);
    const shortest = room.boss ? SHORTEST_OF_BOSS : SHORTEST;
    this.expect(seen >= shortest, `tick ${tick}: hit by something seen for ${seen} ticks`);
    this.tally.least = Math.min(this.tally.least, seen);
  }

  /** Attacks start inside the box that every screen shows. Foes decide before anybody moves. */
  private lookAtStart({ h }: World, x: number, y: number): void {
    this.tally.warnings++;
    const [dx, dy] = [x - h[H.px]!, y - h[H.py]!];
    this.expect(
      Math.abs(dx) <= FAIR_X && Math.abs(dy) <= FAIR_Y,
      `an attack starts ${dx}, ${dy} away`,
    );
  }

  private countAttackers({ area, foe, room }: World): void {
    const busy = new Set<number>();
    for (let i = 0; i < AREA_CAP; i++) {
      if (area.shape[i] === 0 || area.owner[i] !== OWNER.foe || area.windup[i] === 0) continue;
      if (area.source[i]! >= 0 && area.source[i]! < FOE_CAP) busy.add(area.source[i]!);
    }
    const hasSwarmer = [...busy].some((i) => foe.kind[i] === KIND.swarmer);
    const most = ATTACKERS[room.zone] + (hasSwarmer ? 1 : 0);
    this.expect(busy.size <= most, `${busy.size} attacks at once`);
  }
}

const tally: Tally = {
  rooms: 0,
  blows: 0,
  shots: 0,
  losses: 0,
  warnings: 0,
  rifts: 0,
  least: Infinity,
  leastFlight: Infinity,
};
const taken: Record<BotId, number> = { simple: 0, good: 0 };

/** Nobody falls before the end, and from zone 2 on you are as strong as boons make you. */
function heroFor(n: number, zone: RoomSpec['zone']): HeroSpec {
  const kit = kitOf(KITS[n % KITS.length]!.species)!;
  const mods = { ...NO_MODS, hpPct: 5000, damagePct: [100, 130, 200][zone]! };
  return heroFromKit(kit, mods, kit.stats.hp * 50, false);
}

describe('every room', () => {
  const plans = ([0, 1, 2] as const).flatMap((zone) =>
    (['fight', 'elite', 'boss'] as const).flatMap((kind) =>
      (['simple', 'good'] as const).map((bot) => [zone, kind, bot] as const),
    ),
  );

  it.each(plans)(
    'of zone index %i (%s, %s bot) is fair and comes to an end',
    (zone, kind, bot) => {
      for (let n = 0; n < SEEDS; n++) {
        const seed = `fair ${n}`;
        const room = zone * 5 + (kind === 'boss' ? 4 : n % 5);
        // Now and then with longer warnings.
        const warnPct = n % 4 === 3 ? 150 : 100;
        const hero = heroFor(n + zone * 7, zone);
        const name = `${seed}, room ${room}, ${hero.species}`;
        const recoils = hero.moves.some((move) => move.recoil > 0);
        const watcher = new Watcher(tally, name, recoils);
        const result = playRoom(
          roomSpec({ room, kind, risk: 0, warnPct }, seed),
          hero,
          seed,
          createBot(bot),
          20_000,
          (w) => watcher.look(w),
        );
        expect(result.outcome, name).toBe('cleared');
        tally.rooms++;
        for (const lost of Object.values(result.taken)) taken[bot] += lost;
      }
    },
    // Slow while coverage is counted.
    5_000 * SEEDS,
  );

  it('was a real fight', () => {
    console.log(`Rift fairness: ${JSON.stringify(tally)}, HP lost ${JSON.stringify(taken)}`);
    expect(tally.rooms).toBe(SEEDS * plans.length);
    expect(tally.blows).toBeGreaterThan(tally.rooms);
    expect(tally.shots).toBeGreaterThan(20);
    expect(tally.losses).toBeGreaterThan(20);
    expect(tally.warnings).toBeGreaterThan(tally.rooms * 10);
    expect(tally.least).toBeGreaterThanOrEqual(SHORTEST);
    // Whoever reads the warnings gets away from most of them.
    expect(taken.good).toBeLessThan(taken.simple / 2);
  });
});
