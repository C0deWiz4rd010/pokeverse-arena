/** The sentences of the Hatchery: the page shows them and the live region reads them out. */
import { Injectable, inject } from '@angular/core';
import { SpeciesNamesService } from '../../core/api/species-names';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { missingCoins, type Payout } from '../../core/modes/payout';
import type { IconName } from '../../core/ui/icon/icons.data';
import { NATURES } from '../../core/utils/natures';
import { DITTO, MISFITS, fits, motherOf } from '../../game/modes/hatchery/compat';
import { VALUE_HINTS, hintOf } from '../../game/modes/hatchery/values';
import { eggPreview, type EggPreview } from '../../game/modes/hatchery/inherit';
import { childrenOf } from '../../game/modes/hatchery/meta';
import { BIG } from '../../game/modes/hatchery/order';
import { dailyCoins, stars } from '../../game/modes/hatchery/score';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { Tip } from '../../game/modes/hatchery/tip';
import type {
  Animal,
  Breeding,
  HatcheryState,
  Item,
  Order,
  OrderState,
  Sex,
  Stat,
} from '../../game/modes/hatchery/types';
import type { VisitorReason } from '../../game/modes/hatchery/visitors';
import { englishName } from '../../game/modes/species';
import { TRAIT_LABELS } from '../../game/modes/trait-words';
import { HatcheryAssets } from './hatchery-assets';
import { orderFor, type Need } from './needs';
import { forgottenFor, isLate, type Couple } from './outlook';

type PairTip = Extract<Tip, { t: 'pair' }>;

const SEX_WORDS: Readonly<Record<Sex, string>> = { f: 'Female', m: 'Male', n: 'Genderless' };
export const SEX_SIGNS: Readonly<Record<Sex, string>> = { f: '♀', m: '♂', n: '' };
/** By {@link Stat}. */
export const STAT_NAMES = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'] as const;
/** Never colour alone: a tick, dice, a cross. */
export const SURE_ICONS: Readonly<Record<OrderState, IconName>> = {
  certain: 'check',
  luck: 'dices',
  none: 'x',
};
export const ITEM_NAMES: Readonly<Record<Item, string>> = {
  everstone: 'Everstone',
  bracer: 'Power Bracer',
};

/** On the result: what is only in this tab would be lost with it. */
export const UNSAVED =
  "Your browser couldn't save everything from this run yet. Leave this page open: when you come back to it, it tries again.";

@Injectable()
export class HatcheryWords {
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly names = inject(SpeciesNamesService);
  private readonly assets = inject(HatcheryAssets);

  /** The name of a line as the games write it. */
  species(dex: number): string {
    const slug = this.assets.traits()[dex - 1]?.name;
    if (!slug) return `#${dex}`;
    const name = this.i18n.isGerman() ? this.names.name(slug) : englishName(slug);
    const sex = slug === 'nidoran-f' ? '♀' : slug === 'nidoran-m' ? '♂' : '';
    return sex && !name.endsWith(sex) ? name + sex : name;
  }

  /** An animal in a sentence: "Pikachu ♀". The sign is only written where it tells something new. */
  who({ dex, sex }: Pick<Animal, 'dex' | 'sex'>): string {
    const name = this.species(dex);
    const sign = SEX_SIGNS[sex];
    return !sign || name.endsWith(sign) ? name : `${name} ${sign}`;
  }

  move(id: number): string {
    return this.names.move(this.assets.breeding()?.slug.get(id) ?? `#${id}`);
  }

  /** A move that an open order asks for, for the ears; the eyes see a star. */
  wanted(move: string): string {
    return this.i18n.t('{0}, wanted', [move]);
  }

  nature(nature: number): string {
    return this.i18n.t(NATURES[nature]!.name);
  }

  sex(sex: Sex): string {
    return this.i18n.t(SEX_WORDS[sex]);
  }

  stat(stat: Stat): string {
    return this.i18n.t(STAT_NAMES[stat]);
  }

  hint({ ivs }: Pick<Animal, 'ivs'>): string {
    return this.i18n.t(VALUE_HINTS[hintOf(ivs)]);
  }

