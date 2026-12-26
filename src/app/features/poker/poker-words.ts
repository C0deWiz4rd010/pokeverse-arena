/** The sentences of Dex Poker: the page shows them and the live region reads them out. */
import { Injectable, inject } from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import type { Trait } from '../../core/api/trait-index';
import { I18nFormat, type I18nPart } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { missingCoins, type Payout } from '../../core/modes/payout';
import { awake, bossAt, bossOf, bossesFor, BOSS_EVERY } from '../../game/modes/poker/bosses';
import { ALL_COUNT_FROM, wordsOf } from '../../game/modes/poker/combo';
import { dailyCoins } from '../../game/modes/poker/meta';
import { BOSS_RULES, POKER_NAMES } from '../../game/modes/poker/names';
import { ROUNDS, STAKES, targetOf } from '../../game/modes/poker/targets';
import {
  FEATURES,
  type BossId,
  type CharmId,
  type DeckId,
  type Feature,
  type HandScore,
  type PokerAction,
  type PokerState,
} from '../../game/modes/poker/types';
import { englishName } from '../../game/modes/species';
import { TRAIT_LABELS } from '../../game/modes/trait-words';
import { BOSS_TEXTS, CHARM_TEXTS, CUT_WORDS, STAKE_TEXTS } from './effects';
import type { LetterGroup } from './groups';
import { PokerAssets } from './poker-assets';
import type { RunNews } from './poker.service';

/** Rounds in which the line below the points still says what counts. */
const TOLD_ROUNDS = 2;
/** Said in the round in which the rules grow, on the table and for the ears. */
const NOW_ALL = 'New: shape and egg group count';

/** An action of the shop that leaves it open. */
export type Trade =
  | Extract<PokerAction, { readonly t: 'card' | 'charm' | 'sell' | 'evolve' | 'release' }>
  | { readonly t: 'reroll' };

@Injectable()
export class PokerWords {
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly names = inject(SpeciesNamesService);
  private readonly assets = inject(PokerAssets);

  /** The name of a species as the games write it. */
  species(id: number): string {
    const slug = this.assets.traits()[id - 1]?.name;
    if (!slug) return `#${id}`;
    const name = this.i18n.isGerman() ? this.names.name(slug) : englishName(slug);
    const sex = slug === 'nidoran-f' ? '♀' : slug === 'nidoran-m' ? '♂' : '';
    return sex && !name.endsWith(sex) ? name + sex : name;
  }

  word(feature: Feature, slug: string): string {
    return this.i18n.t(TRAIT_LABELS[feature][slug] ?? slug);
  }

  feature(feature: Feature): string {
    return this.i18n.t(POKER_NAMES.feature[feature]);
  }

  deck(id: DeckId): string {
    return this.i18n.t(POKER_NAMES.deck[id]);
  }

  charm(id: CharmId): string {
    return this.i18n.t(POKER_NAMES.charm[id]);
  }

  charmText(id: CharmId): string {
    const { text, params } = CHARM_TEXTS[id];
    return this.i18n.t(text, params, true);
  }

  boss(id: BossId): string {
    return this.i18n.t(POKER_NAMES.boss[id]);
  }

  bossText(id: BossId): string {
    const { text, params } = BOSS_TEXTS[id];
    return this.i18n.t(text, params, true);
  }

  /** What a stake makes harder than the one below it. */
  stakeText(stake: number): string {
    const { text, params } = STAKE_TEXTS[stake - 1]!;
    return this.i18n.t(text, params, true);
  }

  number(n: number): string {
    return this.i18n.formatNumber(n);
  }

