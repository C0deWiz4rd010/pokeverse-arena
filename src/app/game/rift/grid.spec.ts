import { SeededRng } from '../../core/utils/rng';
import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { fillGrid, nearFoes } from './grid';
import { FOE_CAP, KIND, addFoe, createWorld } from './world';

describe('broad phase grid', () => {
  it.each([15, 16, 20, 21])('finds every foe in range, each once (%i tiles)', (side) => {
    const rng = new SeededRng(`grid ${side}`);
    const room = emptyRoom(side, side);
    const out = new Int32Array(FOE_CAP);
    const last = side * 1024 - 1;
    for (let round = 0; round < 40; round++) {
      const w = createWorld(room, fixtureHero(), 'grid');
      const count = rng.int(0, FOE_CAP);
      for (let i = 0; i < count; i++) {
        addFoe(w, KIND.swarmer, 1, rng.int(0, last), rng.int(0, last), 1);
      }
      // Free places in between do not count.
      for (let i = 0; i < count; i += 7) w.foe.kind[i] = 0;
      fillGrid(room, w.foe);
      for (let ask = 0; ask < 20; ask++) {
        const x = rng.int(0, last);
        const y = rng.int(0, last);
        const range = rng.int(0, 2048);
        const found = [...out.subarray(0, nearFoes(x, y, range, out))];
        expect(new Set(found).size).toBe(found.length);
        expect(found.every((i) => w.foe.kind[i] !== 0)).toBe(true);
        for (let i = 0; i < FOE_CAP; i++) {
          if (w.foe.kind[i] === 0) continue;
          const away = Math.max(Math.abs(w.foe.x[i]! - x), Math.abs(w.foe.y[i]! - y));
          if (away <= range) expect(found).toContain(i);
        }
      }
    }
  });
});
