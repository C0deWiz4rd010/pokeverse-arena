/**
 * Keeps the German dictionary honest. Scans every non-spec `.html` / `.ts` file under src/app
 * (except src/app/core/i18n itself) for English source strings that are *certainly* shown
 * through the i18n layer, and fails when one has no German entry:
 *
 *   - pipe literals: `'Text' | t`, `"Text" | t`, `(c ? 'A' : 'B') | t`, `'Text' | tParts`
 *   - plural forms: `n | tn: 'one' : 'other'` and `i18n.plural(n, 'one', 'other')` (both forms)
 *   - calls: `t('…')`, `i18n.t('…')`, `this.i18n.t("…")`, `i18n.parts('…')` (first argument)
 *   - service strings: `<x>Error|Message|Notice|Hint|Note.set('…')`,
 *     `toast(s).show({ title, text, action: { label } })`, `confirm.ask({ title, text, confirm, cancel })`
 *
 * Template literals with `${…}` are checked like the runtime does: against the sentence patterns.
 * A line containing `i18n-ignore` (or directly below such a comment line) is skipped.
 *
 * Dictionary checks: a key defined in more than one file, `{slot}` parity between English and
 * German (exact entries), German pattern slots that the English pattern does not have,
 * malformed pattern keys and multi-line entries, and keys in de.data.rpg.ts that code outside the Adventure uses
 * (they belong in de.ui / de.data / de.data.game, which stay loaded if the RPG file is split).
 *
 *   node tools/i18n-check.mjs            # exit 1 on any problem
 *   node tools/i18n-check.mjs --report   # same listing, exit 0 (for merge steps)
 *   node tools/i18n-check.mjs --json     # machine-readable result, exit 0
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { DICT_FILES } from './i18n-dict.mjs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = new Set(process.argv.slice(2));
const JSON_MODE = args.has('--json');
const REPORT_MODE = args.has('--report') || JSON_MODE;

const root = fileURLToPath(new URL('../src/app/', import.meta.url));
const i18nDir = join(root, 'core', 'i18n');
const RPG_FILE = 'de.data.rpg.ts';
const isRpgSource = (rel) => /^(features|game)[\\/]rpg[\\/]/.test(rel);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (p !== i18nDir) walk(p, out);
    } else if (/\.(html|ts)$/.test(name) && !name.endsWith('.spec.ts')) out.push(p);
  }
  return out;
}

const unq = (s) => s.replace(/\\(.)/g, '$1');
const HAS_WORD = /[A-Za-zÄÖÜäöüß]{2}/;
const slotsOf = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/* ------------------------------------------------------------------ dictionary */

/** exact key → file */
const exact = new Map();
/** pattern key → file */
const patternFiles = new Map();
const compiled = [];
const duplicates = [];
const placeholderMismatches = [];
const malformed = [];
/** Entries marked `// i18n-legacy` (informational: delete them once nothing uses them). */
const legacy = [];

function compilePattern(en) {
  let source = '';
  let last = 0;
  const names = [];
  for (const m of en.matchAll(/\{(\w*)\}/g)) {
    source += en.slice(last, m.index).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(.+?)';
    names.push(m[1]);
    last = m.index + m[0].length;
  }
  source += en.slice(last).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { re: new RegExp('^' + source + '$', 's'), names };
}

