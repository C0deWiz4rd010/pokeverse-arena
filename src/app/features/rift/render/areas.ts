/** Attack areas: the picture of a warning is exactly what will be hit. Never left out. */
import { OWNER } from '../../../game/rift/codes';
import { ART_PX, TURN } from '../../../game/rift/fixed';
import { AREA_CAP, FOE_CAP, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { drawArea, type AreaArt } from './area-art';
import { PARKED, snap, type Frame } from './frame';

/** The rims are drawn again over the crowd, a little weaker. */
const RIM_ALPHA = 0.6;

interface Slot {
  readonly base: PSprite;
  readonly grow: PSprite;
  readonly rim: PSprite;
  art: AreaArt | null;
  /** What `art` was drawn for. */
  shape: number;
  owner: number;
  a: number;
  b: number;
}

export class Areas {
  /** For every foe: direction (+1) in which it is about to attack, 0 = not at all. */
  readonly aiming = new Int16Array(FOE_CAP);
  private readonly slots: Slot[];
  private readonly drawn = new Map<string, AreaArt>();

  constructor(
    private readonly PIXI: Pixi,
    floor: PContainer,
    rims: PContainer,
  ) {
    const sprite = (layer: PContainer): PSprite => {
      const s = new PIXI.Sprite(PIXI.Texture.EMPTY);
      s.position.set(PARKED);
      layer.addChild(s);
      return s;
    };
    this.slots = Array.from({ length: AREA_CAP }, () => {
      const slot = { base: sprite(floor), grow: sprite(floor), rim: sprite(rims) };
      slot.rim.alpha = RIM_ALPHA;
      return { ...slot, art: null, shape: 0, owner: 0, a: 0, b: 0 };
    });
  }

  draw({ area }: World, frame: Frame): void {
    this.aiming.fill(0);
    for (let i = 0; i < AREA_CAP; i++) {
      const slot = this.slots[i]!;
      const shape = area.shape[i]!;
      if (shape === 0) {
        if (slot.shape !== 0) this.park(slot);
        continue;
      }
      const owner = area.owner[i]!;
      const a = area.a[i]!;
      const b = area.b[i]!;
      if (slot.shape !== shape || slot.owner !== owner || slot.a !== a || slot.b !== b)
        this.dress(slot, shape, owner, a, b);
      const art = slot.art!;
      const heading = area.heading[i]!;
      const x = snap(area.x[i]! / ART_PX, frame);
      const y = snap(area.y[i]! / ART_PX, frame);
      const turn = (heading / TURN) * Math.PI * 2;
      for (const s of [slot.base, slot.grow, slot.rim]) {
        s.position.set(x, y);
        s.rotation = turn;
      }
      const left = area.windup[i]!;
      const done =
        left > 0 ? Math.min(1, 1 - (left - frame.alpha) / Math.max(1, area.windupMax[i]!)) : 1;
      slot.grow.texture = art.grow[Math.min(art.grow.length - 1, (done * art.grow.length) | 0)]!;
      slot.grow.scale.set(art.scale * (art.growX ? done : 1), art.scale * (art.growY ? done : 1));
      const source = area.source[i]!;
      if (left > 0 && owner === OWNER.foe && source >= 0 && source < FOE_CAP)
        this.aiming[source] = heading + 1;
    }
  }

  /** Forgets all sizes; a new room brings its own. */
  clear(): void {
    for (const slot of this.slots) this.park(slot);
    for (const art of this.drawn.values()) art.destroy();
    this.drawn.clear();
  }

  private dress(slot: Slot, shape: number, owner: number, a: number, b: number): void {
    const key = `${shape}:${owner}:${a}:${b}`;
    let art = this.drawn.get(key);
    if (!art) {
      art = drawArea(this.PIXI, shape, owner, a, b);
      this.drawn.set(key, art);
    }
    Object.assign(slot, { art, shape, owner, a, b });
    slot.base.texture = art.base;
    slot.rim.texture = art.rim;
    for (const s of [slot.base, slot.grow, slot.rim]) {
      s.anchor.set(art.anchorX, art.anchorY);
      s.scale.set(art.scale);
    }
  }

  private park(slot: Slot): void {
    slot.shape = 0;
    slot.art = null;
    for (const s of [slot.base, slot.grow, slot.rim]) {
      s.position.set(PARKED);
      s.texture = this.PIXI.Texture.EMPTY;
    }
  }
}
