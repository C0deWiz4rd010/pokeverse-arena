import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DECODE_RATE, MAX_BUFFERS, MusicKey, MusicService, RETRY_AFTER_MS } from './music.service';
import { SfxService } from './sfx.service';

const param = () => ({
  value: 1,
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  setValueCurveAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});

interface FakeSource {
  buffer: AudioBuffer | null;
  loop: boolean;
  onended: (() => void) | null;
  connect: (n: unknown) => unknown;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

let sources: FakeSource[];
let gains: ReturnType<typeof param>[];
let contexts: FakeContext[];
let decodeRates: number[];
let decodeFails: boolean;

class FakeContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  resume = vi.fn(() => Promise.resolve());
  constructor() {
    contexts.push(this);
  }
  createGain() {
    const gain = param();
    gains.push(gain);
    return { gain, connect: (n: unknown) => n, disconnect: vi.fn() };
  }
  createBufferSource(): FakeSource {
    const source: FakeSource = {
      buffer: null,
      loop: false,
      onended: null,
      connect: (n) => n,
      start: vi.fn(),
      stop: vi.fn(),
    };
    sources.push(source);
    return source;
  }
}

class FakeOffline {
  constructor(_channels: number, _length: number, rate: number) {
    decodeRates.push(rate);
  }
  decodeAudioData(bytes: ArrayBuffer) {
    if (decodeFails) return Promise.reject(new Error('EncodingError'));
    const name = new TextDecoder().decode(bytes);
    return Promise.resolve({ name, duration: 40, length: 1000, numberOfChannels: 2 });
  }
}

/** The loop a source plays, by the name the fake decoder gave it. */
const nameOf = (s: FakeSource) => (s.buffer as unknown as { name: string }).name;
const playing = () => sources.filter((s) => !s.stop.mock.calls.length).map(nameOf);

