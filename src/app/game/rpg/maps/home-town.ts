import type { MapDef } from '../rpg-types';
import { rivalNpc } from '../rival';
import { parseTiles } from './legend';

// 16×13 starter town. Top-left house = the player's home; a pond, a tall-grass
// patch, plus Lab / Center / Mart buildings (interiors wired in later phases).
// Corner rocks, bushes and stumps dress the edges without blocking any route.
const ROWS = [
  'TTTTTTTTTTTTTTTT',
  'TGoGGGGGGGGGGoGT',
  'TGRRRGGGGGGRRRGT',
  'TGHDHGGGGGGHDHGT',
  'TGGGGG!GG!GGGGGT',
  'TGGGGG~~~~GGGGGT',
  'TGGGGG~~~~GGGGGT',
  'TGRRRGGGGGGRRRGT',
  'TGHDHGGGGGGHDHGT',
  'TbGGGGGGGGGGGGbT',
  'TuGGG,,,,,GGGGuT',
  'TGGGGGGGPGGGGGGT',
  'TTTTTTTTPTTTTTTT',
];

export const HOME_TOWN: MapDef = {
  id: 'home-town',
  name: 'Verdant Town',
  width: 16,
  height: 13,
  outdoor: true,
  tiles: parseTiles(ROWS),
  warps: [
    // Player's house door → back into the bedroom.
    { x: 3, y: 3, to: 'player-home', toX: 3, toY: 5, toFacing: 'up' },
    // Pokémon Center (bottom-left building) and Poké Mart (bottom-right building).
    { x: 3, y: 8, to: 'center', toX: 4, toY: 4, toFacing: 'up' },
    { x: 12, y: 8, to: 'mart', toX: 4, toY: 4, toFacing: 'up' },
    // Prof. Oak's Lab (top-right building).
    { x: 12, y: 3, to: 'lab', toX: 4, toY: 4, toFacing: 'up' },
    // South gate → Route 1.
    { x: 8, y: 12, to: 'route-1', toX: 5, toY: 1, toFacing: 'down' },
  ],
  signs: [{ x: 6, y: 4, text: 'VERDANT TOWN — where every journey begins.' }],
  board: { x: 9, y: 4 },
  plots: [{ x: 5, y: 8 }, { x: 6, y: 8 }, { x: 5, y: 9 }, { x: 6, y: 9 }],
  npcs: [
    rivalNpc(1, 10, 11, 'left'),
    {
      id: 'Youngster',
      x: 10,
      y: 4,
      facing: 'down',
      sprite: 'youngster',
      kind: 'talk',
      wander: 2,
      script: [
        { say: 'The tall grass south of town is full of wild Pokémon!' },
        { say: 'Weaken them first, then throw a Poké Ball to catch them.' },
      ],
    },
    {
      id: 'Gardener Ivy',
      x: 8,
      y: 9,
      facing: 'left',
      sprite: 'gardener',
      kind: 'talk',
      wander: 2,
      script: [
        {
          ifFlag: 'got-seeds',
          then: [{ say: 'Water a plot once and it ripens sooner. Berries love a little care.', speaker: 'Gardener Ivy' }],
          else: [
            { say: 'Oh, a trainer! These beds by the pond are free. Plant something, will you?', speaker: 'Gardener Ivy' },
            { giveItem: 'cheri-berry', qty: 2 },
            { giveItem: 'pecha-berry', qty: 2 },
            { setFlag: 'got-seeds' },
            { say: 'Cook them at a camp on any route. A shared meal makes friends of you all.', speaker: 'Gardener Ivy' },
            { say: 'They say a ranger guards the road south of Stonehollow.' },
          ],
        },
      ],
    },
    {
      id: 'Fisher Finn',
      x: 10,
      y: 6,
      facing: 'left',
      sprite: 'oldman',
      kind: 'talk',
      script: [
        {
          ifFlag: 'got-rod',
          then: [
            { say: 'Finn: Anything biting? The pond hides more than reflections…', speaker: 'Fisher Finn' },
          ],
          else: [
            { say: 'Finn: Forty years I have fished this pond, and it never once bored me.', speaker: 'Fisher Finn' },
            { say: 'Finn: Here — an Old Rod. Face the water, press A, and be patient.', speaker: 'Fisher Finn' },
            { giveItem: 'old-rod' },
            { setFlag: 'got-rod' },
            { say: 'You received the Old Rod!' },
          ],
        },
      ],
    },
    {
      id: 'Bug Catcher Sam',
      x: 6,
      y: 11,
      facing: 'up',
      sprite: 'frog',
      kind: 'trainer',
      script: [],
      trainer: {
        name: 'Bug Catcher Sam',
        team: [
          { species: 'caterpie', level: 4 },
          { species: 'weedle', level: 4 },
        ],
        reward: 240,
        intro: 'My bugs are hungry for a battle!',
        defeat: 'Whoa, you and your team are tough!',
        flag: 'beat-bugcatcher',
      },
    },
  ],
  items: [],
  // Daily berry bushes by the pond and the south meadow.
  forage: [{ x: 2, y: 9 }, { x: 13, y: 10 }],
  fishing: {
    rate: 0.75,
    table: [
      { species: 'magikarp', min: 3, max: 7, weight: 5, catchRate: 255 },
      { species: 'poliwag', min: 4, max: 7, weight: 3, catchRate: 255 },
      { species: 'psyduck', min: 5, max: 8, weight: 2, catchRate: 190 },
    ],
  },
  encounter: {
    rate: 0.32,
    table: [
      { species: 'pidgey', min: 2, max: 4, weight: 4, catchRate: 255 },
      { species: 'rattata', min: 2, max: 4, weight: 4, catchRate: 255 },
      { species: 'caterpie', min: 2, max: 3, weight: 3, catchRate: 255 },
      { species: 'weedle', min: 2, max: 3, weight: 3, catchRate: 255 },
      { species: 'oddish', min: 3, max: 5, weight: 2, catchRate: 235 },
      { species: 'ledyba', min: 2, max: 4, weight: 2, catchRate: 255, time: 'day' },
      { species: 'pidgey', min: 3, max: 4, weight: 3, catchRate: 255, time: 'dawn' },
      { species: 'spinarak', min: 2, max: 4, weight: 3, catchRate: 255, time: 'night' },
      { species: 'hoothoot', min: 2, max: 4, weight: 2, catchRate: 255, time: 'night' },
    ],
  },
};
