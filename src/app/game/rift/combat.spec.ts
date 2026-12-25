/** Whole fights: recorded runs, copies and the limits of the numbers. */
import {
  InputRecorder,
  MARK_TICKS,
  crowd,
  firstDifference,
  fixtureHero,
  fixtureRoom,
  type Recording,
  type ReplayFile,
} from '../../../testing/rift-replay';
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { startFoeArea } from './areas';
import { AREA_SHAPE, typeCode } from './codes';
import hashesJson from './combat.hashes.json';
import { HURT_TICKS } from './effects';
import { ROOM_MAX, TILE, TRIG_ONE, headingOf } from './fixed';
import { encodeInput } from './input';
import { aimFoeShot, fireFoeShot } from './shots';
import type { HeroSpec, MoveShape, RiftMove } from './types';
import {
  H,
  KIND,
  addFoe,
  cloneWorld,
  createWorld,
  hashWorld,
  outcome,
  stepWorld,
  tileCentre,
  worldOver,
  type World,
} from './world';

const SHAPES = ['shot', 'fan', 'cone', 'lane', 'blast', 'ring', 'dash', 'patch'] as const;
const AILMENTS = ['burn', 'poison', 'toxic', 'paralysis', 'freeze', 'sleep', 'confusion'] as const;

/** Attacks of constants, not of the game: all shapes, types and ailments take turns. */
const attack = (n: number, type: PokemonType, shape: MoveShape): RiftMove => ({
  slug: `${type}-${shape}`,
  type,
  special: n % 3 === 0,
  power: 40 + (n % 5) * 15,
  shape,
  cooldown: 30 + (n % 4) * 40,
  windup: 4 + (n % 3) * 3,
  homing: n % 7 === 0,
  ailment: { id: AILMENTS[n % AILMENTS.length]!, chance: 30 },
  drain: n % 6 === 0 ? 50 : 0,
  recoil: n % 6 === 1 ? 33 : 0,
});
const heroWith = (first: number): HeroSpec =>
  fixtureHero({
    types: [POKEMON_TYPES[first % 18]!],
    moves: [0, 1, 2, 3].map((n) =>
      attack(first + n, POKEMON_TYPES[(first + n) % 18]!, SHAPES[(first + n) % 8]!),
    ),
  });

/** Somebody who runs about, dodges, and holds and taps all four attacks. */
function fightLog(seed: string, ticks: number): number[] {
  const rng = new SeededRng(seed);
  const recorder = new InputRecorder();
  for (let left = ticks; left > 0; ) {
    const hold = Math.min(left, rng.int(1, 30));
    recorder.add(
      encodeInput({
        angle: rng.int(0, 255),
        moving: rng.chance(0.75),
        dodge: rng.chance(0.2),
        attacks: rng.int(0, 15),
      }),
      hold,
    );
    left -= hold;
  }
  return recorder.log.flatMap(([input, held]) => Array<number>(held).fill(input));
}

/**
 * Foes that come back and attack with every shape and type, a boss among them. The room is a stage,
 * so they do nothing by themselves but walk; `waves.spec.ts` records the real fights. This looks at
 * nothing but the world, so a copy goes on alike.
 */
