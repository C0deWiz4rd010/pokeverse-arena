/** What lies in the camp, in words and pictures. English keys, for `t`. */
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { typeColorVar } from '../../../core/ui/format';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { CAMP_ITEMS, hasItem, type CampItem, type Comfort } from '../../../game/rift/camp';
import { speciesBase } from '../../../game/rift/data/rift-data';
import { COMFORT_HP } from '../../../game/rift/mods';
import { PACK_ITEMS } from '../../../game/rift/perks';
import { COMFORT_SPARKS } from '../../../game/rift/rewards';
import type { RiftCamp, RiftMeta } from '../../../game/rift/meta';
import type { Face } from '../cards/face';
import { offerText } from '../offer/offer-text';

/** One card. A comfort has one for all its levels, which shows the next one. */
export interface Good {
  readonly item: CampItem;
  readonly owned: boolean;
  /** So many shards are missing for it. */
  readonly short: number;
  readonly color: string;
  /** None for a Pokémon, which has a face of its own. */
  readonly faces: readonly Face[];
}

export interface Shelf {
  readonly kind: 'comfort' | 'pack' | 'hero';
  readonly name: string;
  readonly text: string;
  readonly goods: readonly Good[];
}

const LEVELS = 3;

interface ComfortWords {
  readonly icon: IconName;
  readonly color: string;
  readonly name: string;
  /** What this level does, and what it would do as long as it is not yours. */
  readonly text: (level: number, owned: boolean) => I18nText;
}

const COMFORTS: Readonly<Record<Comfort, ComfortWords>> = {
  hp: {
    icon: 'heart',
    color: 'var(--success)',
    name: 'More HP',
    text: (level, owned) =>
      tr(
        owned
          ? 'Your Pokémon has {0}% more HP.'
          : 'With this your Pokémon has {0}% more HP in total.',
        [COMFORT_HP * level],
      ),
  },
  rerolls: {
    icon: 'refresh-cw',
    color: 'var(--accent)',
    name: 'New cards',
    text: (level, owned) => {
      if (level === 1) {
        return tr(
          'With this you get new cards once for free if you do not like those after a fight.',
        );
      }
      return tr(
        owned
          ? 'If you do not like the cards after a fight, you get new ones up to {0} times for free.'
          : 'With this you get new cards up to {0} times for free if you do not like those after a fight.',
        [level],
      );
    },
  },
  sparks: {
    icon: 'sparkles',
    color: 'var(--accent-3)',
    name: 'Sparks to start with',
    text: (level, owned) =>
      tr(
        owned
          ? 'You begin every run with {0} Sparks.'
          : 'With this you begin every run with {0} Sparks in total.',
        [COMFORT_SPARKS * level],
      ),
  },
};

const isComfort = (kind: CampItem['kind']): kind is Comfort => kind in COMFORTS;

/** The three shelves as they are with what you own. */
export function shelves({ camp, shards }: RiftMeta): readonly Shelf[] {
  const good = (item: CampItem): Good => {
    const owned = hasItem(camp, item);
    return {
      item,
      owned,
      short: owned ? 0 : Math.max(0, item.price - shards),
      color: colorOf(item),
      faces: facesOf(item, owned),
    };
  };
  const of = (kind: CampItem['kind']) => CAMP_ITEMS.filter((item) => item.kind === kind);
  return [
    {
      kind: 'comfort',
      name: 'For an easier start',
      text: 'Each of these has three levels, one after the other.',
      goods: (Object.keys(COMFORTS) as Comfort[]).map((kind) => good(nextLevel(camp, of(kind)))),
    },
    {
      kind: 'pack',
      name: 'New items',
      text: 'You do not have them right away. They can lie among your cards during a run.',
      goods: of('pack').map(good),
    },
    {
      kind: 'hero',
      name: 'New Pokémon',
      text: 'You can choose them before every run. Each one plays in its own way.',
      goods: of('hero').map(good),
    },
  ];
}

/** The lowest one that is missing, else the last one. */
const nextLevel = (camp: RiftCamp, levels: readonly CampItem[]): CampItem =>
  levels.find((item) => !hasItem(camp, item)) ?? levels.at(-1)!;

function facesOf({ kind, n }: CampItem, owned: boolean): readonly Face[] {
  if (kind === 'hero') return [];
  if (!isComfort(kind)) return (PACK_ITEMS[n] ?? []).map((id) => offerText({ t: 'item', id }));
  const { icon, name, text } = COMFORTS[kind];
  return [
    {
      icon,
      name,
      place: tr('Level {0} of {1}', [n, LEVELS]),
      text: text(n, owned),
      limit: n > 1 && !owned ? tr('Level {0} is yours already.', [n - 1]) : null,
    },
  ];
}

function colorOf({ kind, n }: CampItem): string {
  if (kind === 'hero') return typeColorVar(speciesBase(n)!.types[0]!);
  return isComfort(kind) ? COMFORTS[kind].color : 'var(--accent-2)';
}

/** How it is called when you are asked about it; `nameOf` names a Pokémon. */
export function titleOf(
  { kind, n }: CampItem,
  nameOf: (species: number) => string,
): I18nText | string {
  if (kind === 'hero') return nameOf(n);
  if (isComfort(kind)) return tr('{0} (level {1})', [tr(COMFORTS[kind].name), n]);
  const [a, b] = PACK_ITEMS[n]!.map((id) => tr(offerText({ t: 'item', id }).name));
  return tr('{0} and {1}', [a, b]);
}
