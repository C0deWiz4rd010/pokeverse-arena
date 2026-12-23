/**
 * RPG save schema, defaults and validation. One blob persisted by SaveService
 * under `rpg:save`.
 */
import { freshNuzlocke } from './nuzlocke';
import { NATURES } from '../../core/utils/natures';
import { isAbilityId } from '../engine/abilities';
import type {
  BattleCheckpoint,
  BattleSetup,
  BattleSideState,
  BerryId,
  CampState,
  DepthsRun,
  DepthsState,
  Direction,
  DishId,
  PartyMon,
  Plot,
  RpgSave,
  StarterSpecies,
} from './rpg-types';
import type { RelicId } from '../spire/relics';
import { DEPTHS_RELICS, depthsMapId, isDepths } from './depths/ids';
import { ITEMS } from './items-catalog';
import { NIGHT_CATCH_FLAG } from './quests';
import { getMap } from './maps';
import { RESIDUAL_STATUSES } from '../engine/status';
import { SeededRng } from '../../core/utils/rng';
import { freshRng, type RngStream, type RpgRngState } from './random';
import { sanitizeLook } from './trainer/look-codec';

export const RPG_SAVE_VERSION = 4;

/** Highest PP any move reaches. */
const PP_MAX = 64;

/** Where a brand-new game begins (the player's bedroom). */
export const START = { map: 'player-home', x: 3, y: 4, facing: 'down' as const };
/** Default whiteout return point (home-town Pokémon Center area), aligned with the authored map. */
export const DEFAULT_RESPAWN = { map: 'home-town', x: 9, y: 9 };

export function defaultSave(name = 'Red', nuzlocke = false, seed?: number): RpgSave {
  return {
    v: RPG_SAVE_VERSION,
    created: Date.now(),
    name,
    ...(nuzlocke ? { nuzlocke: freshNuzlocke() } : {}),
    map: START.map,
    x: START.x,
    y: START.y,
    facing: START.facing,
    party: [],
    box: [],
    bag: { 'poke-ball': 5, potion: 3 },
    money: 3000,
    flags: {},
    seen: [],
    caught: [],
    badges: [],
    respawn: { ...DEFAULT_RESPAWN },
    rng: freshRng(seed),
  };
}

export function isValidSave(s: unknown): s is RpgSave {
  if (!s || typeof s !== 'object') return false;
  const o = s as Partial<RpgSave>;
  return (
    typeof o.map === 'string' &&
    typeof o.x === 'number' &&
    typeof o.y === 'number' &&
    Array.isArray(o.party) &&
    typeof o.money === 'number' &&
    !!o.bag &&
    !!o.flags
  );
}

/* -------------------------------------------------------------- migration */

/**
 * Upgrade an older save to the current shape. Add `if (v < 3) { … }` steps here (never edit
 * past steps) when the schema grows.
 */
export function migrateSave(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  // v < 1 (pre-versioned) blobs simply lacked the field.
  const v = typeof out['v'] === 'number' ? out['v'] : 1;
  // v 2: the night quest asks for a catch at night. Whoever completed it under the old rule
  // (any catch of these species) keeps it.
  if (v < 2 && isObj(out['flags']) && Array.isArray(out['caught'])) {
    const done = out['caught'].some((id) => [41, 163, 198, 170, 131].includes(id as number));
    if (done) out['flags'] = { ...out['flags'], [NIGHT_CATCH_FLAG]: true };
  }
  // v 3: randomness is seeded from the save.
  if (v < 3) out['rng'] = seedFromSave(out);
  // v 4: moves, PP, nature and ability per Pokémon. All optional; filled when first built.
  out['v'] = Math.max(v, 4);
  return out;
}

/**
 * The seed for a save that has none. Derived from what the save already holds, so reloading before
 * the next write can't pick another one, and two adventures don't share it.
 */
function seedFromSave(s: Record<string, unknown>): RpgRngState {
  const uids = (Array.isArray(s['party']) ? s['party'] : []).map((m) => (isObj(m) ? String(m['uid']) : ''));
  return freshRng(SeededRng.hashString(`${String(s['created'])}|${String(s['name'])}|${uids.join()}`));
}

