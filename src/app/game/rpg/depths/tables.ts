/** What lives in the Crystal Depths: wild Pokémon by floor, the Wardens and Petra's stall. */
import type { DepthsBuyId, EncounterEntry, ItemId, TrainerDef } from '../rpg-types';

const wild = (species: string, weight: number, catchRate: number) => ({ species, weight, catchRate });

/** Five floors per band; the last one goes on forever. */
const BANDS = [
  [wild('roggenrola', 4, 200), wild('woobat', 4, 190), wild('carbink', 3, 60), wild('sableye', 2, 45), wild('mawile', 2, 45), wild('larvitar', 1, 45)],
  [wild('boldore', 4, 120), wild('golbat', 3, 90), wild('bronzor', 3, 190), wild('drilbur', 3, 120), wild('glimmet', 2, 70), wild('beldum', 1, 3)],
  [wild('lairon', 4, 90), wild('noibat', 3, 190), wild('nosepass', 2, 200), wild('gabite', 1, 45), wild('gible', 1, 45), wild('bagon', 1, 45), wild('deino', 1, 45)],
  [wild('excadrill', 3, 60), wild('gigalith', 3, 45), wild('crobat', 3, 90), wild('rhyperior', 1, 30), wild('sliggoo', 2, 45), wild('dreepy', 1, 45), wild('jangmo-o', 1, 45)],
];

export function wildTable(floor: number): EncounterEntry[] {
  const min = Math.min(70, 36 + floor);
  const band = BANDS[Math.min(BANDS.length - 1, Math.floor((floor - 1) / 5))]!;
  return band.map((e) => ({ ...e, min, max: min + 2 }));
}

const WARDEN_TEAMS: readonly (readonly string[])[] = [
  ['sableye', 'lairon'],
  ['bronzong', 'glimmora', 'gigalith'],
  ['excadrill', 'aggron', 'metagross'],
  ['dragapult', 'hydreigon', 'garchomp'],
  ['aerodactyl', 'steelix', 'carbink', 'tyranitar'],
];

export const WARDEN_FLAG = 'depths-guard:';

/** The Warden of a fifth floor; the last of its team is the ace. */
export function wardenTrainer(floor: number): TrainerDef {
  const k = Math.max(1, Math.floor(floor / 5));
  const species = WARDEN_TEAMS[Math.min(k, WARDEN_TEAMS.length) - 1]!;
  const level = Math.min(75, 37 + 5 * k);
  return {
    name: 'Crystal Warden',
    team: species.map((s, i) => ({ species: s, level: level + (i === species.length - 1 ? 1 : 0) })),
    reward: 0,
    intro: 'Warden: The crystals remember every Champion. Let them remember you.',
    defeat: 'Warden: Bright. Go deeper, if you dare.',
    flag: `${WARDEN_FLAG}${floor}`,
  };
}

export interface DepthsReward {
  readonly id: DepthsBuyId;
  readonly label: string;
  readonly item: ItemId;
  readonly qty: number;
  readonly cost: number;
}

/** Each is sold once per adventure, so shards never turn into money. */
export const DEPTHS_REWARDS: readonly DepthsReward[] = [
  { id: 'balls', label: '20 Ultra Balls', item: 'ultra-ball', qty: 20, cost: 25 },
  { id: 'ethers', label: '5 Max Ethers', item: 'max-ether', qty: 5, cost: 30 },
  { id: 'potions', label: '5 Max Potions', item: 'max-potion', qty: 5, cost: 30 },
  { id: 'revives', label: '3 Max Revives', item: 'max-revive', qty: 3, cost: 40 },
  { id: 'wise', label: 'Wise Glasses', item: 'wise-glasses', qty: 1, cost: 50 },
  { id: 'muscle', label: 'Muscle Band', item: 'muscle-band', qty: 1, cost: 50 },
  { id: 'leftovers', label: 'Leftovers', item: 'leftovers', qty: 1, cost: 60 },
];

export const boughtFlag = (id: DepthsBuyId): string => `depths-bought:${id}`;
