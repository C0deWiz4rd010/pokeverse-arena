import type { IconName } from '../ui/icon/icons.data';

/** A Home feature card for a page. */
export interface HomeCard {
  readonly title: string;
  readonly text: string;
  readonly accent: string;
}

/** One page of the app. English source texts; every consumer translates them. */
export interface AppPage {
  readonly path: string;
  /** Short label for navigation bars. */
  readonly navLabel: string;
  /** Full name, used by the command palette. */
  readonly title: string;
  readonly icon: IconName;
  /** One-line description (command palette). */
  readonly hint: string;
  /** Extra search words, so e.g. "fight" finds Battle. */
  readonly keywords: string;
  /** Listed in the main navigation. */
  readonly inNav: boolean;
  /** Card on the Home page (omitted = no card). */
  readonly home?: HomeCard;
}

/**
 * The single page registry: the command palette and the Home feature cards are derived from
 * it (and the shell navigation can be), so a new page is one entry here instead of four
 * hand-kept lists that drift apart.
 */
export const APP_PAGES: readonly AppPage[] = [
  {
    path: '/',
    navLabel: 'Home',
    title: 'Home',
    icon: 'zap',
    hint: 'Landing & progress',
    keywords: 'start home landing',
    inNav: false,
  },
  {
    path: '/pokedex',
    navLabel: 'Pokédex',
    title: 'Pokédex',
    icon: 'book',
    hint: 'Browse & filter all Pokémon',
    keywords: 'dex search browse list',
    inNav: true,
    home: {
      title: 'Interactive Pokédex',
      text: 'Type-themed cards, quick-view, shiny mode, compare tray & a living dex to fill.',
      accent: 'var(--accent)',
    },
  },
  {
    path: '/type-lab',
    navLabel: 'Type Lab',
    title: 'Type Lab',
    icon: 'flask-conical',
    hint: 'Type chart & matchup calculator',
    keywords: 'effectiveness weakness chart',
    inNav: true,
    home: {
      title: 'Type Lab',
      text: 'A pinnable chart, calculator and a full team-coverage analyzer.',
      accent: 'var(--type-psychic)',
    },
  },
  {
    path: '/team-builder',
    navLabel: 'Team Builder',
    title: 'Team Builder',
    icon: 'wrench',
    hint: 'Build & export teams',
    keywords: 'team moves nature build',
    inNav: true,
    home: {
      title: 'Team Builder',
      text: 'Build six, tune natures & moves, and read coverage, speed tiers and ratings.',
      accent: 'var(--type-fighting)',
    },
  },
  {
    path: '/battle',
    navLabel: 'Battle',
    title: 'Battle',
    icon: 'swords',
    hint: 'Seeded 1v1 battles',
    keywords: 'fight duel versus',
    inNav: true,
    home: {
      title: 'Battle Engine',
      text: 'Deterministic turns with status, weather, abilities, items — and a PixiJS arena.',
      accent: 'var(--type-fire)',
    },
  },
  {
    path: '/arena',
    navLabel: 'Arena',
    title: 'Arena',
    icon: 'castle',
    hint: 'Gym leaders & badges',
    keywords: 'gym badge leader champion',
    inNav: true,
    home: {
      title: 'Arena',
      text: 'Climb a designed gym ladder, then face the Champion Gauntlet for badges.',
      accent: 'var(--type-rock)',
    },
  },
  {
    path: '/tournaments',
    navLabel: 'Tournaments',
    title: 'Tournaments',
    icon: 'trophy',
    hint: 'Brackets & standings',
    keywords: 'bracket cup elimination',
    inNav: true,
    home: {
      title: 'Tournaments',
      text: 'Single-elim, round-robin & Swiss formats with seeding, standings and prizes.',
      accent: 'var(--accent-3)',
    },
  },
  {
    path: '/spire',
    navLabel: 'Spire',
    title: 'Ascension Spire',
    icon: 'mountain',
    hint: 'Roguelike climb',
    keywords: 'roguelike relic climb tower',
    inNav: true,
    home: {
      title: 'Ascension Spire',
      text: 'A seeded roguelike climb — relics, shops, bosses and meta-progression.',
      accent: 'var(--type-dragon)',
    },
  },
  {
    path: '/odyssey',
    navLabel: 'Odyssey',
    title: 'Odyssey',
    icon: 'map-pin',
    hint: 'Endless biome roguelike',
    keywords: 'roguelike pokerogue waves catch endless biome',
    inNav: true,
    home: {
      title: 'Odyssey',
      text: 'An endless biome march — daze-catch every foe and grow your starter roster forever.',
      accent: 'var(--type-water)',
    },
  },
  {
    path: '/world',
    navLabel: 'World',
    title: 'World Explorer',
    icon: 'map',
    hint: 'Regions & expeditions',
    keywords: 'region kanto expedition catch',
    inNav: true,
    home: {
      title: 'World Explorer',
      text: 'Roam regions, fill a per-region dex through animated catch expeditions.',
      accent: 'var(--type-grass)',
    },
  },
  {
    path: '/fusion',
    navLabel: 'Fusion',
    title: 'Fusion Lab',
    icon: 'dna',
    hint: 'Splice two Pokémon into one',
    keywords: 'fuse fusion splice dna hybrid chimera lab',
    inNav: true,
    home: {
      title: 'Fusion Lab',
      text: 'Splice any two Pokémon into a new species — name, typing, stats & palette.',
      accent: 'var(--type-poison)',
    },
  },
  {
    path: '/showcase',
    navLabel: 'Showcase',
    title: 'Pokédex Showcase',
    icon: 'star',
    hint: 'Immersive 3D dex, one Pokémon at a time',
    keywords: 'showcase 3d dex immersive stage radar carousel',
    inNav: false,
  },
  {
    path: '/contest',
    navLabel: 'Contest',
    title: 'Contest Hall',
    icon: 'sparkles',
    hint: 'Poffins & appeal rounds',
    keywords: 'berry poffin beauty',
    inNav: true,
    home: {
      title: 'Contest Hall',
      text: 'A live appeal mini-game with combos, jamming, ranks and ribbons.',
      accent: 'var(--type-fairy)',
    },
  },
  {
    path: '/showdown',
    navLabel: 'Showdown',
    title: 'Stat Showdown',
    icon: 'dices',
    hint: 'Higher-or-lower stat duel',
    keywords: 'higher lower stats quiz minigame duel',
    inNav: true,
    home: {
      title: 'Stat Showdown',
      text: 'A quick higher-or-lower duel — guess the stronger stat and stack a streak.',
      accent: 'var(--type-electric)',
    },
  },
  {
    path: '/adventure',
    navLabel: 'Adventure',
    title: 'Adventure',
    icon: 'scroll-text',
    hint: 'Top-down RPG story',
    keywords: 'rpg story overworld quest',
    inNav: true,
    home: {
      title: 'Adventure (RPG)',
      text: 'A classic tile-world story: pick a starter, catch in the grass, earn a badge.',
      accent: 'var(--type-ground)',
    },
  },
  {
    path: '/profile',
    navLabel: 'Profile',
    title: 'Trainer Profile',
    icon: 'crown',
    hint: 'Stats, saves & identity',
    keywords: 'trainer save stats',
    inNav: true,
    home: {
      title: 'Trainer Profile',
      text: 'Your rank, records and achievements across every mode, in one place.',
      accent: 'var(--accent-2)',
    },
  },
];

/** Pages for the main navigation, in registry order. */
export const NAV_PAGES: readonly AppPage[] = APP_PAGES.filter((p) => p.inNav);

/** Pages that have a Home feature card, in registry order. */
export const HOME_PAGES: readonly (AppPage & { readonly home: HomeCard })[] = APP_PAGES.filter(
  (p): p is AppPage & { readonly home: HomeCard } => !!p.home,
);

/** Look up a page by its path. */
export function pageByPath(path: string): AppPage | undefined {
  return APP_PAGES.find((p) => p.path === path);
}
