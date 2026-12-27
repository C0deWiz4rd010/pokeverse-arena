import { TILE_PX } from './atlas';
import { CHAR_WALK_FRAMES, charFrameRect } from './char-atlas';
import { lookFor } from '../../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import type { TrainerArt } from '../ui/trainer-art';
import { EMOTES, type EmoteKey } from '../../../game/rpg/cast';
import type { Direction, MapDef } from '../../../game/rpg/rpg-types';
import type { NpcPositions } from '../../../game/rpg/npc-walk';
import type { AtlasTextures } from './atlas-textures';
import type { SpriteOp } from './plan';
import type { StepTween } from './motion';
import { REDUCED, type Pixi, type PContainer, type PSprite } from './pixi-types';

interface Actor {
  readonly c: PContainer;
  readonly body: PSprite;
  readonly cover: PSprite;
  sheet: HTMLCanvasElement;
  dir: Direction;
  emote: { s: PSprite; until: number; born: number } | null;
}

/** The bottom of a figure, from its tile's centre: the lower edge of the tile. */
const FEET = TILE_PX / 2;
/** The bottom of an emote bubble: just over the head of the 24 px figure. */
const BUBBLE = -14;

/** The player and the NPCs: walk sprites, poses, emote bubbles and their movement between tiles. */
export class Actors {
  private player: Actor | null = null;
  /** npc id → actor, so wanderers can glide to their runtime tile. */
  private readonly npcs = new Map<string, Actor>();
  private frame = 0;
  private cover: SpriteOp | null = null;
  private map: MapDef | null = null;

  constructor(
    private readonly PIXI: Pixi,
    private readonly textures: AtlasTextures,
    private readonly layer: PContainer,
    private readonly art: TrainerArt,
  ) {}

  /** Put the map's cast on the (already cleared) layer; NPCs before the player. */
  spawn(
    map: MapDef,
    cover: SpriteOp | null,
    positions: NpcPositions,
    look: TrainerLook,
    at: { x: number; y: number },
    facing: Direction,
  ): void {
    this.npcs.clear();
    this.cover = cover;
    this.map = map;
    for (const npc of map.npcs) {
      const p = positions[npc.id] ?? npc;
      const a = this.make(lookFor(npc.sprite), p.x, p.y, npc.facing);
      this.npcs.set(npc.id, a);
    }
    this.player = this.make(look, at.x, at.y, facing);
  }

  /** Advance the walk cycle clock. */
  setFrame(frame: number): void {
    this.frame = frame;
  }

  /** Live-swap the player's look when customization changes. */
  setLook(look: TrainerLook): void {
    const sheet = this.art.sheet(look);
    if (this.player && this.player.sheet !== sheet) {
      this.player.sheet = sheet;
      this.pose(this.player, null, false);
    }
  }

  turnPlayer(dir: Direction): void {
    if (this.player) this.pose(this.player, dir, false);
  }

  updatePlayer(step: StepTween, running: boolean): void {
    const player = this.player;
    if (!player) return;
    const stepping = step.active;
    this.place(player, (step.x + 0.5) * TILE_PX, (step.y + 0.5) * TILE_PX);
    this.pose(player, null, stepping, running ? 4 : 7);
    // a ledge hop arcs while the shadow stays on the ground
    player.body.y = FEET - (!REDUCED && stepping && step.hopped ? Math.round(Math.sin(step.t * Math.PI) * 9) : 0);
    this.grass(player, step.active && step.hopped ? null : { x: step.x, y: step.y });
    this.emotes(player);
  }

