/**
 * `npm run verify`: every local quality gate, side by side, then the tests — typecheck (app + specs), lint,
 * formatting, translations, the full unit-test suite with its coverage thresholds and the
 * production build. Same checks as running the scripts one after the other, in less time.
 *
 *   npm run verify                  # everything
 *   npm run verify -- lint format   # only the named jobs
 *
 * The tests stay one job on purpose: Vitest already spreads them over all cores, and coverage
 * from separately bundled parts cannot be merged reliably. `cost` repeats one spec without coverage,
 * because coverage hides what a tick of the Rift Hunter really costs. Failing jobs print the end of their log.
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const JOBS = {
  typecheck: 'npx --no-install tsc --noEmit -p tsconfig.app.json',
  'typecheck-specs': 'npx --no-install tsc --noEmit -p tsconfig.spec.json',
  lint: 'npm run --silent lint',
  format: 'npm run --silent format:check',
  i18n: 'npm run --silent i18n:check',
  tests: 'npm run --silent test:ci',
  cost: 'npm run --silent test:cost',
  build: 'npm run --silent build',
};

const wanted = process.argv.slice(2);
const unknown = wanted.filter((n) => !(n in JOBS));
if (unknown.length) {
  console.error(`Unknown job: ${unknown.join(', ')}. Jobs: ${Object.keys(JOBS).join(', ')}`);
  process.exit(2);
}
const ESC = String.fromCharCode(27);
const plain = (s) => s.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), '');

function run(name) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = '';
    const p = spawn(JOBS[name], { shell: true });
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      const text = plain(out);
      const note = /^\s*(Tests .*|Initial total .*)$/m.exec(text)?.[1].replace(/\s+/g, ' ') ?? '';
      console.log(
        `${code === 0 ? '✔' : '✘'} ${name} (${Math.round((Date.now() - started) / 1000)} s) ${note}`,
      );
      if (code !== 0) {
        const failures = text.split('\n').filter((l) => /FAIL|ERROR|error|Error:/.test(l));
        console.log([...failures.slice(0, 40), '…', ...text.split('\n').slice(-60)].join('\n'));
      }
      resolve(code === 0);
    });
  });
}

const names = wanted.length ? wanted : Object.keys(JOBS);
// The tests use every core and some are timing-sensitive: they run once the rest is done.
// With few cores the build also waits for its turn.
const alone = names.filter(
  (n) => n === 'tests' || n === 'cost' || (n === 'build' && availableParallelism() < 8),
);
const together = names.filter((n) => !alone.includes(n));
const results = await Promise.all(together.map(run));
for (const n of alone) results.push(await run(n));
const ok = results.every(Boolean);
console.log(ok ? '\n✔ verify passed' : '\n✘ verify failed');
process.exit(ok ? 0 : 1);
