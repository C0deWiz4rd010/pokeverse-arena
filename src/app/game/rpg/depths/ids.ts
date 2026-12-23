/** Ids of the generated Crystal Depths floors. Dependency-free, so anything may ask. */
import type { RelicId } from '../../spire/relics';

/** Relics that work in Adventure battles (no sandstorm, no choice lock). */
export const DEPTHS_RELICS: readonly RelicId[] = [
  'vitamin-boost',
  'swift-feather',
  'guardian-shell',
  'berserker-band',
  'leftovers-aura',
  'focus-charm',
  'lucky-coin',
  'type-lens',
];

export function isDepths(id: string): boolean {
  return id.startsWith('depths:');
}

export function depthsMapId(run: { readonly seed: number; readonly floor: number }): string {
  return `depths:${run.seed.toString(36)}:${run.floor}`;
}

/** The floor in a depths id; 0 for any other map. */
export function floorOf(id: string): number {
  return isDepths(id) ? Number(id.split(':')[2]) || 0 : 0;
}

/** What counts as one place for the Nuzlocke catch rule: five floors at a time, five zones at most. */
export function areaOf(id: string): string {
  return isDepths(id) ? `depths:zone:${Math.min(5, Math.ceil(floorOf(id) / 5))}` : id;
}
