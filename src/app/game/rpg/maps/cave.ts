import type { MapDef } from '../rpg-types';
import { parseTiles } from './legend';
import { trainerNpc } from './trainer-npc';

// Rocky Cave — encounters on every step (everywhere). Holds a Great Ball.
const ROWS = [
  '###########',
  '#.........#',
  '#.##...##.#',
  '#.........#',
  '#.##...##.#',
  '#.........#',
  '#.........#',
  '####D######',
  '###########',
];

export const CAVE: MapDef = {
  id: 'cave',
  name: 'Rocky Cave',
  width: 11,
  height: 9,
  outdoor: false,
  tiles: parseTiles(ROWS),
  warps: [{ x: 4, y: 7, to: 'route-2', toX: 9, toY: 5, toFacing: 'down' }],
  signs: [],
  npcs: [
    {
      id: 'Miner Petra',
      x: 5,
      y: 1,
      facing: 'down',
      sprite: 'miner',
      kind: 'talk',
      script: [{ depths: { do: 'petra' } }],
    },
    trainerNpc({
      name: 'Miner Olga',
      at: [9, 3],
      facing: 'left',
      sprite: 'miner',
      team: [['geodude', 12], ['onix', 13]],
      reward: 650,
      intro: 'Careful where you dig, and whom you challenge!',
      defeat: 'You struck gold today.',
      sight: 3,
    }),
  ],
  items: [{ x: 8, y: 1, item: 'great-ball', qty: 1, flag: 'cave-greatball' }],
  encounter: {
    rate: 0.16,
    everywhere: true,
    table: [
      { species: 'geodude', min: 9, max: 13, weight: 4, catchRate: 235 },
      { species: 'zubat', min: 9, max: 13, weight: 4, catchRate: 235 },
      { species: 'machop', min: 10, max: 13, weight: 2, catchRate: 215 },
      { species: 'onix', min: 10, max: 12, weight: 1, catchRate: 120 },
      { species: 'zubat', min: 10, max: 13, weight: 3, catchRate: 235, time: 'dawn' },
      { species: 'zubat', min: 10, max: 13, weight: 3, catchRate: 235, time: 'dusk' },
      { species: 'gastly', min: 10, max: 13, weight: 3, catchRate: 190, time: 'night' },
      { species: 'clefairy', min: 10, max: 12, weight: 1, catchRate: 150, time: 'night' },
    ],
  },
};