const STREAMS: readonly RngStream[] = ['encounter', 'fish', 'catch', 'walk'];

function sanitizeRng(raw: unknown, save: Record<string, unknown>): RpgRngState {
  if (!isObj(raw) || !Number.isInteger(raw['seed'])) return seedFromSave(save);
  const draws: Partial<Record<RngStream, number>> = {};
  const stored = isObj(raw['draws']) ? raw['draws'] : {};
  for (const stream of STREAMS) {
    const n = Math.floor(num(stored[stream], 0));
    if (n > 0) draws[stream] = n;
  }
  return { seed: (raw['seed'] as number) >>> 0, draws };
}

/* ---------------------------------------------------------------- sanitise */

const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];
const STATUSES = new Set<string>(['none', 'sleep', 'freeze', 'paralysis', ...RESIDUAL_STATUSES]);

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const clampInt = (x: unknown, lo: number, hi: number, fallback: number): number =>
  Math.min(hi, Math.max(lo, Math.round(num(x, fallback))));

/** Repair one Pokémon, or return null if it can't be salvaged (the caller drops it). */
export function sanitizePartyMon(raw: unknown): PartyMon | null {
  if (!isObj(raw)) return null;
  const species = raw['species'];
  const dexId = num(raw['dexId'], NaN);
  if (typeof species !== 'string' || !species || !Number.isInteger(dexId) || dexId < 1) return null;

  const level = clampInt(raw['level'], 1, 100, 1);
  const maxHp = clampInt(raw['maxHp'], 1, 9999, 1);
  const status = typeof raw['status'] === 'string' && STATUSES.has(raw['status']) ? (raw['status'] as PartyMon['status']) : 'none';
  const mon: PartyMon = {
    uid: typeof raw['uid'] === 'string' && raw['uid'] ? raw['uid'] : `${species}-${dexId}-${level}`,
    species,
    dexId,
    level,
    xp: Math.max(0, Math.round(num(raw['xp'], 0))),
    maxHp,
    currentHp: clampInt(raw['currentHp'], 0, maxHp, maxHp),
    status,
    ...(typeof raw['nickname'] === 'string' && raw['nickname'] ? { nickname: raw['nickname'].slice(0, 20) } : {}),
    ...(typeof raw['heldItem'] === 'string' ? { heldItem: raw['heldItem'] as PartyMon['heldItem'] } : {}),
    ...(raw['shiny'] === true ? { shiny: true } : {}),
    ...(Number.isFinite(raw['happiness']) ? { happiness: clampInt(raw['happiness'], 0, 255, 0) } : {}),
    ...individualOf(raw),
  };
  return mon;
}

const isSlug = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x);

/** The optional individual fields; anything doubtful is dropped and resolved again later. */
function individualOf(raw: Record<string, unknown>): Partial<PartyMon> {
  const out: Partial<PartyMon> = {};
  const moves = raw['moves'];
  if (Array.isArray(moves) && moves.length >= 1 && moves.length <= 4 && moves.every(isSlug) && new Set(moves).size === moves.length) {
    out.moves = [...(moves as string[])];
    const pp = raw['pp'];
    if (Array.isArray(pp) && pp.length === moves.length && pp.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      out.pp = (pp as number[]).map((n) => clampInt(n, 0, PP_MAX, 0));
    }
  }
  if (NATURES.some((n) => n.name === raw['nature'])) out.nature = raw['nature'] as string;
  if (typeof raw['ability'] === 'string' && isAbilityId(raw['ability'])) out.ability = raw['ability'];
  return out;
}

const monList = (x: unknown): PartyMon[] =>
  (Array.isArray(x) ? x : []).map(sanitizePartyMon).filter((m): m is PartyMon => m !== null);

const intList = (x: unknown): number[] =>
  (Array.isArray(x) ? x : []).filter((n): n is number => Number.isInteger(n));

const strList = (x: unknown): string[] =>
  (Array.isArray(x) ? x : []).filter((s): s is string => typeof s === 'string');