describe('MusicService', () => {
  let fetched: string[];
  let hidden: boolean;
  let offline: boolean;
  let connection: EventTarget & { saveData: boolean };
  let codec: string;
  let gates: Map<string, () => void>;
  let slow: Set<string>;

  const settle = async () => {
    TestBed.tick();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  const gesture = () => document.dispatchEvent(new Event('click'));
  function create(): MusicService {
    const music = TestBed.inject(MusicService);
    gesture();
    return music;
  }
  async function playAndSettle(music: MusicService, key: MusicKey | null) {
    music.play(key);
    await settle();
  }
  const setHidden = (on: boolean) => {
    hidden = on;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    localStorage.clear();
    sources = [];
    gains = [];
    contexts = [];
    decodeRates = [];
    decodeFails = false;
    fetched = [];
    hidden = false;
    offline = false;
    codec = 'probably';
    gates = new Map();
    slow = new Set();
    connection = Object.assign(new EventTarget(), { saveData: false });
    TestBed.resetTestingModule();
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('OfflineAudioContext', FakeOffline);
    vi.stubGlobal(
      'Audio',
      class {
        canPlayType = () => codec;
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetched.push(url);
        const name = /music\/(\w+)\.opus$/.exec(url)![1]!;
        if (offline) throw new TypeError('offline');
        if (slow.has(name)) await new Promise<void>((done) => gates.set(name, done));
        return { ok: true, arrayBuffer: async () => new TextEncoder().encode(name).buffer };
      }),
    );
    vi.stubGlobal('navigator', {
      userActivation: { hasBeenActive: false },
      connection,
    });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });

  /** Like a real browser: the first click activates the page. */
  const activate = () =>
    ((navigator.userActivation as { hasBeenActive: boolean }).hasBeenActive = true);

  describe('with a user gesture', () => {
    beforeEach(() => activate());

    it('is on at half volume by default and loads nothing until asked', async () => {
      const music = create();
      await settle();
      expect(music.enabled()).toBe(true);
      expect(music.volume()).toBe(0.5);
      expect(music.current()).toBeNull();
      expect(fetched).toEqual([]);
    });

    it('decodes at a lower rate and loops the track', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      expect(fetched).toEqual(['rpg/music/route.opus']);
      expect(decodeRates).toEqual([DECODE_RATE]);
      expect(sources).toHaveLength(1);
      expect(sources[0]!.loop).toBe(true);
      expect(music.current()).toBe('route');
    });

    it('asking for the same loop again changes nothing', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      await playAndSettle(music, 'route');
      expect(sources).toHaveLength(1);
      expect(sources[0]!.stop).not.toHaveBeenCalled();
    });

    it('cross-fades, and resumes the earlier loop where it was left', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      contexts[0]!.currentTime = 12;
      await playAndSettle(music, 'battle');
      expect(playing()).toEqual(['battle']);
      expect(sources[0]!.stop).toHaveBeenCalledWith(expect.closeTo(12.72, 2));
      contexts[0]!.currentTime = 30;
      await playAndSettle(music, 'route');
      expect(sources[2]!.start).toHaveBeenCalledWith(30, 12);
      expect(fetched).toHaveLength(2);
      // battle music always starts from the top
      contexts[0]!.currentTime = 40;
      await playAndSettle(music, 'battle');
      expect(sources[3]!.start).toHaveBeenCalledWith(40, 0);
    });

    it('lets the last of several quick requests win', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      slow.add('battle');
      music.play('battle');
      await settle();
      await playAndSettle(music, 'route');
      gates.get('battle')!();
      await settle();
      expect(sources).toHaveLength(1);
      expect(playing()).toEqual(['route']);
    });

    it('starts only the last loop when a slow one arrives late', async () => {
      const music = create();
      slow.add('boss');
      music.play('boss');
      await playAndSettle(music, 'town');
      gates.get('boss')!();
      await settle();
      expect(playing()).toEqual(['town']);
    });

    it('play(null) fades out and stops', async () => {
      const music = create();
      await playAndSettle(music, 'sad');
      music.play(null, { fadeMs: 200 });
      expect(sources[0]!.stop).toHaveBeenCalledWith(expect.closeTo(0.22, 2));
      expect(playing()).toEqual([]);
    });

    it('cuts an older fade-out short so no more than two loops ever sound', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      await playAndSettle(music, 'battle');
      await playAndSettle(music, 'town');
      // a stop() without a time is the hard cut
      expect(sources[0]!.stop.mock.calls.at(-1)).toEqual([]);
    });

    it(`keeps at most ${MAX_BUFFERS} decoded loops`, async () => {
      const music = create();
      for (const key of ['route', 'town', 'cave', 'mist'] as const) await playAndSettle(music, key);
      await playAndSettle(music, 'town');
      expect(fetched).toHaveLength(4);
      await playAndSettle(music, 'route');
      expect(fetched).toHaveLength(5);
    });

    it('pauses and resumes', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      contexts[0]!.currentTime = 5;
      music.pause();
      expect(playing()).toEqual([]);
      music.resume();
      await settle();
      expect(sources[1]!.start).toHaveBeenCalledWith(5, 5);
    });

    it('is silent while the tab is hidden', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      setHidden(true);
      expect(playing()).toEqual([]);
      setHidden(false);
      await settle();
      expect(playing()).toEqual(['route']);
    });

    it('follows the master mute of the sound effects', async () => {
      const music = create();
      const sfx = TestBed.inject(SfxService);
      await playAndSettle(music, 'route');
      sfx.muted.set(true);
      await settle();
      expect(playing()).toEqual([]);
      sfx.muted.set(false);
      await settle();
      expect(playing()).toEqual(['route']);
    });

    it('persists the switch and the clamped volume; off and zero load nothing', async () => {
      const music = create();
      music.setEnabled(false);
      await playAndSettle(music, 'route');
      music.setVolume(-1);
      music.setEnabled(true);
      await settle();
      expect(fetched).toEqual([]);
      expect(localStorage.getItem('music:enabled')).toBe('1');
      expect(localStorage.getItem('music:volume')).toBe('0');
      music.setVolume(3);
      await settle();
      expect(music.volume()).toBe(1);
      expect(playing()).toEqual(['route']);
    });

    it('reads the stored settings', () => {
      localStorage.setItem('music:enabled', '0');
      localStorage.setItem('music:volume', '0.2');
      const music = create();
      expect(music.enabled()).toBe(false);
      expect(music.volume()).toBe(0.2);
    });

    it('ducks and comes back', async () => {
      const music = create();
      music.duck(100);
      await playAndSettle(music, 'route');
      music.duck(1000);
      const ducker = gains.find((g) => g.linearRampToValueAtTime.mock.calls.length)!;
      expect(ducker.linearRampToValueAtTime.mock.calls).toEqual([
        [0.25, 0.08],
        [1, 1.5],
      ]);
    });

    it('does not download on Data Saver unless switched on explicitly', async () => {
      connection.saveData = true;
      const music = create();
      await playAndSettle(music, 'route');
      expect(music.enabled()).toBe(false);
      expect(music.offByDataSaver()).toBe(true);
      expect(fetched).toEqual([]);
      music.setEnabled(true);
      await settle();
      expect(music.offByDataSaver()).toBe(false);
      expect(playing()).toEqual(['route']);
    });

    it('notices Data Saver being turned on later', () => {
      const music = create();
      connection.saveData = true;
      connection.dispatchEvent(new Event('change'));
      expect(music.enabled()).toBe(false);
    });

    it('stays silent and does not retry in a storm when offline', async () => {
      const music = create();
      offline = true;
      const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
      for (let i = 0; i < 3; i++) {
        await playAndSettle(music, 'route');
        await playAndSettle(music, null);
      }
      expect(fetched).toHaveLength(1);
      now.mockReturnValue(1000 + RETRY_AFTER_MS + 1);
      await playAndSettle(music, 'route');
      expect(fetched).toHaveLength(2);
      offline = false;
      window.dispatchEvent(new Event('online'));
      await settle();
      expect(playing()).toEqual(['route']);
    });

    it('fades the old loop out when the new one cannot be had', async () => {
      const music = create();
      await playAndSettle(music, 'route');
      offline = true;
      await playAndSettle(music, 'battle');
      expect(playing()).toEqual([]);
    });

    it('never asks again for a file that cannot be decoded', async () => {
      const music = create();
      decodeFails = true;
      await playAndSettle(music, 'route');
      window.dispatchEvent(new Event('online'));
      await playAndSettle(music, null);
      await playAndSettle(music, 'route');
      expect(fetched).toHaveLength(1);
      expect(sources).toHaveLength(0);
    });

    it('downloads nothing where Ogg Opus is not supported', async () => {
      codec = '';
      const music = create();
      await playAndSettle(music, 'route');
      expect(fetched).toEqual([]);
    });

    it('never throws without WebAudio', async () => {
      vi.stubGlobal('AudioContext', undefined);
      const music = create();
      await playAndSettle(music, 'route');
      expect(() => {
        music.pause();
        music.resume();
        music.duck(100);
        music.play(null);
      }).not.toThrow();
    });
  });

  describe('before a user gesture', () => {
    it('neither creates an audio context nor downloads, then starts on the first one', async () => {
      const music = TestBed.inject(MusicService);
      await playAndSettle(music, 'title');
      // Escape does not count as activation
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect(contexts).toHaveLength(0);
      expect(fetched).toEqual([]);
      activate();
      gesture();
      await vi.waitFor(() => expect(playing()).toEqual(['title']));
    });

    it('loads only what the first press leads to', async () => {
      const music = TestBed.inject(MusicService);
      await playAndSettle(music, 'title');
      activate();
      gesture();
      music.play('town'); // the pressed button starts the game
      await vi.waitFor(() => expect(playing()).toEqual(['town']));
      expect(fetched.some((url) => url.includes('title'))).toBe(false);
    });

    it('wakes a suspended context on the next gesture', async () => {
      activate();
      const music = create();
      await playAndSettle(music, 'route');
      contexts[0]!.state = 'suspended';
      gesture();
      expect(contexts[0]!.resume).toHaveBeenCalled();
    });
  });
});
