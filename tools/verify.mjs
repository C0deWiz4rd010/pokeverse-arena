/**
 * `npm run verify`: every local quality gate, side by side — typecheck (app + specs), lint,
 * formatting, translations, the full unit-test suite with its coverage thresholds and the
 * production build. Same checks as running the scripts one after the other, in about the time
 * of the slowest one.
 *
 *   npm run verify                  # everything
 *   npm run verify -- lint format   # only the named jobs
 *
 * The tests stay one job on purpose: Vitest already spreads them over all cores, and coverage
 * from separately bundled parts cannot be merged reliably. Failing jobs print the end of their log.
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
// Few cores: one heavy job at a time, so timing-sensitive tests are not starved.
const heavy = names.filter((n) => n === 'tests' || n === 'build');
const light = names.filter((n) => !heavy.includes(n));
const results = [];
if (availableParallelism() >= 8) results.push(...(await Promise.all(names.map(run))));
else {
  results.push(...(await Promise.all(light.map(run))));
  for (const n of heavy) results.push(await run(n));
}
const ok = results.every(Boolean);
console.log(ok ? '\n✔ verify passed' : '\n✘ verify failed');
process.exit(ok ? 0 : 1);
