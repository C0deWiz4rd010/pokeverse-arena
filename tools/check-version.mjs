/**
 * The version is written in four places; fail when they disagree. Part of `npm run lint`.
 * package.json is the reference, the others are compared with it.
 */
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const found = {
  'package.json': pkg.version,
  'package-lock.json': lock.version,
  'package-lock.json (root package)': lock.packages?.['']?.version,
  'src/app/core/version.ts': /APP_VERSION\s*=\s*'([^']+)'/.exec(
    read('src/app/core/version.ts'),
  )?.[1],
  'docs/changelog.md (first "## v…" heading)': /^## v(\d+\.\d+\.\d+\S*)/m.exec(
    read('docs/changelog.md'),
  )?.[1],
};

const wrong = Object.entries(found).filter(([, version]) => version !== pkg.version);
if (wrong.length) {
  console.error(`Version mismatch, package.json says ${pkg.version}:`);
  for (const [where, version] of wrong) console.error(`  ${where}: ${version ?? 'not found'}`);
  process.exit(1);
}
