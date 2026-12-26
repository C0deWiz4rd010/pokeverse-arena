import type { VoiceLayer } from '../../game/battle/impact-voice';
import { EV, YOU, emit } from '../../game/rift/events';
import { TILE } from '../../game/rift/fixed';
import { H, KIND, addFoe, type World } from '../../game/rift/world';
import { bossOf } from '../../game/rift/bosses';
import { FOE_STATE } from '../../game/rift/codes';
import { bossWorld, playUntil } from './boss-room.testing';
import { demoWorld } from './demo';
import { RiftSound, VOICES_MOST } from './rift-sound';

type Event = readonly [code: number, who: number, value: number];

describe('RiftSound', () => {
  let now: number;
  let heard: { key: string; layers: readonly VoiceLayer[] }[];
  let w: World;
  let sound: RiftSound;

  beforeEach(() => {
    now = 0;
    heard = [];
    w = demoWorld(0, 0);
    // Foe 0 is near you, foe 1 far away.
    addFoe(w, KIND.swarmer, 10, w.h[H.x]! + TILE, w.h[H.y]!, 60);
    addFoe(w, KIND.guard, 74, w.h[H.x]! + 4 * TILE, w.h[H.y]!, 60);
    sound = new RiftSound({ layered: (key, layers) => heard.push({ key, layers }) }, () => now);
  });

  function tick(...events: Event[]): string[] {
    heard = [];
    w.evN = 0;
    for (const [code, who, value] of events) emit(w, code, who, value);
    sound.ticked(w);
    return heard.map(({ key }) => key.replace('rift-', ''));
  }
  /** Long enough that everything before is over. */
  function later(...events: Event[]): string[] {
    now += 5000;
    return tick(...events);
  }
  const loudness = () => Math.max(...heard[0]!.layers.map(({ gain }) => gain));

  it('has a sound for everything that matters and none for the rest', () => {
    const all: [Event, string[]][] = [
      [[EV.warn, 0, KIND.swarmer], ['warn']],
      [[EV.hit, YOU, 9], ['hurt']],
      [[EV.down, YOU, 0], ['down']],
      [[EV.sash, YOU, 1], ['saved']],
      [[EV.revive, YOU, 40], ['saved']],
      [[EV.perfect, YOU, 0], ['perfect']],
      [[EV.defeat, 0, KIND.swarmer], ['defeat']],
      [[EV.cast, YOU, 0], ['cast']],
      [[EV.cast, YOU, 3], ['cast']],
      [[EV.wave, YOU, 1], ['wave']],
      [[EV.cleared, YOU, 0], ['cleared']],
      [[EV.heal, YOU, 40], ['heal']],
      [[EV.shield, YOU, 5], ['shield']],
      // Your hits have their numbers, and with 28 foes they would drown everything else.
      [[EV.hit, 0, 9], []],
      [[EV.loss, YOU, 1], []],
      [[EV.cast, YOU, 99], []],
    ];
    for (const [event, keys] of all) expect(later(event)).toEqual(keys);
  });

  it('plays the two that matter most when much happens at once', () => {
    const much: Event[] = [
      [EV.cast, YOU, 1],
      [EV.defeat, 1, KIND.guard],
      [EV.hit, YOU, 9],
      [EV.warn, 0, KIND.swarmer],
    ];
    expect(tick(...much)).toEqual(['warn', 'hurt']);
  });

  it('keeps warnings audible under the noise of your own attacks', () => {
    const running: number[] = [];
    let warned = 0;
    for (now = 0; now < 4000; now += 16) {
      const warn = now % 480 === 0;
      const keys = tick(
        [EV.cast, YOU, 2],
        [EV.defeat, 1, KIND.guard],
        [EV.shield, YOU, 3],
        ...(warn ? ([[EV.warn, 0, KIND.swarmer]] as Event[]) : []),
      );
      if (keys.includes('warn')) warned++;
      else expect(warn).toBe(false);
      for (const { layers } of heard)
        running.push(now + 1000 * Math.max(...layers.map(({ at, dur }) => at + dur)));
      expect(running.filter((end) => end > now).length).toBeLessThanOrEqual(VOICES_MOST);
    }
    expect(warned).toBe(9);
  });

  it('lets the end of a room wait for its turn, for it comes with the last defeat', () => {
    const last: Event[] = [
      [EV.hit, YOU, 9],
      [EV.defeat, 0, KIND.swarmer],
      [EV.cleared, YOU, 0],
    ];
    expect(tick(...last)).toEqual(['hurt', 'defeat']);
    // The room stands still now, and nothing new happens.
    now += 16;
    expect(tick()).toEqual(['cleared']);
    now += 16;
    expect(tick()).toEqual([]);
  });

  it('gives up on a wave that nobody could hear in time', () => {
    const busy: Event[] = [
      [EV.warn, 0, KIND.swarmer],
      [EV.hit, YOU, 9],
    ];
    expect(tick(...busy, [EV.wave, YOU, 2])).toEqual(['warn', 'hurt']);
    now += 700;
    expect(tick()).toEqual([]);
  });

  it('never repeats a sound within 90 ms, and heals rarely', () => {
    expect(later([EV.warn, 0, KIND.swarmer])).toEqual(['warn']);
    now += 80;
    expect(tick([EV.warn, 0, KIND.guard])).toEqual([]);
    now += 10;
    expect(tick([EV.warn, 0, KIND.guard])).toEqual(['warn']);
    // Far away it is not worth it so soon.
    now += 200;
    expect(tick([EV.warn, 1, KIND.guard])).toEqual([]);
    now += 100;
    expect(tick([EV.warn, 1, KIND.guard])).toEqual(['warn']);
    expect(later([EV.heal, YOU, 40])).toEqual(['heal']);
    now += 900;
    expect(tick([EV.heal, YOU, 40])).toEqual([]);
    // What a drain gives back with every hit.
    expect(later([EV.heal, YOU, 2])).toEqual([]);
  });

  it('warns louder of a foe near you, whoever comes first in the list', () => {
    later([EV.warn, 1, KIND.guard]);
    const far = loudness();
    later([EV.warn, 0, KIND.guard]);
    expect(loudness()).toBeGreaterThan(far * 1.5);
    later([EV.warn, 1, KIND.guard], [EV.warn, 0, KIND.swarmer]);
    const pair = heard[0]!.layers;
    later([EV.warn, 0, KIND.swarmer]);
    expect(heard[0]!.layers).toBe(pair);
  });

  it('keeps every warning short and below 1.5 kHz, and no two kinds alike', () => {
    const notes = Object.values(KIND).map((kind) => {
      later([EV.warn, 0, kind]);
      for (const layer of heard[0]!.layers) {
        expect(layer.at + layer.dur).toBeLessThan(0.2);
        expect(Math.max(layer.from, layer.to ?? 0)).toBeLessThan(1500);
      }
      return heard[0]!.layers[0]!.from;
    });
    // The three bosses share one, for only one of them is ever there.
    expect(new Set(notes).size).toBe(7);
  });

  it('has a sound of its own for each step of a boss', () => {
    const layers = ([event]: Event[]) => {
      expect(later(event!)).toEqual(['boss']);
      return heard[0]!.layers;
    };
    const comes = layers([[EV.phase, 0, 1]]);
    const rages = layers([[EV.phase, 0, 2]]);
    const falls = layers([[EV.defeat, 0, KIND.steelix]]);
    expect(new Set([comes, rages, falls]).size).toBe(3);
  });

  it('warns of a boss as loud as of somebody near, wherever it is, and deeper', () => {
    later([EV.warn, 0, KIND.guard]);
    const near = loudness();
    later([EV.warn, 1, KIND.giratina]);
    expect(loudness()).toBeGreaterThanOrEqual(near);
    expect(Math.min(...heard[0]!.layers.map(({ from }) => from))).toBeLessThan(120);
  });

  it('lets the ground shake when a boss lands, once', () => {
    w = bossWorld(0);
    const keys: string[] = [];
    const watch = () => {
      heard = [];
      now += 16;
      sound.ticked(w);
      keys.push(...heard.map(({ key }) => key));
    };
    playUntil(w, (_, i) => i >= 0 && w.foe.state[i] === FOE_STATE.leaping, watch);
    expect(keys).not.toContain('rift-land');
    playUntil(w, () => w.foe.state[bossOf(w)] !== FOE_STATE.leaping, watch);
    for (let n = 0; n < 5; n++) {
      w.evN = 0;
      watch();
    }
    expect(keys.filter((key) => key === 'rift-land')).toHaveLength(1);
  });

  it('waits for the first touch, or everything would sound in one go', () => {
    Object.defineProperty(navigator, 'userActivation', {
      value: { hasBeenActive: false },
      configurable: true,
    });
    expect(later([EV.hit, YOU, 9])).toEqual([]);
    Object.defineProperty(navigator, 'userActivation', {
      value: { hasBeenActive: true },
      configurable: true,
    });
    expect(later([EV.hit, YOU, 9])).toEqual(['hurt']);
    Reflect.deleteProperty(navigator, 'userActivation');
  });
});
