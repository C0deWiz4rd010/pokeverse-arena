/** Words, sound and the next place of the focus for what an action has brought. */
import { Injectable, inject } from '@angular/core';
import type { SfxName } from '../../core/audio/sfx.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { childrenOf } from '../../game/modes/hatchery/meta';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { HatcheryAction, HatcheryState } from '../../game/modes/hatchery/types';
import { newGifts } from './gift-words';
import { HatcheryWords, ITEM_NAMES } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { readyFor } from './needs';
import type { Place } from './nest';
import { couplesOf, isParent } from './outlook';

export type Tab = 'nest' | 'stable' | 'orders';

/** The headings that take the focus when their screen has come. */
export const HEADINGS = {
  start: '#hatchery-start',
  pick: '#hatchery-pick',
  run: '#hatchery-week',
  result: '#hatchery-end',
} as const;

/** Said when a run begins. */
export const FIRST_WEEK = 'Your first week! Choose two Pokémon for the nest, or ask for a tip.';

export interface News {
  readonly sound: SfxName;
  /** For eyes and ears: it stays in the bar until the next press. */
  readonly text?: string;
  /** Only for the ears, or more for them than for the eyes. */
  readonly say?: string;
  /** Who gets the focus. */
  readonly focus?: string;
  readonly tab?: Tab;
  /** The dialog the press came from is done. */
  readonly closes?: true;
}

type Of<T extends HatcheryAction['t']> = Extract<HatcheryAction, { t: T }>;

@Injectable()
export class HatcheryNews {
  private readonly hatchery = inject(HatcheryService);
  private readonly words = inject(HatcheryWords);
  private readonly i18n = inject(I18nService);

  /** What the page tells after an action. The end of a week has its report instead. */
  of(action: HatcheryAction, before: HatcheryState, state: HatcheryState): News {
    switch (action.t) {
      case 'pick':
        return {
          sound: 'select',
          tab: 'nest',
          focus: HEADINGS.run,
          say: this.i18n.t(FIRST_WEEK),
        };
      case 'place':
        return this.placed(action.at, state);
      case 'hold':
        return { sound: 'select', text: this.held(action, state) };
      case 'train': {
        const animal = action.id === null ? null : animalOf(state, action.id);
        return {
          sound: 'select',
          // The training stands there, wherever the press came from.
          tab: 'nest',
          focus: '[data-train]',
          text: animal
            ? this.words.lesson(animal, action.move, state)
            : this.i18n.t('Nobody is learning now.'),
        };
      }
      case 'deliver':
        return this.delivered(before, state);
      case 'finish':
      case 'end':
        return {
          sound: action.t === 'finish' ? 'levelup' : 'back',
          focus: HEADINGS.result,
          say: this.outcome(state),
          closes: true,
        };
      default:
        return this.traded(action, before, state);
    }
  }

  /** How a run ended, with the coins of a daily one: the result page for the ears. */
  outcome(state: HatcheryState): string {
    const ending = this.words.ending(state, this.hatchery.isUnsaved());
    const isDaily = this.hatchery.run()?.day !== undefined;
    const coins = isDaily ? [this.words.coins(state, this.hatchery.payout())] : [];
    return [ending, ...coins, ...this.gifts(state)].filter(Boolean).join(' ');
  }

  /** What the points of this run have just opened; nothing while they are not saved. */
  gifts(state: HatcheryState): readonly string[] {
    const { settled, points } = this.hatchery.meta();
    if (!state.closed || settled !== this.hatchery.run()?.seed) return [];
    return newGifts(points, state.points).map((gift) =>
      this.i18n.t('A new gift for your free runs: {0}', [this.i18n.t(gift)]),
    );
  }

  private held(action: Of<'hold'>, state: HatcheryState): string {
    const animal = action.id === null ? null : animalOf(state, action.id);
    if (!animal) return this.i18n.t('Nobody holds it now.');
    if (!isParent(state, animal.id, this.hatchery.data()!)) {
      return this.i18n.t(
        '{0} holds the {1} now. It works once {0} is in the nest with a partner that fits.',
        [this.words.who(animal), this.i18n.t(ITEM_NAMES[action.item])],
      );
    }
    return action.item === 'everstone'
      ? this.i18n.t('The Everstone makes sure: the child will be {0}.', [
          this.words.nature(animal.nature),
        ])
      : this.i18n.t('{0} passes on its value: {1}.', [
          this.words.who(animal),
          this.words.stat(state.bracerStat),
        ]);
  }

