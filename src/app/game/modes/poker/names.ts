/** Every name of the mode as English UI text, which is the key of the German one. */
import type { BossId, CharmId, DeckId, Feature } from './types';

export const POKER_NAMES: Readonly<{
  feature: Readonly<Record<Feature, string>>;
  deck: Readonly<Record<DeckId, string>>;
  charm: Readonly<Record<CharmId, string>>;
  boss: Readonly<Record<BossId, string>>;
}> = {
  feature: { color: 'Color', type: 'Type', shape: 'Shape', egg: 'Egg group' },
  deck: {
    meadow: 'Meadow',
    tide: 'Tide',
    ember: 'Ember',
    grove: 'Grove',
    sky: 'Sky',
    dusk: 'Dusk',
  },
  // The official names of the items.
  charm: {
    'float-stone': 'Float Stone',
    'iron-ball': 'Iron Ball',
    eviolite: 'Eviolite',
    'muscle-band': 'Muscle Band',
    everstone: 'Everstone',
    'silk-scarf': 'Silk Scarf',
    'macho-brace': 'Macho Brace',
    'prism-scale': 'Prism Scale',
    'expert-belt': 'Expert Belt',
    'metal-powder': 'Metal Powder',
    'oval-stone': 'Oval Stone',
    'scope-lens': 'Scope Lens',
    'soothe-bell': 'Soothe Bell',
    'binding-band': 'Binding Band',
    'quick-claw': 'Quick Claw',
    'focus-sash': 'Focus Sash',
    'life-orb': 'Life Orb',
    metronome: 'Metronome',
    'kings-rock': "King's Rock",
    'lucky-egg': 'Lucky Egg',
    'amulet-coin': 'Amulet Coin',
    leftovers: 'Leftovers',
    'big-root': 'Big Root',
    'exp-share': 'Exp. Share',
  },
  boss: {
    fog: 'Fog',
    jumble: 'Mixed Types',
    mirrors: 'Hall of Mirrors',
    ceiling: 'Low Ceiling',
    nest: 'Back to the Nest',
    short: 'Short Day',
    echo: 'Echo',
    tunnel: 'Tunnel Vision',
    sticky: 'Sticky Fingers',
    sleepy: 'Sleepy Charm',
  },
};

/**
 * The rule of a boss in at most 30 characters, for the table. `{0}` is the feature or the charm; no
 * verb depends on the charm, because some names are plural ("Leftovers").
 */
export const BOSS_RULES: Readonly<Record<BossId, string>> = {
  fog: "Colors don't count",
  jumble: "Types don't count",
  mirrors: 'Only color and type count',
  ceiling: '1 m and taller: −25% chips',
  nest: 'Evolved: −25% chips',
  short: 'Only 3 hands',
  echo: 'Last {0}: now half',
  tunnel: 'Best bonus full, others half',
  sticky: 'At most 1 swap',
  sleepy: 'Asleep: {0}',
};
