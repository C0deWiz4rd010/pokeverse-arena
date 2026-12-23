/**
 * Resume support for the Champion Gauntlet: a JSON-safe snapshot of the run (stage, carried
 * HP, the squad, run salt, attempt counts) and a defensive parser for what comes back from
 * storage. `inProgress` marks a fight that was shown but never reported back — resuming
 * settles it as a loss, so leaving mid-fight is never a free retry.
 */
import { isBattlerLike } from '../run/run-snapshot';
import type { Battler } from '../engine';
import { GAUNTLET } from './elite-four';
import { RUN_RULESET } from '../run/run-rules';

export interface GauntletRunSnapshot {
  /** 0-based stage (index into {@link GAUNTLET}). */
  readonly index: number;
  /** Carried HP per squad member. */
  readonly playerHp: number[];
  readonly playerTeam: Battler[];
  readonly runSalt: string;
  readonly inProgress: boolean;
  /** Attempts per match id (seeds per attempt). */
  readonly attempts: Record<string, number>;
  /** Absent in older saves: the Champion fights without a phase until that run ends. */
  readonly ruleset?: typeof RUN_RULESET;
}

const MAX_SQUAD = 6;

export function parseGauntletRun(raw: unknown): GauntletRunSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const index = r['index'];
  const team: unknown = r['playerTeam'];
  const hp: unknown = r['playerHp'];
  if (typeof index !== 'number' || !Number.isInteger(index)) return null;
  if (index < 0 || index >= GAUNTLET.length) return null;
  if (!Array.isArray(team) || team.length === 0 || team.length > MAX_SQUAD) return null;
  if (!team.every(isBattlerLike)) return null;
  const squad: Battler[] = team;
  const hpList: unknown[] = Array.isArray(hp) ? (hp as unknown[]) : [];
  const playerHp = squad.map((m, i) => {
    const h = hpList[i];
    return typeof h === 'number' && Number.isFinite(h)
      ? Math.max(0, Math.min(m.stats.hp, Math.round(h)))
      : m.stats.hp;
  });
  // A squad with nobody standing cannot continue.
  if (!playerHp.some((h) => h > 0)) return null;
  const attempts: Record<string, number> = {};
  const rawAttempts: unknown = r['attempts'];
  if (rawAttempts && typeof rawAttempts === 'object' && !Array.isArray(rawAttempts)) {
    for (const [id, n] of Object.entries(rawAttempts as Record<string, unknown>)) {
      if (typeof n === 'number' && Number.isInteger(n) && n >= 0) attempts[id] = n;
    }
  }
  return {
    index,
    playerHp,
    playerTeam: squad,
    runSalt: typeof r['runSalt'] === 'string' ? r['runSalt'] : '',
    inProgress: r['inProgress'] === true,
    attempts,
    ...(r['ruleset'] === RUN_RULESET ? { ruleset: RUN_RULESET } : {}),
  };
}
