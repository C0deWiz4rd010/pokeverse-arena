/** The 18 types against each other: none plays like another, and none is far stronger. */
import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { startFoeArea } from './areas';
import { AREA_SHAPE, typeCode } from './codes';
import { TICK_RATE, TILE, idiv } from './fixed';
import { encodeInput } from './input';
import { heroFromKit, kitOf } from './kit';
import type { MoveShape, RiftMove } from './types';
import { FOE, H, KIND, addFoe, createWorld, stepWorld, type World } from './world';

/** The table of the contract, section 4. */
const DEFAULT_SHAPE: Readonly<Record<PokemonType, MoveShape>> = {
  normal: 'cone',
  fire: 'cone',
  water: 'lane',
  electric: 'shot',
  grass: 'patch',
  ice: 'fan',
  fighting: 'dash',
  poison: 'patch',
  ground: 'ring',
  flying: 'dash',
  psychic: 'shot',
  bug: 'fan',
  rock: 'blast',
  ghost: 'lane',
  dragon: 'lane',
  dark: 'cone',
  steel: 'cone',
  fairy: 'ring',
};

/** Without data a species has no type, so every attack hits it neutrally. */
const NEUTRAL = 9999;
const ATTACK = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 });
const DODGE = encodeInput({ angle: 128, moving: true, dodge: true, attacks: 0 });

/** As attack 1 may have it, and as attacks 2 to 4 do. */
const COOLDOWNS = [40, 225];

const attack = (type: PokemonType, shape: MoveShape, cooldown: number): RiftMove => ({
  slug: type,
  type,
  special: false,
  power: 60,
  shape,
  cooldown,
  windup: 4,
  homing: false,
  drain: 0,
  recoil: 0,
});

describe('the 18 types in play', () => {
  const ROOM = roomFrom([
    '#################',
    '#...............#',
    '#...............#',
    '#...............#',
    '#......#........#',
    '#...............#',
    '#...............#',
    '#......@........#',
    '#...............#',
    '#...............#',
    '#################',
  ]);

  /**
   * Everything that matters to a player, tick by tick: HP, places, status and warnings of the foes,
   * your HP, shield and dodge. Not which type it was and not the attack itself. Long enough for
   * five casts, because Normal shows with the fourth.
   */
  function story(type: PokemonType, shape: MoveShape, cooldown: number): string {
    const ticks = Math.max(420, 5 * (cooldown + 4));
    const hero = fixtureHero({ types: [], hp: 80, moves: [attack(type, shape, cooldown)] });
    const w: World = createWorld(ROOM, hero, 'story');
    const { h, foe, area } = w;
    const at = (dx: number, dy: number) =>
      addFoe(w, KIND.thrower, NEUTRAL, h[H.x]! + dx * TILE, h[H.y]! + dy * TILE, 4000);
    at(2, 0);
    at(3, 0);
    at(2.5, 1.5);
    const seen: unknown[] = [];
    stepWorld(w, DODGE);
    for (let t = 0; t < ticks; t++) {
      // Somebody is always about to attack; the last third is behind a wall.
      if (t % 60 === 10)
        startFoeArea(w, 0, AREA_SHAPE.circle, 0, 0, 0, 1, 0, 40, 50, typeCode('bug'));
      if (t === idiv(ticks * 2, 3)) {
        for (let i = 0; i < 3; i++) [foe.x[i], foe.y[i]] = [7.5 * TILE, (1.5 + i * 0.7) * TILE];
        [h[H.x], h[H.y]] = [7.5 * TILE, 5.5 * TILE];
      }
      stepWorld(w, ATTACK);
      const foes = FOE.map((name) => [...foe[name].subarray(0, 3)]);
      const warnings = area.owner.filter((owner, i) => owner === 1 && area.shape[i] !== 0).length;
      seen.push([foes, warnings, h[H.hp], h[H.shield], h[H.dodgeCd]]);
    }
    return JSON.stringify(seen);
  }

  it.each(COOLDOWNS)('differ in pairs, even in the same shape (cooldown %i)', (cooldown) => {
    const stories = POKEMON_TYPES.map((type) => story(type, 'shot', cooldown));
    for (const [i, one] of stories.entries()) {
      const same = POKEMON_TYPES.filter((_, j) => j !== i && stories[j] === one);
      expect(same, `play like ${POKEMON_TYPES[i]}`).toEqual([]);
    }
    // The comparison finds equal ones too.
    expect(story('fire', 'shot', cooldown)).toBe(stories[POKEMON_TYPES.indexOf('fire')]);
  });

  it.each(COOLDOWNS)('differ in the shape each usually has (cooldown %i)', (cooldown) => {
    const stories = POKEMON_TYPES.map((type) => story(type, DEFAULT_SHAPE[type], cooldown));
    expect(new Set(stories).size).toBe(18);
  });

  it.each([
    [4, 'dragon-pulse'],
    [448, 'dragon-pulse'],
    [149, 'dragon-rush'],
  ])('Dragon gets its whole row with the real moves of %i (%s)', (species, slug) => {
    const kit = kitOf(species)!;
    const slot = kit.moves.findIndex((move) => move.slug === slug);
    const hero = heroFromKit(kit, fixtureHero().mods, 100, false);
    const w = createWorld(emptyRoom(21, 21), hero, slug);
    const { h, foe } = w;
    const [x, y] = [h[H.x]!, h[H.y]!];
    addFoe(w, KIND.thrower, NEUTRAL, x, y, 160);
    const input = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 << slot });
    let most = 0;
    for (let t = 0; t < 3600; t++) {
      if (h[H.dashT] === 0) [h[H.x], h[H.y]] = [x, y];
      [foe.x[0], foe.y[0], foe.hp[0]] = [x + 1.5 * TILE, y, 160];
      stepWorld(w, input);
      most = Math.max(most, h[H.streak]!);
    }
    expect(most).toBe(6);
  });
});

