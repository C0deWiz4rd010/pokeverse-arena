/**
 * What an elite carries over its head: the sign of what is special about it, its HP, and above them
 * what is left of its shield. Only elites have bars: they take four times as many hits as
 * others, so it helps to see how far you are. Everybody else falls after a few, and 28 bars would
 * hide the warnings.
 */
import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { FOE_CAP, type World } from '../../../game/rift/world';
import { BAR_CUT, DETAIL, type EffectSheet } from './effect-sheet';
import { PARKED } from './frame';

/** A room has one elite; more than this many at once would go without marks. */
const MOST = 4;
/** Art pixels. */
const WIDTH = 24;
const THICK = 2.5;
const RIM = 1;
const PLATE = 0.72;
/** The bars begin so far left of the middle; the plate stands before them. */
const LEFT = WIDTH / 2 - 4;
/**
 * Where the "!" of an elite goes, from the middle: beside the marks. Above them it would be out of the
 * picture or under the HP of the page sooner than that of others.
 */
export const BESIDE_MARKS = WIDTH - LEFT + 5;

const DARK = 0x14101f;
const HP = 0xffa890;
const SHIELD = 0xe4f5ff;

interface Mark {
  readonly bubble: PSprite;
  readonly back: PSprite;
  readonly hp: PSprite;
  readonly shieldBack: PSprite;
  readonly shield: PSprite;
  readonly plate: PSprite;
  readonly all: readonly PSprite[];
}

/** Puts a bar with its left end at x. */
function stretch(s: PSprite, x: number, y: number, width: number, height: number): void {
  s.position.set(x, y);
  s.scale.set(width / BAR_CUT, height / BAR_CUT);
}

export class EliteMarks {
  private readonly marks: Mark[];
  /** The largest shield seen of each foe, by its place and number: the bar was full then. */
  private readonly id = new Int32Array(FOE_CAP);
  private readonly whole = new Int32Array(FOE_CAP);
  private used = 0;
  private before = 0;

  constructor(
    PIXI: Pixi,
    layer: PContainer,
    private readonly sheet: EffectSheet,
  ) {
    this.marks = Array.from({ length: MOST }, () => {
      const sprite = (texture: PSprite['texture'], tint = 0xffffff, left = false): PSprite => {
        const s = new PIXI.Sprite(texture);
        s.anchor.set(left ? 0 : 0.5, 0.5);
        s.tint = tint;
        s.position.set(PARKED);
        return layer.addChild(s);
      };
      const mark = {
        bubble: sprite(sheet.bubble),
        shieldBack: sprite(sheet.bar, DARK, true),
        shield: sprite(sheet.bar, SHIELD, true),
        back: sprite(sheet.bar, DARK, true),
        hp: sprite(sheet.bar, HP, true),
        plate: sprite(sheet.elites[1]!),
      };
      mark.plate.scale.set(PLATE / DETAIL);
      return { ...mark, all: Object.values(mark) };
    });
  }

  /** A new room: its foes are numbered from 1 again, so what is known of the old ones is wrong. */
  clear(): void {
    this.id.fill(0);
    this.whole.fill(0);
    this.begin();
    this.end();
  }

  /** Before the first elite of a picture. */
  begin(): void {
    this.before = this.used;
    this.used = 0;
  }

  /** Foe `i`; `x`, `top` and `height` are those of its figure, in art pixels. */
  show({ foe }: World, i: number, x: number, top: number, height: number): void {
    const mark = this.marks[this.used];
    if (!mark) return;
    this.used++;
    const shield = foe.shield[i]!;
    if (this.id[i] !== foe.id[i]) this.whole[i] = 0;
    this.id[i] = foe.id[i]!;
    this.whole[i] = Math.max(this.whole[i]!, shield);
    const left = x - LEFT;
    const y = top - 4;
    stretch(mark.back, left - RIM, y, WIDTH + 2 * RIM, THICK + 2 * RIM);
    stretch(mark.hp, left, y, (WIDTH * foe.hp[i]!) / foe.maxHp[i]!, THICK);
    if (shield > 0) {
      const above = y - THICK - RIM;
      stretch(mark.shieldBack, left - RIM, above, WIDTH + 2 * RIM, THICK + 2 * RIM);
      stretch(mark.shield, left, above, (WIDTH * shield) / this.whole[i], THICK);
      mark.bubble.position.set(x, top + height / 2);
      // The drawn one has a radius of 27 units.
      mark.bubble.scale.set((height / 2 + 4) / 27);
    } else {
      for (const s of [mark.shieldBack, mark.shield, mark.bubble]) s.position.set(PARKED);
    }
    mark.plate.texture = this.sheet.elites[foe.elite[i]!]!;
    mark.plate.position.set(left - 5, y - 1);
  }

  /** After the last one: marks that are not needed any more go away. */
  end(): void {
    for (let n = this.used; n < this.before; n++)
      for (const s of this.marks[n]!.all) s.position.set(PARKED);
  }
}