  /** "Field, Fairy". A Ditto fits everybody, so it has no group to look for. */
  groups(dex: number): string {
    const slugs =
      dex === DITTO ? ['ditto'] : (this.assets.breeding()?.lines.get(dex)?.groups ?? []);
    return this.groupWords(slugs);
  }

  private groupWords(slugs: readonly string[]): string {
    return slugs.map((slug) => this.i18n.t(TRAIT_LABELS.egg[slug] ?? slug)).join(', ');
  }

  list(words: readonly string[]): string {
    return this.format.list([...words]);
  }

  /** Line and moves: "Eevee · Wish". */
  order({ dex, moves }: Pick<Order, 'dex' | 'moves'>): string {
    return [this.species(dex), ...moves.map((id) => this.move(id))].join(' · ');
  }

  /** What the end of the order is called: a week, or the closing day. */
  due(order: Order, { weeks }: Pick<HatcheryState, 'weeks'>): string {
    return order.due > weeks
      ? this.i18n.t('until the closing day')
      : this.i18n.t('until week {0}', [order.due]);
  }

  /** The same in two words, for the lines above the nest. */
  dueShort(order: Order, state: Pick<HatcheryState, 'weeks'>): string {
    return order.due > state.weeks ? this.i18n.t('Closing day') : this.due(order, state);
  }

  /** How sure an order is, as the card says it. */
  sure(state: OrderState, order: Order, { weeks }: Pick<HatcheryState, 'weeks'>): string {
    switch (state) {
      case 'certain':
        return order.due > weeks
          ? this.i18n.t('Certain, on the closing day at the latest')
          : this.i18n.t('Certain, by week {0} at the latest', [order.due]);
      case 'luck':
        return this.i18n.t('Only with luck or a clever plan');
      case 'none':
        return this.i18n.t('Not possible with this stable');
    }
  }

  week({ week, weeks }: Pick<HatcheryState, 'week' | 'weeks'>): string {
    return week > weeks
      ? this.i18n.t('Closing day')
      : this.i18n.t('Week {0} of {1}', [week, weeks]);
  }

  /** How a run ended, for the ears; the eyes see the stars. */
  ending(
    { points, weeks, closed }: Pick<HatcheryState, 'points' | 'weeks' | 'closed'>,
    isUnsaved = false,
  ): string {
    return [
      `${this.i18n.t('{0} points', [points])}. ${this.i18n.t('{0} of 3 stars', [stars(points, weeks)])}.`,
      ...(closed ? [] : [this.i18n.t('The points of this run do not count for your reputation.')]),
      ...(isUnsaved ? [this.i18n.t(UNSAVED)] : []),
    ].join(' ');
  }

