/**
 * Boons, sets and items in whole fights: they never take a place your own attacks need, chains come
 * to an end, and a copy goes on alike. How much each of them is worth is measured by
 * `node tools/rift-sim.mjs --gifts`; here is only a small part of it, so that a gift that has become
 * useless or far too strong is noticed at once.
 */
import {
  ROLL,
  areasOf,
  buttons,
  foeAt,
  hit,
  modsOf,
  stage,
  wait,
} from '../../../testing/rift-build';
import {
  effectOf,
  giftCases,
  playRound,
  playersOf,
  type Fight,
} from '../../../testing/rift-measure';
import { SeededRng } from '../../core/utils/rng';
import { BOONS_LEAVE_FREE, claimArea } from './area-pool';
import { SLOTS, SOURCE } from './boon-moves';
import { BOON_IDS, FAMILIES, familyOf } from './boons';
import { AREA_SHAPE, OWNER } from './codes';
import { encodeInput } from './input';
import { ITEM_IDS } from './items';
import { heroFromKit, kitOf } from './kit';
import { NO_MODS } from './mods';
import { roomSpec } from './rooms';
import type { Mods } from './types';
import {
  AREA_CAP,
  H,
  cloneWorld,
  createWorld,
  hashWorld,
  stepWorld,
  worldOver,
  type World,
} from './world';

const EVERYTHING: Mods = modsOf(BOON_IDS, ITEM_IDS, 2);
const FULL_SETS: Mods = {
  ...NO_MODS,
  sets: { fire: 4, electric: 4, ice: 4, water: 4, grass: 4, rock: 4 },
};

/** Takes places until only `free` are left. */
function fill(w: World, free: number): void {
  while (w.area.shape.filter((shape) => shape === 0).length > free) {
    const i = claimArea(w, AREA_SHAPE.circle);
    // Type 0 belongs to nobody, so it stays and hurts nobody.
    w.area.owner[i] = OWNER.foe;
    w.area.source[i] = -1;
  }
}
const boonAreas = (w: World): number =>
  Object.values(SOURCE).reduce((sum, source) => sum + areasOf(w, source).length, 0);

describe('attacks of boons and the pool of areas', () => {
  const dodges = modsOf(['fire-dodge', 'ice-dodge', 'water-dodge', 'grass-dodge']);

  it('are left out while fewer than six places are free', () => {
    const w = stage(dodges);
    fill(w, BOONS_LEAVE_FREE - 1);
    stepWorld(w, ROLL);
    expect([boonAreas(w), w.h[H.dodgeT]]).toEqual([0, 12]);
  });

  it('take only as many as leave five for your attacks and the warnings', () => {
    const w = stage(dodges);
    fill(w, BOONS_LEAVE_FREE + 1);
    stepWorld(w, ROLL);
    expect(boonAreas(w)).toBe(2);
    expect(w.area.shape.filter((shape) => shape === 0)).toHaveLength(BOONS_LEAVE_FREE - 1);
  });

  it('never keep one of your attacks from starting', () => {
    const w = stage(EVERYTHING, [{ shape: 'ring', cooldown: 0 }]);
    for (let n = 0; n < 8; n++) foeAt(w, 2, n * 0.3 - 1);
    fill(w, 1);
    stepWorld(w, buttons(1));
    expect(areasOf(w, 0)).toHaveLength(1);
  });

  it('there is only one patch and one trail of a kind, the last one', () => {
    const w = stage(modsOf(['fire-dodge', 'grass-dodge']));
    stepWorld(w, ROLL);
    const first = w.area.x[areasOf(w, SOURCE.seedPatch)[0]!]!;
    // Still there, as with a pause of the dodge that is shorter than the patch.
    w.h[H.dodgeGiftT] = 0;
    wait(w, 53);
    stepWorld(w, ROLL);
    const patches = areasOf(w, SOURCE.seedPatch);
    expect([patches.length, areasOf(w, SOURCE.fireTrail).length]).toEqual([1, 1]);
    expect(w.area.x[patches[0]!]).toBeGreaterThan(first);
  });

  it('do not set off what belongs to your attacks', () => {
    const w = stage(EVERYTHING);
    const i = foeAt(w, 2, 0);
    w.h[H.nextHit] = 2;
    w.h[H.hp] = 50;
    const before = [H.castCount, H.lastSlot, H.sameCount, H.nextHit].map((column) => w.h[column]);
    hit(w, i, SOURCE.wave);
    expect([H.castCount, H.lastSlot, H.sameCount, H.nextHit].map((c) => w.h[c])).toEqual(before);
    const { burnT, chill, stunT, slowT } = w.foe;
    expect([burnT[i], chill[i], stunT[i], slowT[i]]).toEqual([0, 0, 0, 0]);
    expect(boonAreas(w)).toBe(0);
  });

  it('get no bonus for your own type, and strike with your better side', () => {
    const lost = (types: ('fire' | 'bug')[]): number => {
      const w = stage(FULL_SETS, [], { types });
      return hit(w, foeAt(w, 2, 0), SOURCE.burst);
    };
    expect(lost(['fire'])).toBe(lost(['bug']));
    const { stats } = stage(NO_MODS).hero;
    const attacks = (over: Partial<typeof stats>) =>
      stage(NO_MODS, [], { stats: { ...stats, ...over } }).attacks.slice(SLOTS);
    expect(attacks({ attack: 120 }).every(({ special }) => !special)).toBe(true);
    expect(attacks({ 'special-attack': 120 }).every(({ special }) => special)).toBe(true);
  });
});

