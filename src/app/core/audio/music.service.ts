import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { safeGet, safeSet } from '../storage/safe-storage';
import { isFrugalConnection, readDeviceHints } from '../update/heavy-assets';
import { SfxService } from './sfx.service';

/** The loops under `public/rpg/music/<key>.opus`. */
export type MusicKey =
  | 'title'
  | 'town'
  | 'route'
  | 'cave'
  | 'mist'
  | 'summit'
  | 'elite'
  | 'depths'
  | 'camp'
  | 'battle'
  | 'boss'
  | 'sad';

export interface PlayOptions {
  /** Length of the cross-fade (or fade-out) in milliseconds. */
  readonly fadeMs?: number;
}

export const DEFAULT_FADE_MS = 700;
/** Fade used when the music only has to get out of the way (hidden tab, pause, switched off). */
const QUICK_FADE_MS = 150;
/**
 * Decoded audio is 4 bytes per sample and channel: 22.5 MB a minute at 48 kHz stereo. 32 kHz keeps
 * stereo (some loops are very wide) and everything up to 16 kHz, above which these chiptune loops
 * have next to nothing, and costs a third less (15 MB a minute).
 */
export const DECODE_RATE = 32_000;
/** At most this many decoded loops, and at most this many bytes (the newest one always stays). */
export const MAX_BUFFERS = 3;
export const MAX_BUFFER_BYTES = 48 * 1024 * 1024;
/** After a failed download the same loop is not asked for again for this long. */
export const RETRY_AFTER_MS = 30_000;
/** Between a press and the music it allows to start. */
export const GESTURE_DELAY_MS = 50;
const DUCK_LEVEL = 0.25;
const DEFAULT_VOLUME = 0.5;
/** These always start from the top; every other loop carries on where it was left. */
const RESTARTS: ReadonlySet<MusicKey> = new Set(['title', 'battle', 'boss', 'sad']);
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

interface Voice {
  readonly key: MusicKey;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly duration: number;
  readonly startedAt: number;
  readonly offset: number;
  /** Length of the fade-in, to know the level if it is cut short. */
  readonly fadeIn: number;
}

/**
 * Looping background music (WebAudio). A loop is downloaded and decoded only when it is asked
 * for, plays gaplessly and cross-fades (equal power) into the next one. Nothing sounds before the
 * first user gesture, while the tab is hidden, or while sound is muted; anything that goes wrong
 * (codec, network, decoding) ends in silence, never in an error.
 */
@Injectable({ providedIn: 'root' })
export class MusicService {
  private readonly sfx = inject(SfxService);

  /** `'1'` / `'0'` once the player chose; `null` = the default (on, unless data is precious). */
  private readonly choice = signal(safeGet('music:enabled'));
  private readonly frugal = signal(isFrugalConnection(readDeviceHints()));
  /** The player's music switch. */
  readonly enabled = computed(
    () => this.choice() === '1' || (this.choice() !== '0' && !this.frugal()),
  );
  /** Off only because of Data Saver / a slow connection; switching it on overrides that. */
  readonly offByDataSaver = computed(() => this.choice() === null && this.frugal());
  private readonly _volume = signal(readVolume());
  readonly volume = this._volume.asReadonly();
  private readonly _current = signal<MusicKey | null>(null);
  /** The loop that was asked for (it may still be loading, or be silenced). */
  readonly current = this._current.asReadonly();

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ducker: GainNode | null = null;
  private voice: Voice | null = null;
  private dying: Voice | null = null;
  private paused = false;
  private unlocked = typeof navigator !== 'undefined' && !!navigator.userActivation?.hasBeenActive;
  /** Every change of plan bumps this, so a late download can tell it is no longer wanted. */
  private token = 0;
  private pending: MusicKey | null = null;
  private readonly buffers = new Map<MusicKey, AudioBuffer>();
  private readonly loading = new Map<MusicKey, Promise<AudioBuffer | null>>();
  private readonly failedUntil = new Map<MusicKey, number>();
  private readonly positions = new Map<MusicKey, number>();
  private gestureTimer: ReturnType<typeof setTimeout> | undefined;
  private supported: boolean | null = null;

  constructor() {
    this.listen();
    // Master mute, the music switch and a volume of zero all start or stop the loop.
    effect(() => {
      this.sfx.muted();
      this.enabled();
      this.volume();
      untracked(() => this.sync());
    });
  }

