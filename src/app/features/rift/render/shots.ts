import { ART_PX } from '../../../game/rift/fixed';
import { SHOT_CAP, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED, type Frame } from './frame';

/** Radius of the drawn shots on the sheet, in art pixels. */
const DRAWN_RADIUS = 20 / DETAIL;

/** Everything that flies. Yours are round, theirs have points. */
export class Shots {
  private readonly sprites: PSprite[];

  constructor(
    PIXI: Pixi,
    layer: PContainer,
    private readonly sheet: EffectSheet,
  ) {
    this.sprites = Array.from({ length: SHOT_CAP }, () => {
      const s = new PIXI.Sprite(sheet.shots[0]);
      s.anchor.set(0.5);
      s.position.set(PARKED);
      layer.addChild(s);
      return s;
    });
  }

  draw({ shot }: World, { alpha, strong }: Frame): void {
    const shots = strong ? this.sheet.strongShots : this.sheet.shots;
    for (let i = 0; i < SHOT_CAP; i++) {
      const s = this.sprites[i]!;
      if (shot.kind[i] === 0) {
        s.position.set(PARKED);
        continue;
      }
      const x = shot.px[i]! + (shot.x[i]! - shot.px[i]!) * alpha;
      const y = shot.py[i]! + (shot.y[i]! - shot.py[i]!) * alpha;
      s.texture = shots[shot.owner[i]! & 1]!;
      s.scale.set(shot.r[i]! / ART_PX / DRAWN_RADIUS / DETAIL);
      s.position.set(x / ART_PX, y / ART_PX);
    }
  }
}
