/**
 * What boons, sets, items and heals are called and what they do, in one sentence each. Every number
 * comes from the tables of the rules, so a sentence can never promise something else. The texts are
 * English keys with their values; whoever shows them translates them (`| t: text.params`).
 */
import { tr, trNum, type I18nText } from '../../../core/i18n/i18n-params';
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import type { IconName } from '../../../core/ui/icon/icons.data';
import {
  DODGE_BOON_EVERY,
  SET_VALUES,
  boonValue,
  familyOf,
  partOf,
  type BoonPart,
} from '../../../game/rift/boons';
import { PUSH_SPEED } from '../../../game/rift/effects';
import { TICK_RATE, TILE } from '../../../game/rift/fixed';
import { ITEM_VALUES, LEFTOVERS_EVERY, METRONOME_MOST } from '../../../game/rift/items';
import { healPctAt } from '../../../game/rift/risk';
import type { BoonId, FamilyId, ItemId, Offer, RiskLevel } from '../../../game/rift/types';

export const FAMILY_NAMES: Readonly<Record<FamilyId, string>> = {
  fire: 'Fire',
  electric: 'Electric',
  ice: 'Ice',
  water: 'Water',
  grass: 'Grass',
  rock: 'Rock',
};

export const PART_NAMES: Readonly<Record<BoonPart, string>> = {
  first: 'Attack 1',
  others: 'Attacks 2 to 4',
  dodge: 'Dodge',
  passive: 'Always',
};

export const ITEM_NAMES: Readonly<Record<ItemId, string>> = {
  'life-orb': 'Life Orb',
  leftovers: 'Leftovers',
  'scope-lens': 'Scope Lens',
  'focus-sash': 'Focus Sash',
  'quick-claw': 'Quick Claw',
  'wide-lens': 'Wide Lens',
  'shell-bell': 'Shell Bell',
  metronome: 'Metronome',
};

/** No sign of a family among them, or an item would look like a boon. */
const ITEM_ICONS: Readonly<Record<ItemId, IconName>> = {
  'life-orb': 'sun',
  leftovers: 'candy',
  'scope-lens': 'target',
  'focus-sash': 'shield-check',
  'quick-claw': 'feather',
  'wide-lens': 'search',
  'shell-bell': 'waves',
  metronome: 'volume-2',
};

/** At most one digit after the point: "0.8 seconds". */
const short = (value: number) => trNum(value, { maximumFractionDigits: 1 });
const tiles = (ticks: number) => short((ticks * PUSH_SPEED) / TILE);

/** A sentence that ends differently for one and for many. */
const counted = (n: number, one: string, many: string): I18nText => tr(n === 1 ? one : many, [n]);

const seconds = (ticks: number) => short(ticks / TICK_RATE);
/** The same for a time. It counts what the card shows: 62 ticks are "1 second" too. */
const lasting = (ticks: number, one: string, many: string): I18nText =>
  tr(Math.round((ticks * 10) / TICK_RATE) === 10 ? one : many, [seconds(ticks)]);

/** One foe heals only hundredths of a HP. For so many the number of the rules is whole HP. */
const HEALED_FOES = 100;

/**
 * What each boon does; `n` is its number at the rank of the card and `healPct` how much of a heal the
 * level of risk leaves.
 */
