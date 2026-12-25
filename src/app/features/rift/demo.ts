/** A small room, a Pokémon and foes to look at until D-4 brings the real ones. */
import type { PokemonType } from '../../core/utils/type-chart';
import type { HeroSpec, Mods, RiftMove, RoomSpec } from '../../game/rift/types';
import { FOE_CAP, KIND, addFoe, createWorld, tileCentre, type World } from '../../game/rift/world';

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

/** Everybody who can appear in this zone, for the picture to load. */
export function demoSpecies(zone: Zone): number[] {
  return [HERO, ...FOES.map(([, species]) => species), BOSSES[zone]![1]];
}

/** The main type of the species above. */
export function demoType(species: number): PokemonType {
  if (species === HERO) return 'electric';
  return [...FOES, ...BOSSES].find((foe) => foe[1] === species)?.[2] ?? 'normal';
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

const TACKLE: RiftMove = {
  slug: 'tackle',
  type: 'normal',
  special: false,
  power: 40,
  shape: 'cone',
  cooldown: 30,
  windup: 4,
  homing: false,
  drain: 0,
  recoil: 0,
};

export function demoHero(): HeroSpec {
  return {
    species: HERO,
    types: ['electric'],
    stats: {
      hp: 160,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 110,
    },
    moves: [TACKLE, TACKLE, TACKLE, TACKLE],
    mods: NO_MODS,
    hp: 160,
    revived: false,
  };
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

/** `foes` of all kinds spread over the free tiles; from a full crowd on, the last one is the boss. */
export function demoWorld(zone: Zone, foes: number): World {
  const w = createWorld(demoRoom(zone), demoHero(), 'demo');
  const { room } = w;
  const [startX, startY] = room.spawn;
  const free = [...room.solid.keys()].filter((tile) => {
    const x = tile % room.w;
    const y = Math.floor(tile / room.w);
    return room.solid[tile] === 0 && Math.max(Math.abs(x - startX), Math.abs(y - startY)) > 3;
  });
  const count = Math.min(foes, FOE_CAP);
  for (let n = 0; n < count; n++) {
    const boss = count > FOES.length * 4 && n === count - 1;
    const [kind, species] = boss ? BOSSES[zone]! : FOES[n % FOES.length]!;
    const tile = free[Math.floor((n * free.length) / count)]!;
    // The boss is wider than a gap between wall and tile, so it gets the free space in the middle.
    const [x, y] = boss ? [startX + 4, startY] : [tile % room.w, Math.floor(tile / room.w)];
    addFoe(w, kind, species, tileCentre(x), tileCentre(y), FOE_HP);
  }
  return w;
}
