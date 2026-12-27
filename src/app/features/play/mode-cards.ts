/**
 * Every mode the Play page shows. A new mode adds one entry here: it gets a card under "All
 * modes", a "Today" card when it has `today`, and "Continue" rows when it has `resume`. Title and
 * icon come from the page registry, so the path must be listed in `app-pages.ts`.
 */
import { pageByPath } from '../../core/pages/app-pages';
import type { IconName } from '../../core/ui/icon/icons.data';
import {
  RIFT_KEYS,
  RPG_SAVE_KEYS,
  DAYBOOK_KEYS,
  HATCHERY_KEYS,
  POKER_KEYS,
  SAFARI_KEYS,
  adventureResume,
  battleDaily,
  daybookDaily,
  daybookResume,
  hatcheryDaily,
  hatcheryResume,
  odysseyDaily,
  odysseyResume,
  pokerDaily,
  pokerResume,
  riftDaily,
  riftRecord,
  riftResume,
  safariDaily,
  safariResume,
  spireDaily,
  spireResume,
  tournamentResume,
  type Line,
  type ReadContext,
  type Resume,
  type TodayStatus,
} from './mode-status';

interface ModeEntry {
  readonly path: string;
  readonly text: string;
  readonly accent: string;
  /** Gets the wide card at the head of the list. */
  readonly featured?: boolean;
  /** Save keys read below: a change in another tab re-reads them. */
  readonly keys?: readonly string[];
  /** One counted attempt a day. */
  readonly today?: {
    /** Name of the daily variant. */
    readonly title: string;
    readonly queryParams?: Readonly<Record<string, string>>;
    read(ctx: ReadContext): TodayStatus;
  };
  resume?(ctx: ReadContext): readonly Resume[];
  /** What was reached so far, where the "Today" card does not say it: there only the daily run counts. */
  record?(ctx: ReadContext): Line | null;
}

export interface ModeCard extends ModeEntry {
  readonly title: string;
  readonly icon: IconName;
}

const ENTRIES: readonly ModeEntry[] = [
  {
    path: '/adventure',
    text: 'Pick a starter, catch in the grass and earn badges in a tile-world story.',
    accent: 'var(--type-ground)',
    featured: true,
    keys: RPG_SAVE_KEYS,
    resume: adventureResume,
  },
  {
    path: '/battle',
    text: 'One-on-one battles against the computer.',
    accent: 'var(--type-fire)',
    keys: ['daily:record', 'daily:pending'],
    today: { title: 'Daily Challenge', queryParams: { daily: '1' }, read: battleDaily },
  },
  {
    path: '/duel',
    text: 'Two players on one device, each choosing in secret.',
    accent: 'var(--type-fairy)',
  },
  {
    path: '/arena',
    text: 'Gym leaders and badges.',
    accent: 'var(--type-rock)',
  },
  {
    path: '/tournaments',
    text: 'Brackets, leagues and cups.',
    accent: 'var(--accent-3)',
    keys: ['tournaments:run'],
    resume: tournamentResume,
  },
  {
    path: '/spire',
    text: 'A roguelike climb with relics.',
    accent: 'var(--accent-2)',
    keys: ['spire:daily', 'spire:run'],
    today: { title: 'Daily Spire', read: spireDaily },
    resume: spireResume,
  },
  {
    path: '/odyssey',
    text: 'Endless waves, catch as you go.',
    accent: 'var(--type-water)',
    keys: ['odyssey:daily', 'odyssey:run'],
    today: { title: 'Daily Odyssey', read: odysseyDaily },
    resume: odysseyResume,
  },
  {
    path: '/daybook',
    text: 'Four small puzzles a day.',
    accent: 'var(--accent-3)',
    keys: DAYBOOK_KEYS,
    today: { title: 'Daybook', read: daybookDaily },
    resume: daybookResume,
  },
  {
    path: '/safari',
    text: 'Catch Pokémon and bring your backpack to camp in time.',
    accent: 'var(--type-grass)',
    keys: SAFARI_KEYS,
    today: { title: 'Daily Safari', read: safariDaily },
    resume: safariResume,
  },
  {
    path: '/poker',
    text: 'Play cards that belong together and beat 15 rounds.',
    accent: 'var(--type-psychic)',
    keys: POKER_KEYS,
    today: { title: 'Daily Dex Poker', read: pokerDaily },
    resume: pokerResume,
  },
  {
    path: '/hatchery',
    text: 'Twelve weeks: find pairs, hatch eggs and make your clients happy.',
    accent: 'var(--type-bug)',
    keys: HATCHERY_KEYS,
    today: { title: 'Daily Hatchery', read: hatcheryDaily },
    resume: hatcheryResume,
  },
  {
    path: '/rift',
    text: 'Fight in real time: 15 rooms and three bosses.',
    accent: 'var(--type-ghost)',
    keys: RIFT_KEYS,
    today: { title: 'Daily Rift Hunt', read: riftDaily },
    resume: riftResume,
    record: riftRecord,
  },
  {
    path: '/showdown',
    text: 'Higher or lower stat duels.',
    accent: 'var(--type-electric)',
  },
];

export const MODE_CARDS: readonly ModeCard[] = ENTRIES.map((entry) => {
  const page = pageByPath(entry.path);
  return { ...entry, title: page?.title ?? entry.path, icon: page?.icon ?? 'target' };
});
