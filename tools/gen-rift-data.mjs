/**
 * Builds src/app/game/rift/data/rift-data.json: moves, base stats and types for Rift Hunter
 * (docs/rift-contract.md, section 4), and rift-learns.json, which proves that the moves were checked.
 * Who takes part and with which moves is in kits.ts beside them.
 *
 *   moves     slug → RawMove without its slug; priority 0, hits100 100, drain 0 and chance 0 are left out
 *   species   dex number → types and base stats (HP, Attack, Defense, Sp. Atk, Sp. Def, Speed)
 *
 * rift-learns.json: dex number of every playable Pokémon → its moves, found in the learnset. Only a
 * spec reads it, so it is a file of its own that no player loads.
 *
 * A kit is only accepted when the Pokémon can learn all four moves in ONE of the games below, by
 * level, egg, tutor or machine. These are the main games from Gen VI to Scarlet and Violet. They are
 * finished, so their learnsets no longer change. Let's Go, Legends and Champions have rules of their
 * own and do not count.
 *
 * Source: PokéAPI's public CSV exports (pokemon_moves.csv has 11 MB).
 * Run after every change of kits.ts:  node tools/gen-rift-data.mjs
 * Offline: pass local copies in this order — pokemon_species.csv pokemon_types.csv types.csv
 * pokemon_stats.csv moves.csv move_meta.csv move_meta_ailments.csv version_groups.csv
 * pokemon_move_methods.csv pokemon_moves.csv
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BOSSES, FOES, KITS } from '../src/app/game/rift/data/kits.ts';
import { csvColumns } from './lib/csv.mjs';

const OUT = new URL('../src/app/game/rift/data/rift-data.json', import.meta.url);
const OUT_LEARNS = new URL('../src/app/game/rift/data/rift-learns.json', import.meta.url);
const MAX_BYTES = 12_000;

const GAMES = [
  'x-y',
  'omega-ruby-alpha-sapphire',
  'sun-moon',
  'ultra-sun-ultra-moon',
  'sword-shield',
  'brilliant-diamond-shining-pearl',
  'scarlet-violet',
];
const METHODS = ['level-up', 'egg', 'tutor', 'machine'];

const AILMENTS = ['burn', 'poison', 'paralysis', 'freeze', 'sleep', 'confusion'];
/** PokéAPI files these under plain poison. */
const BADLY_POISONS = ['toxic', 'poison-fang'];

const fail = (why) => {
  throw new Error(`gen-rift-data: ${why}`);
};

const [
  speciesRows,
  pokemonTypes,
  typeRows,
  statRows,
  moveRows,
  metaRows,
  ailmentRows,
  groupRows,
  methodRows,
  learnRows,
] = await Promise.all([
  csvColumns('pokemon_species.csv', process.argv[2], ['id', 'identifier']),
  csvColumns('pokemon_types.csv', process.argv[3], ['pokemon_id', 'type_id', 'slot']),
  csvColumns('types.csv', process.argv[4], ['id', 'identifier']),
  csvColumns('pokemon_stats.csv', process.argv[5], ['pokemon_id', 'stat_id', 'base_stat']),
  csvColumns('moves.csv', process.argv[6], [
    'id',
    'identifier',
    'type_id',
    'power',
    'accuracy',
    'priority',
    'damage_class_id',
  ]),
  csvColumns('move_meta.csv', process.argv[7], [
    'move_id',
    'meta_ailment_id',
    'ailment_chance',
    'min_hits',
    'max_hits',
    'drain',
  ]),
  csvColumns('move_meta_ailments.csv', process.argv[8], ['id', 'identifier']),
  csvColumns('version_groups.csv', process.argv[9], ['id', 'identifier']),
  csvColumns('pokemon_move_methods.csv', process.argv[10], ['id', 'identifier']),
  csvColumns('pokemon_moves.csv', process.argv[11], [
    'pokemon_id',
    'version_group_id',
    'move_id',
    'pokemon_move_method_id',
  ]),
]);

/** The ids of the wanted slugs, all of which must exist. */
const idsOf = (rows, slugs, what) => {
  const ids = new Map(rows.map(([id, slug]) => [slug, id]));
  return slugs.map((slug) => ids.get(slug) ?? fail(`unknown ${what} "${slug}"`));
};

/* ---------------------------------------------------------------------- moves */

const typeSlug = new Map(typeRows);
const ailmentSlug = new Map(ailmentRows);
const moveOf = new Map(moveRows.map((row) => [row[1], row]));
const metaOf = new Map(metaRows.map((row) => [row[0], row]));

/** Mean number of hits × 100. Two to five hits: 35, 35, 15 and 15 percent since Gen V. */
function meanHits(slug, min, max) {
  if (min === '' && max === '') return 100;
  if (min === max) return Number(min) * 100;
  if (min === '2' && max === '5') return 310;
  return fail(`"${slug}" hits ${min} to ${max} times, its mean is not known here`);
}

