/** Who the player is: the choosable looks, their default names, and what a name may contain. */
import { PLAYER_LOOKS } from '../../../game/rpg/cast';
import type { SaveService } from '../../../core/storage/save.service';
import type { RpgSave } from '../../../game/rpg/rpg-types';
import { sanitizeSave } from '../../../game/rpg/save';

export type PlayerLook = (typeof PLAYER_LOOKS)[number];

/** Proper names, the same in every language. */
export const LOOK_NAMES: Readonly<Record<PlayerLook, string>> = {
  boy: 'Red',
  girl: 'Leaf',
  redhead: 'Ruby',
  blonde: 'Stella',
  curly: 'Max',
  princess: 'Lilly',
};

export const NAME_MAX = 12;

/**
 * Letters, digits, spaces and a little punctuation: no line breaks, direction overrides or stacked
 * accents that would break the layout. Empty input gets `fallback`.
 */
export function trainerName(input: string, fallback: string): string {
  const clean = input
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} .'\-_!?♀♂]/gu, '')
    .replace(/ +/g, ' ')
    .trim();
  return [...clean].slice(0, NAME_MAX).join('').trim() || fallback;
}

/** A slot's save, read without loading it into the game (slot 1 is the legacy key). */
export function peekSlot(storage: SaveService, slot: number): RpgSave | null {
  const raw = storage.read<unknown>(slot === 1 ? 'rpg:save' : `rpg:save:${slot}`, null);
  return raw === null ? null : sanitizeSave(raw);
}
