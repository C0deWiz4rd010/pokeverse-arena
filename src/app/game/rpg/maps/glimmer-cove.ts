import type { MapDef } from '../rpg-types';
import { rivalNpc } from '../rival';
import { parseTiles } from './legend';
import { trainerNpc } from './trainer-npc';

// Glimmer Cove — a beach east of Route 4 (west exit 0,5) where star shards wash up.
const ROWS = [
  'TTTTTTTTTTSS~~~',
  'TGG,,,TTTSSS~~~',
  'TGG,,,GGGSSS~~~',
  'TGGGGGGGGSSSS~~',
  'TTT!GGGGSSSSS~~',
  'PPPPPPPPPPSSS~~',
  'TGGGGGGPSSSSS~~',
  'TG,,,,GPSSSS~~~',
  'TG,,,,GPSSSS~~~',
  'TGGGGGGPSSSS~~~',
  'TSSSSSSSSSS~~~~',
  '~~~~~~~~~~~~~~~',
];

export const GLIMMER_COVE: MapDef = {
  id: 'glimmer-cove',
  name: 'Glimmer Cove',
  width: 15,
  height: 12,
  outdoor: true,
  tiles: parseTiles(ROWS),
  warps: [{ x: 0, y: 5, to: 'route-4', toX: 9, toY: 5, toFacing: 'left' }],
  signs: [{ x: 3, y: 4, text: 'GLIMMER COVE — the tide brings strange lights.' }],
  npcs: [
    rivalNpc(3, 11, 2, 'left'),
    trainerNpc({
      name: 'Sailor Pim',
      at: [4, 3],
      facing: 'down',
      sprite: 'sailor',
      team: [['tentacool', 21], ['machop', 22]],
      reward: 1150,
      intro: 'Ahoy! Nobody passes without a bout.',
      defeat: 'You sail well.',
      sight: 2,
    }),
    trainerNpc({
      name: 'Angler Oswin',
      at: [9, 8],
      facing: 'left',
      sprite: 'oldman',
      team: [['goldeen', 22], ['krabby', 23]],
      reward: 1200,
      intro: 'Thirty years of waiting made me patient and strong.',
      defeat: 'I can wait for a rematch.',
      sight: 2,
    }),
    trainerNpc({
      name: 'Swimmer Nela',
      at: [12, 5],
      facing: 'left',
      sprite: 'diver',
      team: [['horsea', 22], ['staryu', 23]],
      reward: 1250,
      intro: 'The water is perfect. So is my timing!',
      defeat: 'Splashed out.',
      sight: 3,
    }),
    trainerNpc({
      name: 'Dancer Yuki',
      at: [11, 9],
      facing: 'left',
      sprite: 'dancer',
      team: [['marill', 23], ['natu', 24]],
      reward: 1300,
      intro: 'The lights here make me want to dance!',
      defeat: 'You lead well.',
    }),
  ],
  items: [
    { x: 11, y: 1, item: 'ultra-ball', qty: 2, flag: 'cove-ultraballs' },
    { x: 1, y: 9, item: 'hyper-potion', qty: 1, flag: 'cove-hyperpotion' },
  ],
  forage: [{ x: 1, y: 1 }, { x: 9, y: 9 }],
  encounter: {
    rate: 0.26,
    table: [
      { species: 'wingull', min: 20, max: 24, weight: 4, catchRate: 190 },
      { species: 'marill', min: 20, max: 23, weight: 3, catchRate: 190 },
      { species: 'psyduck', min: 21, max: 24, weight: 2, catchRate: 190 },
      { species: 'natu', min: 21, max: 24, weight: 1, catchRate: 190, time: 'day' },
      { species: 'murkrow', min: 22, max: 25, weight: 2, catchRate: 30, time: 'night' },
    ],
  },
  fishing: {
    rate: 0.75,
    table: [
      { species: 'magikarp', min: 18, max: 24, weight: 4, catchRate: 255 },
      { species: 'krabby', min: 20, max: 24, weight: 3, catchRate: 225 },
      { species: 'horsea', min: 20, max: 24, weight: 2, catchRate: 225 },
      { species: 'staryu', min: 21, max: 25, weight: 2, catchRate: 225, time: 'day' },
      { species: 'chinchou', min: 21, max: 25, weight: 2, catchRate: 190, time: 'night' },
      { species: 'dratini', min: 20, max: 23, weight: 1, catchRate: 45 },
    ],
  },
};