const BOON_TEXTS: Readonly<Record<BoonId, (n: number, healPct: number) => I18nText>> = {
  'fire-first': (n) => tr('Attack 1 burns foes, and your burns do {0}% more damage.', [n]),
  'fire-others': (n) =>
    tr('Attacks 2 to 4 light a small fire that hits once with power {0} and burns foes.', [n]),
  'fire-dodge': (n) =>
    tr('Your dodge leaves a trail of fire that hits every half second with power {0}.', [n]),
  'fire-passive': (n) => tr('You deal {0}% more damage to burning foes.', [n]),
  'electric-first': (n) =>
    counted(n, 'Attack 1 jumps to {0} more foe.', 'Attack 1 jumps to {0} more foes.'),
  'electric-others': (n) =>
    counted(n, 'Attacks 2 to 4 jump to {0} more foe.', 'Attacks 2 to 4 jump to {0} more foes.'),
  'electric-dodge': (n) =>
    counted(
      n,
      'After a dodge, your next hit paralyses.',
      'After a dodge, your next {0} hits paralyse.',
    ),
  'electric-passive': (n) => tr('You wait {0}% less for your next attack.', [n]),
  'ice-first': (n) =>
    counted(
      n,
      'Attack 1 also chills foes by {0} step, and at 3 they freeze.',
      'Attack 1 also chills foes by {0} steps, and at 3 they freeze.',
    ),
  'ice-others': (n) =>
    counted(
      n,
      'Attacks 2 to 4 also chill foes by {0} step, and at 3 they freeze.',
      'Attacks 2 to 4 also chill foes by {0} steps, and at 3 they freeze.',
    ),
  'ice-dodge': (n) => tr('Your dodge leaves a ring of ice with power {0}.', [n]),
  'ice-passive': (n) =>
    tr('You deal {0}% more damage to foes that are slowed, chilled or stopped.', [n]),
  'water-first': (n) =>
    tr('Attack 1 breaks off attacks close to you and pushes those foes {0} tiles further back.', [
      tiles(n),
    ]),
  'water-others': (n) => tr('Attacks 2 to 4 are {0}% larger.', [n]),
  'water-dodge': (n) => tr('Your dodge sends a wave the other way with power {0}.', [n]),
  'water-passive': (n) => tr('Foes that you push into a wall take {0} damage.', [n]),
  'grass-first': (n, healPct) =>
    tr('For every {0} foes that attack 1 hits, you get back {1} HP.', [
      HEALED_FOES,
      short((n * healPct) / 100),
    ]),
  'grass-others': (n) =>
    lasting(
      n,
      'Attacks 2 to 4 slow foes for {0} second.',
      'Attacks 2 to 4 slow foes for {0} seconds.',
    ),
  'grass-dodge': (n) =>
    tr('Your dodge plants a patch of seeds that hits every half second with power {0}.', [n]),
  'grass-passive': (n) => tr('Your maximum HP rises by {0}%.', [n]),
  'rock-first': (n) => tr('Attack 1 deals {0}% more damage.', [n]),
  'rock-others': (n) =>
    lasting(
      n,
      'Attacks 2 to 4 stun foes for {0} second.',
      'Attacks 2 to 4 stun foes for {0} seconds.',
    ),
  'rock-dodge': (n) => tr('Your dodge fills your shield up to {0}% of your maximum HP.', [n]),
  'rock-passive': (n) => tr('You take {0}% less damage.', [n]),
};

const V = SET_VALUES;
/** What two and what four different boons of a family do on top. */
const SET_TEXTS: Readonly<Record<FamilyId, Readonly<Record<2 | 4, () => I18nText>>>> = {
  fire: {
    2: () => tr('Burns last {0} times as long.', [V.fire2]),
    4: () => tr('When you defeat a burning foe, it goes off in a blast with power {0}.', [V.fire4]),
  },
  electric: {
    2: () => tr('Jumps do {0}% of the full damage.', [V.electric2]),
    4: () =>
      tr('Every {0} seconds lightning strikes the nearest foe with power {1}.', [
        seconds(V.electric4Every),
        V.electric4,
      ]),
  },
  ice: {
    2: () =>
      lasting(
        V.ice2,
        'Foes stay frozen {0} second longer.',
        'Foes stay frozen {0} seconds longer.',
      ),
    4: () =>
      tr('When you defeat a frozen foe, it shatters and hits others with power {0}.', [V.ice4]),
  },
  water: {
    2: () => tr('You push foes {0}% further.', [V.water2]),
    4: () =>
      tr('After every {0} attacks a wave with power {1} rolls at your target.', [
        V.water4Every,
        V.water4,
      ]),
  },
  grass: {
    2: () => tr('Everything that heals you heals {0}% more.', [V.grass2]),
    4: () => tr('Once per run you get up again with {0}% of your maximum HP.', [V.grass4]),
  },
  rock: {
    2: () =>
      tr(
        'You start every wave of foes and every boss fight with a shield worth {0}% of your maximum HP.',
        [V.rock2],
      ),
    4: () =>
      lasting(
        V.rock4,
        'When your shield breaks, foes near you are stunned for {0} second.',
        'When your shield breaks, foes near you are stunned for {0} seconds.',
      ),
  },
};

