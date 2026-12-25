/** The rules must give the same run on every device and after every reload. */
const FOLDER = 'src/app/game/modes/safari';

/** Reading a given day asks no clock, so `Date.parse` is fine. */
const BANNED = /@angular\/|\bDate\b(?!\.parse\()|\bperformance\b|\bcrypto\b|\bMath\.random\b/g;

const banned = (source: string): string[] =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
    .match(BANNED) ?? [];

// A file without imports is a module only with this, and its names must not meet other specs.
export {};

describe('the source of the Safari', () => {
  it('has no Angular, no clock and no chance of its own', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      readdirSync(path: string): string[];
      readFileSync(path: string, encoding: 'utf8'): string;
    };
    const files = fs
      .readdirSync(FOLDER)
      .filter((name) => name.endsWith('.ts') && !/\.(spec|testing)\.ts$/.test(name));
    expect(files).toEqual(expect.arrayContaining(['areas.ts', 'reduce.ts', 'meta.ts']));
    const found = files.flatMap((name) =>
      banned(fs.readFileSync(`${FOLDER}/${name}`, 'utf8')).map((word) => `${name}: ${word}`),
    );
    expect(found).toEqual([]);
  });

  it('would notice them', () => {
    expect(banned("import { signal } from '@angular/core';")).toHaveLength(1);
    expect(banned('Date.now(); new Date(); Math.random(); crypto.x')).toHaveLength(4);
    expect(banned('Date.parse(day) // Date\n /* Math.random */')).toEqual([]);
  });
});
