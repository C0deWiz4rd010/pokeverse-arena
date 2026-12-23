/**
 * Builds public/data/team-data.json: `{ v, types, species, forms, moves, abilities }`, the ids and
 * slugs the team link and the team text look names up in (core/api/team-data.ts).
 *
 *   species    pokemon_species slug, index = dex number - 1 ("landorus")
 *   forms      [id, slug, dex number, positions in `types` in slot order], ids from 10001
 *   moves      [id, slug]
 *   abilities  [id, slug], main series only
 *
 * The names and types of the default forms are not repeated here: they are in dex-index.json.
 * Every id must fit the field widths of the team link (game/team/team-code.ts); this file fails
 * when one no longer does, because then the link needs a new version.
 *
 * Source: PokéAPI's public CSV exports.
 * Run after a new generation lands in PokéAPI:  node tools/gen-team-data.mjs
 * Offline: pass local copies in this order — pokemon.csv pokemon_species.csv pokemon_types.csv
 * types.csv moves.csv abilities.csv
 */
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';

const FORM_BASE = 10000;

const [pokemon, speciesRows, pokemonTypes, typeRows, moveRows, abilityRows] = await Promise.all([
  csvColumns('pokemon.csv', process.argv[2], ['id', 'identifier', 'species_id']),
  csvColumns('pokemon_species.csv', process.argv[3], ['id', 'identifier']),
  csvColumns('pokemon_types.csv', process.argv[4], ['pokemon_id', 'type_id', 'slot']),
  csvColumns('types.csv', process.argv[5], ['id', 'identifier']),
  csvColumns('moves.csv', process.argv[6], ['id', 'identifier']),
  csvColumns('abilities.csv', process.argv[7], ['id', 'identifier', 'is_main_series']),
]);

const fail = (why) => {
  throw new Error(`gen-team-data: ${why}`);
};
const byId = (a, b) => a[0] - b[0];
const refs = (rows, keep) =>
  rows
    .map(([id, slug, ...rest]) => [Number(id), slug, ...rest])
    .filter(keep)
    .map(([id, slug]) => [id, slug])
    .sort(byId);

const species = refs(speciesRows, () => true).map(([id, slug], i) =>
  id === i + 1 ? slug : fail(`species #${id} is out of order`),
);

/** pokemon id → type slugs in slot order. */
const typeSlug = new Map(typeRows);
const typesOf = new Map();
for (const [id, typeId, slot] of pokemonTypes) {
  const list = typesOf.get(Number(id)) ?? [];
  list[Number(slot) - 1] = typeSlug.get(typeId);
  typesOf.set(Number(id), list);
}

const types = [];
const forms = pokemon
  .map(([id, slug, dex]) => [Number(id), slug, Number(dex)])
  .filter(([id]) => id > FORM_BASE)
  .sort(byId)
  .map(([id, slug, dex]) => {
    const own = (typesOf.get(id) ?? []).filter(Boolean);
    if (own.length < 1 || own.length > 2) fail(`form ${id} "${slug}" has ${own.length} types`);
    for (const type of own) if (!types.includes(type)) types.push(type);
    return [id, slug, dex, own.map((type) => types.indexOf(type))];
  });

// Ids from 10000 are Shadow moves (GameCube only); no Pokémon learns them here.
const moves = refs(moveRows, ([id]) => id < FORM_BASE);
const abilities = refs(abilityRows, ([, , main]) => main === '1');

const top = (list) => Math.max(...list.map(([id]) => id));
if (species.length < 1025 || forms.length < 326 || moves.length < 920 || abilities.length < 310)
  fail(
    `too few rows (${species.length}/${forms.length}/${moves.length}/${abilities.length})`,
  );
if (types.length > 18) fail(`unexpected types ${types.join(', ')}`);
if (species.length >= 2 ** 11 || top(forms) - FORM_BASE >= 2 ** 11) fail('ids outgrew 11 bits');
if (top(moves) >= 2 ** 11) fail('move ids outgrew 11 bits');
if (top(abilities) >= 2 ** 10) fail('ability ids outgrew 10 bits');
for (const list of [species, ...[forms, moves, abilities].map((l) => l.map(([, slug]) => slug))]) {
  if (list.some((slug) => !/^[a-z0-9-]+$/.test(slug))) fail('a slug has unexpected characters');
  if (new Set(list).size !== list.length) fail('a slug appears twice');
}
const mega = forms.find(([id]) => id === 10034);
if (mega?.[1] !== 'charizard-mega-x' || mega[2] !== 6 || mega[3].length !== 2)
  fail('sanity check failed for charizard-mega-x');

await writeData('team-data.json', { v: 1, types, species, forms, moves, abilities });
console.log(
  `${species.length} species, ${forms.length} forms, ${moves.length} moves, ${abilities.length} abilities`,
);
