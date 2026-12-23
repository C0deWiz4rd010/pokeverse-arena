import type { BattleEvent, SideIndex } from '../engine';

type DamageEvent = Extract<BattleEvent, { kind: 'damage' }>;

/** The engine's log lines that explain the indirect damage event right before them. */
const INDIRECT_NOTE =
  /(?:was|is) hurt by |is buffeted by |is hit with recoil!|is sapped by Leech Seed!|hurt itself in its confusion!/;

/**
 * Whether a damage event is indirect (burn, poison, weather, hazards, recoil, Life Orb,
 * Substitute, a confusion self-hit) rather than the resolving move's hit. The engine marks
 * neither, so the reader goes by event order: a hit lands on the side opposite the move that is
 * resolving (`hitFrom`), while indirect damage happens with no move resolving (end of turn, a
 * switch-in), to the mover itself, or is explained by the very next event. Any other line after a
 * hit ("became confused!", the next mover's status) leaves it a hit.
 */
export function isIndirectDamage(
  ev: DamageEvent,
  hitFrom: SideIndex | null,
  next: BattleEvent | undefined,
): boolean {
  if (hitFrom === null || ev.side === hitFrom) return true;
  if (next?.kind === 'status') return INDIRECT_NOTE.test(next.text);
  return next?.kind === 'substitute';
}
