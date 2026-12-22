import { describe, expect, it } from 'vitest';
import { BACKDROP_SIZE, PLACES, backdropFor } from './backdrops';
import { MAPS, getMap } from './maps';

describe('backdropFor', () => {
  it('has a place for every map, and no place without a map', () => {
    expect(Object.keys(PLACES).sort()).toEqual(Object.keys(MAPS).sort());
  });

  it('builds a drawable scene for every map at every hour', () => {
    for (const map of Object.values(MAPS)) {
      for (const hour of [0, 6, 12, 18, 22]) {
        const b = backdropFor(map, hour);
        expect(b.kind !== 'open' || b.layers.length > 0 || b.trees, map.id).toBe(true);
        for (const layer of b.layers) expect(BACKDROP_SIZE[layer.image]).toBeDefined();
      }
    }
  });

  it('lights the sky by the hour and grades it like the overworld', () => {
    const town = getMap('home-town');
    expect(backdropFor(town, 12).sky).toBe(true);
    expect(backdropFor(town, 12).tint.alpha).toBe(0);
    expect(backdropFor(town, 18.5).light).toBe('dusk');
    const night = backdropFor(town, 23);
    expect(night.light).toBe('night');
    expect(night.tint).toEqual({ color: '#2a3b7a', alpha: 0.45 });
  });

  it('keeps night and weather out of caves and rooms', () => {
    for (const id of ['cave', 'gym', 'elite-hall', 'center']) {
      const b = backdropFor(getMap(id), 23);
      expect(b.tint.alpha, id).toBe(0);
      expect(b.weather, id).toBe('none');
    }
  });

  it('shows open water when the fight was reeled in, and the map weather outdoors', () => {
    expect(backdropFor(getMap('home-town'), 12, true).ground).toBe('water');
    expect(backdropFor(getMap('mistfall'), 12).weather).toBe('rain');
    expect(backdropFor(getMap('route-5'), 12).weather).toBe('snow');
  });
});
