/** Which loop plays where in the Adventure (pure; the player is `core/audio/music.service.ts`). */
import type { BattleSetup } from './rpg-types';
import type { MusicKey } from '../../core/audio/music.service';

/** Towns, houses, Centers and marts share the village tune; everything else is listed. */
const PLACES: Readonly<Record<string, MusicKey>> = {
  'route-1': 'route',
  'route-2': 'route',
  'route-3': 'route',
  'route-4': 'mist',
  mistfall: 'mist',
  'route-5': 'summit',
  crownspire: 'summit',
  cave: 'cave',
  gym: 'elite',
  gym2: 'elite',
  gym3: 'elite',
  gym4: 'elite',
  'elite-hall': 'elite',
};

export interface Scene {
  /** On the title screen (or no adventure loaded). */
  readonly title: boolean;
  readonly map: string | undefined;
  readonly battle: BattleSetup | null;
}

export function trackFor({ title, map, battle }: Scene): MusicKey {
  if (title || !map) return 'title';
  // Leaders and the League's champion are worth more than a wild Rattata.
  if (battle) return battle.badge || battle.ending ? 'boss' : 'battle';
  return PLACES[map] ?? 'town';
}