  /** Percent more as a factor: 50 → "1.5". */
  factor(percent: number): string {
    return this.i18n.formatNumber(1 + percent / 100, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
  }

  /** A card for ears: name, chips and all its words; first why the `boss` cuts it, if it does. */
  card(mon: Trait, chips: number, boss: BossId | null = null): string {
    const cut = this.isCut(mon, boss) && CUT_WORDS[boss!];
    const words = FEATURES.flatMap((f) => wordsOf(mon, f).map((slug) => this.word(f, slug)));
    return [
      this.species(mon.id),
      this.i18n.t('{0} chips', [chips]),
      ...(cut ? [this.i18n.t(cut)] : []),
      ...words,
    ].join(', ');
  }

  /** Whether a card loses chips against this boss. */
  isCut(mon: Trait, boss: BossId | null): boolean {
    return (boss && bossOf(boss).cuts?.(mon)) ?? false;
  }

  group({ letter, feature, word, at }: LetterGroup): string {
    return this.i18n.t('Group {0}: {1} ({2}), {3} cards', [
      letter,
      this.word(feature, word),
      this.feature(feature),
      at.length,
    ]);
  }

  /** The word of a group where nothing else tells its feature: "Water 1" alone looks like a count. */
  private groupName(feature: Feature, slug: string): string {
    const word = this.word(feature, slug);
    return feature === 'egg' ? this.i18n.t('Egg group {0}', [word]) : word;
  }

  /** "4× Blue", "3× Egg group Water 1", "Quick Claw +50%": what makes the points of a hand. */
  sources({ counted, luckBy }: HandScore): readonly string[] {
    return [...counted.map((combo) => this.source(combo)), ...this.lucky(luckBy)];
  }

  source({ feature, word, size }: HandScore['counted'][number]): string {
    return `${size}× ${this.groupName(feature, word)}`;
  }

  /** The same as words: "4 cards Blue". */
  private told({ counted, luckBy }: HandScore): readonly string[] {
    return [...counted.map((combo) => this.combo(combo)), ...this.lucky(luckBy)];
  }

  private combo({ feature, word, size }: HandScore['counted'][number]): string {
    return this.i18n.t('{0} cards {1}', [size, this.groupName(feature, word)]);
  }

  private lucky(luckBy: HandScore['luckBy']): readonly string[] {
    return luckBy.map(({ charm, pct }) => this.i18n.t('{0} +{1}%', [this.charm(charm), pct]));
  }

  /** "212 chips × 3.0 combo × 1.5 luck = 954", split at its numbers; luck only once there is some. */
  formulaParts({ chips, combo, luck, points }: HandScore): readonly I18nPart[] {
    const factors = [this.number(chips), this.factor(combo)];
    return luck
      ? this.format.parts('{0} chips × {1} combo × {2} luck = {3}', [
          ...factors,
          this.factor(luck),
          this.number(points),
        ])
      : this.format.parts('{0} chips × {1} combo = {2}', [...factors, this.number(points)]);
  }

  /** The factors alone, where the whole sum has no room. */
  factors({ combo, luck }: HandScore): string {
    const parts = [this.i18n.t('×{0} combo', [this.factor(combo)])];
    if (luck) parts.push(this.i18n.t('×{0} luck', [this.factor(luck)]));
    return parts.join(' · ');
  }

  /** The selection in full, for the live region and the details. */
  preview(score: HandScore, wins: boolean): string {
    const why = this.told(score).join(', ');
    if (!wins) return [this.formula(score), why].filter(Boolean).join('. ');
    return [`${this.formula(score)}.`, this.i18n.t('That wins the round!'), why]
      .filter(Boolean)
      .join(' ');
  }

  /** The sum of an example with the bonus of every combo, so that the factor can be understood. */
  explained(score: HandScore): string {
    const why = score.counted.map((combo) =>
      this.i18n.t('{0} +{1}%', [this.combo(combo), combo.bonus]),
    );
    return `${this.formula(score)}. ${why.join(', ')}`;
  }

  private formula(score: HandScore): string {
    return this.formulaParts(score)
      .map(({ text }) => text)
      .join('');
  }

  /** The second line above the cards: what is special about this round. */
  about(state: PokerState, seed: string): string {
    const { deckId, round, charms, prev } = state;
    const boss = bossAt(seed, deckId, round);
    if (boss) return this.bossRule(boss, state);
    if (prev && charms.includes('metronome')) {
      return this.i18n.t('Last: {0}', [this.feature(prev)]);
    }
    if (round <= TOLD_ROUNDS) return this.i18n.t('Only color and type count');
    if (round === ALL_COUNT_FROM) return this.i18n.t(NOW_ALL);
    return this.nextBoss(state, seed);
  }

  /** The rule of a boss in one short line, with what it is about right now. */
  private bossRule(boss: BossId, { prev, charms }: PokerState): string {
    if (boss === 'echo') {
      return prev
        ? this.i18n.t(BOSS_RULES.echo, [this.feature(prev)])
        : this.i18n.t('Same feature again: half');
    }
    if (boss === 'sleepy') {
      const [oldest] = charms;
      return oldest
        ? this.i18n.t(BOSS_RULES.sleepy, [this.charm(oldest)])
        : this.i18n.t('Harmless without a charm');
    }
    return this.i18n.t(BOSS_RULES[boss]);
  }

  nextBoss({ deckId, round }: PokerState, seed: string): string {
    const bosses = bossesFor(seed, deckId);
    const i = Math.floor(round / BOSS_EVERY);
    const name = this.boss(bosses[Math.min(i, bosses.length - 1)]!);
    return this.i18n.t(i < bosses.length - 1 ? 'Next boss: {0}' : 'Final boss: {0}', [name]);
  }

  /** A round begins, or a saved one goes on. */
  standing(state: PokerState, seed: string): string {
    const { round, stake, score, hands } = state;
    const target = targetOf(round, stake);
    const boss = bossAt(seed, state.deckId, round);
    return [
      `${this.i18n.t('Round {0} of 15', [round])}.`,
      score
        ? this.toGo(target - score, hands)
        : `${this.i18n.t('Target {0}', [this.number(target)])}.`,
      boss ? `${this.boss(boss)}: ${this.bossRule(boss, state)}.` : '',
      round === ALL_COUNT_FROM ? `${this.i18n.t(NOW_ALL)}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** What a hand brought that did not end the round. */
  played(points: number, state: PokerState): string {
    const missing = targetOf(state.round, state.stake) - state.score;
    return `${this.points(points)} ${this.toGo(missing, state.hands)}`;
  }

  points(points: number): string {
    return this.i18n.plural(points, '{0} point.', '{0} points.');
  }

  private toGo(missing: number, hands: number): string {
    return this.i18n.plural(
      hands,
      'Still {0} to go, {1} hand left.',
      'Still {0} to go, {1} hands left.',
      [missing, hands],
    );
  }

  swapped(cards: number, { swaps, round }: PokerState): string {
    const fresh = this.i18n.plural(cards, '{0} new card.', '{0} new cards.');
    if (!swaps) return `${fresh} ${this.i18n.t('That was your last swap.')}`;
    return [
      fresh,
      this.i18n.plural(swaps, 'You can swap {0} more time.', 'You can swap {0} more times.'),
      // A swap has a price, and this is the moment to weigh it. The last round pays nothing.
      ...(round < ROUNDS ? [this.i18n.t('Every swap you save brings 1 Mark.')] : []),
    ].join(' ');
  }

  /** What a trade brought, from the state `before` it. */
  traded(action: Trade, before: PokerState): string {
    const { shop, charms, deck } = before;
    switch (action.t) {
      case 'card':
        return this.i18n.t('{0} is in your deck now.', [this.species(shop!.cards[action.i]!)]);
      case 'charm':
        return this.i18n.t('{0} is yours now.', [this.charm(shop!.charms[action.i]!)]);
      case 'sell':
        return this.i18n.t('Sold: {0}', [this.charm(charms[action.i]!)]);
      case 'evolve':
        return this.i18n.t('{0} is now {1}!', [
          this.species(deck[action.slot]!),
          this.species(action.to),
        ]);
      case 'release':
        return this.i18n.t('Released: {0}. Your deck has {1} cards now.', [
          action.slots.map((slot) => this.species(deck[slot]!)).join(', '),
          deck.length - action.slots.length,
        ]);
      case 'reroll':
        return this.i18n.t('New cards and charms are here.');
    }
  }

  money(marks: number): string {
    return this.i18n.plural(marks, 'You have {0} Mark.', 'You have {0} Marks.');
  }

  /** The way into the shop; without the Marks after a reload, for they are not saved. */
  paid(marks: number | null): string {
    return marks === null
      ? this.i18n.t('Round won!')
      : this.i18n.t('Round won! You get {0} Marks.', [marks]);
  }

  /** How a run ended, in one sentence. */
  ending({ won, quit, cleared }: PokerState): string {
    if (won) return this.i18n.t('You beat all 15 rounds!');
    if (quit) {
      return this.i18n.plural(
        cleared,
        'You gave up. You made it through {0} round.',
        'You gave up. You made it through {0} rounds.',
      );
    }
    if (!cleared) return this.i18n.t('So close! Just try again.');
    return this.i18n.plural(
      cleared,
      'Round lost. You made it through {0} round.',
      'Round lost. You made it through {0} rounds.',
    );
  }

  /** Praise for the top of the ladder, where a win opens nothing more; empty for any other run. */
  topStake({ won, stake }: PokerState): string {
    return won && stake === STAKES.length ? this.i18n.t('You won at the highest stake!') : '';
  }

  /** The coins of a daily run, or why there are none; the words of the payout line for the ears. */
  coins(state: PokerState, payout: Payout | null): string {
    const granted = payout?.granted ?? 0;
    return [
      this.unpaid(state),
      granted ? `${this.i18n.plural(granted, '+{0} coin', '+{0} coins')}.` : '',
      ...(payout ? missingCoins(payout) : []).map((why) => this.i18n.t(why)),
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** Why a daily run that ended like this brings no coins; empty when it brings some. */
  unpaid({ quit, cleared }: PokerState): string {
    if (dailyCoins(cleared, quit)) return '';
    return quit
      ? this.i18n.t('A run you give up brings no coins.')
      : this.i18n.t('No coins this time: you need 5 rounds for them.');
  }

  /** What a run with this deck has opened, by name. */
  opened({ decks, charms, stake }: RunNews, deckId: DeckId): string {
    const names = [
      ...(stake ? [this.newStake(stake, deckId)] : []),
      ...decks.map((id) => this.i18n.t('Deck {0}', [this.deck(id)])),
      ...charms.map((id) => this.charm(id)),
    ];
    return names.length ? `${this.i18n.t('Now open for you')}: ${names.join(', ')}.` : '';
  }

  newStake(stake: number, deckId: DeckId): string {
    return this.i18n.t('Stake {0} for the deck {1}', [stake, this.deck(deckId)]);
  }

  /** The charm that a boss has put to sleep, if any. */
  asleep({ charms, round, deckId, phase }: PokerState, seed: string): CharmId | null {
    if (phase !== 'play') return null;
    const works = awake(charms, bossAt(seed, deckId, round));
    return charms.find((id) => !works.includes(id)) ?? null;
  }
}
