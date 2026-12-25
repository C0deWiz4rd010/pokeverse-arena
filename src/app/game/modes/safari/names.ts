/** Every name of the mode as English UI text, which is the key of the German one. */
import type { KitItem } from './risk';
import type { RegionId, Way } from './types';

export const SAFARI_NAMES: Readonly<{
  region: Readonly<Record<RegionId, string>>;
  way: Readonly<Record<Way, string>>;
  kit: Readonly<Record<KitItem, string>>;
  mood: Readonly<Record<Mood, string>>;
}> = {
  region: {
    kanto: 'Kanto',
    johto: 'Johto',
    hoenn: 'Hoenn',
    sinnoh: 'Sinnoh',
    unova: 'Unova',
    kalos: 'Kalos',
    alola: 'Alola',
    galar: 'Galar',
  },
  way: { foot: 'On foot', rod: 'Rod', surf: 'Surf' },
  kit: {
    ball: 'Extra ball',
    look: 'Binoculars',
    bait: 'Extra bait',
    shortcut: 'Shortcut to camp',
    ball2: 'Second extra ball',
    look2: 'Second look',
  },
  mood: { calm: 'calm', alert: 'alert', wild: 'wild' },
};

export type Mood = 'calm' | 'alert' | 'wild';

/** The word below the unrest bar; `unrest` in per mille. */
export const moodOf = (unrest: number): Mood =>
  unrest >= 160 ? 'wild' : unrest >= 80 ? 'alert' : 'calm';
