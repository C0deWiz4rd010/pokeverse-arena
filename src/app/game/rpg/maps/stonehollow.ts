import type { MapDef } from '../rpg-types';
import { rivalNpc } from '../rival';
import { parseTiles } from './legend';

// Stonehollow — second town: Pokémon Center, the Rock Gym, and a Rival battle.
// The south road (badge-gated) leads on to Route 3 and Sunreach.
const ROWS = [
  'TTTTTTPTTTTTT',
  'TGGGGGGGGGGGT',
  'TGRRRGGGGGGGT',
  'TGHDHGGGGGGGT',
  'TGGGG!GGGGGGP',
  'TGGGRRRRRGGGT',
  'TGGGRRRRRGGGT',
  'TGGGHHDHHGGGT',
  'TGGGGGPGGGGGT',
  'TTTTTTPTTTTTT',
];

export const STONEHOLLOW: MapDef = {
  id: 'stonehollow',
  name: 'Stonehollow',
  width: 13,
  height: 10,
  outdoor: true,
  tiles: parseTiles(ROWS),
  warps: [
    { x: 6, y: 0, to: 'route-2', toX: 5, toY: 12, toFacing: 'up' },
    { x: 3, y: 3, to: 'center', toX: 4, toY: 4, toFacing: 'up' },
    { x: 6, y: 7, to: 'gym2', toX: 4, toY: 7, toFacing: 'up' },
    // South road — a ranger turns you back until you hold the Boulder Badge.
    { x: 6, y: 9, to: 'route-3', toX: 6, toY: 1, toFacing: 'down', requiresBadge: 'Boulder Badge' },
    // East road — open to the Champion only.
    {
      x: 12,
      y: 4,
      to: 'starfall-crater',
      toX: 1,
      toY: 6,
      toFacing: 'right',
      requiresFlag: 'beat-champion',
      blocked: 'Ranger: “The crater road is closed. Only the Champion may pass.”',
    },
  ],
  signs: [
    { x: 7, y: 4, text: 'STONEHOLLOW GYM — Leader Boulder, the Stone Wall.' },
    { x: 5, y: 8, text: 'ROUTE 3 south — badge holders only beyond this point.' },
  ],
  board: { x: 5, y: 4 },
  npcs: [
    rivalNpc(2, 9, 4, 'left'),
    {
      id: 'Elder Rowan',
      x: 10,
      y: 1,
      facing: 'down',
      sprite: 'gentleman',
      kind: 'talk',
      wander: 2,
      script: [
        { say: 'Brrr… the snow never lets up here.' },
        { say: 'Past the south gate, the desert wind bites even harder.' },
      ],
    },
  ],
  items: [],
  weather: 'snow',
};
