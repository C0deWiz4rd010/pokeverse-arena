/** Prof. Oak's story calls: the falling star, and the tips that come with each new part of the world. Pure. */
import type { RpgSave, ScriptNode } from './rpg-types';

export const CATCH_LINE = 'Oak here! Lower a wild Pokémon’s HP first. Sleep or paralysis helps the ball too.';
export const BUILDER_LINE =
  'Your team has a story now. In your menu you can copy them to the Team Builder and take them into the other modes.';

interface Call {
  readonly id: string;
  readonly due: (save: RpgSave) => boolean;
  readonly lines: (save: RpgSave) => readonly string[];
}

const badge = (name: string) => (save: RpgSave) => save.badges.includes(name);
const flag = (name: string) => (save: RpgSave) => !!save.flags[name];
const lines = (...text: string[]) => () => text;

/** In story order. */
export const CALLS: readonly Call[] = [
  {
    id: 'catch',
    due: flag('first-battle'),
    lines: (save) => [
      CATCH_LINE,
      ...(save.nuzlocke ? ['Remember: only the first wild Pokémon of each place may be caught.'] : []),
    ],
  },
  {
    id: 'team',
    due: (save) => save.caught.length >= 2,
    lines: lines(
      'A second partner! Change who leads in the menu, and open a Summary to see nature, ability and moves.',
      'You can set up camp from your menu on any route.',
    ),
  },
  {
    id: 'star',
    due: badge('Hive Badge'),
    lines: lines(
      'Did you see it? A star fell last night, far in the east. Your rival ran off after it.',
      'Open your Map with the map button or M. Heal at a Center once, and you can fly back there.',
    ),
  },
  {
    id: 'moves',
    due: badge('Boulder Badge'),
    lines: lines('A Pokémon can relearn forgotten moves at any Center. Ask for the move reminder in your menu.'),
  },
  {
    id: 'cove',
    due: badge('Knuckle Badge'),
    lines: lines('Fishers report glowing shards at Glimmer Cove, east of Route 4. Go and have a look!'),
  },
  {
    id: 'pass',
    due: badge('Tide Badge'),
    lines: lines('Four badges! Victory Pass is open. Blue was seen up there, and he looked tired.'),
  },
  {
    id: 'crater',
    due: flag('beat-champion'),
    lines: lines(
      'Champion! The rangers have opened the road east of Stonehollow. The star landed there, and Blue is waiting.',
      'Miner Petra in the Rocky Cave has found something deeper down, too.',
    ),
  },
  { id: 'builder', due: flag('beat-rival-5'), lines: lines(BUILDER_LINE) },
];

const seen = (call: Call): string => `tip:call-${call.id}`;

/** The newest call not heard yet, with every due one up to it marked, so old saves get one, not eight. */
export function takeCall(save: RpgSave): { save: RpgSave; script: readonly ScriptNode[] } | null {
  const due = CALLS.filter((c) => c.due(save));
  let at = due.length - 1;
  while (at >= 0 && save.flags[seen(due[at]!)]) at--;
  if (at < 0) return null;
  const marks = Object.fromEntries(due.slice(0, at + 1).map((c) => [seen(c), true]));
  return {
    save: { ...save, flags: { ...save.flags, ...marks } },
    script: due[at]!.lines(save).map((say) => ({ say, speaker: 'Prof. Oak' })),
  };
}
