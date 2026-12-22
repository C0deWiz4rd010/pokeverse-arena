/** Prints the scores and key timings of every run in .lighthouseci as a Markdown table (CI). */
import { readFile, readdir } from 'node:fs/promises';

const DIR = '.lighthouseci';
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const AUDITS = {
  FCP: 'first-contentful-paint',
  LCP: 'largest-contentful-paint',
  TBT: 'total-blocking-time',
  CLS: 'cumulative-layout-shift',
};

const files = (await readdir(DIR).catch(() => [])).filter((f) => /^lhr-.*\.json$/.test(f)).sort();
const head = ['Page', ...CATEGORIES, ...Object.keys(AUDITS)];
console.log(`| ${head.join(' | ')} |\n|${' --- |'.repeat(head.length)}`);
for (const f of files) {
  const r = JSON.parse(await readFile(`${DIR}/${f}`, 'utf8'));
  const page = new URL(r.finalDisplayedUrl ?? r.requestedUrl);
  const cells = [
    page.hash || '#/',
    ...CATEGORIES.map((c) => Math.round((r.categories[c]?.score ?? 0) * 100)),
    ...Object.values(AUDITS).map((a) => r.audits[a]?.displayValue ?? '–'),
  ];
  console.log(`| ${cells.join(' | ')} |`);
}
if (!files.length) console.log('\nNo Lighthouse reports found.');
