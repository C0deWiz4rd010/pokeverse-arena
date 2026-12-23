/** Raising and lowering stat stages, with the log lines and Clear Body. */
import { abilityById } from './abilities';
import { applyBoost, applyBoosts, type BoostableStat } from './stat-stages';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleSide, SideIndex } from './battle-types';

const STAT_LABEL: Record<BoostableStat, string> = {
  attack: 'Attack',
  defense: 'Defense',
  'special-attack': 'Sp. Atk',
  'special-defense': 'Sp. Def',
  speed: 'Speed',
  accuracy: 'accuracy',
  evasion: 'evasion',
};

export function stageChangeText(name: string, stat: BoostableStat, delta: number): string {
  const label = STAT_LABEL[stat];
  if (delta >= 2) return `${name}'s ${label} rose sharply!`;
  if (delta === 1) return `${name}'s ${label} rose!`;
  if (delta === -1) return `${name}'s ${label} fell!`;
  return `${name}'s ${label} harshly fell!`;
}

/** Clear Body: a foe's stat drops bounce off (logged). */
function blocksDrops(s: BattleSide, side: SideIndex, events: BattleEvent[]): boolean {
  const ability = abilityById(s.battler.ability);
  if (!ability?.clearBody) return false;
  events.push({
    kind: 'ability',
    side,
    ability: ability.id,
    text: `${s.battler.name}'s Clear Body prevents stat loss!`,
  });
  return true;
}

export function applyMoveBoosts(
  host: CoreHost,
  side: SideIndex,
  boosts: Partial<Record<BoostableStat, number>>,
  events: BattleEvent[],
  fromFoe = false,
): boolean {
  let any = false;
  const s = host.active(side);
  for (const stat of Object.keys(boosts) as BoostableStat[]) {
    if (fromFoe && (boosts[stat] ?? 0) < 0 && blocksDrops(s, side, events)) continue;
    const before = s.stages[stat];
    s.stages = applyBoosts(s.stages, { [stat]: boosts[stat] });
    const delta = s.stages[stat] - before;
    if (delta !== 0) {
      any = true;
      events.push({
        kind: 'stage-change',
        side,
        stat,
        delta,
        text: stageChangeText(s.battler.name, stat, delta),
      });
    }
  }
  return any;
}

export function changeStage(
  host: CoreHost,
  side: SideIndex,
  stat: BoostableStat,
  delta: number,
  events: BattleEvent[],
  fromFoe = false,
): void {
  const s = host.active(side);
  if (fromFoe && delta < 0 && blocksDrops(s, side, events)) return;
  const before = s.stages[stat];
  s.stages = applyBoost(s.stages, stat, delta).stages;
  if (s.stages[stat] !== before) {
    events.push({
      kind: 'stage-change',
      side,
      stat,
      delta: s.stages[stat] - before,
      text: stageChangeText(s.battler.name, stat, s.stages[stat] - before),
    });
  }
}
