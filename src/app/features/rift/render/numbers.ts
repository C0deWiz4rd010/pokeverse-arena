import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED, type Frame } from './frame';

const MOST = 24;
const GLYPHS = 4;
const LIFE_MS = 700;
/** Art pixels from one digit to the next, and how far a number rises. */
const STEP = 6;
const RISE = 10;
/** A hit that a guard or a shield weakened has a smaller number. */
const SMALL = 0.65;

/** Damage numbers. Yours carries a minus sign, so that it is not told apart by colour alone. */
export class Numbers {
  private readonly glyphs: PSprite[];
  private readonly age = new Float32Array(MOST).fill(LIFE_MS);
  private readonly x = new Float32Array(MOST);
  private readonly y = new Float32Array(MOST);
  private readonly length = new Uint8Array(MOST);
  private readonly size = new Float32Array(MOST);
  private next = 0;

  constructor(
    PIXI: Pixi,
    layer: PContainer,
    private readonly sheet: EffectSheet,
  ) {
    this.glyphs = Array.from({ length: MOST * GLYPHS }, () => {
      const s = new PIXI.Sprite(sheet.minus);
      s.anchor.set(0.5);
      s.scale.set(1 / DETAIL);
      s.position.set(PARKED);
      layer.addChild(s);
      return s;
    });
  }

  /**
   * `yours`: you lost these HP. `small`: most of the hit was stopped. The oldest number makes room
   * for a new one.
   */
  show(x: number, y: number, amount: number, yours: boolean, small = false): void {
    const n = this.next;
    this.next = (n + 1) % MOST;
    this.age[n] = 0;
    this.x[n] = x;
    this.y[n] = y;
    let rest = Math.min(amount, yours ? 999 : 9999);
    let digits = 1;
    for (let limit = 10; rest >= limit; limit *= 10) digits++;
    const signs = digits + (yours ? 1 : 0);
    this.length[n] = signs;
    const size = (this.size[n] = small ? SMALL : 1);
    for (let g = GLYPHS - 1; g >= 0; g--) {
      const s = this.glyphs[n * GLYPHS + g]!;
      s.tint = yours ? 0xffa890 : 0xffffff;
      s.scale.set(size / DETAIL);
      if (g >= signs) {
        s.position.set(PARKED);
      } else if (yours && g === 0) {
        s.texture = this.sheet.minus;
      } else {
        s.texture = this.sheet.digits[rest % 10]!;
        rest = Math.floor(rest / 10);
      }
    }
  }

  draw({ dt, calm }: Frame): void {
    for (let n = 0; n < MOST; n++) {
      if (this.age[n]! >= LIFE_MS) continue;
      const age = (this.age[n] = Math.min(LIFE_MS, this.age[n]! + dt));
      const signs = this.length[n]!;
      const y = this.y[n]! - (calm ? 0 : (age / LIFE_MS) * RISE);
      for (let g = 0; g < signs; g++) {
        const x = this.x[n]! + (g - (signs - 1) / 2) * STEP * this.size[n]!;
        if (age < LIFE_MS) this.glyphs[n * GLYPHS + g]!.position.set(x, y);
        else this.glyphs[n * GLYPHS + g]!.position.set(PARKED);
      }
    }
  }

  clear(): void {
    this.age.fill(LIFE_MS);
    for (const s of this.glyphs) s.position.set(PARKED);
  }
}
