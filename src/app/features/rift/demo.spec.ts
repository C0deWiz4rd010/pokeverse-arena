import { AREA_SHAPE, OWNER } from '../../game/rift/codes';
import { FOE_RADIUS } from '../../game/rift/collide';
import { TILE } from '../../game/rift/fixed';
import { encodeInput } from '../../game/rift/input';
import { SHOT_SPEED } from '../../game/rift/shots';
import type { MoveShape } from '../../game/rift/types';
import {
  AREA_CAP,
  FOE_CAP,
  H,
  KIND,
  SHOT_CAP,
  hashWorld,
  stepWorld,
  type World,
} from '../../game/rift/world';
import { demoFight, demoHero, demoOver, demoSpecies, demoType, demoWorld } from './demo';
import { DemoAttacks } from './demo-attacks';

const used = (column: Int32Array) => column.filter((value) => value !== 0).length;

describe('the demo room', () => {
  it.each([0, 1, 2] as const)('has every kind of foe and one boss in zone %i', (zone) => {
    const w = demoWorld(zone, 80);
    expect(used(w.foe.kind)).toBe(80);
    expect(new Set(w.foe.kind.slice(0, 79)).size).toBe(6);
    expect(w.foe.kind[79]).toBe(KIND.snorlax + zone);
    const known = demoSpecies(zone);
    expect(known).toContain(w.hero.species);
    for (let i = 0; i < 80; i++) expect(known).toContain(w.foe.species[i]);
  });

  it('puts nobody into a wall and leaves room around you', () => {
    const w = demoWorld(0, 80);
    for (let i = 0; i < 80; i++) {
      const [x, y, r] = [w.foe.x[i]!, w.foe.y[i]!, FOE_RADIUS[w.foe.kind[i]!]!];
      for (const [cx, cy] of [
        [x - r, y],
        [x + r, y],
        [x, y - r],
        [x, y + r],
      ] as const)
        expect(w.room.solid[Math.floor(cy / TILE) * w.room.w + Math.floor(cx / TILE)]).toBe(0);
      expect(Math.hypot(x - w.h[H.x]!, y - w.h[H.y]!)).toBeGreaterThan(3 * TILE);
    }
  });

  it('has no boss among a few foes and never more foes than there are places', () => {
    expect(Math.max(...demoWorld(0, 8).foe.kind)).toBe(KIND.caller);
    expect(used(demoWorld(0, 500).foe.kind)).toBe(FOE_CAP);
  });

  it('knows the types for the stand-ins', () => {
    expect([25, 60, 208].map(demoType)).toEqual(['electric', 'water', 'steel']);
    expect(demoType(9999)).toBe('normal');
    expect(demoType(4)).toBe('fire');
  });

  it('plays the real kit, and Pikachu for a species without one', () => {
    const hero = demoHero(143);
    expect([hero.species, demoHero(4).species]).toEqual([25, 4]);
    expect(new Set(hero.moves.map((move) => move.shape)).size).toBe(4);
    expect(hero.hp).toBe(hero.stats.hp);
  });

  it('is over when you are down or nobody is left, and not before', () => {
    const w = demoFight(1, demoHero());
    expect(used(w.foe.kind)).toBe(8);
    expect(w.foe.kind.includes(KIND.caller)).toBe(false);
    for (let t = 0; t < 30; t++) stepWorld(w, 0);
    expect(demoOver(w)).toBe(false);
    const down = demoFight(1, demoHero());
    down.h[H.hp] = 0;
    stepWorld(down, 0);
    expect(demoOver(down)).toBe(true);
    w.foe.kind.fill(0);
    w.h[H.alive] = 0;
    expect(demoOver(w)).toBe(true);
  });
});

