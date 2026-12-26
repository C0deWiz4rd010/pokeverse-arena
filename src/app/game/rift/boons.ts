/**
 * The 24 boons, their sets and their numbers (`docs/rift-contract.md`, section 6). Only a table: what
 * a boon does is decided where it happens, and the sentence on its card takes its number from here.
 */
import type { BoonId, FamilyId } from './types';

export const FAMILIES: readonly FamilyId[] = ['fire', 'electric', 'ice', 'water', 'grass', 'rock'];

/** Where a boon works: attack 1, attacks 2–4, the dodge, or always. */
export type BoonPart = 'first' | 'others' | 'dodge' | 'passive';
export const BOON_PARTS: readonly BoonPart[] = ['first', 'others', 'dodge', 'passive'];

/** The one number of a boon at ★1 and ★2, half as much again and rounded up. */
export const BOON_VALUES: Readonly<Record<BoonId, readonly [number, number]>> = {
  /** Attack 1 burns; your burns take this much more HP, percent. */
  'fire-first': [34, 51],
  /** Attacks 2–4 leave a small fire patch, which strikes once; power. */
  'fire-others': [3, 5],
  /** The dodge leaves a trail of fire; power per pulse. */
  'fire-dodge': [12, 18],
  /** More damage to burning foes, percent. */
  'fire-passive': [15, 23],
  /** More jumps of attack 1. */
  'electric-first': [1, 2],
  /** More jumps of attacks 2–4. */
  'electric-others': [2, 3],
  /** So many hits after a dodge paralyse. */
  'electric-dodge': [8, 12],
  /** Shorter cooldowns, percent. */
  'electric-passive': [8, 12],
  /** More chills by attack 1. */
  'ice-first': [1, 2],
  /** More chills by attacks 2–4. */
  'ice-others': [2, 3],
  /** The dodge leaves a ring of ice where it started; power. */
  'ice-dodge': [45, 68],
  /** More damage to slowed, chilled and stopped foes, percent. */
  'ice-passive': [25, 38],
  /** Attack 1 breaks off attacks of foes close to you and pushes those so many ticks more, 0.19 tiles each. */
  'water-first': [6, 9],
  /** Larger attacks 2–4, percent. */
  'water-others': [25, 38],
  /** The dodge sends a wave the other way; power. */
  'water-dodge': [90, 135],
  /** Damage to a foe that is pushed into a wall, once per push. */
  'water-passive': [20, 30],
  /** Attack 1 heals so many hundredths of a HP per foe it hits; the card tells it for 100 foes. */
  'grass-first': [4, 6],
  /** Attacks 2–4 slow by 30 % for so many ticks. */
  'grass-others': [240, 360],
  /** The dodge plants a seed patch where it started; power per pulse. */
  'grass-dodge': [3, 5],
  /** More maximum HP, percent. */
  'grass-passive': [5, 8],
  /** More damage of attack 1, percent. */
  'rock-first': [18, 27],
  /** Attacks 2–4 stun for so many ticks. */
  'rock-others': [60, 90],
  /** The dodge fills your shield up to so many percent of your maximum HP. */
  'rock-dodge': [5, 8],
  /** Less damage taken, percent. */
  'rock-passive': [10, 15],
};

/**
 * Ticks from one dodge that sets off your boons to the next that can; one pause for all of them.
 * Longer than most dodges are apart that you need, so it only takes from whoever rolls all the time.
 */
export const DODGE_BOON_EVERY = 240;

/** The number of a boon with this rank. */
export function boonValue(id: BoonId, rank: 1 | 2): number {
  return BOON_VALUES[id][rank - 1]!;
}

/** The numbers of the sets: two different boons of a family, and all four. */
export const SET_VALUES = {
  /** Burns last so many times as long. */
  fire2: 2,
  /** A burning foe bursts when it falls; power. */
  fire4: 4,
  /** Jumps deal so many percent of the hit instead of 50. */
  electric2: 70,
  /** A bolt on the nearest foe; power. */
  electric4: 30,
  /** Ticks between two bolts. */
  electric4Every: 300,
  /** Ticks a freeze lasts longer. */
  ice2: 60,
  /** A frozen foe that falls shatters and hits those around it; power. */
  ice4: 60,
  /** Longer pushes, percent. */
  water2: 50,
  /** Every third attack sends a wave at the target; power. */
  water4: 40,
  /** Attacks between two waves. */
  water4Every: 3,
  /** More of every healing, percent. */
  grass2: 10,
  /** Once per run you get up again with so many percent of your HP. */
  grass4: 10,
  /** Every wave and every boss adds a shield when it comes, and shields may add up to more; percent of your maximum HP. */
  rock2: 5,
  /** A shield that breaks stuns everybody near you for so many ticks. */
  rock4: 30,
} as const;

export function familyOf(id: BoonId): FamilyId {
  return id.slice(0, id.indexOf('-')) as FamilyId;
}

export function partOf(id: BoonId): BoonPart {
  return id.slice(id.indexOf('-') + 1) as BoonPart;
}

export const BOON_IDS: readonly BoonId[] = FAMILIES.flatMap((family) =>
  BOON_PARTS.map((part): BoonId => `${family}-${part}`),
);
