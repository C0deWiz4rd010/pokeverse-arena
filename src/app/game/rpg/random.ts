/**
 * The Adventure's game randomness. The seed and the number of draws live in the save, so a reload
 * replays the same results instead of rolling again, and every slot has a stream of its own.
 */
import { SeededRng } from '../../core/utils/rng';

/** What is being rolled. Each purpose counts on its own, so walking villagers can't shift encounters. */
export type RngStream = 'encounter' | 'fish' | 'catch' | 'walk';

export interface RpgRngState {
  readonly seed: number;
  /** Draws made so far, per stream. */
  readonly draws: Partial<Record<RngStream, number>>;
}

/** An unpredictable seed for a new adventure (the only place that needs real chance). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

export function freshRng(seed: number = randomSeed()): RpgRngState {
  return { seed: seed >>> 0, draws: {} };
}

/** The generator for the next draw of `stream`, and the state to store with it. */
export function drawRng(state: RpgRngState, stream: RngStream): { rng: SeededRng; state: RpgRngState } {
  const n = state.draws[stream] ?? 0;
  return {
    rng: new SeededRng(`${state.seed}:${stream}:${n}`),
    state: { seed: state.seed, draws: { ...state.draws, [stream]: n + 1 } },
  };
}
