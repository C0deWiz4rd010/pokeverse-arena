/**
 * Builds public/data/dex-index.json: `{ v, types, names, t }`. Index `id - 1` of `names` holds
 * the PokéAPI slug of the default form of National Dex #id and the same index of `t` its types,
 * as positions in `types`. Alternate forms (ids from 10001) are left out, as the Pokédex does
 * not list them; the generation follows from the dex number. The app reads this one file instead
 * of the species list and 18 type lists (core/api/dex-index.ts).
 *
 * Source: PokéAPI's public CSV exports.
 * Run after a new generation lands in PokéAPI:  node tools/gen-dex-index.mjs
 * Offline: pass local copies in this order — pokemon.csv pokemon_types.csv types.csv
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { csvColumns } from './lib/csv.mjs';

const OUT = fileURLToPath(new URL('../public/data/dex-index.json', import.meta.url));

const [pokemon, pokemonTypes, typeRows] = await Promise.all([
  csvColumns('pokemon.csv', process.argv[2], ['id', 'identifier']),
  csvColumns('pokemon_types.csv', process.argv[3], ['pokemon_id', 'type_id', 'slot']),
  csvColumns('types.csv', process.argv[4], ['id', 'identifier']),
]);

const species = pokemon
  .map(([id, slug]) => [Number(id), slug])
  .filter(([id]) => id >= 1 && id <= 10000)
  .sort((a, b) => a[0] - b[0]);

/** pokemon id → type slugs in slot order. */
const typeSlug = new Map(typeRows);
const typesOf = new Map();
for (const [id, typeId, slot] of pokemonTypes) {
  const list = typesOf.get(Number(id)) ?? [];
  list[Number(slot) - 1] = typeSlug.get(typeId);
  typesOf.set(Number(id), list);
}

const types = [];
const names = [];
const t = [];
for (const [i, [id, slug]] of species.entries()) {
  const own = (typesOf.get(id) ?? []).filter(Boolean);
  if (id !== i + 1 || !slug || own.length < 1 || own.length > 2) {
    throw new Error(`gen-dex-index: unexpected data at #${id} "${slug}" (${own.join('/')})`);
  }
  for (const type of own) if (!types.includes(type)) types.push(type);
  names.push(slug);
  t.push(own.map((type) => types.indexOf(type)));
}

const show = (i) => `${names[i]} ${(t[i] ?? []).map((n) => types[n]).join('/')}`;
if (
  names.length < 1025 ||
  types.length !== 18 ||
  show(0) !== 'bulbasaur grass/poison' ||
  show(5) !== 'charizard fire/flying'
) {
  throw new Error(`gen-dex-index: sanity check failed (${names.length} entries, ${show(0)})`);
}

await mkdir(fileURLToPath(new URL('../public/data/', import.meta.url)), { recursive: true });
await writeFile(OUT, `${JSON.stringify({ v: 1, types, names, t })}\n`);
console.log(`wrote public/data/dex-index.json: ${names.length} entries, ${types.length} types`);
