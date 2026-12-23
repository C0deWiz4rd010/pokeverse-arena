/**
 * Builds public/data/species-names-de.json: `{ de, slugs, moves, abilities, forms }`. In the first two,
 * index `id - 1` holds the German name ("" when PokéAPI has none) and the PokéAPI slug of the
 * default form of National Dex #id; `moves`, `abilities` and `forms` map a slug to its German name. The app
 * fetches it lazily, only while the UI is German (core/api/species-names.ts), so the Pokédex shows
 * and searches "Glurak" without 1,025 species requests at runtime.
 *
 * Source: PokéAPI's public CSV exports (local_language_id 6 = German).
 * Run after a new generation lands in PokéAPI:  node tools/gen-species-names.mjs
 * Offline: pass local copies in this order — species_names.csv pokemon.csv move_names.csv
 * moves.csv ability_names.csv abilities.csv pokemon_forms.csv pokemon_form_names.csv
 * pokemon_types.csv pokemon_stats.csv pokemon_abilities.csv
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { germanFormName, keptForms } from './lib/form-names.mjs';

const CSV = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';
const GERMAN = '6';
const OUT = fileURLToPath(new URL('../public/data/species-names-de.json', import.meta.url));

/** Split CSV text into rows of fields (RFC 4180: quoted fields, "" escapes, CRLF or LF). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function readSource(file, arg) {
  if (arg) return readFile(arg, 'utf8');
  const url = `${CSV}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`gen-species-names: ${url} answered ${res.status}`);
  return res.text();
}

/** The wanted columns of a CSV, one array per row. */
async function columns(file, arg, wanted) {
  const [header, ...rows] = parseCsv(await readSource(file, arg));
  const at = wanted.map((name) => {
    const i = header?.indexOf(name) ?? -1;
    if (i < 0) throw new Error(`gen-species-names: column "${name}" missing from ${file}`);
    return i;
  });
  return rows.map((r) => at.map((i) => (r[i] ?? '').trim()));
}

const [
  names,
  pokemon,
  moveNames,
  moves,
  abilityNames,
  abilities,
  formRows,
  formNames,
  typeRows,
  statRows,
  abilityRows,
] = await Promise.all([
  columns('pokemon_species_names.csv', process.argv[2], [
    'pokemon_species_id',
    'local_language_id',
    'name',
  ]),
  columns('pokemon.csv', process.argv[3], ['id', 'identifier', 'species_id', 'is_default']),
  columns('move_names.csv', process.argv[4], ['move_id', 'local_language_id', 'name']),
  columns('moves.csv', process.argv[5], ['id', 'identifier']),
  columns('ability_names.csv', process.argv[6], ['ability_id', 'local_language_id', 'name']),
  columns('abilities.csv', process.argv[7], ['id', 'identifier']),
  columns('pokemon_forms.csv', process.argv[8], ['id', 'pokemon_id', 'is_default']),
  columns('pokemon_form_names.csv', process.argv[9], [
    'pokemon_form_id',
    'local_language_id',
    'pokemon_name',
  ]),
  columns('pokemon_types.csv', process.argv[10], ['pokemon_id', 'type_id', 'slot']),
  columns('pokemon_stats.csv', process.argv[11], ['pokemon_id', 'stat_id', 'base_stat']),
  columns('pokemon_abilities.csv', process.argv[12], [
    'pokemon_id',
    'ability_id',
    'is_hidden',
    'slot',
  ]),
]);

const de = [];
for (const [id, lang, name] of names) if (lang === GERMAN && name) de[Number(id) - 1] = name;
const slugs = [];
for (const [id, slug] of pokemon) if (Number(id) <= de.length) slugs[Number(id) - 1] = slug;

/** slug → German name; ids from 10001 up belong to the spin-off games. */
function bySlug(rows, identifiers) {
  const slugOf = new Map(identifiers);
  const result = {};
  for (const [id, lang, name] of rows) {
    const slug = slugOf.get(id);
    if (lang === GERMAN && name && slug && Number(id) < 10000) result[slug] = name;
  }
  return result;
}
const deMoves = bySlug(moveNames, moves);
const deAbilities = bySlug(abilityNames, abilities);

const defaultForm = new Map(formRows.filter((f) => f[2] === '1').map((f) => [f[1], f[0]]));
const fullName = new Map(
  formNames.filter((f) => f[1] === GERMAN).map(([id, , name]) => [id, name]),
);
const forms = {};
for (const [id, slug, speciesId] of keptForms(pokemon, typeRows, statRows, abilityRows).kept) {
  const name = germanFormName(slug, fullName.get(defaultForm.get(id)), de[Number(speciesId) - 1]);
  if (!name) throw new Error(`gen-species-names: no German name for ${slug}`);
  forms[slug] = name;
}

const out = {
  de: Array.from(de, (n) => n ?? ''),
  slugs: Array.from({ length: de.length }, (_, i) => slugs[i] ?? ''),
  moves: deMoves,
  abilities: deAbilities,
  forms,
};
if (de.length < 1000 || de[5] !== 'Glurak' || slugs[5] !== 'charizard' || out.slugs.includes('')) {
  throw new Error(`gen-species-names: unexpected data (${de.length} names, #6 = "${de[5]}")`);
}
if (
  deMoves['flamethrower'] !== 'Flammenwurf' ||
  deAbilities['blaze'] !== 'Großbrand' ||
  !forms['charizard-mega-x']?.startsWith('Mega-Glurak')
) {
  throw new Error('gen-species-names: unexpected move, ability or form data');
}

await mkdir(fileURLToPath(new URL('../public/data/', import.meta.url)), { recursive: true });
await writeFile(OUT, `${JSON.stringify(out)}\n`);
const missing = out.de.filter((n) => !n).length;
console.log(
  `wrote public/data/species-names-de.json: ${out.de.length} species, ${Object.keys(deMoves).length} moves, ${Object.keys(deAbilities).length} abilities, ${Object.keys(forms).length} forms` +
    (missing ? `, ${missing} without a German name` : ''),
);
