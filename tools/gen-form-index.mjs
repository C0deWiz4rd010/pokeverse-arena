/**
 * Builds public/data/forms.json: the alternate forms (Megas, regional and other real forms) and
 * the default form they are compared with, so the Forms Lab and the Squad Doctor work without
 * asking PokéAPI (core/api/form-index.ts). One column per trait; a species' default form comes
 * first, then its forms. `of` points into `species`, `a` holds `2 * ability + hidden`, types and
 * abilities are positions in the word lists. Which forms count: tools/lib/form-names.mjs.
 *
 * Source: PokéAPI's public CSV exports.
 * Run after new forms land in PokéAPI:  node tools/gen-form-index.mjs
 * Offline: pass local copies in the order of the `FILES` list below.
 */
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';
import { FORM_SOURCES, germanFormName, keptForms } from './lib/form-names.mjs';

const FILES = [
  ...FORM_SOURCES,
  ['pokemon_species.csv', ['id', 'identifier']],
  ['pokemon_species_names.csv', ['pokemon_species_id', 'local_language_id', 'name']],
  ['types.csv', ['id', 'identifier']],
  ['abilities.csv', ['id', 'identifier']],
];

const [
  pokemon,
  formRows,
  formNames,
  typeRows,
  statRows,
  abilityRows,
  speciesRows,
  speciesNames,
  typeWords,
  abilityWords,
] = await Promise.all(
  FILES.map(([file, wanted], i) => csvColumns(file, process.argv[2 + i], wanted)),
);

const GERMAN = '6';
const ENGLISH = '9';
const KINDS = ['base', 'mega', 'primal', 'regional', 'other'];
const REGIONS = ['', 'alola', 'galar', 'hisui', 'paldea'];

const { kept, traits } = keptForms(pokemon, typeRows, statRows, abilityRows);
const typeSlug = new Map(typeWords);
const abilitySlug = new Map(abilityWords);
const speciesSlug = new Map(speciesRows);
const speciesName = new Map(speciesNames.map(([id, lang, name]) => [`${id}/${lang}`, name]));
const defaultForm = new Map(formRows.filter((f) => f[2] === '1').map((f) => [f[1], f]));
const fullName = new Map(formNames.map(([id, lang, , name]) => [`${id}/${lang}`, name]));
const defaults = new Map(pokemon.filter((p) => p[3] === '1').map((p) => [p[2], p]));

const types = [];
const abilities = [];
const position = (list, word) => {
  if (!word) throw new Error('gen-form-index: unknown type or ability');
  if (!list.includes(word)) list.push(word);
  return list.indexOf(word);
};

const species = [];
const columns = Object.fromEntries(
  ['of', 'id', 'slug', 'de', 'en', 'kind', 'region', 'battle', 't', 's', 'a', 'h', 'w'].map((k) => [
    k,
    [],
  ]),
);
const seenNames = new Set();

function push(row, of, entry) {
  const [id, slug, , , height, weight] = row;
  const own = {
    of,
    id: Number(id),
    slug,
    ...entry,
    t: (traits.types.get(id) ?? []).map(([type]) => position(types, typeSlug.get(type))),
    s: (traits.stats.get(id) ?? []).map(([, value]) => Number(value)),
    a: (traits.abilities.get(id) ?? []).map(
      ([ability, hidden]) =>
        2 * position(abilities, abilitySlug.get(ability)) + (hidden === '1' ? 1 : 0),
    ),
    h: Number(height),
    w: Number(weight),
  };
  if (!own.de || !own.en) throw new Error(`gen-form-index: no name for ${slug}`);
  if (own.t.length < 1 || own.t.length > 2 || own.s.length !== 6 || own.id > 10400) {
    throw new Error(`gen-form-index: unexpected data for ${slug}`);
  }
  for (const key of [`de ${own.de}`, `en ${own.en}`]) {
    if (seenNames.has(key)) throw new Error(`gen-form-index: two forms are called "${key}"`);
    seenNames.add(key);
  }
  for (const [key, list] of Object.entries(columns)) list.push(own[key]);
}

const speciesIds = [...new Set(kept.map((p) => Number(p[2])))].sort((a, b) => a - b);
for (const [of, number] of speciesIds.entries()) {
  const id = String(number);
  species.push([number, speciesSlug.get(id)]);
  const de = speciesName.get(`${id}/${GERMAN}`);
  push(defaults.get(id), of, {
    de,
    en: speciesName.get(`${id}/${ENGLISH}`),
    kind: 0,
    region: 0,
    battle: 0,
  });
  for (const row of kept.filter((p) => p[2] === id)) {
    const [pokemonId, slug] = row;
    const [formId, , , isMega, battleOnly] = defaultForm.get(pokemonId) ?? [];
    const region = REGIONS.findIndex((r) => r && slug.includes(`-${r}`));
    const kind =
      isMega === '1'
        ? 'mega'
        : /-primal$/.test(slug)
          ? 'primal'
          : region > 0
            ? 'regional'
            : 'other';
    push(row, of, {
      de: germanFormName(slug, fullName.get(`${formId}/${GERMAN}`), de),
      en: fullName.get(`${formId}/${ENGLISH}`),
      kind: KINDS.indexOf(kind),
      region: Math.max(0, region),
      battle: battleOnly === '1' ? 1 : 0,
    });
  }
}

const x = columns.slug.indexOf('charizard-mega-x');
if (
  kept.length < 200 ||
  x < 0 ||
  columns.t[x].map((n) => types[n]).join('/') !== 'fire/dragon' ||
  columns.s[x].reduce((a, b) => a + b, 0) !== 634 ||
  columns.kind[x] !== KINDS.indexOf('mega')
) {
  throw new Error(`gen-form-index: sanity check failed (${kept.length} forms)`);
}

await writeData('forms.json', { v: 1, types, abilities, species, ...columns });
console.log(`${kept.length} forms of ${species.length} species`);
