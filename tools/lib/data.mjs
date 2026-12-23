/** Where the data generators put their files: public/data, one minified line per file. */
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DIR = new URL('../../public/data/', import.meta.url);

/** Write `value` as public/data/`name` and report its size as the server will send it. */
export async function writeData(name, value) {
  const json = `${JSON.stringify(value)}\n`;
  await mkdir(fileURLToPath(DIR), { recursive: true });
  await writeFile(fileURLToPath(new URL(name, DIR)), json);
  const kb = (n) => `${(n / 1000).toFixed(1)} kB`;
  console.log(
    `wrote public/data/${name}: ${kb(Buffer.byteLength(json))}, ${kb(gzipSync(json, { level: 9 }).length)} gzip`,
  );
}