const isSetup = (x: unknown): x is BattleSetup =>
  isObj(x) &&
  (x['kind'] === 'wild' || x['kind'] === 'trainer') &&
  typeof x['foeSpecies'] === 'string' &&
  typeof x['foeLevel'] === 'number' &&
  typeof x['foeCatchRate'] === 'number' &&
  (x['team'] === undefined ||
    (Array.isArray(x['team']) &&
      x['team'].every(
        (t) => isObj(t) && typeof t['species'] === 'string' && typeof t['level'] === 'number',
      )));

function sideState(raw: unknown): BattleSideState {
  const o = isObj(raw) ? raw : {};
  const status = typeof o['status'] === 'string' && STATUSES.has(o['status']) ? o['status'] : 'none';
  return {
    hp: clampInt(o['hp'], 0, 9999, 0),
    status: status as BattleSideState['status'],
    toxic: clampInt(o['toxic'], 0, 99, 0),
    pp: (Array.isArray(o['pp']) ? o['pp'] : []).map((p) => (typeof p === 'number' ? p : null)),
    itemUsed: o['itemUsed'] === true,
    ...(o['tera'] === true ? { tera: true } : {}),
  };
}

function sanitizeBattle(raw: unknown): BattleCheckpoint | undefined {
  if (!isObj(raw) || !isSetup(raw['setup'])) return undefined;
  const sides = (x: unknown) => (Array.isArray(x) ? x.map(sideState) : []);
  return {
    setup: raw['setup'],
    catchAllowed: raw['catchAllowed'] !== false,
    active: clampInt(raw['active'], 0, 5, 0),
    foeActive: clampInt(raw['foeActive'], 0, 5, 0),
    participants: intList(raw['participants']),
    ...(Array.isArray(raw['foesOut']) ? { foesOut: intList(raw['foesOut']) } : {}),
    ...(num(raw['turns'], 0) > 0 ? { turns: clampInt(raw['turns'], 1, 9999, 1) } : {}),
    mine: sides(raw['mine']),
    foe: sides(raw['foe']),
    ...(raw['foeTurnOwed'] === true ? { foeTurnOwed: true } : {}),
  };
}

/* ----------------------------------------------- camp, garden, boards, depths */

const DISHES: readonly DishId[] = ['skewer', 'stew', 'compote', 'tart', 'salad'];
const BERRIES: readonly BerryId[] = ['cheri-berry', 'pecha-berry', 'oran-berry', 'leppa-berry'];
const STARTERS: readonly StarterSpecies[] = ['bulbasaur', 'charmander', 'squirtle'];
const BOARD_TOWNS = ['home-town', 'gym-town', 'stonehollow', 'sunreach', 'mistfall', 'crownspire'];
const GARDEN_SIZE = 4;

const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

function sanitizeCamp(raw: unknown): CampState | undefined {
  if (!isObj(raw)) return undefined;
  const { meal, fed, played } = raw;
  return {
    ...(DISHES.includes(meal as DishId) ? { meal: meal as DishId } : {}),
    ...(isDay(fed) ? { fed } : {}),
    ...(isDay(played) ? { played } : {}),
  };
}

function sanitizePlot(raw: unknown): Plot | null {
  if (!isObj(raw) || !BERRIES.includes(raw['berry'] as BerryId)) return null;
  const readyAt = num(raw['readyAt'], -1);
  if (readyAt < 0) return null;
  return { berry: raw['berry'] as BerryId, readyAt, ...(raw['watered'] === true ? { watered: true } : {}) };
}

function sanitizeBoard(raw: unknown): RpgSave['board'] {
  if (!isObj(raw) || !isDay(raw['day'])) return undefined;
  const stored = isObj(raw['towns']) ? raw['towns'] : {};
  const towns: Record<string, { n: number[]; done: boolean[] }> = {};
  for (const id of BOARD_TOWNS) {
    const t = stored[id];
    if (!isObj(t)) continue;
    const { n, done } = t;
    if (!Array.isArray(n) || n.length !== 3 || !n.every((v) => Number.isInteger(v) && v >= 0 && v <= 9)) continue;
    if (!Array.isArray(done) || done.length !== 3 || !done.every((v) => typeof v === 'boolean')) continue;
    towns[id] = { n: [...(n as number[])], done: [...(done as boolean[])] };
  }
  return { day: raw['day'], towns };
}

