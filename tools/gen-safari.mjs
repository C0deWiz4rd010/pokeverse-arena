/**
 * Builds public/data/safari/<region>.json: where wild Pokémon live, for the Safari Expedition
 * (core/api/safari-data.ts; the rules are in docs/safari-contract.md, section 8).
 *
 *   games   version slug → its English and German name
 *   areas   by id: place it belongs to, names, game, backdrop, and per way (foot, rod, surf) the
 *           species as [id, weight, min level, max level]; the weights of a way add up to about 1000
 *
 * An area takes one game: the one with the most species. A way needs 2 species, an area 8.
 *
 * Source: PokéAPI's public CSV exports (encounters.csv has 3 MB).
 * Run after encounter data changes in PokéAPI:  node tools/gen-safari.mjs
 * Offline: pass local copies in the order of the `FILES` list below.
 */
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';
import { areaNames, placeOf } from './lib/safari-places.mjs';

const FILES = [
  [
    'encounters.csv',
    [
      'id',
      'version_id',
      'location_area_id',
      'encounter_slot_id',
      'pokemon_id',
      'min_level',
      'max_level',
    ],
  ],
  ['encounter_slots.csv', ['id', 'encounter_method_id', 'rarity']],
  ['encounter_methods.csv', ['id', 'identifier']],
  ['encounter_conditions.csv', ['id', 'identifier']],
  ['encounter_condition_values.csv', ['id', 'encounter_condition_id', 'is_default']],
  ['encounter_condition_value_map.csv', ['encounter_id', 'encounter_condition_value_id']],
  ['location_areas.csv', ['id', 'location_id', 'identifier']],
  ['location_area_prose.csv', ['location_area_id', 'local_language_id', 'name']],
  ['locations.csv', ['id', 'region_id', 'identifier']],
  ['location_names.csv', ['location_id', 'local_language_id', 'name']],
  ['regions.csv', ['id', 'identifier']],
  ['versions.csv', ['id', 'version_group_id', 'identifier']],
  ['version_groups.csv', ['id', 'order']],
  ['version_names.csv', ['version_id', 'local_language_id', 'name']],
  ['pokemon.csv', ['id', 'species_id']],
];

const REGIONS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos', 'alola', 'galar'];
/** PokéAPI has no encounters for these. If that changes, a human decides what the mode does. */
const EMPTY_REGIONS = ['paldea', 'hisui'];

/** Every method that counts, by way, with its weight. Gifts, trades, raids, headbutt … do not. */
const WAYS = {
  foot: {
    walk: 4,
    'dark-grass': 4,
    'yellow-flowers': 4,
    'purple-flowers': 4,
    'red-flowers': 4,
    'rough-terrain': 4,
    overworld: 4,
    'grass-spots': 1,
    'cave-spots': 1,
    'bridge-spots': 1,
    horde: 1,
    wanderer: 1,
    'overworld-flying': 1,
    'overworld-dirt': 1,
    'overworld-special': 1,
  },
  rod: {
    'old-rod': 1,
    'good-rod': 1,
    'super-rod': 1,
    'super-rod-spots': 1,
    'bubbling-spots': 1,
  },
  surf: { surf: 4, 'overworld-water': 4, 'surf-spots': 1, 'wanderer-water': 1 },
};
/** Species of one time of day or season stay, but rarer: they are there a part of the time. */
const PART_OF_THE_TIME = { time: 1 / 3, season: 1 / 4 };
const NEVER = ['friend-safari-slot'];

const MIN_WAY = 2;
const MIN_AREA = 8;
const DEX_MAX = 1025;
const ENGLISH = '9';
const GERMAN = '6';

const fail = (why) => {
  throw new Error(`gen-safari: ${why}`);
};

const [
  encounterRows,
  slotRows,
  methodRows,
  conditionRows,
  conditionValueRows,
  conditionMapRows,
  areaRows,
  areaNameRows,
  placeRows,
  placeNameRows,
  regionRows,
  versionRows,
  versionGroupRows,
  versionNameRows,
  pokemonRows,
] = await Promise.all(
  FILES.map(([file, wanted], i) => csvColumns(file, process.argv[2 + i], wanted)),
);

