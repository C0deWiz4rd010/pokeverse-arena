/**
 * Builds public/data/traits.json: what the collection modes know about every species without
 * asking PokéAPI at runtime (core/api/trait-index.ts). One column per trait, index `id - 1` for
 * National Dex #id of the default form; repeated words are positions in a list at the top.
 * In `from` and `pal`, 0 stands for "none". `flags` is legendary 1, mythical 2, baby 4.
 * `pal` is the Pal Park base score.
 *
 * Source: PokéAPI's public CSV exports.
 * Run after a new generation lands in PokéAPI:  node tools/gen-trait-index.mjs
 * Offline: pass local copies in the order of the `FILES` list below.
 */
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';

const FILES = [
  ['pokemon.csv', ['id', 'identifier', 'height', 'weight']],
  ['pokemon_types.csv', ['pokemon_id', 'type_id', 'slot']],
  ['types.csv', ['id', 'identifier']],
  [
    'pokemon_species.csv',
    [
      'id',
      'color_id',
      'shape_id',
      'growth_rate_id',
      'gender_rate',
      'hatch_counter',
      'capture_rate',
      'is_legendary',
      'is_mythical',
      'is_baby',
      'evolves_from_species_id',
      'evolution_chain_id',
    ],
  ],
  ['pokemon_colors.csv', ['id', 'identifier']],
  ['pokemon_shapes.csv', ['id', 'identifier']],
  ['pokemon_egg_groups.csv', ['species_id', 'egg_group_id']],
  ['egg_groups.csv', ['id', 'identifier']],
  ['growth_rates.csv', ['id', 'identifier']],
  ['pokemon_stats.csv', ['pokemon_id', 'stat_id', 'base_stat']],
  ['pal_park.csv', ['species_id', 'base_score']],
];

const [
  pokemon,
  pokemonTypes,
  typeRows,
  speciesRows,
  colorRows,
  shapeRows,
  eggRows,
  eggGroupRows,
  growthRows,
  statRows,
  palRows,
] = await Promise.all(
  FILES.map(([file, wanted], i) => csvColumns(file, process.argv[2 + i], wanted)),
);

const byId = (rows) => new Map(rows.map(([id, ...rest]) => [Number(id), rest]));
const species = [...byId(speciesRows)].sort((a, b) => a[0] - b[0]);
const forms = byId(pokemon);

/** id → the values of its rows, ordered by the second column. */
function group(rows) {
  const map = new Map();
  for (const [id, key, value] of [...rows].sort((a, b) => Number(a[1]) - Number(b[1]))) {
    const list = map.get(Number(id)) ?? [];
    list.push(value ?? key);
    map.set(Number(id), list);
  }
  return map;
}
const typeIds = group(pokemonTypes.map(([id, type, slot]) => [id, slot, type]));
const eggIds = group(eggRows);
const stats = group(statRows);
const pal = new Map(palRows.map(([id, score]) => [Number(id), Number(score)]));

/** A list of words in order of first use, and the position of a CSV id's word in it. */
function dictionary(rows) {
  const slugOf = new Map(rows);
  const words = [];
  const at = (id) => {
    const word = slugOf.get(id);
    if (!word) return -1;
    if (!words.includes(word)) words.push(word);
    return words.indexOf(word);
  };
  return { words, at };
}
const types = dictionary(typeRows);
const colors = dictionary(colorRows);
const shapes = dictionary(shapeRows);
const eggGroups = dictionary(eggGroupRows);
const growths = dictionary(growthRows);

const columns = {
  names: [],
  t: [],
  color: [],
  shape: [],
  egg: [],
  growth: [],
  gender: [],
  hatch: [],
  capture: [],
  flags: [],
  from: [],
  chain: [],
  pal: [],
  height: [],
  weight: [],
  stats: [],
};

const number = (text) => (text === '' ? NaN : Number(text));
for (const [i, [id, row]] of species.entries()) {
  const [color, shape, growth, gender, hatch, capture, legendary, mythical, baby, from, chain] =
    row;
  const [name, height, weight] = forms.get(id) ?? [];
  const entry = {
    names: name,
    t: (typeIds.get(id) ?? []).map(types.at),
    color: colors.at(color),
    shape: shapes.at(shape),
    egg: (eggIds.get(id) ?? []).map(eggGroups.at),
    growth: growths.at(growth),
    gender: number(gender),
    hatch: number(hatch),
    capture: number(capture),
    flags: Number(legendary) + 2 * Number(mythical) + 4 * Number(baby),
    from: Number(from),
    chain: number(chain),
    pal: pal.get(id) ?? 0,
    height: number(height),
    weight: number(weight),
    stats: (stats.get(id) ?? []).map(Number),
  };
  const broken = Object.entries(entry).filter(([, v]) =>
    Array.isArray(v)
      ? !v.length || v.some((n) => !Number.isInteger(n) || n < 0)
      : typeof v === 'string'
        ? !v
        : !Number.isInteger(v),
  );
  // gender_rate -1 (genderless) is the one negative value.
  if (id !== i + 1 || broken.length || entry.t.length > 2 || entry.stats.length !== 6) {
    throw new Error(`gen-trait-index: unexpected data at #${id} (${broken.map(([k]) => k)})`);
  }
  if (entry.color < 0 || entry.shape < 0 || entry.growth < 0) {
    throw new Error(`gen-trait-index: unknown colour, shape or growth rate at #${id}`);
  }
  for (const [key, value] of Object.entries(entry)) columns[key].push(value);
}

const show = (i) =>
  [
    columns.names[i],
    (columns.t[i] ?? []).map((n) => types.words[n]).join('/'),
    colors.words[columns.color[i]],
    columns.from[i],
    (columns.stats[i] ?? []).join(' '),
  ].join(' ');
if (
  columns.names.length < 1025 ||
  types.words.length !== 18 ||
  colors.words.length !== 10 ||
  shapes.words.length !== 14 ||
  eggGroups.words.length !== 15 ||
  growths.words.length !== 6 ||
  show(0) !== 'bulbasaur grass/poison green 0 45 49 49 65 65 45' ||
  show(5) !== 'charizard fire/flying red 5 78 84 78 109 85 100'
) {
  throw new Error(`gen-trait-index: sanity check failed (${columns.names.length}, ${show(0)})`);
}

await writeData('traits.json', {
  v: 1,
  types: types.words,
  colors: colors.words,
  shapes: shapes.words,
  eggGroups: eggGroups.words,
  growths: growths.words,
  ...columns,
});
console.log(
  `${columns.names.length} species, ${columns.pal.filter(Boolean).length} with a Pal Park score`,
);
