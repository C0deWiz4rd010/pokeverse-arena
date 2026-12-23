/**
 * Builds public/data/{genus,flavor}-{en,de}.json: `{ v, text }`, index `id - 1` holding the genus
 * ("Seed Pokémon") or one Pokédex text of National Dex #id, "" when PokéAPI has none. The app
 * loads one language, only when a mode asks for it (core/api/dex-texts.ts). The texts may name
 * the species; whoever must hide that masks it at runtime.
 *
 * Source: PokéAPI's public CSV exports (local_language_id 6 = German, 9 = English).
 * Run after a new generation lands in PokéAPI:  node tools/gen-dex-texts.mjs
 * Offline: pass local copies in this order — pokemon_species_names.csv
 * pokemon_species_flavor_text.csv
 */
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';
import { cleanText, isClean, pickText } from './lib/dex-text.mjs';

const LANGUAGES = { en: '9', de: '6' };

const [nameRows, flavorRows] = await Promise.all([
  csvColumns('pokemon_species_names.csv', process.argv[2], [
    'pokemon_species_id',
    'local_language_id',
    'name',
    'genus',
  ]),
  csvColumns('pokemon_species_flavor_text.csv', process.argv[3], [
    'species_id',
    'version_id',
    'language_id',
    'flavor_text',
  ]),
]);

const count = Math.max(...nameRows.map(([id]) => Number(id)));

for (const [lang, code] of Object.entries(LANGUAGES)) {
  const names = Array(count).fill('');
  const genus = Array(count).fill('');
  for (const [id, language, name, kind] of nameRows) {
    if (language !== code) continue;
    names[id - 1] = name;
    genus[id - 1] = kind.replace(/\s+/g, ' ');
  }
  const entries = Array.from({ length: count }, () => []);
  for (const [id, version, language, raw] of flavorRows) {
    const text = language === code ? cleanText(raw, lang) : '';
    if (text) entries[id - 1]?.push({ version: Number(version), text });
  }
  const flavor = entries.map(pickText);

  const missing = (list) => list.filter((text) => !text).length;
  const broken = flavor.filter((text) =>
    /[\n\r\f\t\u00ad]| {2}|\p{L}- (?!(?:and|or|und|oder|bzw|wie|als|sowie|noch|bis)\b)\p{L}/u.test(
      text,
    ),
  ).length;
  if (count < 1025 || missing(genus) > 25 || missing(flavor) > 25 || broken) {
    throw new Error(
      `gen-dex-texts: sanity check failed (${lang}: ${count} species, ${missing(genus)} without genus, ${missing(flavor)} without text, ${broken} broken)`,
    );
  }
  const first = lang === 'de' ? 'Samen-Pokémon' : 'Seed Pokémon';
  if (genus[0] !== first || !flavor[0] || !flavor[count - 1]) {
    throw new Error(`gen-dex-texts: unexpected data (${lang}, #1 = "${genus[0]}")`);
  }

  await writeData(`genus-${lang}.json`, { v: 1, text: genus });
  await writeData(`flavor-${lang}.json`, { v: 1, text: flavor });

  const naming = flavor.filter(
    (text, i) => names[i] && text.toLowerCase().includes(names[i].toLowerCase()),
  ).length;
  const lengths = flavor.filter(Boolean).map((text) => text.length);
  console.log(
    `${lang}: ${missing(genus)} without genus, ${missing(flavor)} without text, ` +
      `${lengths.filter((n) => n < 60).length} under 60 and ${lengths.filter((n) => n > 220).length} over 220 characters, ` +
      `${flavor.filter((text) => !isClean(text)).length} with capitals, ${naming} name their species`,
  );
}