  /** Ask for a loop (`null` = fade out and stop). Asking for the running one changes nothing. */
  play(key: MusicKey | null, opts: PlayOptions = {}): void {
    this._current.set(key);
    this.sync(opts.fadeMs ?? DEFAULT_FADE_MS);
  }

  pause(): void {
    this.paused = true;
    this.sync();
  }

  resume(): void {
    this.paused = false;
    this.sync();
  }

  /** Step back for `ms` milliseconds so a fanfare can be heard. */
  duck(ms: number): void {
    const ctx = this.ctx;
    const gain = this.ducker?.gain;
    if (!ctx || !gain || !this.voice) return;
    const t = ctx.currentTime;
    const from = gain.value;
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(from, t);
    gain.linearRampToValueAtTime(DUCK_LEVEL, t + 0.08);
    gain.setValueAtTime(DUCK_LEVEL, t + 0.08 + Math.max(0, ms) / 1000);
    gain.linearRampToValueAtTime(1, t + 0.5 + Math.max(0, ms) / 1000);
  }

  setEnabled(on: boolean): void {
    this.choice.set(on ? '1' : '0');
    safeSet('music:enabled', on ? '1' : '0');
    // Called from a click: the right moment to start the audio context.
    this.sync();
  }

  setVolume(v: number): void {
    const vol = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
    this._volume.set(vol);
    safeSet('music:volume', String(vol));
    if (this.master) this.master.gain.value = vol;
    this.sync();
  }

  /* ------------------------------------------------------------- playback */

  /** Bring what is heard in line with what is wanted. */
  private sync(fadeMs = DEFAULT_FADE_MS): void {
    const key = this.current();
    const wanted = key !== null && this.mayPlay() ? key : null;
    if (wanted === null) {
      this.cancelPending();
      this.stopVoice(key === null ? fadeMs : QUICK_FADE_MS);
      return;
    }
    if (!this.unlocked) return;
    if (this.voice?.key === wanted) {
      this.cancelPending();
      return;
    }
    if (this.pending === wanted) return;
    const ctx = this.context();
    if (!ctx) return;
    const token = ++this.token;
    this.pending = wanted;
    void this.load(wanted, ctx).then((buffer) => {
      if (token !== this.token) return;
      this.pending = null;
      // The wanted loop is not to be had: silence rather than the wrong music.
      if (!buffer) this.stopVoice(fadeMs);
      else this.start(wanted, buffer, ctx, fadeMs);
    });
  }

  private cancelPending(): void {
    this.token++;
    this.pending = null;
  }

  private mayPlay(): boolean {
    return (
      this.enabled() &&
      this.volume() > 0 &&
      !this.sfx.muted() &&
      !this.paused &&
      typeof document !== 'undefined' &&
      !document.hidden &&
      this.canDecode()
    );
  }

