/**
 * Mid-battle checkpoint: everything needed to resume a fight after the page was left or
 * reloaded, so walking away never dodges a loss. Party HP, status and used-up held items go
 * straight into the party; the rest (both sides' PP, the foe team) sits beside it. Pure.
 */
import type { BattleSide } from '../engine';
import type { BattleSideState, PartyMon } from './rpg-types';

/** HP, status and consumed held items of the fought party, written back to the save's party. */
export function writeBackSides(
  party: readonly PartyMon[],
  sides: readonly BattleSide[],
): PartyMon[] {
  return party.map((m, i) => {
    const s = sides[i];
    if (!s) return { ...m };
    const currentHp = Math.max(0, Math.min(m.maxHp, s.currentHp));
    const next: PartyMon = { ...m, currentHp, status: currentHp <= 0 ? 'none' : s.status };
    // A berry that was eaten (or any other one-shot item) is gone for good.
    if (s.itemUsed) delete next.heldItem;
    const pp = ppOf(m, s);
    if (pp) next.pp = pp;
    return next;
  });
}

/**
 * Remaining PP in the order of the Pokémon's own moves; null when the side did not fight with
 * exactly those (moves not stored yet, or not loadable offline) or PP are not tracked.
 */
function ppOf(m: PartyMon, s: BattleSide): number[] | null {
  if (!m.moves?.length) return null;
  const pp = m.moves.map((name) => s.pp[s.battler.moves.findIndex((x) => x.name === name)]);
  return pp.every((p): p is number => Number.isFinite(p)) ? pp : null;
}

/** Start the side with the PP its Pokémon has left. */
export function loadPp(s: BattleSide, m: PartyMon): void {
  if (!m.pp || !m.moves) return;
  s.pp = s.pp.map((max, i) => {
    const left = m.pp![m.moves!.indexOf(s.battler.moves[i]!.name)];
    return left === undefined ? max : Math.min(left, max);
  });
}

export function snapshotSide(s: BattleSide): BattleSideState {
  return {
    hp: s.currentHp,
    status: s.status,
    toxic: s.toxicCounter,
    // Unlimited PP is Infinity in the engine, which JSON can't carry.
    pp: s.pp.map((p) => (Number.isFinite(p) ? p : null)),
    itemUsed: s.itemUsed,
    ...(s.terastallized ? { tera: true } : {}),
  };
}

/** Put back what the {@link TeamBattle} constructor options can't carry. */
export function restoreSide(s: BattleSide, saved: BattleSideState | undefined): void {
  if (!saved) return;
  s.pp = s.pp.map((p, i) => saved.pp[i] ?? p);
  s.toxicCounter = saved.toxic;
  s.itemUsed = saved.itemUsed;
  if (saved.tera && s.battler.teraType) s.terastallized = s.battler.teraType;
}
