import { SeededRng } from '../../core/utils/rng';

/**
 * The luck of a fight: the same numbers as {@link SeededRng}, but without memory. There a function of
 * its own returns every number as a fraction, and unless the engine happens to inline that function,
 * the fraction becomes an object in memory. A fight throws the dice for every hit, so here only
 * whole numbers leave a function on the way to `int`.
 */
export class FightLuck extends SeededRng {
  private bits: number;

  constructor(seed: number | string) {
    super(seed);
    this.bits = super.snapshot | 0;
  }

  static override restore(snapshot: number): FightLuck {
    return new FightLuck(snapshot);
  }

  override get snapshot(): number {
    return this.bits >>> 0;
  }

  override next(): number {
    return (this.draw() >>> 0) / 4294967296;
  }

  override int(min: number, max: number): number {
    return Math.floor(((this.draw() >>> 0) / 4294967296) * (max - min + 1)) + min;
  }

  /** The next 32 bits, as in `SeededRng.next`. */
  private draw(): number {
    const state = (this.bits + 0x6d2b79f5) | 0;
    this.bits = state;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return t ^ (t >>> 14);
  }
}
