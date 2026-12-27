import { describe, expect, it } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { DE_DATA_HATCHERY } from '../../core/i18n/de.data.hatchery';
import { MISFITS } from '../../game/modes/hatchery/compat';
import { VALUE_HINTS } from '../../game/modes/hatchery/values';
import { CLIENT_LOOKS } from './client-looks';
import { GIFT_TEXTS } from './gift-words';
import { ITEM_NAMES, STAT_NAMES, UNSAVED } from './hatchery-words';
import { UPGRADES } from './market';

/** Tables of texts, which `npm run i18n:check` does not see. */
describe('texts of the Hatchery', () => {
  const slots = (text: string) =>
    [...new Set([...text.matchAll(/\{\d\}/g)].map(([slot]) => slot))].sort();

  it.each([
    ...Object.values(MISFITS),
    ...VALUE_HINTS,
    ...STAT_NAMES,
    ...Object.values(ITEM_NAMES),
    ...UPGRADES.flatMap(({ name, text }) => [name, text]),
    // Tabs, buttons and questions that are chosen in code.
    ...['Nest', 'Eggs', 'Stable', 'Orders', 'End week', 'Finish the run', 'One moment…'],
    ...['Really do this?', 'Do it anyway', 'End the week without a pair?'],
    'If you do this, the order for {0} is no longer certain.',
    'If you do this, the orders for {0} are no longer certain.',
    'No pair that fits is in the nest, so nobody lays an egg this week.',
    'Finish the run?',
    'The order for {0} is ready. Finish without handing it over?',
    'The orders for {0} are ready. Finish without handing them over?',
    'Tip: put {0} and {1} together. {2} will hatch, and that is ordered.',
    'Tip: put {0} and {1} together. Their child brings {2} into the family.',
    'Tip: put {0} and {1} together. Their child has the nature {2}, which the big order needs.',
    'Tip: put {0} and {1} together. Their child is one step towards an order.',
    UNSAVED,
    ...GIFT_TEXTS,
    'Choose six Pokémon, find pairs that fit, and hatch exactly the Pokémon your clients dream of.',
    'Choose seven Pokémon, find pairs that fit, and hatch exactly the Pokémon your clients dream of.',
    '{0} is happy in its new home! You get {1} points and {1} Taler.',
    '{0} is not your heir any more. You get {1} points and {1} Taler.',
    'Hand over what is ready, then finish your run.',
    'Hand over what is ready, choose an heir if you like, then finish your run.',
    'Tip: choose an heir if you like. Then finish the run!',
    '{0} is your heir now and comes along to your next free run.',
    'Your heir {0} comes along again to your next free run.',
    ...['First Breeding Chain', 'Long Breeding Chain', 'Perfect Handover'],
    'Hatchery · PokéVerse Arena',
    // The animal sheet, giving up, and the row on the Play page.
    ...['Mother', 'Father', 'Parent', 'Give up'],
    "Give up this run? Its points won't count for your reputation.",
    "Give up this run? Its points won't count for your reputation, and {0} won't be your heir.",
    'You are choosing your Pokémon',
    // The daily run: the Play page, the questions before it is lost, the coins and the first week.
    'Daily Hatchery',
    'Give up the Daily Hatchery? Your points stay as its result, but you get no coins.',
    'Your first week! Choose two Pokémon for the nest, or ask for a tip.',
    ...['Most points {0}', '{0} points · {1} of 3 stars', 'Daily coin limit reached.'],
    'Closing day · {0} points',
    'Week {0} of {1} · {2} points',
  ])('has German for: %s', (text) => {
    expect(DE[text], text).toBeTruthy();
  });

  it('keeps every number and name in German', () => {
    for (const [english, german] of Object.entries(DE_DATA_HATCHERY))
      expect(slots(german), english).toEqual(slots(english));
  });

  it('has a face for each of the twelve clients', () => {
    expect(new Set(CLIENT_LOOKS.map((look) => JSON.stringify(look))).size).toBe(12);
  });
});
