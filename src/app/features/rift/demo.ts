/** Real rooms to play in and a crowded one to measure, until the real run comes with D-6a. */
import type { PokemonType } from '../../core/utils/type-chart';
import { BOON_IDS } from '../../game/rift/boons';
import { speciesBase } from '../../game/rift/data/rift-data';
import { TICK_RATE, idiv } from '../../game/rift/fixed';
import { speciesIn } from '../../game/rift/foes';
import { ITEM_CAP, ITEM_IDS } from '../../game/rift/items';
import { heroFromKit, kitOf } from '../../game/rift/kit';
import { foldMods } from '../../game/rift/mods';
import { roomSpec } from '../../game/rift/rooms';
import type { BoonId, Build, HeroSpec, RoomSpec } from '../../game/rift/types';
import {
  FOE_CAP,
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

/** Everybody on the stage of this zone, for the picture to load. */
export function demoSpecies(zone: Zone, hero = HERO): number[] {
  return [hero, ...FOES.map(([, species]) => species), BOSSES[zone]![1]];
}

/** The main type of the species above. */
export function demoType(species: number): PokemonType {
  const foe = [...FOES, ...BOSSES].find((one) => one[1] === species);
  return foe?.[2] ?? speciesBase(species)?.types[0] ?? 'normal';
}

/**
 * A build to try out, from the address: ids with commas between them. The same boon twice is one
 * at ★2, as in a run. Unknown ids and items beyond the fourth are left out.
 */
export function demoBuild(boons = '', items = ''): Build {
  const wanted = boons.split(',');
  const count = (id: BoonId): number => wanted.filter((one) => one === id).length;
  const held = new Set(items.split(','));
  return {
    boons: BOON_IDS.filter((id) => count(id) > 0).map((id) => ({
      id,
      rank: count(id) > 1 ? 2 : 1,
    })),
    items: ITEM_IDS.filter((id) => held.has(id)).slice(0, ITEM_CAP),
  };
}

/** One of the 18 Pokémon with its real stats and attacks; Pikachu for everybody else. */
export function demoHero(species = HERO, build = demoBuild()): HeroSpec {
  const kit = kitOf(species) ?? kitOf(HERO)!;
  const mods = foldMods({
    build,
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    assist: { tempo: 100, warnPct: 100, damagePct: 100 },
    risk: 0,
  });
  return heroFromKit(kit, mods, idiv(kit.stats.hp * mods.hpPct, 100), false);
}

function stage(zone: Zone): RoomSpec {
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
  return populate(createWorld(stage(zone), hero, 'demo'), count, boss);
}

/** The rooms of a zone in turn. Bosses only walk until D-6b, so nobody could clear their room. */
const KINDS = ['fight', 'elite', 'fight', 'elite'] as const;
const ROOMS_PER_ZONE = 5;
/** So long the sign over a cleared room can be seen before the next one opens. */
const LOOK_BACK = 1.25 * TICK_RATE;

/** Plays the real rooms of a zone one after the other, always with full HP and without an end. */
export class DemoRun {
  private rooms = 0;
  private left = LOOK_BACK;
  private down = false;

  constructor(
    private readonly zone: Zone,
    private readonly hero: HeroSpec,
  ) {}

  /** Everybody who can appear in it, for the picture to load. */
  get species(): number[] {
    return [...new Set([this.hero.species, ...speciesIn(this.zone)])];
  }

  next(): World {
    const n = this.rooms % KINDS.length;
    // Every lap is another run, with other walls and foes.
    const seed = `demo ${idiv(this.rooms, KINDS.length)}`;
    this.rooms++;
    this.left = LOOK_BACK;
    this.down = false;
    const room = this.zone * ROOMS_PER_ZONE + n;
    return createWorld(
      roomSpec({ room, kind: KINDS[n]!, risk: 0, warnPct: 100 }, seed),
      this.hero,
      seed,
    );
  }

  /** After every tick, also when the room stands still because it is over. */
  ticked(w: World): void {
    const now = outcome(w);
    if (now === 'cleared') this.left--;
    this.down = now === 'down';
  }

  /** Whether it is time for the next room. */
  get over(): boolean {
    return this.down || this.left <= 0;
  }
}

function populate(w: World, count: number, withBoss: boolean): World {
  const { room } = w;
  const [startX, startY] = room.spawn;
  const free = [...room.solid.keys()].filter((tile) => {
    const x = tile % room.w;
    const y = Math.floor(tile / room.w);
    return room.solid[tile] === 0 && Math.max(Math.abs(x - startX), Math.abs(y - startY)) > 3;
  });
  for (let n = 0; n < count; n++) {
    const boss = withBoss && n === count - 1;
    const [kind, species] = boss ? BOSSES[room.zone]! : FOES[n % FOES.length]!;
    const tile = free[Math.floor((n * free.length) / count)]!;
    // The boss is wider than a gap between wall and tile, so it gets the free space in the middle.
    const [x, y] = boss ? [startX + 4, startY] : [tile % room.w, Math.floor(tile / room.w)];
    addFoe(w, kind, species, tileCentre(x), tileCentre(y), FOE_HP);
  }
  return w;
}