  /** The coins of a daily run, or why there are none; the words of the payout line for the ears. */
  coins(state: HatcheryState, payout: Payout | null): string {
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
  unpaid(state: HatcheryState): string {
    if (dailyCoins(state)) return '';
    return state.closed
      ? this.i18n.t('No coins this time: you need at least one delivery for them.')
      : this.i18n.t('A run you give up brings no coins.');
  }

  /** When an egg hatches; `left` counts the running week. After the closing day there is none. */
  left(left: number, state: Pick<HatcheryState, 'week' | 'weeks'>): string {
    if (isLate(state, left)) return this.i18n.t('It will not hatch in this run any more');
    return left <= 1
      ? this.i18n.t('Hatches when this week ends')
      : this.i18n.t('Hatches in {0} weeks', [left]);
  }

  /** All values, once the judge has seen it. */
  values({ ivs }: Pick<Animal, 'ivs'>): string {
    return ivs.map((value, i) => `${this.stat(i as Stat)} ${value}`).join(' · ');
  }

  /** Who learns what, and which move goes for it when there is no room for a fifth. */
  lesson(animal: Animal, move: number, state: Pick<HatcheryState, 'orders'>): string {
    const words = this.i18n.t('{0} is learning {1}.', [this.who(animal), this.move(move)]);
    const lost = this.forgets(animal, move, state);
    return lost ? `${words} ${lost}` : words;
  }

  /** Empty when it has room for one more move. */
  forgets(animal: Animal, move: number, state: Pick<HatcheryState, 'orders'>): string {
    const lost = forgottenFor(state, animal, move);
    return lost === null
      ? ''
      : this.i18n.t('It has four moves already, so it forgets {0} for it.', [this.move(lost)]);
  }

  /** What to know about two places: why they fit or not, or why the pair is no use this week. */
  couple({ a, b, but }: Couple, data: Breeding): string {
    switch (but) {
      case 'full':
        return this.i18n.t('The stable is full. Sell or deliver a Pokémon first.');
      case 'late':
        return this.i18n.t('Too late: this egg would not hatch in this run any more.');
      case null:
        return this.pair(a, b, data);
    }
  }

  /** Why these two are a pair or not, or what to do about an empty place. */
  pair(a: Animal | null, b: Animal | null, data: Breeding): string {
    const one = a ?? b;
    if (!one) return this.i18n.t('Choose two Pokémon that fit. They lay an egg this week.');
    if (!a || !b) return this.i18n.t('Now choose a partner for {0}.', [this.who(one)]);
    const fit = fits(a, b, data);
    if (fit.ok) {
      if (!fit.groups.length) {
        return this.i18n.t('They fit: Ditto fits every Pokémon. The child will be {0}.', [
          this.species(motherOf(a, b).dex),
        ]);
      }
      const words = this.groupWords(fit.groups);
      return fit.groups.length > 1
        ? this.i18n.t('They fit: both are in the groups {0}.', [words])
        : this.i18n.t('They fit: both are in the group {0}.', [words]);
    }
    return this.misfit(a, b, fit.why);
  }

  private misfit(a: Animal, b: Animal, why: keyof typeof MISFITS | 'incomplete'): string {
    switch (why) {
      case 'incomplete':
        return '';
      case 'sexless':
        return this.i18n.t(MISFITS.sexless, [this.species((a.sex === 'n' ? a : b).dex)]);
      case 'groups':
        return this.i18n.t(MISFITS.groups, [this.groups(a.dex), this.groups(b.dex)]);
      default:
        return this.i18n.t(MISFITS[why]);
    }
  }

  /** What is known about the next egg besides its line: moves, nature, sex, weeks. */
  egg({ moves, nature, sex, weeks }: EggPreview): readonly string[] {
    return [
      ...moves.map((id) => this.move(id)),
      ...(nature === null ? [] : [this.nature(nature)]),
      ...(sex === null
        ? [this.i18n.t('female or male')]
        : sex === 'n'
          ? []
          : [this.i18n.t(sex === 'f' ? 'surely female' : 'surely male')]),
      this.i18n.plural(weeks, '{0} week', '{0} weeks'),
    ];
  }

  /** What an order still needs, one line. */
  need({ t, state, who, move }: Need, order: Order): string {
    const name = who ? this.who(who) : '';
    if (t === 'line') return this.parent(state, who, order);
    if (t === 'nature') {
      return state === 'here'
        ? this.i18n.t('{0} has the nature {1}.', [name, this.nature(order.nature)])
        : this.i18n.t('Nobody here has the nature {0} yet.', [this.nature(order.nature)]);
    }
    const what = this.move(move);
    switch (state) {
      case 'here':
        return this.i18n.t('{0} knows {1}.', [name, what]);
      case 'egg':
        return this.i18n.t('{0} in the egg knows {1}.', [name, what]);
      case 'learn':
        return this.i18n.t('{0} can learn {1}.', [name, what]);
      case 'missing':
        return this.i18n.t('Nobody here knows {0} yet.', [what]);
    }
  }

  /** Who can have the child: a female, or somebody else of the line with a Ditto. */
  private parent(state: Need['state'], who: Animal | null, { dex }: Order): string {
    const line = this.species(dex);
    if (!who) {
      const hasFemales = (this.assets.breeding()?.lines.get(dex)?.rate ?? 1) > 0;
      return hasFemales
        ? this.i18n.t('A female {0} is still missing here.', [line])
        : this.i18n.t('It takes a {0} and a Ditto.', [line]);
    }
    const name = this.who(who);
    if (state === 'egg') return this.i18n.t('A parent is still in the egg: {0}.', [name]);
    return who.sex === 'f'
      ? this.i18n.t('{0} can be the mother.', [name])
      : this.i18n.t('With Ditto, {0} can have a child: {1}.', [name, line]);
  }

  reason(reason: VisitorReason, visitor: Animal): string {
    return reason.why === 'client'
      ? this.i18n.t('With {0} a new client would come.', [this.species(visitor.dex)])
      : this.i18n.t('Knows {0}. {1} could inherit it.', [
          this.move(reason.move),
          this.species(reason.dex),
        ]);
  }

  tip(tip: Tip, state: HatcheryState): string {
    const who = (id: number) => {
      const animal = animalOf(state, id);
      return animal ? this.who(animal) : '';
    };
    switch (tip.t) {
      case 'deliver':
        return this.i18n.t('Tip: {0} is ready. Deliver it!', [who(tip.id)]);
      case 'pair':
        return this.pairTip(tip, state, who);
      case 'train': {
        const pupil = animalOf(state, tip.id);
        const words = this.i18n.t('Tip: let {0} learn {1}.', [who(tip.id), this.move(tip.move)]);
        const lost = pupil && this.forgets(pupil, tip.move, state);
        return lost ? `${words} ${lost}` : words;
      }
      case 'clear':
        return this.i18n.t('Tip: take {0} out of the nest this week, or an order is in danger.', [
          this.list(tip.places.map((at) => who(state.places[at]!))),
        ]);
      case 'ready':
        if (state.phase !== 'closing') {
          return this.i18n.t('Tip: everything is ready. End the week!');
        }
        return state.heir === null && childrenOf(state).length
          ? this.i18n.t('Tip: choose an heir if you like. Then finish the run!')
          : this.i18n.t('Tip: everything is done. Finish the run!');
      case 'idle':
        return this.i18n.t("You don't have to do anything this week. Try something out!");
      case 'free':
        return state.orders.length
          ? this.i18n.t('No order is certain right now. Try a pair you like!')
          : this.i18n.t('Tip: no order is open. End the week or try something out!');
    }
  }

  /** What the child is good for. The rules only say which move it brings, if any. */
  private purpose(
    { mother, father, dex, move, holder }: Omit<PairTip, 't'>,
    state: HatcheryState,
    names: readonly string[],
  ): [string, string[]] {
    const items = { ...state.items, everstone: holder ?? state.items.everstone };
    const pair = [animalOf(state, mother), animalOf(state, father)] as const;
    const egg = eggPreview(...pair, { ...state, items }, this.assets.breeding()!);
    if (egg && orderFor(state, egg)) {
      return [
        'Tip: put {0} and {1} together. {2} will hatch, and that is ordered.',
        [...names, this.species(dex)],
      ];
    }
    if (move !== null) {
      return [
        'Tip: put {0} and {1} together. Their child brings {2} into the family.',
        [...names, this.move(move)],
      ];
    }
    const nature = egg?.nature ?? null;
    return nature !== null && state.orders.some((one) => one.kind === BIG && one.nature === nature)
      ? [
          'Tip: put {0} and {1} together. Their child has the nature {2}, which the big order needs.',
          [...names, this.nature(nature)],
        ]
      : ['Tip: put {0} and {1} together. Their child is one step towards an order.', [...names]];
  }

  private pairTip(
    { mother, father, dex, move, holder }: PairTip,
    state: HatcheryState,
    who: (id: number) => string,
  ): string {
    const isPlaced = [mother, father].every((id) => state.places.slice(0, 2).includes(id));
    const needsStone = holder !== null && state.items.everstone !== holder;
    if (isPlaced) {
      return needsStone
        ? this.i18n.t('Tip: give {0} the Everstone, so the child gets its nature.', [who(holder)])
        : '';
    }
    const names = [who(mother), who(father)];
    const pair = this.i18n.t(...this.purpose({ mother, father, dex, move, holder }, state, names));
    return needsStone
      ? `${pair} ${this.i18n.t('And give {0} the Everstone, so the child gets its nature.', [who(holder)])}`
      : pair;
  }
}
