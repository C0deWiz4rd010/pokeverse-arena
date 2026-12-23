/** What Petra, the Warden and the exit crystal say: menus are plain dialogue choices. */
import { relicById, type RelicId } from '../../spire/relics';
import type { DepthsAction, DepthsState, ScriptNode } from '../rpg-types';
import { DEPTHS_REWARDS, boughtFlag, wardenTrainer } from './tables';

export type Translate = (text: string, params?: readonly (string | number)[]) => string;

const PETRA = 'Miner Petra';
const PAGE = 3;

const petra = (say: string): ScriptNode => ({ say, speaker: PETRA });
const act = (depths: DepthsAction): readonly ScriptNode[] => [{ depths }];
const option = (label: string, then: readonly ScriptNode[] = []) => ({ label, then });

export const petraClosed: readonly ScriptNode[] = [
  petra("These crystals go deeper than any map. Come back once you're the Champion."),
];

export function petraGreeting(shards: number, t: Translate): ScriptNode[] {
  return [
    {
      choice: 'Champion! The Depths shift every time. What will it be?',
      options: [
        option('Not now'),
        option('Go down', act({ do: 'start-menu' })),
        option(t('Exchange shards ({0})', [shards]), act({ do: 'exchange', page: 0 })),
        option('Records', act({ do: 'records' })),
      ],
    },
  ];
}

export function startMenu(lift: number, nuzlocke: boolean, t: Translate): ScriptNode[] {
  const floors = lift > 1 ? [1, lift] : [1];
  return [
    ...(nuzlocke ? [petra('Careful: down there your Nuzlocke rules still apply.')] : []),
    {
      choice: 'Where do you want to start?',
      options: [
        option('Back', act({ do: 'petra' })),
        ...floors.map((floor) => option(t('Depths floor {0}', [floor]), act({ do: 'enter', floor }))),
      ],
    },
  ];
}

const RELIC_EFFECTS: Partial<Record<RelicId, string>> = {
  'vitamin-boost': '+10% to all stats but HP',
  'lucky-coin': '+50% crystal shards',
};

/** The line before the choice keeps a hasty second press from picking a relic unseen. */
export function relicMenu(offer: readonly RelicId[], t: Translate): ScriptNode[] {
  return [
    { say: 'A crystal hums.' },
    {
      choice: 'Which relic will you take?',
      options: offer.map((id) => {
        const relic = relicById(id)!;
        return option(`${t(relic.name)}: ${t(RELIC_EFFECTS[id] ?? relic.blurb)}`, act({ do: 'relic', id }));
      }),
    },
  ];
}

export function exchangeMenu(shards: number, flags: Readonly<Record<string, boolean>>, page: number, t: Translate): ScriptNode[] {
  const left = DEPTHS_REWARDS.filter((r) => !flags[boughtFlag(r.id)]);
  if (!left.length) return [petra('Bought out. You cleared my whole stall!')];
  const pages = Math.ceil(left.length / PAGE);
  const at = page % pages;
  return [
    {
      choice: t('You have {0} shards.', [shards]),
      options: [
        option('Back', act({ do: 'petra' })),
        ...left
          .slice(at * PAGE, (at + 1) * PAGE)
          .map((r) => option(t('{0} · {1} shards', [t(r.label), r.cost]), act({ do: 'buy', id: r.id }))),
        ...(pages > 1 ? [option('Next', act({ do: 'exchange', page: (at + 1) % pages }))] : []),
      ],
    },
  ];
}

/** After a purchase (or a refusal): a line first, then the stall again. */
export function afterBuying(result: 'bought' | 'poor' | 'gone', page: number): ScriptNode[] {
  const line = result === 'bought' ? 'There you go. Use it well.' : result === 'poor' ? 'Not enough shards.' : 'That one is sold out.';
  return [petra(line), ...act({ do: 'exchange', page })];
}

export function recordsLine(depths: DepthsState, t: Translate): ScriptNode[] {
  return [petra(t('Deepest floor {0}. Best haul {1}. Wardens beaten {2}.', [depths.deepest, depths.best, depths.guardians]))];
}

export function exitMenu(shards: number, t: Translate): ScriptNode[] {
  return [
    {
      choice: t('Leave the Depths? You bank {0} shards. Your relics stay behind.', [shards]),
      options: [option('Keep going'), option('Leave', act({ do: 'leave' }))],
    },
  ];
}

/** What the beaten Warden says when spoken to again. */
export const wardenDone: readonly ScriptNode[] = [{ say: wardenTrainer(5).defeat }];

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'] as const;

/** Which way the stairs lie, so a player who cannot see the cave has a heading. */
export function compass(from: { x: number; y: number }, to: { x: number; y: number }): (typeof COMPASS)[number] {
  return COMPASS[(Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) + 8) % 8]!;
}
