/** Small CSV helpers shared by the data generators (PokéAPI's public CSV exports). */
import { readFile } from 'node:fs/promises';

const CSV = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv';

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

/** The wanted columns of a CSV export, one array per row. `path` reads a local copy instead. */
export async function csvColumns(file, path, wanted) {
  let text;
  if (path) {
    text = await readFile(path, 'utf8');
  } else {
    const url = `${CSV}/${file}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`csv: ${url} answered ${res.status}`);
    text = await res.text();
  }
  const [header, ...rows] = parseCsv(text);
  const at = wanted.map((name) => {
    const i = header?.indexOf(name) ?? -1;
    if (i < 0) throw new Error(`csv: column "${name}" missing from ${file}`);
    return i;
  });
  return rows.map((r) => at.map((i) => (r[i] ?? '').trim()));
}