const count = (x: unknown): number => clampInt(x, 0, 99999, 0);

const relicList = (x: unknown): RelicId[] => [...new Set(strList(x))].filter((id): id is RelicId => DEPTHS_RELICS.includes(id as RelicId));

function sanitizeRun(raw: unknown): DepthsRun | undefined {
  if (!isObj(raw)) return undefined;
  const seed = num(raw['seed'], -1);
  const floor = num(raw['floor'], 0);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return undefined;
  if (!Number.isInteger(floor) || floor < 1 || floor > 999) return undefined;
  const offer = relicList(raw['offer']);
  return {
    seed,
    floor,
    relics: relicList(raw['relics']),
    ...(offer.length ? { offer } : {}),
    used: strList(raw['used'])
      .filter((s) => /^\d{1,2},\d{1,2}$/.test(s))
      .slice(0, 8),
    beaten: clampInt(raw['beaten'], 0, 999, 0),
    shards: count(raw['shards']),
  };
}

function sanitizeDepths(raw: unknown): DepthsState | undefined {
  if (!isObj(raw)) return undefined;
  const run = sanitizeRun(raw['run']);
  return {
    shards: count(raw['shards']),
    deepest: count(raw['deepest']),
    best: count(raw['best']),
    guardians: count(raw['guardians']),
    runs: count(raw['runs']),
    lift: clampInt(raw['lift'], 1, 996, 1),
    ...(run ? { run } : {}),
  };
}

/**
 * A Depths floor exists only together with its run: a mismatch puts the player back beside the
 * entrance, and a run left behind elsewhere is dropped.
 */
function reconcileDepths(out: RpgSave, mapId: string): void {
  const run = out.depths?.run;
  if (run && depthsMapId(run) === mapId) return;
  if (isDepths(mapId)) Object.assign(out, { map: 'cave', x: 5, y: 2, facing: 'up' });
  if (run) {
    const depths = { ...out.depths! };
    delete depths.run;
    out.depths = depths;
  }
}

/** Keep a section as its sanitiser returns it, or drop it. */
function repair<K extends 'camp' | 'board' | 'depths' | 'outbreak' | 'garden' | 'starter'>(
  out: RpgSave,
  key: K,
  sanitize: (raw: unknown) => RpgSave[K],
): void {
  if (out[key] === undefined) return;
  const next = sanitize(out[key]);
  if (next === undefined) delete out[key];
  else out[key] = next;
}

/** Optional sections of a save: repaired in place, or dropped when beyond repair. */
function sanitizeExtras(out: RpgSave): void {
  const nuz: unknown = out.nuzlocke;
  if (nuz !== undefined) {
    if (isObj(nuz) && Array.isArray(nuz['fallen'])) {
      out.nuzlocke = {
        fallen: nuz['fallen'].filter(isObj) as unknown as NonNullable<RpgSave['nuzlocke']>['fallen'],
        usedEncounters: strList(nuz['usedEncounters']),
      };
    } else delete out.nuzlocke;
  }
  const door: unknown = out.doorReturn;
  if (door !== undefined) {
    if (
      isObj(door) &&
      typeof door['map'] === 'string' &&
      !isDepths(door['map']) &&
      getMap(door['map']) &&
      typeof door['x'] === 'number' &&
      typeof door['y'] === 'number'
    ) {
      out.doorReturn = {
        map: door['map'],
        x: clampInt(door['x'], 0, 999, 0),
        y: clampInt(door['y'], 0, 999, 0),
        facing: DIRECTIONS.includes(door['facing'] as Direction)
          ? (door['facing'] as Direction)
          : 'down',
      };
    } else delete out.doorReturn;
  }
  const forage: unknown = out.forage;
  if (forage !== undefined) {
    if (isObj(forage) && typeof forage['day'] === 'string') {
      out.forage = { day: forage['day'], taken: strList(forage['taken']) };
    } else delete out.forage;
  }
  if (out.look !== undefined) {
    const look = sanitizeLook(out.look);
    if (look) out.look = look;
    else delete out.look;
  }
  if (out.learn !== undefined) {
    const known = new Set([...out.party, ...out.box].map((m) => m.uid));
    const learn = (Array.isArray(out.learn) ? out.learn : [])
      .filter((p) => isObj(p) && known.has(p['uid'] as string) && isSlug(p['move']))
      .map((p) => ({ uid: p.uid, move: p.move }));
    if (learn.length) out.learn = learn;
    else delete out.learn;
  }
  repair(out, 'camp', sanitizeCamp);
  repair(out, 'garden', (g) => (Array.isArray(g) && g.length === GARDEN_SIZE ? g.map(sanitizePlot) : undefined));
  // Whether the species lives on that route is checked where the outbreak is read.
  repair(out, 'outbreak', (o) =>
    isObj(o) && isDay(o['day']) && isSlug(o['map']) && isSlug(o['species'])
      ? { day: o['day'], map: o['map'], species: o['species'] }
      : undefined,
  );
  repair(out, 'board', sanitizeBoard);
  repair(out, 'starter', (s) => STARTERS.find((id) => id === s));
  repair(out, 'depths', sanitizeDepths);
  const battle = sanitizeBattle(out.battle);
  if (battle) out.battle = battle;
  else delete out.battle;
}

