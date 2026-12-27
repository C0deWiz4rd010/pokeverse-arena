import { FOE_STATE } from '../../game/rift/codes';
import { EV, YOU, emit } from '../../game/rift/events';
import type { World } from '../../game/rift/world';
import { bossWorld, playUntil } from './boss-room.testing';
import { demoWorld } from './demo';
import { RiftBuzz, buzzFor } from './rift-buzz';

describe('RiftBuzz', () => {
  let now: number;
  let on: boolean;
  const vibrate = vi.fn<(pattern: number[]) => boolean>();
  let buzz: RiftBuzz;

  beforeEach(() => {
    now = 0;
    on = true;
    vibrate.mockReset();
    vi.stubGlobal('navigator', { vibrate });
    buzz = new RiftBuzz(
      () => on,
      () => now,
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function tick(...events: [code: number, who: number][]): number {
    vibrate.mockClear();
    const w = demoWorld(0, 1);
    w.evN = 0;
    for (const [code, who] of events) emit(w, code, who, 1);
    buzz.ticked(w);
    return vibrate.mock.calls.length;
  }

  it('tells when you are hit or down, and nothing of what happens to the foes', () => {
    expect(tick([EV.hit, 0], [EV.defeat, 0], [EV.cast, YOU])).toBe(0);
    expect(tick([EV.hit, YOU])).toBe(1);
    now += 1000;
    expect(tick([EV.crit, YOU])).toBe(1);
    now += 1000;
    expect(tick([EV.hit, YOU], [EV.down, YOU])).toBe(1);
    expect(vibrate.mock.calls[0]![0].length).toBeGreaterThan(1);
  });

  it('makes one feeling of many hits, but always tells the last one', () => {
    expect(tick([EV.hit, YOU])).toBe(1);
    now += 50;
    expect(tick([EV.hit, YOU])).toBe(0);
    expect(tick([EV.down, YOU])).toBe(1);
  });

  it('is still when it is switched off', () => {
    on = false;
    expect(tick([EV.down, YOU])).toBe(0);
  });

  it('feels a boss that steps out and one that lands', () => {
    const w: World = bossWorld(0);
    const felt = (until: (w: World, i: number) => boolean) => {
      vibrate.mockClear();
      playUntil(w, (_, i) => {
        now += 33;
        buzz.ticked(w);
        return until(w, i);
      });
      return vibrate.mock.calls.length;
    };
    expect(felt((_, i) => i >= 0)).toBe(1);
    felt((_, i) => w.foe.state[i] === FOE_STATE.leaping);
    expect(felt((_, i) => w.foe.state[i] !== FOE_STATE.leaping)).toBeGreaterThan(0);
  });

  it('does not mind a device without a motor or one that refuses', () => {
    vi.stubGlobal('navigator', {});
    expect(() => buzzFor('hurt')).not.toThrow();
    vibrate.mockImplementation(() => {
      throw new Error('no');
    });
    vi.stubGlobal('navigator', { vibrate });
    expect(() => buzzFor('hurt')).not.toThrow();
  });
});
