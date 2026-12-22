import { CHAR_WALK_FRAMES, TILE_PX } from './atlas';
import type { Direction, MapDef } from '../../../game/rpg/rpg-types';
import type { NpcPositions } from '../../../game/rpg/npc-walk';
import type { AtlasTextures } from './atlas-textures';
import type { StepTween } from './motion';
import { REDUCED, type Pixi, type PContainer, type PSprite } from './pixi-types';

/** The player and the NPCs: walk sprites, poses and their movement between tiles. */
export class Actors {
  private player: PContainer | null = null;
  /** Per-character animation state: sheet key, facing and gait. */
  private readonly charMeta = new Map<PContainer, { key: string; dir: Direction; moving: boolean }>();
  /** npc id → container, so wanderers can glide to their runtime tile. */
  private readonly npcSprites = new Map<string, PContainer>();
  private frame = 0;

  constructor(
    private readonly PIXI: Pixi,
    private readonly textures: AtlasTextures,
    private readonly layer: PContainer,
  ) {}

  /** Put the map's cast on the (already cleared) layer; NPCs before the player. */
  spawn(map: MapDef, positions: NpcPositions, look: string, at: { x: number; y: number }, facing: Direction): void {
    this.npcSprites.clear();
    this.charMeta.clear();
    // NPCs (runtime positions — wanderers glide between tiles)
    for (const npc of map.npcs) {
      const p = positions[npc.id] ?? npc;
      const s = this.makeChar(npc.sprite, p.x, p.y, npc.facing);
      this.npcSprites.set(npc.id, s);
      this.layer.addChild(s);
    }
    this.player = this.makeChar(look, at.x, at.y, facing);
    this.layer.addChild(this.player);
  }

  /** Advance the walk cycle clock. */
  setFrame(frame: number): void {
    this.frame = frame;
  }

  /** Live-swap the player's look when customization changes (sheets preloaded). */
  setLook(look: string, moving: boolean): void {
    if (!this.player) return;
    const meta = this.charMeta.get(this.player);
    if (meta && meta.key !== look && this.textures.hasChar(look)) {
      meta.key = look;
      this.pose(this.player, null, moving);
    }
  }

  turnPlayer(dir: Direction): void {
    this.pose(this.player, dir, false);
  }

  updatePlayer(step: StepTween): void {
    const player = this.player;
    if (!player) return;
    const stepping = step.active;
    player.x = (step.x + 0.5) * TILE_PX;
    player.y = (step.y + 0.5) * TILE_PX;
    // Real walk frames while stepping; the sprite arcs over ledges while the
    // shadow stays grounded.
    this.pose(player, null, stepping);
    const s = this.sprite(player);
    if (s && !REDUCED) {
      if (stepping && step.hopped) s.y = -Math.sin(step.t * Math.PI) * 7;
      else s.y = stepping ? -Math.abs(Math.sin(this.frame / 5)) * 1 : 0;
    }
  }

  /** Glide NPC sprites toward their runtime tiles (wanderers move; statics sit). `ease` 1 snaps. */
  updateNpcs(positions: NpcPositions, ease: number): void {
    for (const [id, s] of this.npcSprites) {
      const p = positions[id];
      if (!p) continue;
      const tx = (p.x + 0.5) * TILE_PX;
      const ty = (p.y + 0.5) * TILE_PX;
      const dx = tx - s.x;
      const dy = ty - s.y;
      s.x += dx * ease;
      s.y += dy * ease;
      if (Math.abs(tx - s.x) < 0.4) s.x = tx;
      if (Math.abs(ty - s.y) < 0.4) s.y = ty;
      // wanderers face their travel direction and cycle walk frames mid-glide
      const gliding = ease < 1 && Math.abs(dx) + Math.abs(dy) > 1.2;
      const dir: Direction | null = !gliding ? null : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      this.pose(s, dir, gliding);
    }
  }

  /** A character = soft drop shadow + a 4-direction walk sprite, in one container. */
  private makeChar(key: string, x: number, y: number, facing: Direction = 'down'): PContainer {
    const pixi = this.PIXI;
    const c = new pixi.Container();
    c.x = (x + 0.5) * TILE_PX;
    c.y = (y + 0.5) * TILE_PX;
    const shadow = new pixi.Graphics().ellipse(0, TILE_PX * 0.38, TILE_PX * 0.3, TILE_PX * 0.12).fill({ color: 0x000000, alpha: 0.32 });
    const s = new pixi.Sprite(this.textures.char(key, facing, 0));
    s.anchor.set(0.5, 0.5);
    c.addChild(shadow, s);
    this.charMeta.set(c, { key, dir: facing, moving: false });
    return c;
  }

  /** The walk sprite inside a character container. */
  private sprite(c: PContainer | null): PSprite | null {
    return (c?.children[1] as PSprite | undefined) ?? null;
  }

  /** Point a character in a direction and step its walk cycle (frame 0 = idle). */
  private pose(c: PContainer | null, dir: Direction | null, moving: boolean): void {
    if (!c) return;
    const meta = this.charMeta.get(c);
    const s = this.sprite(c);
    if (!meta || !s) return;
    meta.dir = dir ?? meta.dir;
    meta.moving = moving;
    const frame = moving && !REDUCED ? Math.floor(this.frame / 7) % CHAR_WALK_FRAMES : 0;
    s.texture = this.textures.char(meta.key, meta.dir, frame);
  }
}
