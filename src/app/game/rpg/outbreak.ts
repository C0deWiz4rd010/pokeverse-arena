/** The daily mass outbreak: one visited route swarms with one species until the day ends. */
import { SeededRng } from '../../core/utils/rng';
import { visitedFlag } from './travel';
import type { Outbreak, RpgSave } from './rpg-types';

export const OUTBREAK_POOLS: Readonly<Record<string, readonly { readonly species: string; readonly catchRate: number }[]>> = {
  'route-1': [
    { species: 'pichu', catchRate: 190 },
    { species: 'eevee', catchRate: 45 },
    { species: 'nidoran-f', catchRate: 235 },
    { species: 'bellsprout', catchRate: 255 },
  ],
  'route-2': [
    { species: 'cleffa', catchRate: 150 },
    { species: 'igglybuff', catchRate: 170 },
    { species: 'vulpix', catchRate: 190 },
    { species: 'growlithe', catchRate: 190 },
  ],
  'route-3': [
    { species: 'phanpy', catchRate: 120 },
    { species: 'larvitar', catchRate: 45 },
    { species: 'cubone', catchRate: 190 },
  ],
  'route-4': [
    { species: 'togepi', catchRate: 190 },
    { species: 'eevee', catchRate: 45 },
    { species: 'slowpoke', catchRate: 190 },
    { species: 'marill', catchRate: 190 },
  ],
  'route-5': [
    { species: 'riolu', catchRate: 75 },
    { species: 'munchlax', catchRate: 50 },
    { species: 'swinub', catchRate: 225 },
    { species: 'sneasel', catchRate: 60 },
  ],
};

/** Today's outbreak on a map, with the catch rate it brings; null everywhere else. */
export function outbreakOn(save: Pick<RpgSave, 'outbreak'>, mapId: string, day: string): (Outbreak & { readonly catchRate: number }) | null {
  const o = save.outbreak;
  if (!o || o.day !== day || o.map !== mapId) return null;
  const entry = OUTBREAK_POOLS[mapId]?.find((e) => e.species === o.species);
  return entry ? { ...o, catchRate: entry.catchRate } : null;
}

/**
 * Choose today's outbreak once the adventure has begun; the same save back when there is nothing to
 * choose. A stored one of today or later stays, so setting the clock back rolls nothing new.
 */
export function ensureOutbreak(save: RpgSave, day: string): RpgSave {
  if ((save.outbreak && save.outbreak.day >= day) || !save.party.length || !save.flags['first-battle']) return save;
  let routes = Object.keys(OUTBREAK_POOLS).filter((id) => save.flags[visitedFlag(id)]);
  // a Nuzlocke run gets it where a catch is still to be had, if anywhere
  const open = routes.filter((id) => save.nuzlocke && !save.nuzlocke.usedEncounters.includes(id));
  if (open.length) routes = open;
  if (!routes.length) return save;
  const rng = new SeededRng(`${save.rng.seed}:outbreak:${day}`);
  const map = rng.pick(routes);
  return { ...save, outbreak: { day, map, species: rng.pick(OUTBREAK_POOLS[map]!).species } };
}