describe('DemoAttacks', () => {
  function run(attacks: DemoAttacks, w: World, ticks: number, after?: () => void) {
    for (let t = 0; t < ticks; t++) {
      stepWorld(w, 0);
      attacks.tick(w);
      after?.();
    }
  }

  it('fills both pools with all shapes from both sides', () => {
    const w = demoWorld(0, 80);
    run(new DemoAttacks(AREA_CAP, SHOT_CAP, 0), w, 700);
    // One or two are always just ending.
    expect(used(w.area.shape)).toBeGreaterThan(AREA_CAP * 0.9);
    expect(used(w.shot.kind)).toBeGreaterThan(SHOT_CAP * 0.9);
    expect(new Set(w.area.shape.filter(Boolean)).size).toBe(Object.keys(AREA_SHAPE).length);
    expect(new Set(w.area.owner)).toEqual(new Set([OWNER.hero, OWNER.foe]));
  });

  it('counts every warning down and names a foe that is there', () => {
    const w = demoWorld(1, 8);
    let before = 0;
    let hits = 0;
    run(new DemoAttacks(1, 0, 10), w, 400, () => {
      const [shape, left, source] = [w.area.shape[0]!, w.area.windup[0]!, w.area.source[0]!];
      if (shape) {
        expect(left).toBeLessThanOrEqual(w.area.windupMax[0]!);
        expect(w.foe.kind[source]).toBeGreaterThan(0);
      }
      if (before === 1 && left === 0) hits++;
      before = left;
    });
    expect(hits).toBeGreaterThan(3);
  });

  it('hurts both sides, but nobody ever loses', () => {
    const w = demoWorld(0, 80);
    let least = w.h[H.hp]!;
    let foeHurt = false;
    run(new DemoAttacks(AREA_CAP, SHOT_CAP, 0), w, 1500, () => {
      least = Math.min(least, w.h[H.hp]!);
      foeHurt ||= w.foe.hp[0]! < w.foe.maxHp[0]!;
    });
    expect(least).toBeGreaterThan(0);
    expect(least).toBeLessThan(w.h[H.maxHp]!);
    expect(foeHurt).toBe(true);
  });

  /** You hold attack 1 beside the demo; `after` sees every tick. Nobody falls, and
   * the foes start again from far away now and then, or every shot would hit at once. */
  function fight(shape: MoveShape, ticks: number, after: (w: World) => void) {
    const demo = demoWorld(0, 8);
    const moves = demo.hero.moves.map((move) => ({ ...move, shape }));
    const w: World = { ...demo, hero: { ...demo.hero, moves } };
    const attacks = new DemoAttacks(4, 4, 60);
    const input = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 });
    const [x, y] = [w.foe.x.slice(), w.foe.y.slice()];
    for (let t = 0; t < ticks; t++) {
      w.foe.hp.set(w.foe.maxHp);
      if (t % 200 === 0) {
        w.foe.x.set(x);
        w.foe.y.set(y);
      }
      stepWorld(w, input);
      attacks.tick(w);
      after(w);
    }
  }

  it('leaves the shots of a real attack alone and never passes for one', () => {
    /** Where the real shot in each place was and how long it still flies; 0 = none. */
    const x = new Int32Array(SHOT_CAP);
    const y = new Int32Array(SHOT_CAP);
    const left = new Int32Array(SHOT_CAP);
    let real = 0;
    let shown = 0;
    fight('shot', 4000, ({ shot }) => {
      for (let i = 0; i < SHOT_CAP; i++) {
        const now = shot.kind[i] && shot.type[i] ? shot.life[i]! : 0;
        if (shot.kind[i] && !shot.type[i]) shown++;
        if (now) {
          real++;
          expect(shot.owner[i]).toBe(OWNER.hero);
        }
        // One that flies longer than the last is a new one.
        if (now && now < left[i]!) {
          expect(now).toBe(left[i]! - 1);
          expect(Math.hypot(shot.x[i]! - x[i]!, shot.y[i]! - y[i]!)).toBeLessThanOrEqual(
            SHOT_SPEED,
          );
        }
        left[i] = now;
        x[i] = shot.x[i]!;
        y[i] = shot.y[i]!;
      }
    });
    expect(real).toBeGreaterThan(100);
    expect(shown).toBeGreaterThan(100);
  });

  it('leaves the areas of a real attack alone and never passes for one', () => {
    /** How long the area in each place still stays; 0 = none or not a real one. */
    const left = new Int32Array(AREA_CAP);
    let real = 0;
    let shown = 0;
    fight('cone', 4000, ({ area }) => {
      for (let i = 0; i < AREA_CAP; i++) {
        const now = area.shape[i] && area.type[i] ? area.active[i]! : 0;
        if (area.shape[i] && !area.type[i]) shown++;
        if (now) real++;
        if (now && left[i]) expect(now).toBe(left[i]! - 1);
        left[i] = now;
      }
    });
    expect(real).toBeGreaterThan(100);
    expect(shown).toBeGreaterThan(100);
  });

  it('does the same every time and nothing without foes', () => {
    const end = (foes: number) => {
      const w = demoWorld(0, foes);
      run(new DemoAttacks(8, 8, 0), w, 200);
      return w;
    };
    expect(hashWorld(end(20))).toBe(hashWorld(end(20)));
    expect(used(end(0).area.shape) + used(end(0).shot.kind)).toBe(0);
  });
});