/** id → the rest of its row. */
const byId = (rows) => new Map(rows.map(([id, ...rest]) => [id, rest]));
/** The value of a key, which is created on first use. */
const at = (map, key, create) => {
  if (!map.has(key)) map.set(key, create());
  return map.get(key);
};
/** id → { en, de }, the languages that exist. */
function namesOf(rows) {
  const names = new Map();
  for (const [id, language, name] of rows) {
    const key = { [ENGLISH]: 'en', [GERMAN]: 'de' }[language];
    if (key && name) at(names, id, () => ({}))[key] = name;
  }
  return names;
}

const slots = byId(slotRows);
const methods = new Map(methodRows);
const areas = byId(areaRows);
const places = byId(placeRows);
const regions = new Map(regionRows);
const versions = byId(versionRows);
const groupOrder = new Map(versionGroupRows);
const speciesOf = new Map(pokemonRows);
const areaNameOf = namesOf(areaNameRows);
const placeNameOf = namesOf(placeNameRows);
const versionNameOf = namesOf(versionNameRows);

/** How often the conditions of an encounter hold, 0 = never on a normal day. */
const conditionNames = new Map(conditionRows);
const shareOfValue = new Map(
  conditionValueRows.map(([id, condition, isDefault]) => {
    const name = conditionNames.get(condition);
    const part = PART_OF_THE_TIME[name];
    return [id, part ?? (isDefault === '1' && !NEVER.includes(name) ? 1 : 0)];
  }),
);
const shareOf = new Map();
for (const [encounter, value] of conditionMapRows) {
  const share = shareOfValue.get(value) ?? fail(`unknown condition value ${value}`);
  shareOf.set(encounter, (shareOf.get(encounter) ?? 1) * share);
}

const wayOf = new Map(
  Object.entries(WAYS).flatMap(([way, list]) =>
    Object.entries(list).map(([method, weight]) => [method, { way, weight }]),
  ),
);
const knownMethods = new Set(methods.values());
for (const method of wayOf.keys()) knownMethods.has(method) || fail(`unknown method "${method}"`);

/* ------------------------------------------------------------------ collect */

const regionOf = (areaId) => regions.get(places.get(areas.get(areaId)?.[0])?.[0]);
/** Levels and summed rarity of one species. */
const blank = () => ({ sum: 0, min: Infinity, max: 0 });
const add = (entry, sum, min, max) => {
  entry.sum += sum;
  entry.min = Math.min(entry.min, min);
  entry.max = Math.max(entry.max, max);
};

/** area → version → method → species → blank() */
const found = new Map();
for (const [id, version, area, slot, pokemon, min, max] of encounterRows) {
  const region = regionOf(area) ?? fail(`encounter ${id} has no region`);
  if (EMPTY_REGIONS.includes(region)) {
    fail(`${region} has encounter data now: decide whether the Safari Expedition goes there`);
  }
  const [methodId, rarity] = slots.get(slot) ?? fail(`encounter ${id} has no slot`);
  const method = methods.get(methodId);
  const share = shareOf.get(id) ?? 1;
  const [, game] = versions.get(version) ?? fail(`unknown version ${version}`);
  if (!wayOf.has(method) || !share || game.endsWith('-japan')) continue;
  const species = Number(speciesOf.get(pokemon) ?? fail(`unknown Pokémon ${pokemon}`));
  const perVersion = at(found, area, () => new Map());
  const perMethod = at(perVersion, version, () => new Map());
  const perSpecies = at(perMethod, method, () => new Map());
  add(at(perSpecies, species, blank), Number(rarity) * share, Number(min), Number(max));
}