/** A real room, a kit with all boons, sets and items, and somebody who also rolls. */
function begin(seed: string, species = 4): World {
  const kit = kitOf(species)!;
  const room = roomSpec({ room: 12, kind: 'fight', risk: 0, warnPct: 100 }, seed);
  return createWorld(room, heroFromKit(kit, EVERYTHING, 9999, false), seed);
}
function inputs(seed: string, ticks: number): number[] {
  const rng = new SeededRng(seed);
  let input = 0;
  return Array.from({ length: ticks }, (_, t) => {
    if (t % 12 === 0) {
      const angle = rng.int(0, 255);
      input = encodeInput({ angle, moving: rng.chance(0.7), dodge: rng.chance(0.4), attacks: 15 });
    }
    return input;
  });
}

describe('a fight with everything at once', () => {
  it('uses all attacks of the boons, and copies go on exactly alike', () => {
    const list = inputs('full', 1200);
    const whole = begin('full');
    const seen = new Set<number>();
    for (const input of list) {
      stepWorld(whole, input);
      for (let i = 0; i < AREA_CAP; i++) {
        if (whole.area.shape[i] !== 0 && whole.area.owner[i] === OWNER.hero)
          seen.add(whole.area.source[i]!);
      }
    }
    for (const [name, source] of Object.entries(SOURCE)) expect(seen.has(source), name).toBe(true);
    const running = begin('full');
    list.forEach((input, t) => {
      if (t % 151 === 0) {
        const copy = cloneWorld(running);
        for (const later of list.slice(t)) stepWorld(copy, later);
        expect(hashWorld(copy), `copied at tick ${t}`).toBe(hashWorld(whole));
      }
      stepWorld(running, input);
    });
  });

  it.each([4, 7, 25])('keeps every number whole and within 32 bits (kit %i)', (species) => {
    // As in `combat.spec.ts`: once more on numbers with fractions and without a limit.
    const whole = begin('whole', species);
    const numbers = Float64Array.from(whole.m);
    const loose = worldOver(
      numbers as unknown as Int32Array,
      whole.room,
      whole.hero,
      SeededRng.restore(whole.rng.snapshot),
    );
    for (const input of inputs('whole', 2500)) {
      stepWorld(whole, input);
      stepWorld(loose, input);
      const at = whole.m.findIndex((value, i) => value !== numbers[i]);
      if (at >= 0) expect.fail(`tick ${whole.h[H.tick]}, number ${at}: ${numbers[at]}`);
    }
    expect(whole.h[H.kills]).toBeGreaterThan(5);
  });

  it('ends a chain of bursts in a full crowd', () => {
    const w = stage(FULL_SETS);
    for (let n = 0; n < 80; n++) {
      const i = foeAt(w, (n % 9) - 4, Math.floor(n / 9) - 4, 1);
      w.foe.burnT[i] = 500;
      w.foe.freezeT[i] = 500;
    }
    hit(w, 0, 0);
    wait(w, 120);
    // Everybody fell at most once, and nothing is left over.
    expect(w.h[H.alive]! + w.h[H.kills]!).toBe(80);
    expect(boonAreas(w)).toBe(0);
    expect(w.h[H.dealt]).toBe(w.h[H.kills]);
  });
});

describe('what a gift is worth (small version)', () => {
  const cases = new Map(giftCases().map((one) => [one.name, one]));
  /** The 40 fights without a build; every case below is compared with them. */
  let without: readonly Fight[] | undefined;

  it('everything is measured, each rank and each set', () => {
    for (const id of BOON_IDS) {
      for (const rank of [1, 2]) {
        const name = `${id} ★${rank}`;
        expect(
          [...cases.keys()].some((key) => key.startsWith(name)),
          name,
        ).toBe(true);
      }
    }
    for (const family of FAMILIES) {
      for (const size of [2, 4]) expect(cases.has(`${family} set ${size}`), family).toBe(true);
    }
    for (const id of ITEM_IDS) expect(cases.has(id), id).toBe(true);
    // Somebody who never dodges says nothing about a boon of the dodge.
    for (const family of FAMILIES)
      expect(playersOf(`${family}-dodge`), family).toEqual(['good', 'roller']);
  });

  // The limit of 60 percent is for each of them: the simple bot alone never dodges, so it would
  // measure only three of the four boons.
  it.each(FAMILIES)('the whole %s build is played by all three bots, against nothing', (family) => {
    const four = modsOf(BOON_IDS.filter((id) => familyOf(id) === family));
    expect(four.sets).toEqual({ [family]: 4 });
    for (const player of ['simple', 'good', 'roller'] as const) {
      const one = cases.get(`${family}, four boons and sets, ${player} bot`)!;
      expect(one, player).toBeDefined();
      expect([one.without.mods, one.with.mods]).toEqual([NO_MODS, four]);
      expect([one.without.player, one.with.player]).toEqual([player, player]);
      expect(one.with.kits).toBe(one.without.kits);
    }
  });

  // One round of the 40 fights; the tool plays 20 and says how sure it is.
  it.each(['grass-first ★1', 'leftovers', 'fire-first ★1', 'electric-others ★1'])(
    '%s changes 3 to 30 percent',
    (name) => {
      const one = cases.get(name)!;
      expect(one.without.mods).toBe(NO_MODS);
      without ??= playRound(one.without, 'quick');
      const { effect } = effectOf(without, playRound(one.with, 'quick'));
      expect(effect).toBeGreaterThan(3);
      expect(effect).toBeLessThan(30);
    },
    // Slow while coverage is counted.
    60_000,
  );
});