function provoke(w: World, foes: number): void {
  const { h, foe, room } = w;
  const tick = h[H.tick]!;
  if (h[H.alive]! < foes && tick % 5 === 0) {
    const [x, y] = room.holes[(tick / 5) % room.holes.length]!;
    // Every zone has other species and a boss now and then.
    const kind = tick % 500 === 0 ? KIND.steelix : tick % 3 ? KIND.shooter : KIND.guard;
    if (kind !== KIND.steelix)
      addFoe(w, kind, [1, 74, 9999][tick % 3]!, tileCentre(x), tileCentre(y), 90);
    else addFoe(w, kind, 208, tileCentre(8), tileCentre(3), 3000);
  }
  if (tick % 9 !== 0) return;
  const i = (tick / 9) % foes;
  if (foe.kind[i] === 0) return;
  const heading = headingOf(h[H.x]! - foe.x[i]!, h[H.y]! - foe.y[i]!);
  const type = typeCode(POKEMON_TYPES[tick % 18]!);
  const [x, y] = [foe.x[i]!, foe.y[i]!];
  switch ((tick / 9) % 6) {
    case 0:
      startFoeArea(w, i, AREA_SHAPE.circle, h[H.x]!, h[H.y]!, 0, 1536, 0, 54, 70, type);
      break;
    case 1:
      startFoeArea(w, i, AREA_SHAPE.lane, x, y, heading, 5 * TILE, 512, 42, 70, type);
      break;
    case 2:
      startFoeArea(w, i, AREA_SHAPE.cone, x, y, heading, 2560, 32, 48, 90, type);
      break;
    case 3:
      startFoeArea(w, i, AREA_SHAPE.ring, x, y, 0, 3072, 1536, 66, 90, type);
      break;
    case 4:
      aimFoeShot(w, i, heading, 36, type);
      break;
    default:
      fireFoeShot(w, i, heading, 85, 50, type);
  }
}

interface Fight {
  readonly name: string;
  readonly hero: HeroSpec;
  readonly foes: number;
  readonly ticks: number;
}

/** All 18 types and 8 shapes, one after the other, and once until you are down. */
const FIGHTS: readonly Fight[] = [
  ...[0, 4, 8, 12, 14].map((first) => ({
    name: `attacks ${first} to ${first + 3}`,
    // Enough HP to stay until the end.
    hero: { ...heroWith(first), hp: 9000, mods: { ...fixtureHero().mods, hpPct: 5600 } },
    foes: 14,
    ticks: 1500,
  })),
  { name: 'until you are down', hero: heroWith(5), foes: 24, ticks: 3000 },
];

function begin(fight: Fight): World {
  const w = createWorld(fixtureRoom(), fight.hero, fight.name);
  crowd(w, fight.foes);
  return w;
}

function step(w: World, input: number, fight: Fight): void {
  provoke(w, fight.foes);
  stepWorld(w, input);
}

function record(fight: Fight): Recording {
  const w = begin(fight);
  let marks = '';
  fightLog(fight.name, fight.ticks).forEach((input, t) => {
    step(w, input, fight);
    if ((t + 1) % MARK_TICKS === 0) marks += hashWorld(w).slice(0, 4);
  });
  return { hash: `${w.h[H.tick]}:${hashWorld(w)}`, marks };
}

const nodeProcess = (
  globalThis as unknown as {
    process?: { env?: Readonly<Record<string, string | undefined>>; cwd?(): string };
  }
).process;
const UPDATE = nodeProcess?.env?.['GOLDEN_UPDATE'] === '1';

describe('recorded fights', () => {
  const expected = hashesJson as ReplayFile;

  it.runIf(UPDATE)('records them anew (GOLDEN_UPDATE=1)', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      writeFileSync(path: string, data: string): void;
    };
    const note = 'Generated by combat.spec.ts with GOLDEN_UPDATE=1 — do not edit by hand.';
    const runs = Object.fromEntries(FIGHTS.map((fight) => [fight.name, record(fight)]));
    fs.writeFileSync(
      `${nodeProcess?.cwd?.() ?? '.'}/src/app/game/rift/combat.hashes.json`,
      `${JSON.stringify({ note, runs }, null, 2)}\n`,
    );
  });

  describe.skipIf(UPDATE)('play as before', () => {
    it.each(FIGHTS.map((fight) => [fight.name, fight] as const))('%s', (name, fight) => {
      const now = record(fight);
      const before = expected.runs[name];
      expect(now, `"${name}" ${firstDifference(before, now)}\n`).toEqual(before);
    });

    it('and there is a recording of each', () => {
      expect(Object.keys(expected.runs).sort()).toEqual(FIGHTS.map((f) => f.name).sort());
    });
  });
});