  private start(key: MusicKey, buffer: AudioBuffer, ctx: AudioContext, fadeMs: number): void {
    try {
      this.stopVoice(fadeMs);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.ducker!);
      const t = ctx.currentTime;
      const offset = RESTARTS.has(key) ? 0 : (this.positions.get(key) ?? 0) % buffer.duration;
      const fadeIn = Math.max(0.01, fadeMs / 1000);
      gain.gain.setValueCurveAtTime(
        curve((x) => Math.sin((x * Math.PI) / 2)),
        t,
        fadeIn,
      );
      source.start(t, offset);
      source.onended = () => gain.disconnect();
      this.voice = {
        key,
        source,
        gain,
        duration: buffer.duration,
        startedAt: t,
        offset,
        fadeIn,
      };
    } catch {
      /* stay silent */
    }
  }

  /** Fade the running loop out, remembering where it was. */
  private stopVoice(fadeMs: number): void {
    const v = this.voice;
    const ctx = this.ctx;
    if (!v || !ctx) return;
    this.voice = null;
    const t = ctx.currentTime;
    const played = Math.max(0, t - v.startedAt);
    this.positions.set(v.key, (v.offset + played) % v.duration);
    const level = Math.sin((Math.min(1, played / v.fadeIn) * Math.PI) / 2);
    const fade = Math.max(0.01, fadeMs / 1000);
    try {
      // Never more than one loop on its way out.
      this.dying?.source.stop();
      v.gain.gain.cancelScheduledValues(0);
      v.gain.gain.setValueCurveAtTime(
        curve((x) => level * Math.cos((x * Math.PI) / 2)),
        t,
        fade,
      );
      v.source.stop(t + fade + 0.02);
      this.dying = v;
    } catch {
      v.gain.disconnect();
    }
  }

  /** The shared audio context of the sound effects, with the music's own volume chain. */
  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const ctx = this.sfx.context();
      if (!ctx) return null;
      const master = ctx.createGain();
      master.gain.value = this.volume();
      master.connect(ctx.destination);
      const ducker = ctx.createGain();
      ducker.connect(master);
      this.master = master;
      this.ducker = ducker;
      this.ctx = ctx;
      if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    } catch {
      return null;
    }
    return this.ctx;
  }

  /* -------------------------------------------------------------- loading */

  /** Older Safari cannot read Ogg Opus: do not even download it. */
  private canDecode(): boolean {
    this.supported ??=
      typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs=opus') !== '';
    return this.supported;
  }

  private load(key: MusicKey, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) {
      this.remember(key, cached);
      return Promise.resolve(cached);
    }
    let job = this.loading.get(key);
    if (job) return job;
    if (Date.now() < (this.failedUntil.get(key) ?? 0)) return Promise.resolve(null);
    job = this.fetchAndDecode(key, ctx).finally(() => this.loading.delete(key));
    this.loading.set(key, job);
    return job;
  }

  private async fetchAndDecode(key: MusicKey, ctx: AudioContext): Promise<AudioBuffer | null> {
    let bytes: ArrayBuffer;
    try {
      const response = await fetch(`rpg/music/${key}.opus`);
      if (!response.ok) throw new Error(String(response.status));
      bytes = await response.arrayBuffer();
    } catch {
      this.failedUntil.set(key, Date.now() + RETRY_AFTER_MS);
      return null;
    }
    try {
      const buffer = await decode(bytes, ctx);
      this.remember(key, buffer);
      return buffer;
    } catch {
      // A file that cannot be decoded now never will be.
      this.failedUntil.set(key, Infinity);
      return null;
    }
  }

  /** Least recently used first; drop from the front until both limits hold. */
  private remember(key: MusicKey, buffer: AudioBuffer): void {
    this.buffers.delete(key);
    this.buffers.set(key, buffer);
    let bytes = 0;
    for (const b of this.buffers.values()) bytes += b.length * b.numberOfChannels * 4;
    for (const [oldKey, old] of this.buffers) {
      if (this.buffers.size <= 1) break;
      if (this.buffers.size <= MAX_BUFFERS && bytes <= MAX_BUFFER_BYTES) break;
      this.buffers.delete(oldKey);
      bytes -= old.length * old.numberOfChannels * 4;
    }
  }

  /* --------------------------------------------------------------- events */

  private listen(): void {
    if (typeof document === 'undefined') return;
    const gesture = () => {
      // Escape or Tab do not count for the browser's autoplay rule.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      this.unlocked = true;
      // Also wakes a context that iOS interrupted (phone call, lock screen).
      if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
      // Let the press do its job first: "Continue" on the title screen must not load the title tune.
      clearTimeout(this.gestureTimer);
      this.gestureTimer = setTimeout(() => this.sync(), GESTURE_DELAY_MS);
    };
    const visibility = () => this.sync();
    const online = () => {
      for (const [key, until] of this.failedUntil)
        if (until !== Infinity) this.failedUntil.delete(key);
      this.sync();
    };
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    const network = () => this.frugal.set(isFrugalConnection(readDeviceHints()));

    for (const type of GESTURES) document.addEventListener(type, gesture, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', online);
    connection?.addEventListener?.('change', network);
    inject(DestroyRef).onDestroy(() => {
      for (const type of GESTURES) document.removeEventListener(type, gesture, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', online);
      connection?.removeEventListener?.('change', network);
      clearTimeout(this.gestureTimer);
      this.cancelPending();
      this.stopVoice(0);
      this.buffers.clear();
    });
  }
}

/** Decode at {@link DECODE_RATE}; browsers without an offline context use the playing one. */
function decode(bytes: ArrayBuffer, ctx: AudioContext): Promise<AudioBuffer> {
  const target =
    typeof OfflineAudioContext === 'undefined' ? ctx : new OfflineAudioContext(2, 1, DECODE_RATE);
  return target.decodeAudioData(bytes);
}

function curve(shape: (x: number) => number): Float32Array {
  return Float32Array.from({ length: 33 }, (_, i) => shape(i / 32));
}

function readVolume(): number {
  const raw = safeGet('music:volume');
  const v = raw === null ? DEFAULT_VOLUME : Number(raw);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
}
