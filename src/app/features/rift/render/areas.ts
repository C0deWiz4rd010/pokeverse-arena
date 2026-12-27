/**
 * Everything on the floor: attack areas, whose picture is exactly what will be hit, and the rifts
 * out of which foes come. Never left out. What can hurt you lies on top of all the rest.
 */
import { AREA_SHAPE, OWNER, RIFT_SHAPE } from '../../../game/rift/codes';
import { isYours } from '../../../game/rift/boon-moves';
import { ART_PX, TURN } from '../../../game/rift/fixed';
import { GHOST } from '../../../game/rift/geometry';
import { AREA_CAP, FOE_CAP, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { LOOK, drawArea, type AreaArt } from './area-art';
import { PARKED, snap, type Frame } from './frame';
import { drawRift } from './rift-art';
import { typeTints } from './type-tints';

/** The rims are drawn again over the crowd, a little weaker, and those of your boons much weaker. */
const RIM_ALPHA = 0.6;
/** Your own areas step back when there shall be less going on. */
const CALM_YOURS = 0.55;
const BOON_RIM_ALPHA = 0.3;
const BOON_ALPHA = 0.8;

/** Who draws the pictures; specs have no canvas. */
export const AREA_ARTISTS = { area: drawArea, rift: drawRift };

/** What lies over what. */
const RANKS = 3;
function rankOf(shape: number, owner: number): number {
  return shape === RIFT_SHAPE ? 1 : owner === OWNER.foe ? 2 : 0;
}

/**
 * A place in the pile, not one certain area: your areas take the lowest places and the warnings the
 * highest, so nobody has to sort sprites.
 */
interface Place {
  readonly base: PSprite;
  readonly grow: PSprite;
  readonly rim: PSprite;
  readonly all: readonly PSprite[];
  /** What its sprites are dressed as. */
  art: AreaArt | null;
}

/** Where the rims go, both over the crowd. */
export interface Rims {
  /** They let everything shine through, so they lie over you and the shots too. */
  readonly usual: PContainer;
  /** They hide what is below them, so you and the shots must be above. */
  readonly strong: PContainer;
}

export class Areas {
  /** For every foe: direction (+1) in which it is about to attack, 0 = not at all. */
  readonly aiming = new Int16Array(FOE_CAP);
  private readonly places: Place[];
  private used = 0;
  private readonly drawn = new Map<string, AreaArt>();
  private readonly tints = typeTints();
  /** Whether the pictures in use have strong outlines. */
  private strong = false;

  /** The picture of each area in the pool and what it was drawn for, so that none is looked up twice. */
  private readonly art = new Array<AreaArt | null>(AREA_CAP).fill(null);
  private readonly shape = new Int32Array(AREA_CAP);
  private readonly look = new Int32Array(AREA_CAP);
  private readonly a = new Int32Array(AREA_CAP);
  private readonly b = new Int32Array(AREA_CAP);

  constructor(
    private readonly PIXI: Pixi,
    floor: PContainer,
    private readonly rims: Rims,
    private readonly artists = AREA_ARTISTS,
  ) {
    const sprite = (layer: PContainer): PSprite => {
      const s = new PIXI.Sprite(PIXI.Texture.EMPTY);
      s.position.set(PARKED);
      layer.addChild(s);
      return s;
    };
    this.places = Array.from({ length: AREA_CAP }, () => {
      const [base, grow, rim] = [sprite(floor), sprite(floor), sprite(rims.usual)];
      return { base, grow, rim, all: [base, grow, rim], art: null };
    });
  }

  draw({ area }: World, frame: Frame): void {
    if (this.strong !== frame.strong) {
      // The other pictures stay: the library may still count them in what it draws, see `clear`.
      this.strong = frame.strong;
      this.art.fill(null);
      const layer = frame.strong ? this.rims.strong : this.rims.usual;
      for (const { rim } of this.places) layer.addChild(rim);
    }
    this.aiming.fill(0);
    let count = 0;
    for (let rank = 0; rank < RANKS; rank++) {
      for (let i = 0; i < AREA_CAP; i++) {
        const shape = area.shape[i]!;
        if (shape !== 0 && rankOf(shape, area.owner[i]!) === rank)
          this.show(area, i, this.places[count++]!, frame);
      }
    }
    for (let n = count; n < this.used; n++) this.park(this.places[n]!);
    this.used = count;
  }

  private show(area: World['area'], i: number, place: Place, frame: Frame): void {
    const owner = area.owner[i]!;
    const source = area.source[i]!;
    const type = area.type[i]!;
    // Without a type it is no attack but a show, whose source means something else.
    const boon = owner === OWNER.hero && type !== 0 && !isYours(source);
    const shape = area.shape[i]!;
    const foe = shape === AREA_SHAPE.lane && type === GHOST ? LOOK.ghost : LOOK.foe;
    const look = owner === OWNER.foe ? foe : boon ? LOOK.boon : LOOK.yours;
    const art = this.artOf(i, shape, look, area.a[i]!, area.b[i]!);
    if (place.art !== art) this.dress(place, art);
    const { base, grow, rim } = place;
    const back = frame.calm && owner === OWNER.hero && shape !== RIFT_SHAPE ? CALM_YOURS : 1;
    base.alpha = grow.alpha = back * (boon ? BOON_ALPHA : 1);
    const full = shape === RIFT_SHAPE || (frame.strong && owner === OWNER.foe);
    rim.alpha = back * (boon ? BOON_RIM_ALPHA : full ? 1 : RIM_ALPHA);
    grow.tint = boon ? this.tints[type]! : 0xffffff;
    const heading = area.heading[i]!;
    const x = snap(area.x[i]! / ART_PX, frame);
    const y = snap(area.y[i]! / ART_PX, frame);
    const turn = (heading / TURN) * Math.PI * 2;
    for (const s of place.all) {
      s.position.set(x, y);
      s.rotation = turn;
    }
    const left = area.windup[i]!;
    const done =
      left > 0 ? Math.min(1, 1 - (left - frame.alpha) / Math.max(1, area.windupMax[i]!)) : 1;
    grow.texture = art.grow[Math.min(art.grow.length - 1, (done * art.grow.length) | 0)]!;
    const size = art.growFrom + (1 - art.growFrom) * done;
    grow.scale.set(art.scale * (art.growX ? size : 1), art.scale * (art.growY ? size : 1));
    if (left > 0 && owner === OWNER.foe && source >= 0 && source < FOE_CAP)
      this.aiming[source] = heading + 1;
  }

  /**
   * Forgets all sizes; a new room brings its own. Only together with something that shows a new
   * picture, as the painted room does: a sprite that is put away does not make the library list its
   * textures anew, and then it fails over one that is gone.
   */
  clear(): void {
    for (const place of this.places) this.park(place);
    this.used = 0;
    for (const art of this.drawn.values()) art.destroy();
    this.drawn.clear();
    this.art.fill(null);
  }

  private artOf(i: number, shape: number, look: number, a: number, b: number): AreaArt {
    const known = this.art[i];
    if (
      known &&
      this.shape[i] === shape &&
      this.look[i] === look &&
      this.a[i] === a &&
      this.b[i] === b
    )
      return known;
    const { PIXI, artists, strong } = this;
    const key = `${shape}:${look}:${a}:${b}:${strong}`;
    let art = this.drawn.get(key);
    if (!art) {
      art =
        shape === RIFT_SHAPE
          ? artists.rift(PIXI, a)
          : artists.area(PIXI, shape, look, a, b, strong);
      this.drawn.set(key, art);
    }
    this.art[i] = art;
    this.shape[i] = shape;
    this.look[i] = look;
    this.a[i] = a;
    this.b[i] = b;
    return art;
  }

  private dress(place: Place, art: AreaArt): void {
    place.art = art;
    place.base.texture = art.base;
    place.rim.texture = art.rim;
    for (const s of place.all) {
      s.anchor.set(art.anchorX, art.anchorY);
      s.scale.set(art.scale);
    }
  }

  private park(place: Place): void {
    place.art = null;
    for (const s of place.all) {
      s.position.set(PARKED);
      s.texture = this.PIXI.Texture.EMPTY;
    }
  }
}