const I = ITEM_VALUES;
const ITEM_TEXTS: Readonly<Record<ItemId, (healPct: number) => I18nText>> = {
  'life-orb': () => tr('You deal {0}% more damage, but attack 4 costs you 1 HP.', [I['life-orb']]),
  leftovers: (healPct) =>
    tr('Every {0} seconds you get back {1}% of your maximum HP.', [
      seconds(LEFTOVERS_EVERY),
      short((I.leftovers * healPct) / 100),
    ]),
  'scope-lens': () => tr('Critical hits are {0} times as likely.', [short(I['scope-lens'] / 100)]),
  'focus-sash': () =>
    tr('Once per room a hit that would knock you out leaves you {0} HP.', [I['focus-sash']]),
  'quick-claw': () => tr('You wait {0}% less for your next attack.', [I['quick-claw']]),
  'wide-lens': () => tr('Your attacks are {0}% larger.', [I['wide-lens']]),
  // Not "the damage you deal": a burn, a poison or a wall does not ring the bell.
  'shell-bell': (healPct) =>
    tr('You heal 1 HP for every {0} damage your hits deal.', [(I['shell-bell'] * 100) / healPct]),
  metronome: () =>
    tr('Every time you repeat an attack it deals {0}% more damage, up to {1} times.', [
      I.metronome,
      METRONOME_MOST,
    ]),
};

/** `risk` is the level of the run in which the card lies: high ones let every heal give less. */
export function boonText(id: BoonId, rank: 1 | 2, risk: RiskLevel = 0): I18nText {
  return BOON_TEXTS[id](boonValue(id, rank), healPctAt(risk));
}

export function setText(family: FamilyId, size: 2 | 4): I18nText {
  return SET_TEXTS[family][size]();
}

export function itemText(id: ItemId, risk: RiskLevel = 0): I18nText {
  return ITEM_TEXTS[id](healPctAt(risk));
}

/** All boons of the dodge share one pause, so each of their cards says how long it is. */
function pauseText(id: BoonId): I18nText | null {
  if (partOf(id) !== 'dodge') return null;
  return tr('Works at most every {0} seconds.', [seconds(DODGE_BOON_EVERY)]);
}

/** The face of a card: who it comes from, where it works, what it does. */
export interface OfferText {
  readonly icon: IconName;
  /** Family, item or "Healing". */
  readonly name: string;
  /** Which attack it is about; null for items and heals. */
  readonly part: string | null;
  readonly text: I18nText;
  /** What holds it back; null when nothing does. */
  readonly limit: I18nText | null;
}

export function offerText(offer: Exclude<Offer, { t: 'heal' }>, risk: RiskLevel = 0): OfferText {
  switch (offer.t) {
    case 'boon': {
      const family = familyOf(offer.id);
      return {
        icon: TYPE_ICONS[family],
        name: FAMILY_NAMES[family],
        part: PART_NAMES[partOf(offer.id)],
        text: boonText(offer.id, offer.rank, risk),
        limit: pauseText(offer.id),
      };
    }
    case 'item':
      return {
        icon: ITEM_ICONS[offer.id],
        name: ITEM_NAMES[offer.id],
        part: null,
        text: itemText(offer.id, risk),
        limit: null,
      };
  }
}

/** A heal in HP: nobody can weigh a percentage against two other cards. `hp` is what you have now. */
export function healText(gain: number, hp: number, maxHp: number): OfferText {
  return {
    icon: 'heart',
    name: 'Healing',
    part: null,
    text: gain ? tr('You get back {0} HP.', [gain]) : tr('Your HP are full.'),
    limit: gain ? tr('Then you have {0} of {1} HP.', [hp + gain, maxHp]) : null,
  };
}
