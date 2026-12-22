/**
 * Builds public/data/species-names-de.json: the German name of every Pokémon species, as one
 * compact JSON array where index `id - 1` holds the name of National Dex #id ("" when PokéAPI has
 * none). The app fetches it lazily, only while the UI is German (core/api/species-names.ts), so
 * the Pokédex shows and searches "Glurak" without 1,025 species requests at runtime.
 *
 * Source: PokéAPI's public CSV export (local_language_id 6 = German).
 * Run after a new generation lands in PokéAPI:  node tools/gen-species-names.mjs
 * Offline / from a local copy:                  node tools/gen-species-names.mjs path/to/file.csv
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SOURCE =
  'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv';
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

async function readSource(arg) {
  if (arg) return readFile(arg, 'utf8');
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`gen-species-names: ${SOURCE} answered ${res.status}`);
  return res.text();
}

const [header, ...rows] = parseCsv(await readSource(process.argv[2]));
const col = (name) => {
  const i = header?.indexOf(name) ?? -1;
  if (i < 0) throw new Error(`gen-species-names: column "${name}" missing from the CSV`);
  return i;
};
const idCol = col('pokemon_species_id');
const langCol = col('local_language_id');
const nameCol = col('name');

const names = [];
for (const r of rows) {
  if (r[langCol] !== GERMAN) continue;
  const id = Number(r[idCol]);
  const name = (r[nameCol] ?? '').trim();
  if (Number.isInteger(id) && id > 0 && name) names[id - 1] = name;
}
const list = Array.from(names, (n) => n ?? '');
if (list.length < 1000 || list[5] !== 'Glurak') {
  throw new Error(`gen-species-names: unexpected data (${list.length} names, #6 = "${list[5]}")`);
}

await mkdir(fileURLToPath(new URL('../public/data/', import.meta.url)), { recursive: true });
await writeFile(OUT, `${JSON.stringify(list)}\n`);
const missing = list.filter((n) => !n).length;
console.log(
  `wrote public/data/species-names-de.json: ${list.length} species` +
    (missing ? `, ${missing} without a German name` : ''),
);
