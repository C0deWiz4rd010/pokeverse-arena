/** What pressing A does: who or what the player faces, decided without side effects. */
import { ahead, signAt, tileAt } from './movement';
import { npcAtRuntime, type NpcPositions } from './npc-walk';
import type { MapDef, NpcDef, RpgSave, TrainerDef } from './rpg-types';

export type Interaction =
  | { readonly kind: 'nurse' | 'shop' | 'starter' }
  | { readonly kind: 'challenge' | 'rematch'; readonly trainer: TrainerDef; readonly npc: NpcDef }
  | { readonly kind: 'script' | 'mute'; readonly npc: NpcDef }
  | { readonly kind: 'sign'; readonly text: string }
  /** Nobody and nothing written: maybe a bush here, maybe water ahead. */
  | { readonly kind: 'field'; readonly x: number; readonly y: number; readonly water: boolean };

export function interactionAt(save: RpgSave, map: MapDef, npcs: NpcPositions): Interaction {
  const t = ahead(save.x, save.y, save.facing);
  const npc = npcAtRuntime(map, npcs, t.x, t.y);
  if (npc) {
    if (npc.kind === 'heal') return { kind: 'nurse' };
    if (npc.kind === 'shop') return { kind: 'shop' };
    if (npc.kind === 'professor' && !save.flags['starter']) return { kind: 'starter' };
    const trainer = npc.kind === 'trainer' ? npc.trainer : undefined;
    if (trainer) return { kind: save.flags[trainer.flag] ? 'rematch' : 'challenge', trainer, npc };
    return { kind: npc.script.length ? 'script' : 'mute', npc };
  }
  const sign = signAt(map, t.x, t.y);
  if (sign) return { kind: 'sign', text: sign };
  return { kind: 'field', x: t.x, y: t.y, water: tileAt(map, t.x, t.y) === 'water' };
}
