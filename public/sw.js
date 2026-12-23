/* PokéVerse Arena — service worker.
 *
 * Strategy:
 *  - Install: precache the app shell — index.html plus every script/style it references
 *    (PRECACHE). All of it must arrive, or the install fails and the previous version keeps
 *    serving (a half-cached build must never replace a working one). Then, best effort, the
 *    lazy route chunks and the German dictionary (PRECACHE_LAZY), so pages never visited
 *    still open offline. Both lists are injected at build time by tools/postbuild.mjs. The
 *    Pokédex and trait indexes (PRECACHE_DATA) are fetched best effort too; the larger
 *    genus and Pokédex texts are kept on first use like other same-origin files.
 *  - Updates: a new version installs in the background and *waits*. The app shows an
 *    "Update available" toast; accepting it posts SKIP_WAITING, the new worker activates and
 *    the page reloads. Nothing is swapped under a running tab.
 *  - Navigations: the app's document is served from this build's shell cache, so a deploy
 *    only shows up once its worker is accepted (index.html and chunks always match). The
 *    shell is written at install only. Other navigations go to the network first.
 *  - Hashed JS/CSS: cache-first (immutable — a new build has new file names), in a cache
 *    that is versioned per build so every deploy starts clean.
 *  - Music (rpg/music/*.opus): never precached; kept on first use in a small cache of its own
 *    (cache-first), which survives deploys until the tracks themselves change.
 *  - Other same-origin files (tilesets, icons): stale-while-revalidate in a stable cache.
 *  - Sprite / avatar CDNs: cache-first, size-capped. PokéAPI JSON is *not* cached here:
 *    the app's IndexedDB cache owns it (with a 7-day TTL and a "Refresh data" action).
 */

// Replaced at build time by tools/postbuild.mjs (the values below are the dev fallbacks).
const BUILD_ID = 'dev';
const MUSIC_ID = 'dev';
const PRECACHE = [];
const PRECACHE_LAZY = [];
// Unhashed data files the app needs offline even before it first asked for them under a worker.
const PRECACHE_DATA = [
  'data/dex-index.json',
  'data/traits.json',
  'data/forms.json',
  'data/team-data.json',
];

const SHELL_CACHE = `pv-shell-${BUILD_ID}`;
const ASSET_CACHE = `pv-assets-${BUILD_ID}`; // hashed chunks: tied to one build
const STATIC_CACHE = 'pv-static-v1'; // unhashed same-origin files: survive deploys
const DATA_CACHE = 'pv-data-v2'; // v2: no PokéAPI JSON any more (v1 is dropped on activate)
// Its own cache, so a few MB of loops can never push data or files out of the others.
const MUSIC_CACHE = `pv-music-${MUSIC_ID}`;
// Soft caps so a long-lived install can't grow without bound (oldest entries go first).
const MAX_DATA_ENTRIES = 800;
const MAX_ASSET_ENTRIES = 200;
const MAX_STATIC_ENTRIES = 120;
const MAX_MUSIC_ENTRIES = 16;
/** Trim a cache only every N writes — walking all keys on every write is wasteful. */
const TRIM_EVERY = 25;
const KEEP = new Set([SHELL_CACHE, ASSET_CACHE, STATIC_CACHE, DATA_CACHE, MUSIC_CACHE]);

/** Only these are ours — github.io shares one origin (and CacheStorage) between projects. */
const OWN_CACHE = /^pv-(?:shell|assets|static|data|music)-/;

const DATA_HOSTS = new Set(['raw.githubusercontent.com', 'api.dicebear.com']);
const HASHED = /-[A-Za-z0-9_-]{8}\.(?:js|css)$/;
const MUSIC = /\/rpg\/music\/[^/]+\.opus$/;

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  else if (type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', buildId: BUILD_ID });
});