for (const file of DICT_FILES) {
  const lines = readFileSync(join(i18nDir, file), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const where = `core/i18n/${file}:${i + 1}`;
    if (/^\s*(?:'(?:[^'\\]|\\.)*':|\[\s*'(?:[^'\\]|\\.)*',)\s*$/.test(line)) {
      malformed.push({
        where,
        key: line.trim(),
        reason: 'entry spans several lines (the tools read one entry per line)',
      });
      return;
    }
    let m = /^\s*'((?:[^'\\]|\\.)*)':\s*'((?:[^'\\]|\\.)*)'/.exec(line);
    if (m) {
      const [en, de] = [unq(m[1]), unq(m[2])];
      if (exact.has(en)) duplicates.push(`exact "${en}" is in ${exact.get(en)} and ${file}`);
      else exact.set(en, file);
      const a = slotsOf(en).join(',');
      const b = slotsOf(de).join(',');
      // `// i18n-legacy …` on the line above: an old workaround kept until its call site migrates
      if ((lines[i - 1] ?? '').includes('i18n-legacy')) legacy.push({ where, key: en });
      else if (a !== b) placeholderMismatches.push({ where, key: en, en: a, de: b });
      return;
    }
    m = /^\s*\[\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)'/.exec(line);
    if (!m) return;
    const [en, de] = [unq(m[1]), unq(m[2])];
    if (patternFiles.has(en))
      duplicates.push(`pattern "${en}" is in ${patternFiles.get(en)} and ${file}`);
    else patternFiles.set(en, file);
    if (en.includes('${') || !/\{\w*\}/.test(en)) {
      malformed.push({ where, key: en, reason: 'no {slot} or leftover ${…}' });
      return;
    }
    const p = compilePattern(en);
    const anon = p.names.filter((n) => n === '').length;
    for (const [, name] of de.matchAll(/\{(\w*)\}/g)) {
      const ok =
        name === '' ||
        (/^\d+$/.test(name)
          ? Number(name) >= 1 && Number(name) <= p.names.length
          : p.names.includes(name));
      if (!ok)
        malformed.push({
          where,
          key: en,
          reason: `German slot {${name}} has no English counterpart`,
        });
    }
    if ([...de.matchAll(/\{\}/g)].length > anon)
      malformed.push({ where, key: en, reason: 'German has more {} slots than English' });
    compiled.push(p.re);
  });
}

/** Mirrors I18nService.translate(): exact key, trimmed key, or a sentence pattern. */
function covered(key, mode) {
  if (mode === 'exact' && (exact.has(key) || exact.has(key.trim()) || patternFiles.has(key)))
    return true;
  return compiled.some((re) => re.test(key));
}

/* --------------------------------------------------------------------- sources */

const QUOTES = new Set(["'", '"', '`']);

/** Reads the string literal starting at src[i]; `${…}` in template literals becomes `{}`. */
function readLiteral(src, i) {
  const q = src[i];
  let out = '';
  let dynamic = false;
  let j = i + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') {
      out += src.slice(j, j + 2);
      j += 2;
      continue;
    }
    if (c === q) return { value: unq(out), end: j + 1, mode: dynamic ? 'text' : 'exact' };
    if (q !== '`' && c === '\n') return null;
    if (q === '`' && c === '$' && src[j + 1] === '{') {
      let depth = 1;
      j += 2;
      while (j < src.length && depth > 0) {
        if (QUOTES.has(src[j])) {
          const inner = readLiteral(src, j);
          j = inner ? inner.end : j + 1;
          continue;
        }
        if (src[j] === '{') depth++;
        else if (src[j] === '}') depth--;
        j++;
      }
      out += '{}';
      dynamic = true;
      continue;
    }
    out += c;
    j++;
  }
  return null;
}

/** Index of the end of the expression starting at i: the next top-level `,` `)` `}` `]`. */
function skipExpr(src, i) {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (QUOTES.has(c)) {
      const lit = readLiteral(src, j);
      j = lit ? lit.end : j + 1;
      continue;
    }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') {
      if (depth === 0) return j;
      depth--;
    } else if (c === ',' && depth === 0) return j;
    j++;
  }
  return j;
}

/** Every string literal in src[from, to). */
function literalsIn(src, from, to) {
  const out = [];
  let j = from;
  while (j < to) {
    if (QUOTES.has(src[j])) {
      const lit = readLiteral(src, j);
      if (lit) {
        out.push({ ...lit, at: j });
        j = lit.end;
        continue;
      }
    }
    j++;
  }
  return out;
}

const skipWs = (src, i) => {
  while (i < src.length && /\s/.test(src[i])) i++;
  return i;
};

