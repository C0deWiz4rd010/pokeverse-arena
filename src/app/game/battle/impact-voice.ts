import type { PokemonType } from '../../core/utils/type-chart';
import { TYPE_FAMILY, type HitFamily, type Impact } from './impact';

/** What the sound of one hit is built from. */
export interface VoiceSpec {
  readonly type: PokemonType;
  readonly impact: Impact;
  readonly speed: number;
}

export type VoiceLayer =
  | {
      readonly kind: 'tone';
      readonly wave: 'sine' | 'square' | 'triangle' | 'sawtooth';
      readonly from: number;
      readonly to: number;
      readonly at: number;
      readonly dur: number;
      readonly gain: number;
    }
  | {
      readonly kind: 'noise';
      readonly from: number;
      readonly to?: number;
      readonly at: number;
      readonly dur: number;
      readonly gain: number;
    };

type Wave = Extract<VoiceLayer, { kind: 'tone' }>['wave'];

const tone = (
  wave: Wave,
  from: number,
  to: number,
  dur: number,
  gain: number,
  at = 0,
): VoiceLayer => ({ kind: 'tone', wave, from, to, at, dur, gain });

const noise = (from: number, dur: number, gain: number, to?: number, at = 0): VoiceLayer =>
  to === undefined
    ? { kind: 'noise', from, at, dur, gain }
    : { kind: 'noise', from, to, at, dur, gain };

/** The thud under every hit that lands. */
const BODY: readonly VoiceLayer[] = [noise(1400, 0.1, 0.26), tone('sine', 170, 55, 0.14, 0.26)];

const COLOUR_GAIN = 0.12;
const c = COLOUR_GAIN;

const COLOUR: Readonly<Record<HitFamily, readonly VoiceLayer[]>> = {
  ember: [noise(900, 0.18, c, 2400), tone('square', 1800, 900, 0.03, c, 0.06)],
  splash: [noise(1200, 0.2, c, 300), tone('sine', 520, 180, 0.14, c)],
  bolt: [tone('square', 1500, 220, 0.07, c), tone('square', 1500, 220, 0.07, c, 0.06)],
  leaf: [noise(2600, 0.14, c, 1200), tone('triangle', 700, 520, 0.09, c)],
  shard: [tone('triangle', 1900, 1900, 0.07, c), tone('triangle', 2550, 2550, 0.11, c, 0.05)],
  psy: [tone('sine', 520, 1040, 0.24, c), tone('sine', 530, 1055, 0.24, c)],
  burst: [tone('square', 130, 70, 0.06, c)],
  debris: [noise(500, 0.22, c), tone('sine', 90, 40, 0.22, c)],
};

/** Keeps types that share a family apart by ear. */
export const TYPE_PITCH: Readonly<Record<PokemonType, number>> = {
  normal: 1,
  fire: 1,
  water: 1,
  poison: 0.72,
  electric: 1,
  grass: 1,
  bug: 1.35,
  ice: 1,
  psychic: 1,
  ghost: 0.6,
  fairy: 1.5,
  dark: 0.75,
  fighting: 0.85,
  steel: 1.6,
  dragon: 0.65,
  flying: 1.25,
  ground: 0.85,
  rock: 1.15,
};

const MAX_GAIN = 0.35;
const MIN_DUR = 0.03;

function pitched(layer: VoiceLayer, pitch: number): VoiceLayer {
  if (layer.kind === 'tone') return { ...layer, from: layer.from * pitch, to: layer.to * pitch };
  return layer.to === undefined
    ? { ...layer, from: layer.from * pitch }
    : { ...layer, from: layer.from * pitch, to: layer.to * pitch };
}

/** A resisted hit sounds quieter and duller. */
function muffled(layer: VoiceLayer): VoiceLayer {
  const gain = layer.gain * 0.6;
  if (layer.kind === 'tone') return { ...layer, gain };
  return layer.to === undefined
    ? { ...layer, gain, from: layer.from * 0.45 }
    : { ...layer, gain, from: layer.from * 0.45, to: layer.to * 0.45 };
}

function layersOf({ type, impact }: VoiceSpec): readonly VoiceLayer[] {
  if (impact.effect === 'immune') return [tone('sine', 150, 110, 0.09, 0.18)];
  const loud = 0.75 + 0.45 * impact.power;
  const long = 1 + 0.5 * impact.power;
  const layers = [
    ...BODY,
    ...COLOUR[TYPE_FAMILY[type]].map((l) => pitched(l, TYPE_PITCH[type])),
  ].map((l) => ({ ...l, gain: l.gain * loud, dur: l.dur * long }));
  if (impact.tier === 'heavy' || impact.tier === 'massive')
    layers.push(tone('sine', 70, 35, 0.26, impact.tier === 'massive' ? 0.32 : 0.24));
  if (impact.effect === 'super') layers.push(tone('triangle', 660, 1320, 0.14, 0.14, 0.02));
  const voiced = impact.effect === 'resist' ? layers.map(muffled) : layers;
  return impact.crit ? [...voiced, tone('square', 900, 300, 0.16, 0.1)] : voiced;
}

export function impactVoice(spec: VoiceSpec): readonly VoiceLayer[] {
  const tempo = Math.sqrt(spec.speed > 0 ? spec.speed : 1);
  return layersOf(spec).map((l) => ({
    ...l,
    at: l.at / tempo,
    dur: Math.max(MIN_DUR, l.dur / tempo),
    gain: Math.min(MAX_GAIN, l.gain),
  }));
}
