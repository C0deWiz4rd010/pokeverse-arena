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

  /** The live region stands behind the menu in the page, and would be drawn over it. */
  it('put the pause menu above the words about the boss, which stand still with the game', async () => {
    const layer = /\.layer \{[\s\S]*?\n\}/.exec(await styles('controls/pause-dialog.scss'))![0];
    expect(layer).toContain('z-index: 1;');
    for (const name of ['rift.scss', 'boss-call.scss']) {
      const own = [...(await styles(name)).matchAll(/z-index: ([^;]+);/g)].map((match) => match[1]);
      // Only the page itself, over the rest of the app.
      expect(own.filter((value) => !value!.includes('--z-sheet'))).toEqual([]);
    }
  });

  it('keep the small line about a boss out of the box around you on a low screen', async () => {
    const sheet = await styles('rift.scss');
    const line = /\n\.boss-hint \{[\s\S]*?\n\}/.exec(sheet)![0];
    const low =
      /@media \(orientation: landscape\) and \(max-height: 480px\) \{[\s\S]*?\n {2}\}/.exec(
        line,
      )![0];
    // On the edge below you, between the stick and the buttons and not beside you.
    expect(low).toContain('bottom: calc(var(--space-2) + var(--safe-bottom));');
    expect(low).toContain('left: calc(8.5rem + var(--safe-left));');
    expect(low).toContain('right: calc(11rem + var(--safe-right));');
  });

  /** A rule that is more precise wins over all that come later, also over those for a low screen. */
  it('lets the places for a low screen win over the one for the glance at the boss', async () => {
    const sheet = await styles('boss-call.scss');
    const glance = sheet.indexOf(':host(.comes');
    const selector = /:host\(\.comes.*(?= \{)/.exec(sheet)![0];
    // Whatever stands in `:where` does not count.
    const counts = selector.replace(/:where\(:not\(\.calm\)\)/, '');
    expect(counts).toBe(':host(.comes)');
    expect(sheet.lastIndexOf('(orientation: landscape) and (max-height: 480px)')).toBeGreaterThan(
      glance,
    );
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
