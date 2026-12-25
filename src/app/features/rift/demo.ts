/** A small room to play in and to measure until the real run comes with D-6a. */
import type { PokemonType } from '../../core/utils/type-chart';
import { speciesBase } from '../../game/rift/data/rift-data';
import { heroFromKit, kitOf } from '../../game/rift/kit';
import type { HeroSpec, Mods, RoomSpec } from '../../game/rift/types';
import {
  FOE_CAP,
  H,
  KIND,
  addFoe,
  createWorld,
  outcome,
  tileCentre,
  type World,
} from '../../game/rift/world';

type Zone = RoomSpec['zone'];

/** `#` wall, `@` start. No dead ends, or the foes would get stuck in them. */
const ROOM = [
  '#################',
  '#...............#',
  '#...............#',
  '#...##.....##...#',
  '#...............#',
  '#...............#',
  '#.......#.......#',
  '#...............#',
  '#.......@.......#',
  '#...............#',
  '#.......#.......#',
  '#...............#',
  '#...............#',
  '#...##.....##...#',
  '#...............#',
  '#...............#',
  '#################',
];

const HERO = 25;
/** One species per kind of foe, and the boss of each zone. */
const FOES: readonly (readonly [kind: number, species: number, type: PokemonType])[] = [
  [KIND.swarmer, 10, 'bug'],
  [KIND.runner, 19, 'normal'],
  [KIND.shooter, 60, 'water'],
  [KIND.thrower, 41, 'poison'],
  [KIND.guard, 74, 'rock'],
  [KIND.caller, 92, 'ghost'],
];
const BOSSES: readonly (readonly [kind: number, species: number, type: PokemonType])[] = [
  [KIND.snorlax, 143, 'normal'],
  [KIND.steelix, 208, 'steel'],
  [KIND.giratina, 487, 'ghost'],
];
const FOE_HP = 60;
/** In a fight nobody calls for help: the room has no picture of those who would come. */
const FIGHTERS = FOES.filter(([kind]) => kind !== KIND.caller);
const FIGHT_FOES = 8;
/** Long enough to try every attack. */
const FIGHT_HP = 150;

/** Everybody who can appear in this zone, for the picture to load. */
export function demoSpecies(zone: Zone, hero = HERO): number[] {
  return [hero, ...FOES.map(([, species]) => species), BOSSES[zone]![1]];
}

/** The main type of the species above. */
export function demoType(species: number): PokemonType {
  const foe = [...FOES, ...BOSSES].find((one) => one[1] === species);
  return foe?.[2] ?? speciesBase(species)?.types[0] ?? 'normal';
}

const NO_MODS: Mods = {
  boons: {},
  sets: {},
  items: [],
  hpPct: 100,
  damagePct: 100,
  cooldownPct: 100,
  areaPct: 100,
  takenPct: 100,
  healPct: 100,
  critPct: 100,
};

/** One of the 18 Pokémon with its real stats and attacks; Pikachu for everybody else. */
export function demoHero(species = HERO): HeroSpec {
  const kit = kitOf(species) ?? kitOf(HERO)!;
  return heroFromKit(kit, NO_MODS, kit.stats.hp, false);
}

export function demoRoom(zone: Zone): RoomSpec {
  const w = ROOM[0]!.length;
  const tiles = ROOM.join('');
  const start = tiles.indexOf('@');
  return {
    room: 0,
    zone,
    kind: 'fight',
    w,
    h: ROOM.length,
    solid: Uint8Array.from(tiles, (sign) => (sign === '#' ? 1 : 0)),
    spawn: [start % w, Math.floor(start / w)],
    holes: [],
    waves: [],
    risk: 0,
    warnPct: 100,
  };
}

/**
 * A stage: `foes` of all kinds spread over the free tiles, from a full crowd on with the boss as the
 * last one. They walk but do not attack.
 */
export function demoWorld(zone: Zone, foes: number, hero = demoHero()): World {
  const count = Math.min(foes, FOE_CAP);
  const boss = count > FOES.length * 4;
  return populate(createWorld(demoRoom(zone), hero, 'demo'), FOES, count, FOE_HP, boss);
}

/** A fight: a few foes that attack, and an end. */
export function demoFight(zone: Zone, hero: HeroSpec): World {
  // Foes only attack in a room with waves. This one is empty, because everybody is there already.
  const room: RoomSpec = { ...demoRoom(zone), waves: [{ foes: [] }] };
  return populate(createWorld(room, hero, 'demo'), FIGHTERS, FIGHT_FOES, FIGHT_HP);
}

/** Whether the fight has ended, one way or the other. */
export function demoOver(w: World): boolean {
  return outcome(w) !== 'running' || w.h[H.alive] === 0;
}

function populate(
  w: World,
  kinds: typeof FOES,
  count: number,
  hp: number,
  withBoss = false,
): World {
  const { room } = w;
  const [startX, startY] = room.spawn;
  const free = [...room.solid.keys()].filter((tile) => {
    const x = tile % room.w;
    const y = Math.floor(tile / room.w);
    return room.solid[tile] === 0 && Math.max(Math.abs(x - startX), Math.abs(y - startY)) > 3;
  });
  for (let n = 0; n < count; n++) {
    const boss = withBoss && n === count - 1;
    const [kind, species] = boss ? BOSSES[room.zone]! : kinds[n % kinds.length]!;
    const tile = free[Math.floor((n * free.length) / count)]!;
    // The boss is wider than a gap between wall and tile, so it gets the free space in the middle.
    const [x, y] = boss ? [startX + 4, startY] : [tile % room.w, Math.floor(tile / room.w)];
    addFoe(w, kind, species, tileCentre(x), tileCentre(y), hp);
  }
  return w;
}
