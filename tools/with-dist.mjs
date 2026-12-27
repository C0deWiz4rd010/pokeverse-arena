/**
 * Runs one browser script against the production build: serves dist/, passes SHOTS_BASE on and
 * stops the server afterwards. The exit code is the script's.
 *
 *   npm run build && node tools/with-dist.mjs tools/e2e-axe.mjs "#/battle"
 *
 * Env: DIST_PORT (default: any free port), BASE_PATH (see serve-dist.mjs), plus the script's own.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { annotate } from './lib/annotate.mjs';

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('usage: node tools/with-dist.mjs <script.mjs> [args]');
  process.exit(2);
}
const port = process.env.DIST_PORT ?? (await freePort());
const base = `http://localhost:${port}${(process.env.BASE_PATH ?? '').replace(/\/+$/, '')}`;
const server = spawn(process.execPath, ['tools/serve-dist.mjs', String(port)], { stdio: 'ignore' });
let up = false;
for (let i = 0; i < 50 && !up; i++) {
  up = await fetch(`${base}/`).then(
    (r) => r.ok,
    () => false,
  );
  if (!up) await new Promise((r) => setTimeout(r, 100));
}
if (!up) {
  console.error(`✘ ${base}/ does not answer — is there a build in dist/?`);
  server.kill();
  process.exit(1);
}
const child = spawn(process.execPath, [script, ...args], {
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env, SHOTS_BASE: base },
});
let output = '';
for (const stream of ['stdout', 'stderr'])
  child[stream].setEncoding('utf8').on('data', (part) => {
    output += part;
    process[stream].write(part);
  });
child.on('close', (code) => {
  server.kill();
  if (code !== 0) annotate('error', script, output);
  process.exit(code ?? 1);
});