function rawMove(slug) {
  const [id, , typeId, powerText, accuracy, priority, damageClass] =
    moveOf.get(slug) ?? fail(`unknown move "${slug}"`);
  const [, ailmentId, chanceText, min, max, drain] = metaOf.get(id) ?? fail(`no meta for ${slug}`);
  const status = damageClass === '1';
  const power = Number(powerText);
  if (!status && power < 1) fail(`"${slug}" has no fixed power`);

  const named = ailmentSlug.get(ailmentId);
  const known = AILMENTS.includes(named);
  if (status && !known) fail(`"${slug}" does neither damage nor a known status`);
  const ailment = BADLY_POISONS.includes(slug) ? 'toxic' : named;
  // Moves that do nothing else have no chance of their own in the export: they always work.
  const chance = status ? 100 : Number(chanceText);
  const hits100 = meanHits(slug, min, max);
  return {
    type: typeSlug.get(typeId),
    special: damageClass === '3',
    power,
    // Empty for moves that never miss.
    accuracy: Number(accuracy),
    ...(Number(priority) && { priority: Number(priority) }),
    ...(hits100 !== 100 && { hits100 }),
    ...(Number(drain) && { drain: Number(drain) }),
    ...(known && chance > 0 && { ailment, chance }),
  };
}

const slugs = [...new Set(KITS.flatMap((kit) => kit.moves.map(([slug]) => slug)))].sort();
const moves = slugs.map((slug) => [slug, rawMove(slug)]);

/* -------------------------------------------------------------------- species */

const cast = [...KITS, ...FOES, ...BOSSES];
if (new Set(cast.map((c) => c.species)).size !== cast.length) fail('a species appears twice');
const speciesSlug = new Map(speciesRows);

/** Pokémon id → list by slot (types) or stat id (stats), both counted from 1. */
const listsOf = (rows, value) => {
  const lists = new Map();
  for (const [id, a, b] of rows) {
    const [at, v] = value(a, b);
    const list = lists.get(id) ?? [];
    list[Number(at) - 1] = v;
    lists.set(id, list);
  }
  return lists;
};
const typesOf = listsOf(pokemonTypes, (typeId, slot) => [slot, typeSlug.get(typeId)]);
const statsOf = listsOf(statRows, (statId, base) => [statId, Number(base)]);

const games = idsOf(groupRows, GAMES, 'game');
const methods = new Set(idsOf(methodRows, METHODS, 'way to learn'));
const playable = new Set(KITS.map((kit) => String(kit.species)));
/** "pokemon:game" → ids of the moves it can learn there. */
const learnset = new Map();
for (const [pokemon, game, move, method] of learnRows) {
  if (!playable.has(pokemon) || !methods.has(method) || !games.includes(game)) continue;
  const key = `${pokemon}:${game}`;
  learnset.set(key, (learnset.get(key) ?? new Set()).add(move));
}

/** The moves of a kit, after checking that one game teaches all of them. */
function learned({ species, slug, moves: wanted }) {
  const missing = games.map((game) =>
    wanted
      .map(([move]) => move)
      .filter((move) => !learnset.get(`${species}:${game}`)?.has(moveOf.get(move)[0])),
  );
  if (missing.every((list) => list.length > 0)) {
    const detail = GAMES.map((game, i) => `  ${game}: not ${missing[i].join(', ')}`).join('\n');
    fail(`${slug} cannot learn all its moves in one game\n${detail}`);
  }
  return wanted.map(([move]) => move);
}

const species = cast
  .toSorted((a, b) => a.species - b.species)
  .map((entry) => {
    const id = String(entry.species);
    if (speciesSlug.get(id) !== entry.slug) fail(`#${id} is not "${entry.slug}"`);
    // The first form of a species has the same id as the species.
    const types = typesOf.get(id);
    const stats = statsOf.get(id);
    if (!types?.length || stats?.length !== 6) fail(`no types or stats for ${entry.slug}`);
    return [id, { types, stats }];
  });

const learns = KITS.toSorted((a, b) => a.species - b.species).map((kit) => [
  String(kit.species),
  learned(kit),
]);

/* ---------------------------------------------------------------------- files */

/** One entry per line, so that a change shows as one line. */
const block = (entries) =>
  entries.map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`).join(',\n');
const json = `{"moves":{\n${block(moves)}\n},"species":{\n${block(species)}\n}}\n`;
const bytes = Buffer.byteLength(json);
if (bytes > MAX_BYTES) fail(`${bytes} bytes, at most ${MAX_BYTES} are allowed`);

await writeFile(fileURLToPath(OUT), json);
await writeFile(fileURLToPath(OUT_LEARNS), `{\n${block(learns)}\n}\n`);
console.log(`${moves.length} moves, ${species.length} species, ${bytes} bytes`);
