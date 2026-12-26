/**
 * What every charm, every boss and every stake does, as one sentence each. English is the key of the German
 * text; the numbers come from the rules, so a new balance never leaves a wrong sentence behind.
 */
import { CHARMS, KING_CHIPS, LIFE_ORB_SWAPS, METRONOME_MOST } from '../../game/modes/poker/charms';
import { bossOf } from '../../game/modes/poker/bosses';
import { LATE_FROM, STAKES } from '../../game/modes/poker/targets';
import type { BossId, CharmId } from '../../game/modes/poker/types';

export interface Sentence {
  readonly text: string;
  /** Strings among them are English UI texts too. */
  readonly params: readonly (string | number)[];
}

/** By how many percent a bonus grows that counts `n` percent. */
const more = (n: number): number => n - 100;
const BONUS_UP = 'Bonus for {0}: {1}% bigger.';

const says = (text: string, ...params: (string | number)[]): Sentence => ({ text, params });

export const CHARM_TEXTS: Readonly<Record<CharmId, Sentence>> = {
  'float-stone': says('Cards below 10 kg get {0} more chips.', CHARMS['float-stone'].n),
  'iron-ball': says('Cards of 100 kg or more get {0} more chips.', CHARMS['iron-ball'].n),
  eviolite: says('Cards that can still evolve get {0} more chips.', CHARMS.eviolite.n),
  'muscle-band': says('Every card gets {0} more chips.', CHARMS['muscle-band'].n),
  everstone: says('Cards with no evolutions at all get {0} more chips.', CHARMS.everstone.n),
  'silk-scarf': says('Cards with only one type get {0} more chips.', CHARMS['silk-scarf'].n),
  'macho-brace': says(
    'Evolved cards that cannot evolve any further get {0} more chips.',
    CHARMS['macho-brace'].n,
  ),
  'prism-scale': says(BONUS_UP, 'Color', more(CHARMS['prism-scale'].n)),
  'expert-belt': says(BONUS_UP, 'Type', more(CHARMS['expert-belt'].n)),
  'metal-powder': says(BONUS_UP, 'Shape', more(CHARMS['metal-powder'].n)),
  'oval-stone': says(BONUS_UP, 'Egg group', more(CHARMS['oval-stone'].n)),
  'scope-lens': says('Your third-best bonus counts too.'),
  'soothe-bell': says(
    'Play two cards of one family, and your groups count 1 card more (5 at most).',
  ),
  'binding-band': says(
    'Play 5 cards that all belong to a group that counts: +{0}% luck.',
    CHARMS['binding-band'].n,
  ),
  'quick-claw': says('First hand of a round: +{0}% luck.', CHARMS['quick-claw'].n),
  'focus-sash': says('Last hand of a round: +{0}% luck.', CHARMS['focus-sash'].n),
  'life-orb': says(
    'Every hand: +{0}% luck. But you can swap {1} time less per round.',
    CHARMS['life-orb'].n,
    LIFE_ORB_SWAPS,
  ),
  metronome: says(
    'Same best feature as in the hand before: +{0}% luck for every hand in a row, {1}% at most.',
    CHARMS.metronome.n,
    METRONOME_MOST,
  ),
  'kings-rock': says(
    'A hand with a card that has {0} or more chips of its own: +{1}% luck.',
    KING_CHIPS,
    CHARMS['kings-rock'].n,
  ),
  'lucky-egg': says('+{0}% luck for every round you win with it.', CHARMS['lucky-egg'].n),
  'amulet-coin': says('{0} more Marks for every round you win.', CHARMS['amulet-coin'].n),
  leftovers: says('You can swap {0} more times per round.', CHARMS.leftovers.n),
  'big-root': says('You can swap up to {0} cards at once.', CHARMS['big-root'].n),
  'exp-share': says('Evolving a card costs only {0} Mark.', CHARMS['exp-share'].n),
};

/** What a card is that loses chips against this boss: nothing else on the card tells it. */
export const CUT_WORDS: Readonly<Partial<Record<BossId, string>>> = {
  ceiling: '1 m or taller',
  nest: 'evolved',
};

export const BOSS_TEXTS: Readonly<Record<BossId, Sentence>> = {
  fog: says('Colors bring no bonus in this round.'),
  jumble: says('Types bring no bonus in this round.'),
  mirrors: says('Shapes and egg groups bring no bonus in this round.'),
  ceiling: says('Pokémon of 1 m or taller lose a quarter of their chips.'),
  nest: says(
    'Evolved Pokémon lose a quarter of their chips. Those with a baby form, like Pikachu, count as evolved.',
  ),
  short: says('You have only {0} hands in this round.', bossOf('short').hands!),
  echo: says('Same best feature as in the hand before: the combo counts only half.'),
  tunnel: says('Only your best bonus counts in full, the others count half.'),
  sticky: says('You can swap only once in this round.'),
  sleepy: says('Your oldest charm falls asleep and does nothing.'),
};

/** Percent of one raise. Targets are rounded down to 50 points, so most of them grow by less. */
const RAISE = 4;
const rulesOf = (stake: number) => STAKES[stake - 1]!;

/** What each stake makes harder than the one before it, from stake 1 on. */
export const STAKE_TEXTS: readonly Sentence[] = [
  says('The normal rules.'),
  says('You start with only {0} Mark.', rulesOf(2).marks),
  says('The targets are higher, by up to {0}%.', RAISE),
  says(
    'A beaten boss brings only {0} extra Mark, not {1}.',
    rulesOf(4).bossPay,
    rulesOf(1).bossPay,
  ),
  says('In boss rounds the target is higher once more, by up to {0}%.', RAISE),
  says('Uncommon and rare charms cost {0} Mark more.', rulesOf(6).dearer),
  says('From round {0} on the targets are higher once more, by up to {1}%.', LATE_FROM, RAISE),
  says('Releasing cards costs {0} Marks instead of {1}.', rulesOf(8).release, rulesOf(1).release),
];
