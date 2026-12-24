/**
 * The simulation must give the same result in every browser, so its source may not use anything
 * whose result differs or that asks the clock (`docs/rift-contract.md`, section 2). Specs may.
 */

const FOLDER = 'src/app/game/rift';

/** The parts of `Math` that give the same everywhere; everything else is refused. */
const SAFE_MATH = ['abs', 'ceil', 'clz32', 'floor', 'imul', 'max', 'min', 'round', 'sign', 'trunc'];

const BANNED: readonly (readonly [string, RegExp])[] = [
  ['Math', new RegExp(`\\bMath\\b(?!\\.(?:${SAFE_MATH.join('|')})\\b)(?:\\.\\w+)?`, 'g')],
  ['power', /\*\*/g],
  ['clock', /\b(?:Date|performance)\b/g],
  ['Angular', /@angular\//g],
];

/** Everything the source uses but must not. Comments may name it. */
function banned(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');
  return BANNED.flatMap(([, pattern]) => code.match(pattern) ?? []);
}

describe('the source of the simulation', () => {
  it('uses nothing that could differ between browsers', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      readdirSync(path: string, options: { recursive: true }): string[];
      readFileSync(path: string, encoding: 'utf8'): string;
    };
    const files = fs
      .readdirSync(FOLDER, { recursive: true })
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'));
    expect(files).toEqual(expect.arrayContaining(['world.ts', 'fixed.ts', 'collide.ts']));
    const found = files.flatMap((name) =>
      banned(fs.readFileSync(`${FOLDER}/${name}`, 'utf8')).map((word) => `${name}: ${word}`),
    );
    expect(found).toEqual([]);
  });

  it('would notice every banned word', () => {
    const words = 'sin cos tan atan atan2 pow hypot sqrt exp log random'.split(' ');
    for (const word of words) expect(banned(`x = Math.${word}(1);`)).toEqual([`Math.${word}`]);
    expect(banned('const { sin } = Math;')).toEqual(['Math']);
    expect(banned("Math['sin'](1)")).toEqual(['Math']);
    expect(banned('a ** 2; a **= 2')).toEqual(['**', '**']);
    expect(banned('new Date(); performance.now()')).toEqual(['Date', 'performance']);
    expect(banned("import { signal } from '@angular/core';")).toHaveLength(1);
    expect(banned('/** Math.sin */ a * b; // Date\n Math.max(1, updated)')).toEqual([]);
  });
});
