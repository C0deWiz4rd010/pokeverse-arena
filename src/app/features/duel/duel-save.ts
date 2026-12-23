import {
  asArrayOf,
  asBoolean,
  asCount,
  asOneOf,
  asString,
  isRecord,
  type Guard,
} from '../../core/storage/guards';
import { DEFAULT_RULES, TEAM_SIZES, type DuelRules, type Wins } from '../../game/duel/types';
import type { SideIndex } from '../../game/engine';
import type { TeamSet } from '../../game/team/team-set';
import { asStoredRoster } from '../team-builder/roster-storage';

/** `pv:duel:match`: the setup and the series. A running fight is never saved. */
export const DUEL_KEY = 'duel:match';

export const TEAM_SOURCES = ['mine', 'friend', 'random'] as const;
export type TeamSource = (typeof TEAM_SOURCES)[number];

export interface PlayerSetup {
  /** As typed; empty until the player gives one. */
  readonly name: string;
  readonly source: TeamSource;
  /** The last team that was pasted for this player. */
  readonly friend: readonly TeamSet[];
  /** Who fights, as positions in the source team, lead first; null = the first ones. */
  readonly picks: readonly number[] | null;
}

export interface SavedDuel {
  readonly players: readonly [PlayerSetup, PlayerSetup];
  readonly rules: DuelRules;
  readonly wins: Wins;
  /** Who chooses first in the next fight. */
  readonly first: SideIndex;
}

const NEW_PLAYER: PlayerSetup = { name: '', source: 'random', friend: [], picks: null };

export const NEW_DUEL: SavedDuel = {
  players: [NEW_PLAYER, NEW_PLAYER],
  rules: DEFAULT_RULES,
  wins: [0, 0],
  first: 0,
};

const asPlayer = (v: unknown): PlayerSetup => {
  if (!isRecord(v)) return NEW_PLAYER;
  const picks = v['picks'] === null ? null : asArrayOf(asCount, 6)(v['picks']);
  return {
    name: asString(40)(v['name']) ?? '',
    source: asOneOf(TEAM_SOURCES)(v['source']) ?? 'random',
    friend: asStoredRoster(v['friend']) ?? [],
    picks: picks ? [...new Set(picks)] : null,
  };
};

export const asSavedDuel: Guard<SavedDuel> = (v) => {
  if (!isRecord(v)) return undefined;
  const players = Array.isArray(v['players']) ? (v['players'] as unknown[]) : [];
  const rules = isRecord(v['rules']) ? v['rules'] : {};
  const wins = Array.isArray(v['wins']) ? (v['wins'] as unknown[]) : [];
  return {
    players: [asPlayer(players[0]), asPlayer(players[1])],
    rules: {
      size: TEAM_SIZES.find((n) => n === rules['size']) ?? DEFAULT_RULES.size,
      tera: asBoolean(rules['tera']) ?? DEFAULT_RULES.tera,
    },
    wins: [asCount(wins[0]) ?? 0, asCount(wins[1]) ?? 0],
    first: v['first'] === 1 ? 1 : 0,
  };
};