describe('neutral damage', () => {
  /**
   * The measure: damage per second of one attack in the usual shape of its type, against one foe.
   * The attack is of the own type, has a cooldown and the power that belongs to it in `kit.ts`, and
   * is used whenever it is ready for five minutes. The foe has no type, average stats and 160 HP (more in fact, or a critical hit could end it), is not about to attack
   * and stands 1.5 tiles away, where every shape reaches it, and both are put back before every
   * tick. So this is all a type can do against one foe that does not move: crits, burns, poison
   * and cracks count; jumps, pushes and whoever else is hit do not.
   */
  function damagePerSecond(type: PokemonType, cooldown: number, power: number): number {
    const moves = [{ ...attack(type, DEFAULT_SHAPE[type], cooldown), power }];
    const w = createWorld(emptyRoom(21, 21), fixtureHero({ types: [type], moves }), type);
    const { h, foe } = w;
    const [x, y] = [h[H.x]!, h[H.y]!];
    const ticks = 300 * TICK_RATE;
    addFoe(w, KIND.thrower, NEUTRAL, x, y, 160);
    for (let t = 0; t < ticks; t++) {
      if (h[H.dashT] === 0) [h[H.x], h[H.y]] = [x, y];
      [foe.x[0], foe.y[0], foe.hp[0]] = [x + 1.5 * TILE, y, 1000];
      stepWorld(w, ATTACK);
    }
    return h[H.dealt]! / 300;
  }

  it.each([
    [150, 60],
    [225, 85],
    [420, 150],
  ])(
    'of every type is near the median with a cooldown of %i and power %i',
    (cooldown, power) => {
      const all = POKEMON_TYPES.map((type) => damagePerSecond(type, cooldown, power));
      const sorted = [...all].sort((a, b) => a - b);
      const median = (sorted[8]! + sorted[9]!) / 2;
      const parts = POKEMON_TYPES.map((type, i) => [type, all[i]! / median] as const);
      const list = parts.map(([type, part]) => `${type} ${part.toFixed(2)}`).join(', ');
      console.log(`cooldown ${cooldown}: ${list}`);
      expect(parts.filter(([, part]) => part < 0.75 || part > 1.25)).toEqual([]);
      // Slow while coverage is counted.
    },
    120_000,
  );
});
