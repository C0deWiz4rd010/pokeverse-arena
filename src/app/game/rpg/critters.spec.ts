import { ANIMALS } from './cast';
import { CRITTERS, critterAt, critterFree, critterLoop } from './critters';
import { MAPS } from './maps';

describe('critters', () => {
  it('lives only on maps that exist, on tiles it may stand on', () => {
    for (const [id, list] of Object.entries(CRITTERS)) {
      const map = MAPS[id];
      expect(map, id).toBeDefined();
      for (const c of list) expect(critterFree(map!, c.x, c.y), `${id} ${c.kind} ${c.x},${c.y}`).toBe(true);
    }
  });

  it('walks a closed round of single steps that keeps off warps, people and walls', () => {
    for (const [id, list] of Object.entries(CRITTERS)) {
      const map = MAPS[id]!;
      for (const c of list) {
        const loop = critterLoop(map, c);
        expect(loop).toEqual(critterLoop(map, c));
        loop.forEach(([x, y], i) => {
          const [nx, ny] = loop[(i + 1) % loop.length]!;
          expect(Math.abs(nx - x) + Math.abs(ny - y)).toBeLessThanOrEqual(1);
          expect(critterFree(map, x, y), `${id} ${c.kind}`).toBe(true);
        });
      }
    }
  });

  it('stands on a tile between its hops', () => {
    const map = MAPS['home-town']!;
    const c = CRITTERS['home-town']![0]!;
    const loop = critterLoop(map, c);
    for (let t = 0; t < 40; t += 0.37) {
      const pose = critterAt(loop, c.kind, t);
      expect(Math.abs(pose.x - c.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(pose.y - c.y)).toBeLessThanOrEqual(2);
    }
  });

  it('cuts two whole frames of every animal out of the 48 px wide sheet', () => {
    // measured on the art: the cat alone is drawn wider than a tile
    expect(Object.fromEntries(ANIMALS.map(([key, , width]) => [key, width]))).toEqual({
      cat: 22, dog: 16, chicken: 16, cow: 16, horse: 16, frog: 16, parrot: 16, racoon: 16, fish: 16,
    });
    for (const [key, , width] of ANIMALS) expect(width * 2, key).toBeLessThanOrEqual(48);
  });
});
