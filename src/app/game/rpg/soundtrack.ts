/** Which loop plays where in the Adventure (pure; the player is `core/audio/music.service.ts`). */
import { isDepths } from './depths/ids';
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
  'glimmer-cove': 'mist',
  'starfall-crater': 'summit',
};

export interface Scene {
  /** On the title screen (or no adventure loaded). */
  readonly title: boolean;
  readonly map: string | undefined;
  readonly battle: BattleSetup | null;
  /** The camp panel is open. */
  readonly camp?: boolean;
  /** Set by the running script. */
  readonly mood?: 'sad' | null;
}

export function trackFor({ title, map, battle, camp, mood }: Scene): MusicKey {
  if (title || !map) return 'title';
  // Leaders, the League's champion and the Crystal Wardens are worth more than a wild Rattata.
  if (battle) return battle.badge || battle.ending || battle.winFlag?.startsWith('depths-guard:') ? 'boss' : 'battle';
  if (mood) return mood;
  if (camp) return 'camp';
  if (isDepths(map)) return 'depths';
  return PLACES[map] ?? 'town';
}
