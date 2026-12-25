/**
 * The tests have no layout, so these read the style sheets: places that depend on numbers of the
 * game, and rules that only show their worth with large text on a small screen.
 */
import { FAIR_Y } from '../../game/rift/ai';
import { ART_PX } from '../../game/rift/fixed';
import { zoomFor } from './render/rift-camera';

async function styles(name: string): Promise<string> {
  const specifier = 'node:fs';
  const fs = (await import(/* @vite-ignore */ specifier)) as {
    readFileSync(path: string, encoding: 'utf8'): string;
  };
  const source = fs.readFileSync(`src/app/features/rift/${name}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('the styles of the rift page', () => {
  it('put the countdown below the box in which foes attack, at every size of the picture', async () => {
    const sheet = await styles('rift.scss');
    // The word above the box counts with the same numbers.
    const box = /\n\.count,\n\.word \{[\s\S]*?\n\}/.exec(sheet)![0];
    const count = /\n\.count \{[\s\S]*?\n\}/.exec(sheet)![0];
    const halves = [...box.matchAll(/--half-box: (\d+)px/g)].map((match) => Number(match[1]));
    const widths = [...box.matchAll(/min-width: (\d+)px/g)].map((match) => Number(match[1]));
    expect(count).toContain('40% + var(--half-box)');
    expect(count).not.toContain('--half-box:');
    expect(widths).toEqual([480, 640]);
    expect(halves).toEqual([320, ...widths].map((w) => (FAIR_Y / ART_PX) * zoomFor(w, 2 * w)));
    // A digit only: a box behind it would hide what the countdown is there for.
    expect(count).not.toContain('background');
  });

  it('let the pause menu get narrower than its columns, and words stay whole', async () => {
    const menu = await styles('controls/pause-dialog.scss');
    const columns = [...menu.matchAll(/minmax\((.*), 1fr\)/g)].map((match) => match[1]);
    expect(columns).toHaveLength(2);
    for (const column of columns) expect(column).toMatch(/^min\(100%, [\d.]+rem\)$/);
    expect(menu).not.toContain('anywhere');
    expect(menu).toContain('min-width: min-content');
  });
});