/** The literal at i (after whitespace), or null when the argument is not a literal. */
function literalAt(src, i) {
  const k = skipWs(src, i);
  if (!QUOTES.has(src[k])) return null;
  const lit = readLiteral(src, k);
  if (!lit) return null;
  // only a *plain* literal argument counts (`'a' + b` is not checked)
  const after = skipWs(src, lit.end);
  return /[,)}\]:]/.test(src[after] ?? ')') ? { ...lit, at: k } : null;
}

const LIT = String.raw`(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`;
const PIPE_T = new RegExp(String.raw`(${LIT})\s*\|\s*(?:t|tParts)\b`, 'g');
const TERNARY_T = new RegExp(String.raw`\?\s*(${LIT})\s*:\s*(${LIT})\s*\)\s*\|\s*t\b`, 'g');
const PIPE_TN = new RegExp(String.raw`\|\s*tn\s*:\s*(${LIT})\s*:\s*(${LIT})`, 'g');
const CALL_T = /(?<![\w$])(t|parts)\(/g;
const CALL_PLURAL = /(?<![\w$])plural\(/g;
const SETTER = /(?<![\w$])\w*(?:[eE]rror|[mM]essage|[nN]otice|[hH]int|[nN]ote)\.set\(/g;
const TOAST_OR_CONFIRM = /(?<![\w$])\w*(?:[tT]oasts?\.show|[cC]onfirm\.ask)\(\s*\{/g;
const OPTION_KEY = /(?<![\w$])(title|text|confirm|cancel|label)\s*:/g;

const missing = [];
const rpgMisplaced = [];
const seen = new Set();
/** kind → number of checked literals (shown in the summary). */
const checked = {};

for (const path of walk(root)) {
  const rel = path.slice(root.length).split(sep).join('/');
  const src = readFileSync(path, 'utf8');
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1);
  const lines = src.split('\n');
  const lineOf = (at) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const ignored = (line) =>
    (lines[line - 1] ?? '').includes('i18n-ignore') ||
    /^\s*(\/\/|<!--|\*).*i18n-ignore/.test(lines[line - 2] ?? '');

  const use = (raw, mode, at, kind) => {
    // inline TS templates may escape quotes twice; undo the second layer
    const key = mode === 'exact' ? unq(raw) : raw;
    if (!HAS_WORD.test(key)) return;
    const line = lineOf(at);
    if (ignored(line)) return;
    const id = `${rel}:${line}:${key}`;
    if (seen.has(id)) return;
    seen.add(id);
    checked[kind] = (checked[kind] ?? 0) + 1;
    if (!covered(key, mode)) missing.push({ file: rel, line, kind, key });
    else if (!isRpgSource(rel) && exact.get(key) === RPG_FILE)
      rpgMisplaced.push({ file: rel, line, key });
  };
  const fromMatch = (text, at) => {
    const lit = readLiteral(text, 0);
    if (lit) use(lit.value, lit.mode, at, 'pipe');
  };

  for (const m of src.matchAll(PIPE_T)) fromMatch(m[1], m.index);
  for (const m of src.matchAll(TERNARY_T)) {
    fromMatch(m[1], m.index);
    fromMatch(m[2], m.index);
  }
  for (const m of src.matchAll(PIPE_TN)) {
    for (const g of [m[1], m[2]]) {
      const lit = readLiteral(g, 0);
      if (lit) use(lit.value, lit.mode, m.index, 'plural');
    }
  }
  for (const m of src.matchAll(CALL_T)) {
    const lit = literalAt(src, m.index + m[0].length);
    if (lit) use(lit.value, lit.mode, lit.at, 'call');
  }
  for (const m of src.matchAll(CALL_PLURAL)) {
    const afterCount = skipExpr(src, m.index + m[0].length);
    if (src[afterCount] !== ',') continue;
    const one = literalAt(src, afterCount + 1);
    if (!one) continue;
    const comma = skipWs(src, one.end);
    const other = src[comma] === ',' ? literalAt(src, comma + 1) : null;
    use(one.value, one.mode, one.at, 'plural');
    if (other) use(other.value, other.mode, other.at, 'plural');
  }
  for (const m of src.matchAll(SETTER)) {
    const lit = literalAt(src, m.index + m[0].length);
    // a sentence, not a state token like 'loading'
    if (lit && /\s/.test(lit.value.trim())) use(lit.value, lit.mode, lit.at, 'service');
  }
  for (const m of src.matchAll(TOAST_OR_CONFIRM)) {
    const open = m.index + m[0].length - 1;
    let close = open + 1;
    let depth = 1;
    while (close < src.length && depth > 0) {
      const c = src[close];
      if (QUOTES.has(c)) {
        const lit = readLiteral(src, close);
        close = lit ? lit.end : close + 1;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      close++;
    }
    const body = src.slice(open, close);
    for (const k of body.matchAll(OPTION_KEY)) {
      const from = open + k.index + k[0].length;
      const to = skipExpr(src, from);
      for (const lit of literalsIn(src, from, to)) use(lit.value, lit.mode, lit.at, 'service');
    }
  }

  // Dictionary entries of the Adventure file that this non-RPG file uses as plain data literals.
  if (!isRpgSource(rel)) {
    for (const [key, file] of exact) {
      if (file !== RPG_FILE) continue;
      const quoted = [`'${key.replace(/'/g, "\\'")}'`, `"${key}"`];
      const at = quoted.map((q) => src.indexOf(q)).find((i) => i >= 0);
      if (at === undefined) continue;
      const line = lineOf(at);
      if (!ignored(line) && !rpgMisplaced.some((r) => r.file === rel && r.key === key))
        rpgMisplaced.push({ file: rel, line, key });
    }
  }
}

/* ---------------------------------------------------------------------- report */

const result = {
  entries: exact.size + patternFiles.size,
  checked,
  duplicates,
  placeholderMismatches,
  malformed,
  rpgMisplaced,
  missing,
  legacy,
};
const problems =
  duplicates.length +
  placeholderMismatches.length +
  malformed.length +
  rpgMisplaced.length +
  missing.length;

if (JSON_MODE) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
if (duplicates.length) {
  console.log(
    `${plural(duplicates.length, 'duplicated dictionary entry', 'duplicated dictionary entries')} (a later file would silently override the earlier one):`,
  );
  for (const d of duplicates) console.log(`  ${d}`);
}
if (placeholderMismatches.length) {
  console.log(
    `${plural(placeholderMismatches.length, 'entry', 'entries')} whose {slots} differ between English and German:`,
  );
  for (const p of placeholderMismatches)
    console.log(`  ${p.where}: "${p.key}" (en {${p.en}} · de {${p.de}})`);
}
if (malformed.length) {
  console.log(
    `${plural(malformed.length, 'malformed dictionary line', 'malformed dictionary lines')}:`,
  );
  for (const p of malformed) console.log(`  ${p.where}: "${p.key}" — ${p.reason}`);
}
if (rpgMisplaced.length) {
  console.log(
    `${plural(rpgMisplaced.length, 'key', 'keys')} used outside the Adventure but defined in ${RPG_FILE} (move to de.ui / de.data / de.data.game):`,
  );
  for (const r of rpgMisplaced) console.log(`  ${r.file}:${r.line}: ${r.key}`);
}
if (missing.length) {
  console.log(`${plural(missing.length, 'string', 'strings')} without a German translation:`);
  for (const x of missing) console.log(`  ${x.file}:${x.line} [${x.kind}] ${x.key}`);
}
if (legacy.length) {
  console.log(
    `(info) ${plural(legacy.length, 'legacy entry', 'legacy entries')} — delete once no call site uses them:`,
  );
  for (const l of legacy) console.log(`  ${l.where}: ${l.key}`);
}
if (problems) process.exit(REPORT_MODE ? 0 : 1);
const summary = Object.entries(checked)
  .map(([k, n]) => `${n} ${k}`)
  .join(', ');
console.log(
  `i18n ok — ${result.entries} entries; every checked literal is translated (${summary}).`,
);