/**
 * Turn whatever was in storage into a safe, current-version {@link RpgSave}, or
 * null if it's beyond repair. A corrupt Pokémon is dropped rather than crashing
 * the HUD/battle later; unknown maps send the player back to the start.
 */
export function sanitizeSave(raw: unknown): RpgSave | null {
  if (!isObj(raw)) return null;
  const s = migrateSave(raw);
  if (typeof s['map'] !== 'string' || !isObj(s['bag']) || !isObj(s['flags'])) return null;
  if (!Array.isArray(s['party'])) return null;

  const base = defaultSave(typeof s['name'] === 'string' && s['name'] ? s['name'].slice(0, 20) : 'Red');
  // A Depths id is vouched for by its run (see reconcileDepths), not by the map registry.
  const mapKnown = isDepths(s['map']) || !!getMap(s['map']);
  const bag: RpgSave['bag'] = {};
  for (const [k, v] of Object.entries(s['bag'])) {
    const n = Math.floor(num(v, 0));
    if (n > 0 && Object.hasOwn(ITEMS, k)) (bag as Record<string, number>)[k] = Math.min(n, 999);
  }
  const flags: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(s['flags'])) if (v === true) flags[k] = true;

  const respawn = isObj(s['respawn']) && typeof s['respawn']['map'] === 'string' && !isDepths(s['respawn']['map']) && getMap(s['respawn']['map'])
    ? { map: s['respawn']['map'], x: clampInt(s['respawn']['x'], 0, 999, DEFAULT_RESPAWN.x), y: clampInt(s['respawn']['y'], 0, 999, DEFAULT_RESPAWN.y) }
    : { ...DEFAULT_RESPAWN };

  const out: RpgSave = {
    ...(s as unknown as Partial<RpgSave>),
    v: RPG_SAVE_VERSION,
    created: num(s['created'], base.created),
    name: base.name,
    map: mapKnown ? s['map'] : START.map,
    x: mapKnown ? clampInt(s['x'], 0, 999, START.x) : START.x,
    y: mapKnown ? clampInt(s['y'], 0, 999, START.y) : START.y,
    facing: DIRECTIONS.includes(s['facing'] as Direction) ? (s['facing'] as Direction) : 'down',
    party: monList(s['party']).slice(0, 6),
    box: monList(s['box']),
    bag,
    money: Math.max(0, Math.round(num(s['money'], base.money))),
    flags,
    seen: intList(s['seen']),
    caught: intList(s['caught']),
    badges: (Array.isArray(s['badges']) ? s['badges'] : []).filter((b): b is string => typeof b === 'string'),
    respawn,
    rng: sanitizeRng(s['rng'], s),
  };
  sanitizeExtras(out);
  reconcileDepths(out, s['map']);
  return out;
}
