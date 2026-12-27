/**
 * One-command acceptance run against the PRODUCTION build (what CI executes):
 *   1. serves dist/pokeverse-arena/browser
 *   2. every route x 7 viewports: no console/page errors, no horizontal overflow  (ui-shots)
 *   3. new game -> starter -> wild battle -> menu save                              (e2e-adventure)
 *   4. offline start through the service worker                                    (e2e-offline)
 *   5. Pokédex → detail, battle, team export and link, Squad Doctor, Damage
 *      Calculator, Forms Lab, type training, duel, command palette                (e2e-flows)
 *
 *   npm run build && npm run accept        # set PW_CHANNEL=chrome to use installed Chrome
 *
 * BASE_PATH=/pokeverse-arena/ tests a build made with that --base-href.
 *
 * The checks run side by side on machines with 8+ cores (ACCEPT_PARALLEL=0/1 overrides) and
 * print their output one after the other. A check that fails is run once more, alone, because the flows
 * talk to the public PokéAPI; doing everything again would take longer than CI allows.
 * Accessibility and the German scan are separate:
 *   node tools/with-dist.mjs tools/e2e-axe.mjs && node tools/with-dist.mjs tools/i18n-scan.mjs
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const PORT = process.env.ACCEPT_PORT ?? '4300';
const PARALLEL = process.env.ACCEPT_PARALLEL
  ? process.env.ACCEPT_PARALLEL !== '0'
  : availableParallelism() >= 8;
const path = (process.env.BASE_PATH ?? '').replace(/\/+$/, '');
const base = `http://localhost:${PORT}${path}`;
const server = spawn(process.execPath, ['tools/serve-dist.mjs', PORT], { stdio: 'ignore' });
for (let i = 0; i < 50; i++) {
  if (
    await fetch(`${base}/`).then(
      (r) => r.ok,
      () => false,
    )
  )
    break;
  await new Promise((r) => setTimeout(r, 100));
}

const CHECKS = [
  ['routes x viewports', 'tools/ui-shots.mjs', { SHOTS_BASE: base, SHOTS_LOCALE: 'en' }],
  ['adventure flow', 'tools/e2e-adventure.mjs', { SHOTS_BASE: base }],
  ['app flows', 'tools/e2e-flows.mjs', { SHOTS_BASE: base }],
  [
    'offline start',
    'tools/e2e-offline.mjs',
    { OFFLINE_BASE: `http://pv.localhost:${PORT}${path}` },
  ],
];

const run = ([name, file, env], isLast = false) =>
  new Promise((resolve) => {
    const started = Date.now();
    let out = '';
    const p = spawn(process.execPath, [file], { env: { ...process.env, ...env } });
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      const secs = Math.round((Date.now() - started) / 1000);
      console.log(`\n▶ ${name} (${secs} s)\n${out}`);
      // The log of a run needs a login on GitHub, its annotations do not.
      if (code !== 0 && process.env.GITHUB_ACTIONS) {
        const faults = out.split('\n').filter((line) => /✘|Error/.test(line));
        const text = (faults.length ? faults : out.trim().split('\n')).slice(-10).join('\n');
        const safe = text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
        console.log(`::${isLast ? 'error' : 'warning'} title=${name}::${safe}`);
      }
      resolve([name, code ?? 1]);
    });
  });

const results = [];
if (PARALLEL) results.push(...(await Promise.all(CHECKS.map((check) => run(check)))));
else for (const check of CHECKS) results.push(await run(check));
for (const [i, [name, code]] of results.entries()) {
  if (code === 0) continue;
  console.log(`\n↻ ${name} once more`);
  results[i] = await run(CHECKS[i], true);
}
server.kill();
console.log('\n===== ACCEPTANCE =====');
for (const [n, c] of results) console.log(`${c === 0 ? '✔' : '✘'} ${n}`);
process.exit(results.some(([, c]) => c !== 0) ? 1 : 0);
