import { OWNER } from '../../../game/rift/codes';
import { demoWorld } from '../demo';
import type { Frame } from './frame';
import { FakeLayer, asContainer, fakePixi, fakeSheet } from './pixi-fake';
import { Shots } from './shots';

describe('Shots', () => {
  it('shows yours and theirs in two shapes, and in two others with strong outlines', () => {
    const layer = new FakeLayer();
    const shots = new Shots(fakePixi, asContainer(layer), fakeSheet());
    const w = demoWorld(0, 0);
    [OWNER.hero, OWNER.foe].forEach((owner, i) => {
      w.shot.kind[i] = 1;
      w.shot.owner[i] = owner;
      w.shot.r[i] = 100;
    });
    const frame: Frame = { dt: 16, alpha: 1, scale: 2, calm: false, strong: false, swap: false };
    shots.draw(w, frame);
    expect(layer.names).toEqual(['shot 0', 'shot 1']);
    shots.draw(w, { ...frame, strong: true });
    expect(layer.names).toEqual(['strong shot 0', 'strong shot 1']);
  });
});
