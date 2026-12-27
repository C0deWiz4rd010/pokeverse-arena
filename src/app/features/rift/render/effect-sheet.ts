/** Small drawn art that every room needs: shadow, warning sign, digits, shots, puffs, all signs. */
import { KIND } from '../../../game/rift/world';
import type { Pixi, PTexture } from '../../rpg/overworld/pixi-types';
import { ELITE_ART, bubble, guardSpark, halo, solid, tick, wavePip, type Draw } from './mark-art';
import { SheetTextures, newCanvas } from './sheet-textures';

/** Canvas pixels per art pixel. */
export const DETAIL = 4;

const DARK = '#14101f';
const CELL = 64;
const COLUMNS = 8;
/** Side of the part cut out of the plain white cell, far enough from its edges to be stretched. */
export const BAR_CUT = 16;

/**
 * Signs on a 24-unit field around the middle, one per kind of foe: for stand-ins without a picture,
 * and for everybody with strong outlines.
 */
const KIND_SIGNS: readonly (readonly [kind: number, path: string])[] = [
  [KIND.swarmer, 'M-7 5h.1M7 5h.1M0-6h.1'],
  [KIND.runner, 'M-7-7l7 7-7 7M1-7l7 7-7 7'],
  [KIND.shooter, 'M-8 0h16M0-8v16M5 0a5 5 0 1 1-10 0a5 5 0 1 1 10 0'],
  [KIND.thrower, 'M-8 7C-6-9 6-9 8 7M4 3l4 4 3-5'],
  [KIND.guard, 'M0-9l8 3v6c0 5-4 7-8 9c-4-2-8-4-8-9v-6z'],
  [KIND.caller, 'M-8-3v6h4l6 5v-16l-6 5zM6-4q4 4 0 8'],
  [KIND.snorlax, 'M-9 6v-12l5 5 4-7 4 7 5-5v12z'],
  [KIND.steelix, 'M-9 6v-12l5 5 4-7 4 7 5-5v12z'],
  [KIND.giratina, 'M-9 6v-12l5 5 4-7 4 7 5-5v12z'],
];

function outlined(g: CanvasRenderingContext2D, fill: string, width: number): void {
  g.lineJoin = 'round';
  g.lineWidth = width;
  g.strokeStyle = DARK;
  g.stroke();
  g.fillStyle = fill;
  g.fill();
}

