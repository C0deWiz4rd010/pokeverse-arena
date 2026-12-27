import type { IconName } from '../ui/icon/icons.data';

/** The groups of the main navigation. */
export type NavGroupId = 'pokedex' | 'battle' | 'adventure' | 'lab' | 'profile';

export interface NavGroup {
  readonly id: NavGroupId;
  readonly label: string;
  readonly icon: IconName;
}

/** Main navigation groups, in the order they are shown. */
export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'pokedex', label: 'Pokédex', icon: 'book' },
  { id: 'battle', label: 'Battle', icon: 'swords' },
  { id: 'adventure', label: 'Adventure', icon: 'scroll-text' },
  { id: 'lab', label: 'Lab', icon: 'flask-conical' },
  { id: 'profile', label: 'Profile', icon: 'crown' },
];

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
  /** Group of the main navigation (omitted = not listed there). */
  readonly group?: NavGroupId;
}

/**
 * The page registry: header, bottom sheet, command palette and Home cards are all derived from it.
 * It is part of the startup bundle, so the texts only Home and the palette need live in
 * `page-details.ts` (same paths, checked by the spec). Within a navigation group the pages keep the
 * order they have here.
 */
export const APP_PAGES: readonly AppPage[] = [
  {
    path: '/',
    navLabel: 'Home',
    title: 'Home',
    icon: 'zap',
    hint: 'Landing & progress',
  },
  {
    path: '/pokedex',
    navLabel: 'Pokédex',
    title: 'Pokédex',
    icon: 'book',
    hint: 'Browse & filter all Pokémon',
    group: 'pokedex',
  },
  {
    path: '/showcase',
    navLabel: '3D Showcase',
    title: 'Pokédex Showcase',
    icon: 'star',
    hint: 'Immersive 3D dex, one Pokémon at a time',
    group: 'pokedex',
  },
  {
    path: '/team-builder',
    navLabel: 'Team Builder',
    title: 'Team Builder',
    icon: 'wrench',
    hint: 'Build & export teams',
    group: 'lab',
  },
  {
    path: '/team',
    navLabel: 'Share team',
    title: 'Share team',
    icon: 'upload',
    hint: 'Link, QR code & text',
    group: 'lab',
  },
  {
    path: '/type-lab',
    navLabel: 'Type Lab',
    title: 'Type Lab',
    icon: 'flask-conical',
    hint: 'Type chart & matchup calculator',
    group: 'lab',
  },
  {
    path: '/damage-calc',
    navLabel: 'Damage',
    title: 'Damage Calculator',
    icon: 'calculator',
    hint: 'How hard does a move hit?',
    group: 'lab',
  },
  {
    path: '/battle',
    navLabel: 'Battle',
    title: 'Battle',
    icon: 'swords',
    hint: 'Seeded 1v1 battles',
    group: 'battle',
  },
  {
    path: '/duel',
    navLabel: 'Duel',
    title: 'Duel',
    icon: 'swords',
    hint: 'Two players, one device',
    group: 'battle',
  },
  {
    path: '/arena',
    navLabel: 'Arena',
    title: 'Arena',
    icon: 'castle',
    hint: 'Gym leaders & badges',
    group: 'battle',
  },
  {
    path: '/tournaments',
    navLabel: 'Tournaments',
    title: 'Tournaments',
    icon: 'trophy',
    hint: 'Brackets & standings',
    group: 'battle',
  },
  {
    path: '/spire',
    navLabel: 'Spire',
    title: 'Ascension Spire',
    icon: 'mountain',
    hint: 'Roguelike climb',
    group: 'battle',
  },
  {
    path: '/odyssey',
    navLabel: 'Odyssey',
    title: 'Odyssey',
    icon: 'map-pin',
    hint: 'Endless biome roguelike',
    group: 'battle',
  },
  {
    path: '/world',
    navLabel: 'World',
    title: 'World Explorer',
    icon: 'map',
    hint: 'Regions & expeditions',
    group: 'pokedex',
  },
  {
    path: '/forms',
    navLabel: 'Forms',
    title: 'Forms Lab',
    icon: 'dna',
    hint: 'Compare Megas & regional forms',
    group: 'pokedex',
  },
  {
    path: '/fusion',
    navLabel: 'Fusion',
    title: 'Fusion Lab',
    icon: 'dna',
    hint: 'Splice two Pokémon into one',
    group: 'lab',
  },
  {
    path: '/contest',
    navLabel: 'Contest',
    title: 'Contest Hall',
    icon: 'sparkles',
    hint: 'Poffins & appeal rounds',
    group: 'lab',
  },
  {
    path: '/showdown',
    navLabel: 'Showdown',
    title: 'Stat Showdown',
    icon: 'dices',
    hint: 'Higher-or-lower stat duel',
    group: 'battle',
  },
  {
    path: '/adventure',
    navLabel: 'Adventure',
    title: 'Adventure',
    icon: 'scroll-text',
    hint: 'Top-down RPG story',
    group: 'adventure',
  },
  {
    path: '/play',
    navLabel: 'Play',
    title: 'Play',
    icon: 'target',
    hint: 'Daily challenges & unfinished runs',
    group: 'adventure',
  },
  {
    path: '/daybook',
    navLabel: 'Daybook',
    title: 'Daybook',
    icon: 'notebook-pen',
    hint: 'Four puzzles a day',
    group: 'adventure',
  },
  {
    path: '/safari',
    navLabel: 'Safari',
    title: 'Safari Expedition',
    icon: 'tree-palm',
    hint: 'Catch, dare more, get back to camp',
    group: 'adventure',
  },
  {
    path: '/poker',
    navLabel: 'Poker',
    title: 'Dex Poker',
    icon: 'copy',
    hint: 'Play cards that belong together',
    group: 'adventure',
  },
  {
    path: '/hatchery',
    navLabel: 'Hatchery',
    title: 'Hatchery',
    icon: 'egg',
    hint: 'Find pairs and hatch eggs',
    group: 'adventure',
  },
  {
    path: '/rift',
    navLabel: 'Rift Hunter',
    title: 'Rift Hunter',
    icon: 'sword',
    hint: 'Fight in real time through 15 rooms',
    group: 'adventure',
  },
  {
    path: '/profile',
    navLabel: 'Profile',
    title: 'Trainer Profile',
    icon: 'crown',
    hint: 'Stats, records & identity',
    group: 'profile',
  },
  {
    path: '/settings',
    navLabel: 'Settings',
    title: 'Settings',
    icon: 'cog',
    hint: 'Language, sound and more',
    group: 'profile',
  },
  {
    path: '/diary',
    navLabel: 'Battle Diary',
    title: 'Battle Diary',
    icon: 'clipboard-list',
    hint: 'Battles and wins per mode',
    group: 'profile',
  },
  {
    path: '/shop',
    navLabel: 'Coin Shop',
    title: 'Coin Shop',
    icon: 'gem',
    hint: 'Colours, frames and battle backgrounds for your coins',
    group: 'profile',
  },
];

/** A navigation group with its pages. */
export interface NavSection extends NavGroup {
  readonly pages: readonly AppPage[];
}

/** The main navigation: header, burger panel and bottom sheet are all built from this. */
export const NAV_SECTIONS: readonly NavSection[] = NAV_GROUPS.map((g) => ({
  ...g,
  pages: APP_PAGES.filter((p) => p.group === g.id),
}));

/** Pages of the main navigation, group by group. */
export const NAV_PAGES: readonly AppPage[] = NAV_SECTIONS.flatMap((s) => s.pages);

/** Look up a page by its path. */
export function pageByPath(path: string): AppPage | undefined {
  return APP_PAGES.find((p) => p.path === path);
}