/** The ways of one area in one game, each as its list of [species, per mille, min, max]. */
function waysIn(perMethod) {
  const mixed = { foot: new Map(), rod: new Map(), surf: new Map() };
  const total = { foot: 0, rod: 0, surf: 0 };
  for (const [method, perSpecies] of perMethod) {
    const { way, weight } = wayOf.get(method);
    // The rarities of a method do not always add up to 100: bring each to the same size first.
    const sum = [...perSpecies.values()].reduce((n, entry) => n + entry.sum, 0);
    if (!sum) continue;
    total[way] += weight;
    for (const [id, entry] of perSpecies) {
      add(at(mixed[way], id, blank), (entry.sum / sum) * weight, entry.min, entry.max);
    }
  }
  return Object.fromEntries(
    Object.entries(mixed).map(([way, perSpecies]) => {
      const list = [...perSpecies].map(([id, { sum, min, max }]) => [
        id,
        Math.max(1, Math.round((sum / total[way]) * 1000)),
        min,
        max,
      ]);
      list.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      return [way, list.length >= MIN_WAY ? list : []];
    }),
  );
}
const speciesIn = (ways) =>
  new Set(
    Object.values(ways)
      .flat()
      .map(([id]) => id),
  );

/** Main games and their add-ons from old to new; two versions of one game by id. */
const age = (version) => Number(groupOrder.get(versions.get(version)[0])) * 1000 + Number(version);

const perRegion = new Map(REGIONS.map((region) => [region, []]));
for (const [area, perVersion] of found) {
  let best = null;
  for (const [version, perMethod] of [...perVersion].sort((a, b) => age(a[0]) - age(b[0]))) {
    const ways = waysIn(perMethod);
    const count = speciesIn(ways).size;
    if (!best || count > best.count) best = { version, ways, count };
  }
  if (best.count < MIN_AREA) continue;
  const region = regionOf(area);
  const list = perRegion.get(region) ?? fail(`areas in an unknown region: ${region}`);
  const [place, slug] = areas.get(area);
  list.push({
    id: Number(area),
    loc: Number(place),
    names: { area: areaNameOf.get(area) ?? {}, place: placeNameOf.get(place) ?? {} },
    version: best.version,
    place: placeOf(Number(area), slug, places.get(place)[1]),
    ways: best.ways,
  });
}

/* -------------------------------------------------------------- check, write */

function check(region, list) {
  if (list.length < 15) fail(`${region} has only ${list.length} areas`);
  for (const area of list) {
    for (const [way, spots] of Object.entries(area.ways)) {
      const sum = spots.reduce((n, spot) => n + spot[1], 0);
      if (spots.length && (sum < 990 || sum > 1010)) fail(`area ${area.id}, ${way}: sum ${sum}`);
      const odd = spots.find(([id, , min, max]) => id < 1 || id > DEX_MAX || min < 1 || max < min);
      if (odd) fail(`area ${area.id}, ${way}: unexpected ${odd}`);
    }
  }
}

const files = [];
for (const [region, list] of perRegion) {
  list.sort((a, b) => a.id - b.id);
  check(region, list);
  const names = areaNames(list);
  const played = [...new Set(list.map(({ version }) => version))].sort((a, b) => age(a) - age(b));
  const games = Object.fromEntries(
    played.map((version) => {
      const { en, de } = versionNameOf.get(version) ?? {};
      if (!en || !de) fail(`version ${version} has no name`);
      return [versions.get(version)[1], [en, de]];
    }),
  );
  files.push({
    region,
    file: {
      v: 1,
      games,
      areas: list.map(({ id, loc, version, place, ways }, i) => ({
        id,
        loc,
        ...names[i],
        game: versions.get(version)[1],
        place,
        ...ways,
      })),
    },
  });
}
const count = files.reduce((n, { file }) => n + file.areas.length, 0);
if (count < 380 || count > 400) fail(`${count} areas, 380 to 400 expected`);

for (const { region, file } of files) await writeData(`safari/${region}.json`, file);

const row = (region, list) => ({
  region,
  areas: list.length,
  places: new Set(list.map(({ loc }) => loc)).size,
  species: new Set(list.flatMap(({ foot, rod, surf }) => [...speciesIn({ foot, rod, surf })])).size,
  '2+ ways': list.filter(
    ({ foot, rod, surf }) => [foot, rod, surf].filter((w) => w.length).length > 1,
  ).length,
  caves: list.filter(({ place }) => place === 'cave').length,
});
console.table([
  ...files.map(({ region, file }) => row(region, file.areas)),
  row(
    'all',
    files.flatMap(({ file }) => file.areas),
  ),
]);