  /** The next empty place, then the end of the week: so the focus leads through a turn. */
  private placed(at: Place, state: HatcheryState): News {
    const all = state.owned.third ? [0, 1, 2] : [0, 1];
    const empty = all.find((one) => state.places[one] === null);
    const animal = animalOf(state, state.places[at]);
    const data = this.hatchery.data()!;
    const couple = couplesOf(state, data)[at === 2 ? 1 : 0]!;
    return {
      sound: couple.a && couple.b && !couple.egg ? 'error' : 'select',
      tab: 'nest',
      focus: !animal
        ? `[data-place="${at + 1}"]`
        : empty === undefined
          ? '[data-week]'
          : `[data-place="${empty + 1}"]`,
      // The eyes read it below the places.
      say: this.words.couple(couple, data),
    };
  }

  private delivered(before: HatcheryState, state: HatcheryState): News {
    const last = state.delivered.at(-1)!;
    const [next] = state.orders.filter(({ no }) => !before.orders.some((one) => one.no === no));
    const isReady = state.orders.some((order) => readyFor(state, order).length);
    const isHeirOpen = state.heir === null && childrenOf(state).length > 0;
    // Whoever moves to a client cannot be the heir as well. Both in one sentence: held sideways, a
    // phone has room for three lines.
    const isHeirGone = before.heir !== null && state.heir === null;
    const words = this.i18n.t(
      isHeirGone
        ? '{0} is not your heir any more. You get {1} points and {1} Taler.'
        : '{0} is happy in its new home! You get {1} points and {1} Taler.',
      [this.words.who(last.animal), last.points],
    );
    return {
      sound: 'levelup',
      closes: true,
      tab: 'orders',
      // On the last day nobody new comes: on to the next one that is ready, to the heir, to the end.
      focus:
        state.phase === 'closing'
          ? isReady
            ? '[data-deliver]'
            : isHeirOpen
              ? '#hatchery-heir'
              : '[data-week]'
          : next
            ? `[data-order="${next.no}"]`
            : '#hatchery-orders',
      text: [
        words,
        ...(next ? [this.i18n.t('New order: {0}.', [this.words.order(next)])] : []),
      ].join(' '),
    };
  }

  /** What was bought, sold, sent away, looked at or forgotten, and who came for it. */
  private traded(action: HatcheryAction, before: HatcheryState, state: HatcheryState): News {
    const old = 'id' in action && action.id !== null ? animalOf(before, action.id) : null;
    const name = old ? this.words.who(old) : '';
    let text = '';
    let focus: string | undefined;
    switch (action.t) {
      case 'buy':
        text = this.i18n.t('{0} moves in.', [this.words.who(before.visitors[action.i]!)]);
        focus = '#hatchery-stable';
        break;
      case 'sell':
        text = this.i18n.t('{0} moves to another stable.', [name]);
        break;
      case 'upgrade':
        text = this.i18n.t('The nest has something new.');
        focus = '#hatchery-stable';
        break;
      case 'judge':
        text = this.i18n.t('The judge has looked at {0}.', [name]);
        break;
      case 'forget':
        text = this.i18n.t('{0} has forgotten {1}.', [name, this.words.move(action.move)]);
        break;
      case 'dismiss':
        text = this.i18n.t('The client looks for somebody else.');
        focus = '#hatchery-orders';
        break;
      default:
        break;
    }
    const [next] = state.orders.filter(({ no }) => !before.orders.some((one) => one.no === no));
    if (next) text += ` ${this.i18n.t('New order: {0}.', [this.words.order(next)])}`;
    return {
      sound: action.t === 'dismiss' ? 'back' : 'item',
      text,
      ...(focus && { focus }),
      // The menu shows the values; the ears would have to search for what they have paid for.
      ...(action.t === 'judge' && old && { say: `${text} ${this.words.values(old)}` }),
    };
  }
}
