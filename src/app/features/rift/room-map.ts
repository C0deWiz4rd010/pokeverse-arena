/**
 * Dresses a Rift Hunter room as an Adventure map, so that the Adventure's scene builder can draw
 * it. Only the look is decided here; where you can walk is `RoomSpec.solid` alone.
 */
import type { CaveTheme, OutdoorTheme } from '../../game/rpg/regions';
import type { MapDef, TileKind } from '../../game/rpg/rpg-types';
import { DEPTHS, ROUTE_1, STARFALL_CRATER } from '../../game/rpg/wild-themes';
import type { RoomSpec } from '../../game/rift/types';

type Zone = RoomSpec['zone'];

/**
 * In a fight you decide in a moment what you can walk over, so whatever lies on open ground has to
 * look flat. The Adventure strews round boulders there, which look like the pillars of a room, and
 * orange lumps, which look like the shots of the foes; here only cracks and small stones are left.
 */
const THEME: Readonly<Record<Zone, OutdoorTheme | CaveTheme>> = {
  0: ROUTE_1,
  1: {
    ...DEPTHS,
    rubble: [
      [15, 18],
      [9, 13],
    ],
  },
  2: {
    ...STARFALL_CRATER,
    scatter: [
      [5, 0],
      [6, 0],
      [3, 0],
    ],
  },
};

/** The look of a zone: Blossom Meadow, Crystal Cave, Starfall Crater. */
export function zoneTheme(zone: Zone): OutdoorTheme | CaveTheme {
  return THEME[zone];
}

export function roomMap(room: RoomSpec): MapDef {
  const { w, h, zone } = room;
  const cave = THEME[zone].kind === 'cave';
  const kind = (x: number, y: number): TileKind => {
    const solid = room.solid[y * w + x] !== 0;
    if (cave) return solid ? 'wall' : 'floor';
    if (!solid) return 'grass';
    // A tree is two tiles wide and would hide where a pillar ends, so trees only grow on the edge.
    return x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 'tree' : 'rock';
  };
  return {
    id: `rift-${zone}`,
    name: '',
    width: w,
    height: h,
    outdoor: !cave,
    tiles: Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => kind(x, y))),
    warps: [],
    signs: [],
    npcs: [],
    items: [],
  };
}
