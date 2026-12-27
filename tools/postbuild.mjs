/**
 * Post-build step (runs automatically after `npm run build`): stamps the service worker
 * with a build id and two precache lists:
 *  - PRECACHE: the app shell (every script/style index.html references, plus a few statics) —
 *    the install fails unless all of it arrives;
 *  - PRECACHE_LAZY: every other emitted chunk up to LAZY_MAX_BYTES (lazy routes, the German
 *    dictionary, feature code) — fetched best effort, so pages never visited still open
 *    offline. Bigger chunks (the PixiJS / Three.js engines) are cached on first use instead
 *    of costing every first-time visitor a few extra megabytes.
 * Music (rpg/music/*.opus) is in neither list; its own cache is named after the tracks' content,
 * so it survives deploys until a track changes.
 */
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/**
 * The German dictionary has to stay below it (306 kB in v3.11.1), or the app starts in English without a
 * network; the engines are above 450 kB. e2e-offline checks it.
 */
const LAZY_MAX_BYTES = 400_000;

const dir = fileURLToPath(new URL('../dist/pokeverse-arena/browser/', import.meta.url));
const html = await readFile(join(dir, 'index.html'), 'utf8');

// Relative script / stylesheet / modulepreload references in the built shell.
const refs = new Set();
for (const m of html.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css))"/g)) refs.add(m[1]);
const shell = [...refs, 'manifest.webmanifest', 'icon.svg', 'icon-192.png'];

const lazy = [];
const skipped = [];
for (const file of (await readdir(dir)).sort()) {
  if (!/\.(?:js|css)$/.test(file) || file === 'sw.js' || refs.has(file)) continue;
  const { size } = await stat(join(dir, file));
  if (size <= LAZY_MAX_BYTES) lazy.push(file);
  else skipped.push(`${file} (${Math.round(size / 1024)} kB)`);
}

const hash = createHash('sha1');
for (const f of [...refs, ...lazy].sort()) hash.update(await readFile(join(dir, f)));
hash.update(html);
const music = createHash('sha1');
const musicDir = join(dir, 'rpg', 'music');
for (const f of (await readdir(musicDir)).sort()) {
  music.update(f).update(await readFile(join(musicDir, f)));
}
const musicId = music.digest('hex').slice(0, 10);
hash.update(musicId);
// The worker itself too: a changed sw.js must never install into the running build's caches.
const swPath = join(dir, 'sw.js');
let sw = await readFile(swPath, 'utf8');
hash.update(sw);
const buildId = hash.digest('hex').slice(0, 10);
const stamps = [
  [/const BUILD_ID = '[^']*';/, `const BUILD_ID = '${buildId}';`],
  [/const MUSIC_ID = '[^']*';/, `const MUSIC_ID = '${musicId}';`],
  [/const PRECACHE = \[[^\]]*\];/, `const PRECACHE = ${JSON.stringify(shell)};`],
  [/const PRECACHE_LAZY = \[[^\]]*\];/, `const PRECACHE_LAZY = ${JSON.stringify(lazy)};`],
];
for (const [pattern, value] of stamps) {
  // Every placeholder must be stamped — a lost BUILD_ID would ship the shared cache name "dev".
  if (!pattern.test(sw)) throw new Error(`postbuild: placeholder ${pattern} not found in sw.js`);
  sw = sw.replace(pattern, value);
}
await writeFile(swPath, sw);
console.log(
  `sw.js stamped: build ${buildId}, ${shell.length} shell + ${lazy.length} lazy files precached` +
    (skipped.length ? `; cached on first use: ${skipped.join(', ')}` : ''),
);