describe('a fight', () => {
  it('is a real one: both sides hit, foes fall, and one ends with you down', () => {
    for (const fight of FIGHTS) {
      const w = begin(fight);
      let hits = 0;
      for (const input of fightLog(fight.name, fight.ticks)) {
        step(w, input, fight);
        // Protected from the next hit from now on.
        if (w.h[H.invulnT] === HURT_TICKS + 1) hits++;
      }
      expect(w.h[H.kills], fight.name).toBeGreaterThan(5);
      expect(hits, fight.name).toBeGreaterThan(5);
      const down = fight === FIGHTS.at(-1);
      expect(outcome(w), fight.name).toBe(down ? 'down' : 'running');
      const alive = w.foe.kind.filter(Boolean).length;
      expect(w.h[H.alive]).toBe(alive);
    }
  });

  it('goes on exactly alike in a copy, wherever it is made', () => {
    const fight = FIGHTS[1]!;
    const inputs = fightLog(fight.name, 700);
    const whole = begin(fight);
    for (const input of inputs) step(whole, input, fight);
    const end = hashWorld(whole);
    const running = begin(fight);
    inputs.forEach((input, t) => {
      if (t % 83 === 0) {
        const copy = cloneWorld(running);
        expect(hashWorld(copy)).toBe(hashWorld(running));
        for (const later of inputs.slice(t)) step(copy, later, fight);
        expect(hashWorld(copy), `copied at tick ${t}`).toBe(end);
      }
      step(running, input, fight);
    });
    expect(hashWorld(running)).toBe(end);
  });

  it.each([0, 5, 9, 14])(
    'keeps every number whole and within 32 bits for 5,000 ticks (attacks from %i)',
    (first) => {
      // As in `world.spec.ts`: once more on numbers with fractions and without a limit.
      const fight: Fight = { name: `whole ${first}`, hero: heroWith(first), foes: 60, ticks: 5000 };
      const whole = begin(fight);
      const numbers = Float64Array.from(whole.m);
      const loose = worldOver(
        numbers as unknown as Int32Array,
        whole.room,
        whole.hero,
        SeededRng.restore(whole.rng.snapshot),
      );
      for (const input of fightLog(fight.name, fight.ticks)) {
        for (const w of [whole, loose]) {
          // Nobody is down before the end.
          if (w.h[H.hp]! < 60) w.h[H.hp] = w.h[H.maxHp]!;
          step(w, input, fight);
        }
        let at = whole.m.length - 1;
        while (at >= 0 && whole.m[at] === numbers[at]) at--;
        if (at >= 0) {
          expect.fail(`tick ${whole.h[H.tick]}, number ${at}: ${numbers[at]} or ${whole.m[at]}`);
        }
      }
      expect(whole.h[H.tick]).toBe(5000);
    },
    // Slow while coverage is counted.
    60_000,
  );

  it('has no product that could leave 32 bits', () => {
    const far = ROOM_MAX * TILE;
    // Power 250 with 140 against 70, own type, double effect, critical.
    const hardest = 22 * 250 * 140;
    const damage = ((hardest / 70 / 50 + 2) * 1.5 * 1.5 * 2) | 0;
    // Everything at once: shape, three times the damage, Dragon, a crack and sleep.
    const thousandths = 1150 * 3 * 1.3 * 1.15 * 1.5;
    const worst = {
      'damage formula': hardest,
      'damage times bonuses': damage * thousandths + 500,
      'bonus on bonuses': thousandths * 150,
      'part of a vector along a direction': 2 * far * TRIG_ONE,
      'square of the weighted distance': 4 * (6 * TILE + 900) * (6 * TILE + 900),
      'jumps, squared distance': 2 * far * far,
      'drain in hundredths': damage * 100 * 3,
      'key of damage to you': (1025 * 32 + 18) * 1024 * 4,
    };
    for (const [what, value] of Object.entries(worst)) {
      expect(value, what).toBeLessThan(2 ** 31);
    }
  });
});
