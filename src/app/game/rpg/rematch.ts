/**
 * The league's rematch tier: once you are Champion, the leaders, the Elite and the Champion field
 * full teams. Big rewards once per real day; the Champion grows with every lost title defence. Pure.
 */
import type { AiTier } from '../engine';
import { REMATCH_WON_FLAG } from './quests';
import { rivalTeam } from './rival';
import type { BattleSetup, ItemId, RpgSave, TrainerDef, WeatherKind } from './rpg-types';

export interface RematchSpec {
  readonly team: readonly { readonly species: string; readonly level: number }[];
  /** Field the trainer's own team this many levels higher instead of `team`. */
  readonly ownTeam?: number;
  /** Index of the Pokémon that may Terastallise. */
  readonly teraAce: number;
  readonly weather?: WeatherKind;
  readonly reward: number;
  /** Handed over with the first win of the day. */
  readonly prize: { readonly item: ItemId; readonly qty: number };
}

const AI: AiTier = 'elite';
const CHAMPION_FLAG = 'beat-champion';
/** Levels the Champion gains per lost defence, and for how many defences. */
const DEFENCE_STEP = 2;
const RIVAL_BOOST = 10;
export const MAX_DEFENCES = 5;

const team = (...members: readonly (readonly [string, number])[]): RematchSpec['team'] =>
  members.map(([species, level]) => ({ species, level }));

/** Keyed by the trainer's own flag. */
export const REMATCHES: Readonly<Record<string, RematchSpec>> = {
  'beat-gym1': {
    team: team(['butterfree', 41], ['beedrill', 41], ['parasect', 42], ['pinsir', 43], ['scyther', 44]),
    teraAce: 4,
    reward: 5000,
    prize: { item: 'ultra-ball', qty: 3 },
  },
  'beat-gym2': {
    team: team(['golem', 42], ['omastar', 43], ['kabutops', 43], ['rhydon', 44], ['steelix', 45]),
    teraAce: 4,
    weather: 'sandstorm',
    reward: 5500,
    prize: { item: 'max-potion', qty: 2 },
  },
  'beat-gym3': {
    team: team(['primeape', 43], ['hitmonchan', 44], ['hitmonlee', 44], ['heracross', 45], ['machamp', 46]),
    teraAce: 4,
    weather: 'sun',
    reward: 6000,
    prize: { item: 'max-ether', qty: 2 },
  },
  'beat-gym4': {
    team: team(['tentacruel', 44], ['starmie', 45], ['vaporeon', 45], ['lapras', 46], ['gyarados', 47]),
    teraAce: 4,
    weather: 'rain',
    reward: 6500,
    prize: { item: 'max-revive', qty: 1 },
  },
  'beat-elite-1': {
    team: team(['hypno', 47], ['slowbro', 47], ['exeggutor', 48], ['starmie', 48], ['espeon', 48], ['alakazam', 49]),
    teraAce: 5,
    reward: 9000,
    prize: { item: 'max-revive', qty: 2 },
  },
  'beat-elite-2': {
    team: team(['steelix', 48], ['aerodactyl', 49], ['gyarados', 49], ['snorlax', 49], ['tyranitar', 50]),
    teraAce: 4,
    weather: 'sandstorm',
    reward: 9500,
    prize: { item: 'max-potion', qty: 3 },
  },
  'beat-champion': {
    team: team(['pidgeot', 50], ['rhydon', 51], ['arcanine', 51], ['alakazam', 52], ['lapras', 52], ['dragonite', 53]),
    teraAce: 5,
    reward: 15000,
    prize: { item: 'max-revive', qty: 3 },
  },
  // the rival's team depends on the player's starter; this one is the case against a Bulbasaur
  'beat-rival-5': {
    team: rivalTeam('bulbasaur', 5).map((m) => ({ ...m, level: m.level + RIVAL_BOOST })),
    ownTeam: RIVAL_BOOST,
    teraAce: 5,
    reward: 6000,
    prize: { item: 'max-revive', qty: 1 },
  },
};

/** Whether talking to this beaten trainer starts the league-tier rematch. */
export function hasLeagueRematch(save: RpgSave, trainer: TrainerDef): boolean {
  return !!save.flags[CHAMPION_FLAG] && !!save.flags[trainer.flag] && !!REMATCHES[trainer.flag];
}

/** Title defences the Champion has lost so far (capped). */
export function defences(save: RpgSave): number {
  let n = 0;
  while (n < MAX_DEFENCES && save.flags[`crown-defense:${n + 1}`]) n++;
  return n;
}

const dayFlag = (flag: string, day: string): string => `rematch-day:${flag}:${day}`;

/** Whether today's big reward is still to be had. A later day on record counts too: the clock was set back. */
export function rewardOpen(save: RpgSave, flag: string, day: string): boolean {
  const prefix = dayFlag(flag, '');
  return !Object.keys(save.flags).some((f) => save.flags[f] && f.startsWith(prefix) && f.slice(prefix.length) >= day);
}

/** The battle for a league rematch; a second win on the same day pays a quarter. */
export function rematchSetup(save: RpgSave, trainer: TrainerDef, day: string, portrait?: string): BattleSetup | null {
  const spec = REMATCHES[trainer.flag];
  if (!spec) return null;
  const extra = trainer.flag === CHAMPION_FLAG ? defences(save) * DEFENCE_STEP : 0;
  const bonus = extra + (spec.ownTeam ?? 0);
  const members = (spec.ownTeam === undefined ? spec.team : trainer.team).map((m) => ({ species: m.species, level: m.level + bonus }));
  return {
    kind: 'trainer',
    foeSpecies: members[0]!.species,
    foeLevel: members[0]!.level,
    foeCatchRate: 0,
    trainerName: trainer.name,
    team: members,
    reward: rewardOpen(save, trainer.flag, day) ? spec.reward : Math.floor(spec.reward / 4),
    winFlag: trainer.flag,
    defeatText: trainer.defeat,
    portrait,
    elite: { ai: AI, teraAce: spec.teraAce, weather: spec.weather },
  };
}

/** Book a won league rematch: today's prize, the day's mark and the Champion's growth. */
export function recordRematchWin(save: RpgSave, flag: string, day: string): { save: RpgSave; prize: RematchSpec['prize'] | null } {
  const spec = REMATCHES[flag];
  if (!spec) return { save, prize: null };
  const first = rewardOpen(save, flag, day);
  // only the newest mark is kept, so the save does not collect old days
  const flags = first
    ? Object.fromEntries(Object.entries(save.flags).filter(([key]) => !key.startsWith(dayFlag(flag, ''))))
    : { ...save.flags };
  if (first) flags[dayFlag(flag, day)] = true;
  flags[REMATCH_WON_FLAG] = true;
  if (flag === CHAMPION_FLAG) {
    const n = defences(save);
    if (n < MAX_DEFENCES) flags[`crown-defense:${n + 1}`] = true;
  }
  const next = { ...save, flags };
  if (!first) return { save: next, prize: null };
  const { item, qty } = spec.prize;
  return { save: { ...next, bag: { ...next.bag, [item]: (next.bag[item] ?? 0) + qty } }, prize: spec.prize };
}
