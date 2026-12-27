import { APP_PAGES, type AppPage } from './app-pages';

/** A Home feature card for a page. */
export interface HomeCard {
  readonly title: string;
  readonly text: string;
  readonly accent: string;
}

/** What only Home and the command palette show about a page. Import it from lazy code only. */
export interface PageDetails {
  /** Extra search words, so e.g. "fight" finds Battle. */
  readonly keywords: string;
  /** Card on the Home page (omitted = no card). */
  readonly home?: HomeCard;
}

/** By page path; the spec checks that it covers exactly the registry. */
export const PAGE_DETAILS: Readonly<Record<string, PageDetails>> = {
  '/': {
    keywords: 'start home landing',
  },
  '/pokedex': {
    keywords: 'dex search browse list',
    home: {
      title: 'Interactive Pokédex',
      text: 'Type-themed cards, quick-view, shiny mode, compare tray & a living dex to fill.',
      accent: 'var(--accent)',
    },
  },
  '/showcase': {
    keywords: 'showcase 3d dex immersive stage radar carousel',
  },
  '/team-builder': {
    keywords: 'team moves nature build doctor weakness fix',
    home: {
      title: 'Team Builder',
      text: 'Build six, tune natures & moves, and read coverage, speed tiers and ratings.',
      accent: 'var(--type-fighting)',
    },
  },
  '/team': {
    keywords: 'share link qr import export picture crest',
  },
  '/type-lab': {
    keywords: 'effectiveness weakness chart quiz training learn',
    home: {
      title: 'Type Lab',
      text: 'A pinnable chart, calculator and a full team-coverage analyzer.',
      accent: 'var(--type-psychic)',
    },
  },
  '/damage-calc': {
    keywords: 'damage calc ko hits',
  },
  '/battle': {
    keywords: 'fight duel versus',
    home: {
      title: 'Battle Engine',
      text: 'Deterministic turns with status, weather, abilities, items — and a PixiJS arena.',
      accent: 'var(--type-fire)',
    },
  },
  '/duel': {
    keywords: 'two players versus friend local multiplayer hotseat',
    home: {
      title: 'Duel',
      text: 'Two players, one device',
      accent: 'var(--type-dark)',
    },
  },
  '/arena': {
    keywords: 'gym badge leader champion',
    home: {
      title: 'Arena',
      text: 'Climb a designed gym ladder, then face the Champion Gauntlet for badges.',
      accent: 'var(--type-rock)',
    },
  },
  '/tournaments': {
    keywords: 'bracket cup elimination',
    home: {
      title: 'Tournaments',
      text: 'Single-elim, round-robin & Swiss formats with seeding, standings and prizes.',
      accent: 'var(--accent-3)',
    },
  },
  '/spire': {
    keywords: 'roguelike relic climb tower',
    home: {
      title: 'Ascension Spire',
      text: 'A seeded roguelike climb — relics, shops, bosses and meta-progression.',
      accent: 'var(--type-dragon)',
    },
  },
  '/odyssey': {
    keywords: 'roguelike pokerogue waves catch endless biome',
    home: {
      title: 'Odyssey',
      text: 'An endless biome march — daze-catch every foe and grow your starter roster forever.',
      accent: 'var(--type-water)',
    },
  },
  '/world': {
    keywords: 'region kanto expedition catch',
    home: {
      title: 'World Explorer',
      text: 'Roam regions, fill a per-region dex through animated catch expeditions.',
      accent: 'var(--type-grass)',
    },
  },
  '/forms': {
    keywords: 'mega alola galar hisui paldea form variant compare',
  },
  '/fusion': {
    keywords: 'fuse fusion splice dna hybrid chimera lab',
    home: {
      title: 'Fusion Lab',
      text: 'Splice any two Pokémon into a new species — name, typing, stats & palette.',
      accent: 'var(--type-poison)',
    },
  },
  '/contest': {
    keywords: 'berry poffin beauty',
    home: {
      title: 'Contest Hall',
      text: 'A live appeal mini-game with combos, jamming, ranks and ribbons.',
      accent: 'var(--type-fairy)',
    },
  },
  '/showdown': {
    keywords: 'higher lower stats quiz minigame duel',
    home: {
      title: 'Stat Showdown',
      text: 'A quick higher-or-lower duel — guess the stronger stat and stack a streak.',
      accent: 'var(--type-electric)',
    },
  },
  '/adventure': {
    keywords: 'rpg story overworld quest',
    home: {
      title: 'Adventure (RPG)',
      text: 'A classic tile-world story: pick a starter, catch in the grass, earn a badge.',
      accent: 'var(--type-ground)',
    },
  },
  '/play': {
    keywords: 'daily today week pass tasks my stamps continue resume modes games hub',
    home: {
      title: 'Play',
      text: "Today's challenges, your unfinished runs and every mode in one place.",
      accent: 'var(--accent)',
    },
  },
  '/daybook': {
    keywords: 'daily puzzle quiz riddle cry silhouette',
    home: {
      title: 'Daybook',
      text: 'Four small puzzles a day.',
      accent: 'var(--accent-3)',
    },
  },
  '/safari': {
    keywords: 'safari zone catch expedition camp backpack bait risk region',
    home: {
      title: 'Safari Expedition',
      text: 'Fill your backpack with wild Pokémon and get back to camp before it gets too risky.',
      accent: 'var(--type-grass)',
    },
  },
  '/poker': {
    keywords: 'dex poker cards deck hand combo charm boss card game',
    home: {
      title: 'Dex Poker',
      text: 'Play Pokémon cards that share a color, type, shape or egg group, and beat 15 rounds.',
      accent: 'var(--type-psychic)',
    },
  },
  '/hatchery': {
    keywords: 'eggs breeding daycare nest pairs nature inherit orders stable',
    home: {
      title: 'Hatchery',
      text: 'Find pairs that fit, pass on moves, and hatch what your clients dream of.',
      accent: 'var(--type-bug)',
    },
  },
  '/rift': {
    keywords: 'action real time roguelite fight dodge rooms bosses boons shards',
    home: {
      title: 'Rift Hunter',
      text: 'Walk, dodge and attack in real time: 15 rooms, three bosses, new cards after every fight.',
      accent: 'var(--type-ghost)',
    },
  },
  '/profile': {
    keywords: 'trainer stats records',
    home: {
      title: 'Trainer Profile',
      text: 'Your rank, records and achievements across every mode, in one place.',
      accent: 'var(--accent-2)',
    },
  },
  '/settings': {
    keywords:
      'settings options sound music volume language colour color theme vibration shortcuts battle speed coach battle help hints explain tutorial cry cries backup export import save reset save capsules safety copy copies restore file',
  },
  '/diary': {
    keywords: 'diary history statistics stats battles fights wins won win rate',
  },
  '/shop': {
    keywords:
      'coin shop store buy coins wallet colours colors card frames battle backgrounds theme looks',
  },
};

/** Pages that have a Home feature card, in registry order. */
export const HOME_PAGES: readonly (AppPage & { readonly home: HomeCard })[] = APP_PAGES.flatMap(
  (p) => {
    const home = PAGE_DETAILS[p.path]?.home;
    return home ? [{ ...p, home }] : [];
  },
);
