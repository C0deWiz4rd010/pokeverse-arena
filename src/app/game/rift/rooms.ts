/**
 * Everything about a room that is fixed before you enter it: the walls, who comes, in which wave
 * and out of which rift. It depends on the seed of the run and the number of the room only, so a
 * reload shows the same room, and luck in a fight never changes a later one.
 */
import { SeededRng } from '../../core/utils/rng';
import { BOSSES } from './data/kits';
import { idiv } from './fixed';
import { ARCHETYPES, speciesOf } from './foes';
import { BOSS_TEMPLATES, TEMPLATES, type Template } from './templates';
import type { ArchetypeId, EliteId, RoomSpec, Wave } from './types';

type Zone = RoomSpec['zone'];
type Entry = Wave['foes'][number];

const ROOMS_PER_ZONE = 5;
const WAVES = 3;
/** Points of a room: this and so many more per room. */
const BUDGET = 36;
const BUDGET_PER_ROOM = 3;
/** An elite room has this part of them, and the elite on top. */
const ELITE_BUDGET_PCT = 60;
/** One fight in so many is a room full of swarmers, from zone 2 on. */
const SWARM_ONE_IN = 4;

/** How often a kind is drawn, and how many of it one wave has at most. */
const MIX: Readonly<Record<ArchetypeId, { readonly weight: number; readonly most: number }>> = {
  swarmer: { weight: 6, most: 99 },
  runner: { weight: 2, most: 2 },
  shooter: { weight: 2, most: 1 },
  thrower: { weight: 2, most: 3 },
  guard: { weight: 2, most: 2 },
  caller: { weight: 1, most: 1 },
};
const KINDS = Object.keys(MIX) as readonly ArchetypeId[];
const ELITES: readonly EliteId[] = ['swift', 'shield', 'split'];

export function zoneOf(room: number): Zone {
  return Math.max(0, Math.min(2, idiv(room, ROOMS_PER_ZONE))) as Zone;
}

/** Points that the waves of a room share. */
export function budgetOf(room: number, kind: RoomSpec['kind']): number {
  const all = BUDGET + BUDGET_PER_ROOM * room;
  return kind === 'boss' ? 0 : kind === 'elite' ? idiv(all * ELITE_BUDGET_PCT, 100) : all;
}

/* ------------------------------------------------------------------- waves */

/** Picks by weight among the kinds that a wave can still take. */
function drawKind(rng: SeededRng, zone: Zone, left: number, count: Map<ArchetypeId, number>) {
  const open = KINDS.filter((kind) => {
    const { zone: from, points } = ARCHETYPES[kind];
    return from <= zone && points <= left && (count.get(kind) ?? 0) < MIX[kind].most;
  });
  let ticket = rng.int(
    1,
    open.reduce((sum, kind) => sum + MIX[kind].weight, 0),
  );
  return open.find((kind) => (ticket -= MIX[kind].weight) <= 0) ?? 'swarmer';
}

function entry(rng: SeededRng, zone: Zone, kind: ArchetypeId, holes: number): Entry {
  return { kind, species: rng.pick(speciesOf(zone, kind)), hole: rng.int(0, holes - 1) };
}

/** Spends exactly `points`; there is always a swarmer for the last one. */
function wave(rng: SeededRng, zone: Zone, points: number, holes: number, swarm: boolean): Wave {
  const foes: Entry[] = [];
  const count = new Map<ArchetypeId, number>();
  for (let left = points; left > 0; ) {
    const kind = swarm ? 'swarmer' : drawKind(rng, zone, left, count);
    count.set(kind, (count.get(kind) ?? 0) + 1);
    foes.push(entry(rng, zone, kind, holes));
    left -= ARCHETYPES[kind].points;
  }
  return { foes };
}

/** The elite comes first in the last wave. In zone 1 it is a runner, for guards live further on. */
function withElite(rng: SeededRng, zone: Zone, waves: Wave[], holes: number): Wave[] {
  const kind = zone > 0 && rng.chance(0.5) ? 'guard' : 'runner';
  const elite: Entry = { ...entry(rng, zone, kind, holes), elite: rng.pick(ELITES) };
  const last = waves.length - 1;
  return waves.map((one, i) => (i === last ? { foes: [elite, ...one.foes] } : one));
}

/* ------------------------------------------------------------------- walls */

/** Mirrored left to right or top to bottom, a room is another room, and every rule still holds. */
function mirrored(rng: SeededRng, template: Template): Template {
  const rows = rng.chance(0.5) ? [...template].reverse() : template;
  return rng.chance(0.5) ? rows.map((row) => [...row].reverse().join('')) : rows;
}

/** In one zone no template comes twice, whichever rooms you visit. */
function templateOf(seed: string, room: number, zone: Zone): Template {
  const order = new SeededRng(`${seed}:waves:zone ${zone}`).shuffle(TEMPLATES[zone]);
  return order[room % order.length]!;
}

/** Reads a drawing. */
export function readTemplate(
  rows: Template,
): Pick<RoomSpec, 'w' | 'h' | 'solid' | 'spawn' | 'holes'> {
  const w = rows[0]!.length;
  const tiles = rows.join('');
  const placesOf = (sign: string) =>
    [...tiles].flatMap((t, i) => (t === sign ? [[i % w, idiv(i, w)] as const] : []));
  return {
    w,
    h: rows.length,
    solid: Uint8Array.from(tiles, (sign) => (sign === '#' ? 1 : 0)),
    spawn: placesOf('@')[0]!,
    holes: placesOf('o'),
  };
}

/* -------------------------------------------------------------------- room */

/**
 * Room `room` of the run with this seed. Fights of the zones 2 and 3 can turn out to be a room full
 * of swarmers. A boss room has its walls and its boss, but nobody else.
 */
export function roomSpec(
  o: Pick<RoomSpec, 'room' | 'kind' | 'risk' | 'warnPct'>,
  seed: string,
): RoomSpec {
  const zone = zoneOf(o.room);
  const rng = new SeededRng(`${seed}:waves:${o.room}`);
  const base = { room: o.room, zone, kind: o.kind, risk: o.risk, warnPct: o.warnPct };
  if (o.kind === 'boss') {
    const boss = BOSSES.find((one) => one.zone === zone)!.slug;
    return { ...base, ...readTemplate(mirrored(rng, BOSS_TEMPLATES[boss])), waves: [], boss };
  }
  const walls = readTemplate(mirrored(rng, templateOf(seed, o.room, zone)));
  const budget = budgetOf(o.room, o.kind);
  const holes = walls.holes.length;
  // Always asked, so that the other kinds of room do not depend on it.
  const swarm = rng.int(1, SWARM_ONE_IN) === 1 && zone > 0 && o.kind === 'fight';
  const waves = Array.from({ length: WAVES }, (_, n) =>
    // What does not divide evenly comes last.
    wave(rng, zone, idiv(budget + n, WAVES), holes, swarm),
  );
  return {
    ...base,
    ...walls,
    waves: o.kind === 'elite' ? withElite(rng, zone, waves, holes) : waves,
  };
}
