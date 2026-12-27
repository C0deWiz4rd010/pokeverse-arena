import { SOURCE } from '../../../game/rift/boon-moves';
import { AREA_SHAPE, OWNER, RIFT_SHAPE, typeCode } from '../../../game/rift/codes';
import { AREA_CAP, type World } from '../../../game/rift/world';
import { demoWorld } from '../demo';
import { LOOK, type AreaArt } from './area-art';
import { Areas, type AREA_ARTISTS } from './areas';
import type { Frame } from './frame';
import { FakeLayer, asContainer, fakePixi } from './pixi-fake';

const FRAME: Frame = { dt: 16, alpha: 0, scale: 2, calm: false, strong: false, swap: false };

describe('Areas', () => {
  /** Pictures are only names here; `made` counts how often one was drawn, `gone` which were given up. */
  function setUp() {
    const made: string[] = [];
    const gone: string[] = [];
    const art = (name: string, growFrom = 0): AreaArt => {
      made.push(name);
      return {
        base: name,
        rim: `${name} rim`,
        grow: [`${name} grow`],
        anchorX: 0.5,
        anchorY: 0.5,
        growX: true,
        growY: true,
        growFrom,
        scale: 1,
        destroy: () => gone.push(name),
      } as unknown as AreaArt;
    };
    const looks = Object.keys(LOOK);
    const artists = {
      area: (_: unknown, shape: number, look: number, a: number, __: number, strong: boolean) =>
        art(`${strong ? 'strong ' : ''}${looks[look]} ${shape} ${a}`),
      rift: (_: unknown, a: number) => art(`rift ${a}`, 2),
    } as unknown as typeof AREA_ARTISTS;
    const [floor, rims, strongRims] = [new FakeLayer(), new FakeLayer(), new FakeLayer()];
    const layers = { usual: asContainer(rims), strong: asContainer(strongRims) };
    const areas = new Areas(fakePixi, asContainer(floor), layers, artists);
    return { areas, floor, rims, strongRims, made, gone };
  }

  function put(w: World, i: number, columns: Partial<Record<keyof World['area'], number>>): void {
    const all = {
      shape: AREA_SHAPE.circle,
      a: 1024,
      type: typeCode('fire'),
      active: 6,
      ...columns,
    };
    for (const [name, value] of Object.entries(all)) w.area[name as keyof World['area']][i] = value;
  }

  const world = () => demoWorld(0, 0);
  const bases = (floor: FakeLayer) => floor.names.filter((name) => !String(name).endsWith('grow'));

  it('puts the warnings of the foes over the rifts and both over everything of yours', () => {
    const { areas, floor, rims } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, windup: 30, windupMax: 30 });
    put(w, 1, {
      shape: RIFT_SHAPE,
      owner: OWNER.foe,
      source: -1,
      windup: 45,
      windupMax: 45,
      a: 320,
    });
    put(w, 2, { owner: OWNER.hero, source: 1 });
    put(w, 3, { owner: OWNER.hero, source: SOURCE.firePatch });
    areas.draw(w, FRAME);
    expect(bases(floor)).toEqual(['yours 1 1024', 'boon 1 1024', 'rift 320', 'foe 1 1024']);
    expect(rims.names.at(-1)).toBe('foe 1 1024 rim');
  });

  it('draws the lanes of the foes that go through pillars unlike all others', () => {
    const { areas, floor } = setUp();
    const w = world();
    const lane = { shape: AREA_SHAPE.lane, windup: 30, windupMax: 30 };
    put(w, 0, { ...lane, owner: OWNER.foe, type: typeCode('ghost') });
    put(w, 1, { ...lane, owner: OWNER.foe, type: typeCode('ground') });
    put(w, 2, { ...lane, owner: OWNER.hero, source: 1, type: typeCode('ghost') });
    areas.draw(w, FRAME);
    const looks = bases(floor).map((name) => String(name).split(' ')[0]);
    expect(looks.sort()).toEqual(['foe', 'ghost', 'yours']);
  });

  it('draws what a boon does weaker than an attack and with dots in the colour of its type', () => {
    document.documentElement.style.setProperty('--type-ice', '#0000ff');
    const { areas, floor, rims } = setUp();
    document.documentElement.style.removeProperty('--type-ice');
    const w = world();
    put(w, 0, { owner: OWNER.hero, source: 3 });
    put(w, 1, { owner: OWNER.hero, source: SOURCE.iceRing, type: typeCode('ice') });
    areas.draw(w, FRAME);
    const [base, grow, boonBase, boonGrow] = floor.seen;
    expect([base!.tint, grow!.tint, base!.alpha]).toEqual([0xffffff, 0xffffff, 1]);
    expect(boonBase!.alpha).toBeLessThan(1);
    // The cover keeps the pale blue of everything that is yours; only the dots change.
    expect(boonBase!.tint).toBe(0xffffff);
    expect(boonGrow!.tint & 0xff).toBe(0xff);
    expect(boonGrow!.tint >> 16).toBeLessThan(0x80);
    expect(rims.seen[1]!.alpha).toBeLessThan(rims.seen[0]!.alpha);
  });

  it('takes nothing for a boon that has no type, whatever its source says', () => {
    const { areas, floor } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.hero, source: 40, type: 0 });
    areas.draw(w, FRAME);
    expect(bases(floor)).toEqual(['yours 1 1024']);
  });

  it('has other pictures with strong outlines, and the rims of the foes in full', () => {
    const { areas, floor, rims, strongRims, made } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, windup: 30, windupMax: 30 });
    areas.draw(w, FRAME);
    areas.draw(w, FRAME);
    const usual = rims.seen[0]!.alpha;
    areas.draw(w, { ...FRAME, strong: true });
    expect(bases(floor)).toEqual(['strong foe 1 1024']);
    // In full they would hide you in a narrow lane, so they go to the layer below you.
    expect(strongRims.names).toEqual(['strong foe 1 1024 rim']);
    expect(strongRims.seen[0]!.alpha).toBeGreaterThan(usual);
    expect(rims.seen).toEqual([]);
    areas.draw(w, FRAME);
    expect(rims.names).toEqual(['foe 1 1024 rim']);
    expect(strongRims.seen).toEqual([]);
    expect(bases(floor)).toEqual(['foe 1 1024']);
    expect(made).toEqual(['foe 1 1024', 'strong foe 1 1024']);
  });

  /**
   * The library lists the textures of a frame and keeps that list while sprites are only put away, so
   * one that is destroyed then breaks the next frame. This happened in the pause menu.
   */
  it('gives up no picture when the outlines change, only when a new room comes', () => {
    const { areas, floor, gone } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, windup: 30, windupMax: 30 });
    areas.draw(w, FRAME);
    w.area.shape.fill(0);
    areas.draw(w, FRAME);
    areas.draw(w, { ...FRAME, strong: true });
    areas.draw(w, FRAME);
    expect(floor.seen).toEqual([]);
    expect(gone).toEqual([]);
    areas.clear();
    expect(gone).toEqual(['foe 1 1024']);
  });

  it('lets only your own areas step back in the calm view, and never a warning', () => {
    const { areas, floor } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, windup: 30, windupMax: 30 });
    put(w, 1, { owner: OWNER.hero, source: 1 });
    const alphas = (calm: boolean) => {
      areas.draw(w, { ...FRAME, calm });
      return Object.fromEntries(floor.seen.map((s) => [String(s.texture), s.alpha]));
    };
    const [lively, calm] = [alphas(false), alphas(true)];
    expect(calm['foe 1 1024']).toBe(lively['foe 1 1024']);
    expect(calm['yours 1 1024']).toBeLessThan(lively['yours 1 1024']!);
    expect(calm['yours 1 1024']).toBeGreaterThan(0.3);
  });

  it('fills a warning until the hit and closes the ring of a rift until somebody steps out', () => {
    const { areas, floor } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, windup: 40, windupMax: 40 });
    put(w, 1, { shape: RIFT_SHAPE, owner: OWNER.foe, source: -1, windup: 40, windupMax: 40 });
    const sizes = (windup: number) => {
      w.area.windup.fill(windup, 0, 2);
      areas.draw(w, FRAME);
      const [, ring, , warning] = floor.seen;
      return [ring!.scale.x, warning!.scale.x];
    };
    expect(sizes(40)).toEqual([2, 0]);
    expect(sizes(20)).toEqual([1.5, 0.5]);
    expect(sizes(0)).toEqual([1, 1]);
  });

  it('says who is about to attack: the one who warns or calls, and nobody for a wave', () => {
    const { areas } = setUp();
    const w = world();
    put(w, 0, { owner: OWNER.foe, source: 7, heading: 64, windup: 9, windupMax: 30 });
    put(w, 1, { shape: RIFT_SHAPE, owner: OWNER.foe, source: 8, windup: 9, windupMax: 72 });
    put(w, 2, { shape: RIFT_SHAPE, owner: OWNER.foe, source: -1, windup: 9, windupMax: 45 });
    put(w, 3, { owner: OWNER.foe, source: 9, windup: 0 });
    areas.draw(w, FRAME);
    const busy = [...areas.aiming].flatMap((heading, i) => (heading ? [[i, heading]] : []));
    expect(busy).toEqual([
      [7, 65],
      [8, 1],
    ]);
  });

  it('draws every size once, and what is over leaves nothing behind', () => {
    const { areas, floor, rims, made } = setUp();
    const w = world();
    for (let i = 0; i < AREA_CAP; i++) put(w, i, { owner: i % 2, source: 0 });
    areas.draw(w, FRAME);
    areas.draw(w, FRAME);
    expect(made).toEqual(['yours 1 1024', 'foe 1 1024']);
    expect(rims.seen).toHaveLength(AREA_CAP);
    w.area.shape.fill(0, 1);
    areas.draw(w, FRAME);
    expect([floor.seen.length, rims.seen.length]).toEqual([2, 1]);
    areas.clear();
    expect(floor.seen).toEqual([]);
    // A new room has its own pictures.
    areas.draw(w, FRAME);
    expect(made).toHaveLength(3);
  });
});