async function precache() {
  const shell = await caches.open(SHELL_CACHE);
  const assets = await caches.open(ASSET_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  const put = async (path) => {
    const url = new URL(path, self.registration.scope).href;
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok) throw new Error(`precache failed: ${path} (${response.status})`);
    await (HASHED.test(path) ? assets : statics).put(url, response);
  };
  // Required: the shell document and everything it loads. Any failure rejects the install.
  const index = await fetch(new URL('./index.html', self.registration.scope).href, { cache: 'reload' });
  if (!index.ok) throw new Error(`precache failed: index.html (${index.status})`);
  await shell.put('./index.html', index);
  await Promise.all(PRECACHE.map(put));
  // Best effort: lazy routes, the German dictionary and the data indexes.
  await Promise.allSettled([...PRECACHE_LAZY, ...PRECACHE_DATA].map(put));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});

async function activate() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => OWN_CACHE.test(k) && !KEEP.has(k)).map((k) => caches.delete(k)));
  // The caches that survive deploys are trimmed here too: the write counter below is lost
  // whenever the browser stops the worker.
  await trim(await caches.open(DATA_CACHE), MAX_DATA_ENTRIES);
  await trim(await caches.open(STATIC_CACHE), MAX_STATIC_ENTRIES);
  await self.clients.claim();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // App navigations → this build's shell.
  if (request.mode === 'navigate') {
    event.respondWith(shell(request, url));
    return;
  }

  // Sprite / avatar CDNs → cache-first.
  if (DATA_HOSTS.has(url.hostname)) {
    event.respondWith(cacheFirst(request, DATA_CACHE, MAX_DATA_ENTRIES, fetchCacheable));
    return;
  }

  // Same-origin: hashed chunks are immutable (cache-first); everything else revalidates.
  if (url.origin === self.location.origin) {
    if (MUSIC.test(url.pathname)) {
      // A partial (206) answer cannot be cached: leave range requests to the network.
      if (!request.headers.has('range')) {
        event.respondWith(cacheFirst(request, MUSIC_CACHE, MAX_MUSIC_ENTRIES, fetch));
      }
    } else if (HASHED.test(url.pathname)) {
      event.respondWith(cacheFirst(request, ASSET_CACHE, MAX_ASSET_ENTRIES, fetch));
    } else {
      event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, MAX_STATIC_ENTRIES));
    }
  }
});

async function shell(request, url) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match('./index.html');
  const scope = new URL(self.registration.scope).pathname;
  if (cached && (url.pathname === scope || url.pathname === `${scope}index.html`)) return cached;
  // Another document, or the shell was evicted: ask the network, never store its answer.
  try {
    return await fetch(request);
  } catch {
    return cached || Response.error();
  }
}

const writes = new Map();
/** Evict the oldest entries (cache keys iterate in insertion order). */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

/** Trim on the first write of a worker's life and every TRIM_EVERY writes after. */
async function maybeTrim(cacheName, cache, max) {
  const n = (writes.get(cacheName) || 0) + 1;
  writes.set(cacheName, n);
  if (n % TRIM_EVERY === 1) await trim(cache, max);
}

/**
 * Third-party images are requested in no-cors mode, which yields *opaque*
 * responses: browsers pad each to several MB of quota, so a few hundred sprites
 * exhaust storage. These hosts all send CORS headers, so refetch with CORS and
 * cache a real, correctly sized response; fall back to the original request.
 */
async function fetchCacheable(request) {
  if (request.mode === 'no-cors') {
    try {
      const response = await fetch(new Request(request.url, { mode: 'cors', credentials: 'omit' }));
      if (response.ok) return response;
    } catch {
      /* fall through to the plain request */
    }
  }
  return fetch(request);
}

async function cacheFirst(request, cacheName, max, load) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await load(request);
    // Opaque responses are served but never stored (see fetchCacheable).
    if (response.ok && response.status !== 206) {
      cache.put(request, response.clone()).then(() => maybeTrim(cacheName, cache, max), () => undefined);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) {
        cache.put(request, response.clone()).then(() => maybeTrim(cacheName, cache, max), () => undefined);
      }
      return response;
    })
    .catch(() => cached || Response.error());
  return cached || network;
}