function glyph(g: CanvasRenderingContext2D, text: string, size: number): void {
  g.font = `900 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 9;
  g.strokeStyle = DARK;
  g.strokeText(text, 0, 2);
  g.fillStyle = '#ffffff';
  g.fillText(text, 0, 2);
}

/** Yours: a round drop of light. */
const heroShot: Draw = (g) => {
  g.beginPath();
  g.arc(0, 0, 20, 0, Math.PI * 2);
  outlined(g, '#9fdcff', 6);
  g.beginPath();
  g.arc(0, 0, 10, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
};

/** Theirs: a star with points, in the colours of the warnings. */
const foeShot: Draw = (g) => {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 15 : 25;
    g.lineTo(Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r);
  }
  g.closePath();
  outlined(g, '#ffffff', 8);
  g.beginPath();
  g.arc(0, 0, 11, 0, Math.PI * 2);
  g.fillStyle = '#ff5a2a';
  g.fill();
};

/** Yours with strong outlines: an open ring, so that both also differ without any colour. */
const strongHeroShot: Draw = (g) => {
  g.beginPath();
  g.arc(0, 0, 17, 0, Math.PI * 2);
  g.lineWidth = 15;
  g.strokeStyle = DARK;
  g.stroke();
  g.lineWidth = 7;
  g.strokeStyle = '#ffffff';
  g.stroke();
};

/** Theirs with strong outlines: fewer and longer points, and a dark heart. */
const strongFoeShot: Draw = (g) => {
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const r = i % 2 ? 14 : 26;
    g.lineTo(Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r);
  }
  g.closePath();
  outlined(g, '#ffffff', 9);
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fillStyle = DARK;
  g.fill();
};

const shadow: Draw = (g) => {
  g.beginPath();
  g.ellipse(0, 0, 30, 15, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(8, 6, 20, 0.42)';
  g.fill();
};

/** The pale rim around your feet, up to this angle; half a turn is the part in front of you. */
function heroRim(g: CanvasRenderingContext2D, to: number, strong = false): void {
  g.beginPath();
  g.ellipse(0, 0, strong ? 25 : 28, 13, 0, 0, to);
  g.lineWidth = strong ? 13 : 7;
  g.strokeStyle = DARK;
  g.stroke();
  g.lineWidth = strong ? 7 : 4;
  g.strokeStyle = strong ? '#ffffff' : '#c8ecff';
  g.stroke();
}

/** Under you: the shadow with the rim. */
const heroSpot =
  (strong: boolean): Draw =>
  (g) => {
    shadow(g);
    heroRim(g, Math.PI * 2, strong);
  };

/** Over your head and over everybody: the only arrow in the room. */
const heroArrow =
  (strong: boolean): Draw =>
  (g) => {
    const [side, top, tip] = strong ? [22, -16, 18] : [16, -11, 13];
    g.beginPath();
    g.moveTo(-side, top);
    g.lineTo(side, top);
    g.lineTo(0, tip);
    g.closePath();
    outlined(g, strong ? '#ffffff' : '#c8ecff', strong ? 12 : 8);
  };

/** At the edge of the picture, on the side where the boss is; points to the right. */
const bossArrow: Draw = (g) => {
  g.beginPath();
  g.moveTo(-14, -24);
  g.lineTo(26, 0);
  g.lineTo(-14, 24);
  g.lineTo(-4, 0);
  g.closePath();
  outlined(g, '#ffffff', 10);
  g.beginPath();
  g.moveTo(-4, -11);
  g.lineTo(15, 0);
  g.lineTo(-4, 11);
  g.closePath();
  g.fillStyle = '#ff5a2a';
  g.fill();
};

const puff: Draw = (g) => {
  g.fillStyle = '#ffffff';
  g.fillRect(-6, -6, 12, 12);
};

const foeSign =
  (path: string): Draw =>
  (g) => {
    g.beginPath();
    g.arc(0, 0, 28, 0, Math.PI * 2);
    outlined(g, '#2b2440', 5);
    g.scale(1.6, 1.6);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3.4;
    g.lineCap = g.lineJoin = 'round';
    g.stroke(new Path2D(path));
  };

/** What marks you: the rim around your feet, its front half and the arrow over your head. */
interface HeroMarks {
  readonly spot: PTexture;
  readonly front: PTexture;
  readonly arrow: PTexture;
}

export class EffectSheet {
  readonly shadow: PTexture;
  readonly alert: PTexture;
  readonly puff: PTexture;
  /** By `owner`. */
  readonly shots: readonly PTexture[];
  readonly strongShots: readonly PTexture[];
  readonly digits: readonly PTexture[];
  readonly minus: PTexture;
  readonly hero: HeroMarks;
  readonly strongHero: HeroMarks;
  readonly bossArrow: PTexture;
  /** By `kind`; the first is empty. */
  readonly signs: readonly PTexture[];
  /** By the foe column `elite`; the first is empty. */
  readonly elites: readonly PTexture[];
  readonly bubble: PTexture;
  readonly guard: PTexture;
  readonly halo: PTexture;
  readonly tick: PTexture;
  /** A wave that is still to come, and one that has begun. */
  readonly waves: readonly [PTexture, PTexture];
  /** Plain white, `BAR_CUT` on each side. */
  readonly bar: PTexture;
  private readonly sheet: SheetTextures;

  constructor(PIXI: Pixi) {
    const draws: Draw[] = [
      shadow,
      (g) => glyph(g, '!', 54),
      puff,
      heroShot,
      foeShot,
      (g) => glyph(g, '−', 40),
      ...Array.from(
        { length: 10 },
        (_, n): Draw =>
          (g) =>
            glyph(g, String(n), 40),
      ),
      heroSpot(false),
      (g) => heroRim(g, Math.PI),
      heroArrow(false),
      ...KIND_SIGNS.map(([, path]) => foeSign(path)),
      ...ELITE_ART,
      bubble,
      guardSpark,
      halo,
      tick,
      wavePip(false),
      wavePip(true),
      solid,
      bossArrow,
      strongHeroShot,
      strongFoeShot,
      heroSpot(true),
      (g) => heroRim(g, Math.PI, true),
      heroArrow(true),
    ];
    const [canvas, g] = newCanvas(COLUMNS * CELL, Math.ceil(draws.length / COLUMNS) * CELL);
    draws.forEach((draw, i) => {
      g.save();
      g.translate((i % COLUMNS) * CELL + CELL / 2, Math.floor(i / COLUMNS) * CELL + CELL / 2);
      draw(g);
      g.restore();
    });
    const sheet = (this.sheet = new SheetTextures(PIXI, canvas, 'linear'));
    const cuts = draws.map((_, i) =>
      sheet.cut((i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL, CELL, CELL),
    );
    [this.shadow, this.alert, this.puff] = cuts as [PTexture, PTexture, PTexture];
    this.shots = cuts.slice(3, 5);
    this.minus = cuts[5]!;
    this.digits = cuts.slice(6, 16);
    const marks = (at: number): HeroMarks => ({
      spot: cuts[at]!,
      front: cuts[at + 1]!,
      arrow: cuts[at + 2]!,
    });
    this.hero = marks(16);
    const elites = 19 + KIND_SIGNS.length;
    this.signs = [PIXI.Texture.EMPTY, ...cuts.slice(19, elites)];
    const rest = elites + ELITE_ART.length;
    this.elites = [PIXI.Texture.EMPTY, ...cuts.slice(elites, rest)];
    this.bubble = cuts[rest]!;
    this.guard = cuts[rest + 1]!;
    this.halo = cuts[rest + 2]!;
    this.tick = cuts[rest + 3]!;
    this.waves = [cuts[rest + 4]!, cuts[rest + 5]!];
    const plain = rest + 6;
    this.bossArrow = cuts[plain + 1]!;
    this.strongShots = cuts.slice(plain + 2, plain + 4);
    this.strongHero = marks(plain + 4);
    this.bar = sheet.cut(
      (plain % COLUMNS) * CELL + (CELL - BAR_CUT) / 2,
      Math.floor(plain / COLUMNS) * CELL + (CELL - BAR_CUT) / 2,
      BAR_CUT,
      BAR_CUT,
    );
  }

  destroy(): void {
    this.sheet.destroy();
  }
}