  /** Glide NPC sprites toward their runtime tiles (wanderers move; statics sit). `ease` 1 snaps. */
  updateNpcs(positions: NpcPositions, ease: number): void {
    for (const [id, a] of this.npcs) {
      const p = positions[id];
      if (p) {
        const tx = (p.x + 0.5) * TILE_PX;
        const ty = (p.y + 0.5) * TILE_PX;
        const dx = tx - a.c.x;
        const dy = ty - a.c.y;
        let x = a.c.x + dx * ease, y = a.c.y + dy * ease;
        if (Math.abs(tx - x) < 0.4) x = tx;
        if (Math.abs(ty - y) < 0.4) y = ty;
        this.place(a, x, y);
        // wanderers face their travel direction and cycle walk frames mid-glide
        const gliding = ease < 1 && Math.abs(dx) + Math.abs(dy) > 1.2;
        const dir: Direction | null = !gliding
          ? p.facing
          : Math.abs(dx) > Math.abs(dy)
            ? dx < 0 ? 'left' : 'right'
            : dy < 0 ? 'up' : 'down';
        this.pose(a, dir, gliding);
        this.grass(a, p);
      }
      this.emotes(a);
    }
  }

  /** Pop an emote bubble above an NPC or the player for `ms`. */
  emote(who: string, key: EmoteKey, ms: number): void {
    const a = who === 'player' ? this.player : this.npcs.get(who);
    if (!a) return;
    a.emote?.s.destroy();
    const i = Math.max(0, EMOTES.findIndex(([k]) => k === key));
    const s = new this.PIXI.Sprite(this.textures.rect('emotes', i * TILE_PX, 0, TILE_PX, TILE_PX));
    s.anchor.set(0.5, 1);
    s.y = BUBBLE;
    a.c.addChild(s);
    const now = performance.now();
    a.emote = { s, born: now, until: now + ms };
  }

  private emotes(a: Actor): void {
    const e = a.emote;
    if (!e) return;
    const now = performance.now();
    if (now >= e.until) {
      e.s.destroy();
      a.emote = null;
      return;
    }
    // a little pop on arrival
    const age = now - e.born;
    e.s.y = BUBBLE - (REDUCED || age > 180 ? 0 : Math.round(Math.sin((age / 180) * Math.PI) * 4));
  }

  /** Tall grass hides the feet of whoever stands in it. */
  private grass(a: Actor, at: { x: number; y: number } | null): void {
    a.cover.visible = !!at && !!this.cover && this.map?.tiles[Math.round(at.y)]?.[Math.round(at.x)] === 'tallgrass';
  }

  private place(a: Actor, x: number, y: number): void {
    a.c.position.set(x, y);
    a.c.zIndex = y;
  }

  /** A character = soft drop shadow + a 4-direction walk sprite + grass over the feet. */
  private make(look: TrainerLook, x: number, y: number, facing: Direction): Actor {
    const c = new this.PIXI.Container();
    const shadow = new this.PIXI.Graphics().ellipse(0, TILE_PX * 0.4, TILE_PX * 0.3, TILE_PX * 0.12).fill({ color: 0x000000, alpha: 0.28 });
    const sheet = this.art.sheet(look);
    const body = new this.PIXI.Sprite(this.textures.person(sheet, charFrameRect(facing, 0)));
    body.anchor.set(0.5, 1);
    body.y = FEET;
    const cover = new this.PIXI.Sprite();
    const op = this.cover;
    if (op) {
      cover.texture = this.textures.rect(op.s, op.sx, op.sy, op.w, op.h);
      if (op.tint !== undefined) cover.tint = op.tint;
    }
    cover.position.set(-TILE_PX / 2, 1);
    cover.visible = false;
    c.addChild(shadow, body, cover);
    const actor: Actor = { c, body, cover, sheet, dir: facing, emote: null };
    this.place(actor, (x + 0.5) * TILE_PX, (y + 0.5) * TILE_PX);
    this.layer.addChild(c);
    return actor;
  }

  /** Point a character in a direction and step its walk cycle (frame 0 = idle). */
  private pose(a: Actor, dir: Direction | null, moving: boolean, pace = 7): void {
    a.dir = dir ?? a.dir;
    const frame = moving && !REDUCED ? Math.floor(this.frame / pace) % CHAR_WALK_FRAMES : 0;
    a.body.texture = this.textures.person(a.sheet, charFrameRect(a.dir, frame));
  }
}
