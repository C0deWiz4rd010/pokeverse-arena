import { describe, expect, it } from 'vitest';
import { areaOf, depthsMapId, floorOf, isDepths } from './ids';

describe('depths ids', () => {
  it('names floors by seed and floor', () => {
    const id = depthsMapId({ seed: 46655, floor: 12 });
    expect(id).toBe('depths:zzz:12');
    expect(isDepths(id)).toBe(true);
    expect(floorOf(id)).toBe(12);
    expect(isDepths('cave')).toBe(false);
    expect(floorOf('cave')).toBe(0);
  });

  it('groups floors into five catch areas', () => {
    expect([1, 5, 6, 25, 99].map((floor) => areaOf(depthsMapId({ seed: 1, floor })))).toEqual([
      'depths:zone:1',
      'depths:zone:1',
      'depths:zone:2',
      'depths:zone:5',
      'depths:zone:5',
    ]);
    expect(areaOf('route-1')).toBe('route-1');
  });
});
