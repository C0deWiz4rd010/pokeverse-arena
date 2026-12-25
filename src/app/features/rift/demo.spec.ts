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
  outcome,
  stepWorld,
  type World,
} from '../../game/rift/world';
import { DemoRun, demoBuild, demoHero, demoSpecies, demoType, demoWorld } from './demo';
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

  it('takes boons and items from the address and leaves out what it does not know', () => {
    expect(demoBuild()).toEqual({ boons: [], items: [] });
    expect(demoBuild('fire-first,nonsense,ice-passive,,constructor', 'life-orb,x')).toEqual({
      boons: [
        { id: 'fire-first', rank: 1 },
        { id: 'ice-passive', rank: 1 },
      ],
      items: ['life-orb'],
    });
    expect(demoBuild('rock-first,rock-first').boons).toEqual([{ id: 'rock-first', rank: 2 }]);
    const many = 'metronome,life-orb,leftovers,scope-lens,wide-lens,life-orb';
    expect(demoBuild('', many).items).toHaveLength(4);
  });

  it('gives you the build with full HP', () => {
    const plain = demoHero(4);
    const strong = demoHero(4, demoBuild('grass-passive', 'quick-claw'));
    expect(plain.mods.items).toEqual([]);
    expect(strong.mods.items).toEqual(['quick-claw']);
    expect(strong.mods.cooldownPct).toBeLessThan(100);
    expect(strong.hp).toBeGreaterThan(plain.hp);
  });
});

describe('DemoRun', () => {
  const play = (run: DemoRun, w: World, ticks: number) => {
    for (let t = 0; t < ticks; t++) {
      stepWorld(w, 0);
      run.ticked(w);
    }
  };

  it.each([0, 1, 2] as const)('plays the real rooms of zone %i in turn', (zone) => {
    const run = new DemoRun(zone, demoHero());
    const known = run.species;
    expect(known).toContain(25);
    const rooms = Array.from({ length: 5 }, () => run.next().room);
    expect(rooms.map((room) => room.zone)).toEqual([zone, zone, zone, zone, zone]);
    expect(rooms.map((room) => room.kind)).toEqual(['fight', 'elite', 'fight', 'elite', 'fight']);
    expect(rooms[1]!.room).toBe(rooms[0]!.room + 1);
    // The fifth is the first number again, but in another run.
    expect(rooms[4]!.room).toBe(rooms[0]!.room);
    expect(rooms[4]!.waves).not.toEqual(rooms[0]!.waves);
    for (const { waves } of rooms)
      for (const foe of waves.flatMap((wave) => wave.foes)) expect(known).toContain(foe.species);
  });

  it('goes on at once when you are down, and after a look around when the room is cleared', () => {
    const run = new DemoRun(1, demoHero());
    const lost = run.next();
    play(run, lost, 30);
    expect(run.over).toBe(false);
    lost.h[H.hp] = 0;
    play(run, lost, 1);
    expect(run.over).toBe(true);

    const won = run.next();
    expect(run.over).toBe(false);
    // The last wave is through and nobody is left.
    won.h[H.wave] = won.room.waves.length;
    won.h[H.spawnI] = won.room.waves.at(-1)!.foes.length;
    play(run, won, 60);
    expect(outcome(won)).toBe('cleared');
    expect(run.over).toBe(false);
    play(run, won, 60);
    expect(run.over).toBe(true);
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
