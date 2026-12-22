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
    return next;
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
  };
}

/** Put back what the {@link TeamBattle} constructor options can't carry. */
export function restoreSide(s: BattleSide, saved: BattleSideState | undefined): void {
  if (!saved) return;
  s.pp = s.pp.map((p, i) => saved.pp[i] ?? p);
  s.toxicCounter = saved.toxic;
  s.itemUsed = saved.itemUsed;
}
