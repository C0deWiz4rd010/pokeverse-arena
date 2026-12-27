import { AREA_SHAPE } from '../../../game/rift/codes';
import type { Pixi } from '../../rpg/overworld/pixi-types';
import { LOOK, drawArea } from './area-art';

interface Line {
  /** Which picture on the canvas: 0 = on the floor, 1 = over the crowd. */
  readonly cell: number;
  readonly width: number;
  readonly alpha: number;
}

const LONG = 4096;
const NARROW = 256;

/** The tests have no canvas, so this one writes down which waves are drawn, and how. */
function wavesOf(look: number, strong: boolean): Line[] {
  const lines: Line[] = [];
  const canvas = { width: 0, height: 0 };
  const saved: number[] = [];
  let x = 0;
  const pen = {
    globalAlpha: 1,
    lineWidth: 1,
    save: () => saved.push(x),
    restore: () => (x = saved.pop()!),
    translate: (by: number) => (x += by),
    // Rims are drawn with a path of their own; what has none is a pattern.
    stroke: (path?: unknown) => {
      if (!path) lines.push({ cell: x, width: pen.lineWidth, alpha: pen.globalAlpha });
    },
  };
  const g = new Proxy(pen, { get: (all, name) => Reflect.get(all, name) ?? (() => undefined) });
  vi.stubGlobal(
    'Path2D',
    class {
      rect(): void {}
    },
  );
  vi.spyOn(document, 'createElement').mockReturnValue(
    Object.assign(canvas, { getContext: () => g }) as unknown as HTMLCanvasElement,
  );
  const PIXI = { CanvasSource: class {}, Texture: class {}, Rectangle: class {} };
  drawArea(PIXI as unknown as Pixi, AREA_SHAPE.lane, look, LONG, NARROW, strong);
  // Floor, rim and one filling lie side by side.
  return lines.map((line) => ({ ...line, cell: Math.floor(line.cell / (canvas.width / 3)) }));
}

describe('drawArea', () => {
  it('marks a lane that no pillar stops on the floor and once more over the crowd', () => {
    expect(wavesOf(LOOK.ghost, false).map(({ cell }) => cell)).toEqual([0, 1]);
    expect(wavesOf(LOOK.foe, false).map(({ cell }) => cell)).toEqual([0]);
  });

  it('keeps strong waves on the floor, where they hide nobody', () => {
    const [usual] = wavesOf(LOOK.ghost, false).filter(({ cell }) => cell === 1);
    const lines = wavesOf(LOOK.ghost, true);
    // On the floor a light line in a dark one ...
    expect(lines.filter(({ cell }) => cell === 0)).toHaveLength(2);
    // ... but over the crowd no more than usual, and weaker, because the rim is drawn in full.
    const over = lines.filter(({ cell }) => cell === 1);
    expect(over.map(({ width }) => width)).toEqual([usual!.width]);
    expect(over[0]!.alpha).toBeLessThan(0.7);
  });
});
