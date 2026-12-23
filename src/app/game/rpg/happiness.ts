/** Friendship of party members: how it changes and what it unlocks. */
import type { PartyMon } from './rpg-types';

export const BASE_HAPPINESS = 70;
/** From here on a partner trusts its trainer: bonus XP, and friendship evolutions are open. */
export const TRUST = 160;
const MAX = 255;

export const happinessOf = (m: Pick<PartyMon, 'happiness'>): number => m.happiness ?? BASE_HAPPINESS;

/** The member with its friendship changed; the same object when nothing changes. */
export function befriend(m: PartyMon, delta: number): PartyMon {
  const before = happinessOf(m);
  const happiness = Math.min(MAX, Math.max(0, before + delta));
  return happiness === before ? m : { ...m, happiness };
}

export const hearts = (happiness: number): number => Math.floor(happiness / 51);

export const heartText = (happiness: number): string => '♥'.repeat(hearts(happiness)) + '♡'.repeat(5 - hearts(happiness));

/** XP with the bonus of a trusting partner. */
export const friendXp = (m: Pick<PartyMon, 'happiness'>, gain: number): number =>
  happinessOf(m) >= TRUST ? Math.floor((gain * 11) / 10) : gain;

/** What a finished battle does to one member; `m` carries the HP it came out with. */
export function battleFriendship(
  m: PartyMon,
  battle: { readonly participated: boolean; readonly won: boolean; readonly levels: number },
): PartyMon {
  const h = happinessOf(m);
  let delta = 3 * battle.levels;
  if (battle.participated) {
    if (m.currentHp <= 0) delta -= h >= 200 ? 10 : 5;
    else if (battle.won) delta += h < TRUST ? 2 : 1;
  }
  return befriend(m, delta);
}

/** Members that came to trust their trainer between the two states. */
export function newlyTrusting(before: readonly PartyMon[], after: readonly PartyMon[]): PartyMon[] {
  return after.filter((m) => {
    const old = before.find((b) => b.uid === m.uid);
    return !!old && happinessOf(old) < TRUST && happinessOf(m) >= TRUST;
  });
}
