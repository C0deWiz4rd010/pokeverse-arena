import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED, type Frame } from './frame';

const MOST = 64;
const LIFE_MS = 320;

/** Little squares that fly apart: dust of a dodge, sparks of a hit. Decoration only. */
export class Puffs {
  private readonly sprites: PSprite[];
  private readonly age = new Float32Array(MOST).fill(LIFE_MS);
  private readonly vx = new Float32Array(MOST);
  private readonly vy = new Float32Array(MOST);
  private next = 0;

  constructor(PIXI: Pixi, layer: PContainer, sheet: EffectSheet) {
    this.sprites = Array.from({ length: MOST }, () => {
      const s = new PIXI.Sprite(sheet.puff);
      s.anchor.set(0.5);
      s.position.set(PARKED);
      layer.addChild(s);
      return s;
    });
  }

  burst(x: number, y: number, count: number, tint: number): void {
    for (let i = 0; i < count; i++) {
      const n = this.next;
      this.next = (n + 1) % MOST;
      const turn = Math.random() * Math.PI * 2;
      const speed = 0.02 + Math.random() * 0.04;
      this.age[n] = 0;
      this.vx[n] = Math.cos(turn) * speed;
      this.vy[n] = Math.sin(turn) * speed;
      const s = this.sprites[n]!;
      s.tint = tint;
      s.position.set(x, y);
    }
  }

  draw({ dt }: Frame): void {
    for (let n = 0; n < MOST; n++) {
      if (this.age[n]! >= LIFE_MS) continue;
      const age = (this.age[n] = this.age[n]! + dt);
      const s = this.sprites[n]!;
      if (age >= LIFE_MS) {
        s.position.set(PARKED);
        continue;
      }
      s.position.set(s.x + this.vx[n]! * dt, s.y + this.vy[n]! * dt);
      s.scale.set((1 - (age / LIFE_MS) * 0.7) / DETAIL);
    }
  }

  clear(): void {
    this.age.fill(LIFE_MS);
    for (const s of this.sprites) s.position.set(PARKED);
  }
}
