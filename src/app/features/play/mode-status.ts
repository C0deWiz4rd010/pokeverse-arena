/**
 * What the Play page knows about each mode, read straight from its save. Everything here is pure
 * and light: the owners' run parsers would pull the battle engine and the RPG into this chunk, so
 * only the fields shown (and enough to tell a damaged save apart) are checked.
 */
import { asCount, isRecord } from '../../core/storage/guards';
import {
  EMPTY_DAILY,
  asDailyRecord,
  currentStreak,
  playedOn,
  recordDailyResult,
  wonOn,
} from '../../game/daily/daily';
import { dailyRunStreak, parseDailyRun } from '../../game/run/daily-run';
import { TOURNAMENT_FORMATS } from '../../game/tournament/format';
import { TOURNAMENT_MODES } from '../../game/tournament/modes';
import {
  DAYBOOK_META_KEY,
  EMPTY_META,
  asDaybookMeta,
  currentStreak as daybookStreak,
  peekDaybook,
} from '../../game/modes/daybook/meta';
import { DAILY_WEEKS, HATCHERY_DAILY_KEY } from '../../game/modes/hatchery/daily';
import {
  HATCHERY_META_KEY,
  HATCHERY_RUN_KEY,
  peekHatchery,
  type HatcheryPeek,
} from '../../game/modes/hatchery/meta';
import { stars as hatcheryStars } from '../../game/modes/hatchery/score';
import { POKER_DAILY_KEY } from '../../game/modes/poker/daily';
import {
  POKER_META_KEY,
  POKER_RUN_KEY,
  peekPoker,
  type PokerPeek,
} from '../../game/modes/poker/meta';
import { POKER_NAMES } from '../../game/modes/poker/names';
import { SAFARI_DAILY_KEY, dailyStateOf } from '../../game/modes/safari/daily';
import {
  SAFARI_META_KEY,
  SAFARI_RUN_KEY,
  peekSafari,
  type SafariPeek,
} from '../../game/modes/safari/meta';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { stars } from '../../game/modes/safari/score';
import {
  PEEK_ROOMS,
  RIFT_DAILY_KEY,
  RIFT_DAYRUN_KEY,
  RIFT_META_KEY,
  RIFT_RUN_KEY,
  peekRift,
  peekRiftDay,
  peekRiftRecord,
} from '../../game/rift/peek';
import type { Peek } from './peek';

/** An English source text with its slots; the template translates it. */
export interface Line {
  readonly text: string;
  readonly params?: readonly (string | number)[];
  /** Which string slots are translated too (see `I18nService.t`). */
  readonly translate?: boolean | readonly number[];
}

export interface ReadContext {
  readonly peek: Peek;
  /** UTC day key, as the daily modes use it. */
  readonly day: string;
  /** Web Locks some tab holds right now. */
  readonly locks: ReadonlySet<string>;
}

export type DailyState = 'open' | 'running' | 'done';

export interface TodayStatus {
  readonly state: DailyState;
  /** How today went (or where the running attempt stands). */
  readonly result: Line | null;
  readonly streak: number;
  readonly best: Line | null;
  /** Replaces the card's usual action label for this state. */
  readonly action?: string;
}

/** An unfinished run. */
export interface Resume {
  readonly id: string;
  /** Defaults to the mode's title. */
  readonly title?: Line;
  readonly detail: Line;
}

/** Same name as in `DailyService`: held by the tab whose counted Daily Challenge is running. */
export const DAILY_BATTLE_LOCK = 'pv-daily-attempt';

export function battleDaily({ peek, day, locks }: ReadContext): TodayStatus {
  let record = asDailyRecord(peek('daily:record')) ?? EMPTY_DAILY;
  const pending = peek('daily:pending');
  let running = false;
  if (typeof pending === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(pending)) {
    if (locks.has(DAILY_BATTLE_LOCK)) running = pending === day;
    // Started and left: the Battle page books it as a loss the next time it looks.
    else record = recordDailyResult(record, pending, false);
  }
  const state = running ? 'running' : playedOn(record, day) ? 'done' : 'open';
  return {
    state,
    result:
      state === 'done'
        ? { text: wonOn(record, day) ? 'Won today' : 'Lost today' }
        : state === 'running'
          ? { text: 'The counted attempt is being fought' }
          : null,
    streak: currentStreak(record, day),
    best: record.best > 0 ? { text: 'Best streak {0}', params: [record.best] } : null,
    // The fight lives in another tab; the link cannot lead back into it.
    ...(state === 'running' ? { action: 'Open Battle' } : {}),
  };
}

/** The parts of a saved roguelike run that the page shows. */
interface RunPeek {
  readonly depth: number;
  readonly dailyKey: string | null;
}

const isCount = (x: unknown): x is number => asCount(x) !== undefined;

const isMember = (m: unknown): boolean =>
  isRecord(m) &&
  typeof m['id'] === 'number' &&
  typeof m['name'] === 'string' &&
  typeof m['level'] === 'number' &&
  Number.isFinite(m['level']) &&
  m['level'] >= 0 &&
  Array.isArray(m['types']) &&
  Array.isArray(m['moves']) &&
  m['moves'].length > 0 &&
  isRecord(m['stats']) &&
  typeof m['stats']['hp'] === 'number' &&
  m['stats']['hp'] > 0;

const isChoices = (x: unknown): boolean =>
  Array.isArray(x) &&
  x.length > 0 &&
  x.every((c) => isRecord(c) && typeof c['id'] === 'string' && typeof c['type'] === 'string');

function peekRun(raw: unknown, depthField: 'floor' | 'wave'): RunPeek | null {
  if (!isRecord(raw)) return null;
  const { seed, coins, party, dailyKey } = raw;
  const depth = raw[depthField];
  if (typeof seed !== 'string' || !seed || typeof coins !== 'number' || coins < 0) return null;
  if (!Array.isArray(party) || !party.length || party.length > 6 || !party.every(isMember))
    return null;
  if (!isCount(depth) || depth < 1) return null;
  if (depthField === 'floor' && !isChoices(raw['choices'])) return null;
  if (depthField === 'wave' && !isCount(raw['balls'])) return null;
  return {
    depth,
    dailyKey: raw['isDaily'] === true && typeof dailyKey === 'string' ? dailyKey : null,
  };
}

/** The words of one roguelike: the Spire counts floors, the Odyssey waves. */
interface Rogue {
  readonly recordKey: string;
  readonly runKey: string;
  readonly field: 'floor' | 'wave';
  readonly running: string;
  readonly reached: string;
  readonly best: string;
  readonly resume: string;
  readonly resumeDaily: string;
}

const SPIRE: Rogue = {
  recordKey: 'spire:daily',
  runKey: 'spire:run',
  field: 'floor',
  running: 'On floor {0}',
  reached: 'Reached floor {0}',
  best: 'Best floor {0}',
  resume: 'Climb paused on floor {0}',
  resumeDaily: 'Daily climb paused on floor {0}',
};

const ODYSSEY: Rogue = {
  recordKey: 'odyssey:daily',
  runKey: 'odyssey:run',
  field: 'wave',
  running: 'On wave {0}',
  reached: 'Reached wave {0}',
  best: 'Best wave {0}',
  resume: 'March paused at wave {0}',
  resumeDaily: 'Daily march paused at wave {0}',
};

function rogueDaily(mode: Rogue, { peek, day }: ReadContext): TodayStatus {
  const record = parseDailyRun(peek(mode.recordKey));
  const run = peekRun(peek(mode.runKey), mode.field);
  let state: DailyState = 'open';
  let result: Line | null = null;
  if (record.key === day) {
    if (!record.finished && run?.dailyKey === day) {
      state = 'running';
      result = { text: mode.running, params: [run.depth] };
    } else {
      state = 'done';
      result = record.finished
        ? { text: mode.reached, params: [record.result] }
        : { text: 'Attempt spent' };
    }
  }
  return {
    state,
    result,
    streak: dailyRunStreak(record, day),
    best: record.best > 0 ? { text: mode.best, params: [record.best] } : null,
  };
}

function rogueResume(mode: Rogue, { peek }: ReadContext): Resume[] {
  const run = peekRun(peek(mode.runKey), mode.field);
  if (!run) return [];
  const text = run.dailyKey ? mode.resumeDaily : mode.resume;
  return [{ id: mode.runKey, detail: { text, params: [run.depth] } }];
}

export const spireDaily = (ctx: ReadContext): TodayStatus => rogueDaily(SPIRE, ctx);
export const odysseyDaily = (ctx: ReadContext): TodayStatus => rogueDaily(ODYSSEY, ctx);
export const spireResume = (ctx: ReadContext): Resume[] => rogueResume(SPIRE, ctx);
export const odysseyResume = (ctx: ReadContext): Resume[] => rogueResume(ODYSSEY, ctx);

export function tournamentResume({ peek }: ReadContext): Resume[] {
  const raw = peek('tournaments:run');
  if (!isRecord(raw)) return [];
  const mode = TOURNAMENT_MODES.find((m) => m.id === raw['modeId']);
  const format = TOURNAMENT_FORMATS.find((f) => f.id === raw['format']);
  const field: unknown = raw['field'];
  if (!mode || !format || !Array.isArray(field) || field.length < 2) return [];
  if (field.filter((t) => isRecord(t) && t['isPlayer'] === true).length !== 1) return [];
  if (!isRecord(raw[format.id === 'single-elim' ? 'bracket' : 'league'])) return [];
  return [
    {
      id: 'tournaments:run',
      detail: { text: '{0} · {1}', params: [mode.name, format.name], translate: true },
    },
  ];
}

export const DAYBOOK_KEYS = [DAYBOOK_META_KEY, 'modes:daybook:run'] as const;

const daybookPeek = ({ peek, day }: ReadContext) =>
  peekDaybook(peek(DAYBOOK_META_KEY), peek('modes:daybook:run'), day);

export function daybookDaily(ctx: ReadContext): TodayStatus {
  const meta = asDaybookMeta(ctx.peek(DAYBOOK_META_KEY)) ?? EMPTY_META;
  const today = daybookPeek(ctx);
  return {
    state: today.state,
    result:
      today.state === 'done'
        ? { text: '{0} of 400', params: [today.points] }
        : today.state === 'running'
          ? { text: 'Puzzle {0} of 4', params: [today.puzzle] }
          : null,
    streak: daybookStreak(meta, ctx.day),
    best: meta.best > 0 ? { text: 'Best streak {0}', params: [meta.best] } : null,
  };
}

export function daybookResume(ctx: ReadContext): Resume[] {
  const { state, puzzle, staleDay } = daybookPeek(ctx);
  const detail: Line | null = staleDay
    ? { text: "Yesterday's page is unfinished" }
    : state === 'running'
      ? { text: 'Puzzle {0} of 4', params: [puzzle] }
      : null;
  return detail ? [{ id: 'modes:daybook:run', detail }] : [];
}

export const SAFARI_KEYS = [SAFARI_META_KEY, SAFARI_RUN_KEY, SAFARI_DAILY_KEY] as const;

const openSafari = ({ peek }: ReadContext): SafariPeek | null =>
  peekSafari(peek(SAFARI_META_KEY), peek(SAFARI_RUN_KEY));

/** The numbers stand behind their words, so one step needs no text of its own. */
const safariLine = (run: SafariPeek): Line => ({
  text: '{0} · Steps {1} · Safe points {2}',
  params: [SAFARI_NAMES.region[run.region], run.steps, run.points],
  translate: [0],
});

export function safariDaily(ctx: ReadContext): TodayStatus {
  const record = parseDailyRun(ctx.peek(SAFARI_DAILY_KEY));
  const run = openSafari(ctx);
  const state = dailyStateOf(record, run?.day, ctx.day);
  return {
    state,
    result:
      state === 'done'
        ? { text: '{0} points · {1} of 3 stars', params: [record.result, stars(record.result)] }
        : state === 'running' && run
          ? safariLine(run)
          : null,
    streak: dailyRunStreak(record, ctx.day),
    best: record.best > 0 ? { text: 'Most points {0}', params: [record.best] } : null,
  };
}

export function safariResume(ctx: ReadContext): Resume[] {
  const run = openSafari(ctx);
  if (!run) return [];
  const title: Line | undefined = run.day ? { text: 'Daily Safari' } : undefined;
  return [{ id: SAFARI_RUN_KEY, ...(title && { title }), detail: safariLine(run) }];
}

export const POKER_KEYS = [POKER_META_KEY, POKER_RUN_KEY, POKER_DAILY_KEY] as const;

const openPoker = ({ peek }: ReadContext): PokerPeek | null =>
  peekPoker(peek(POKER_META_KEY), peek(POKER_RUN_KEY));

export function pokerDaily(ctx: ReadContext): TodayStatus {
  const record = parseDailyRun(ctx.peek(POKER_DAILY_KEY));
  const run = openPoker(ctx);
  const state = dailyStateOf(record, run?.day, ctx.day);
  return {
    state,
    result:
      state === 'done'
        ? { text: '{0} of 15 rounds won', params: [record.result] }
        : state === 'running' && run
          ? { text: 'Round {0} of 15', params: [run.round] }
          : null,
    streak: dailyRunStreak(record, ctx.day),
    best: record.best > 0 ? { text: 'Most rounds won {0}', params: [record.best] } : null,
  };
}

export function pokerResume(ctx: ReadContext): Resume[] {
  const run = openPoker(ctx);
  if (!run) return [];
  const title: Line | undefined = run.day ? { text: 'Daily Dex Poker' } : undefined;
  const detail: Line = {
    text: 'Deck {0} · Round {1} of 15',
    params: [POKER_NAMES.deck[run.deckId], run.round],
    translate: [0],
  };
  return [{ id: POKER_RUN_KEY, ...(title && { title }), detail }];
}

export const HATCHERY_KEYS = [HATCHERY_META_KEY, HATCHERY_RUN_KEY, HATCHERY_DAILY_KEY] as const;

const openHatchery = ({ peek }: ReadContext): HatcheryPeek | null =>
  peekHatchery(peek(HATCHERY_META_KEY), peek(HATCHERY_RUN_KEY));

function hatcheryLine({ week, weeks, points }: HatcheryPeek): Line {
  if (!week) return { text: 'You are choosing your Pokémon' };
  return week > weeks
    ? { text: 'Closing day · {0} points', params: [points] }
    : { text: 'Week {0} of {1} · {2} points', params: [week, weeks, points] };
}

export function hatcheryDaily(ctx: ReadContext): TodayStatus {
  const record = parseDailyRun(ctx.peek(HATCHERY_DAILY_KEY));
  const run = openHatchery(ctx);
  const state = dailyStateOf(record, run?.day, ctx.day);
  const { result, best } = record;
  return {
    state,
    result:
      state === 'done'
        ? {
            text: '{0} points · {1} of 3 stars',
            params: [result, hatcheryStars(result, DAILY_WEEKS)],
          }
        : state === 'running' && run
          ? hatcheryLine(run)
          : null,
    streak: dailyRunStreak(record, ctx.day),
    best: best > 0 ? { text: 'Most points {0}', params: [best] } : null,
  };
}

export function hatcheryResume(ctx: ReadContext): Resume[] {
  const run = openHatchery(ctx);
  if (!run) return [];
  const title: Line | undefined = run.day ? { text: 'Daily Hatchery' } : undefined;
  return [{ id: HATCHERY_RUN_KEY, ...(title && { title }), detail: hatcheryLine(run) }];
}

export const RIFT_KEYS = [RIFT_META_KEY, RIFT_RUN_KEY, RIFT_DAYRUN_KEY, RIFT_DAILY_KEY] as const;

const openRiftDay = ({ peek }: ReadContext) =>
  peekRiftDay(peek(RIFT_META_KEY), peek(RIFT_DAYRUN_KEY));

const riftLine = (room: number): Line => ({
  text: 'You are in room {0} of {1}',
  params: [room, PEEK_ROOMS],
});

export function riftDaily(ctx: ReadContext): TodayStatus {
  const record = parseDailyRun(ctx.peek(RIFT_DAILY_KEY));
  const run = openRiftDay(ctx);
  const state = dailyStateOf(record, run?.day, ctx.day);
  const { result, best } = record;
  return {
    state,
    result:
      state === 'done'
        ? { text: '{0} of {1} rooms done', params: [result, PEEK_ROOMS] }
        : state === 'running' && run
          ? riftLine(run.room)
          : null,
    streak: dailyRunStreak(record, ctx.day),
    best: best > 0 ? { text: 'Best: {0} of {1} rooms', params: [best, PEEK_ROOMS] } : null,
  };
}

/** The free run and the Daily Run lie side by side, so both can wait here. */
export function riftResume(ctx: ReadContext): Resume[] {
  const { peek } = ctx;
  const room = peekRift(peek(RIFT_META_KEY), peek(RIFT_RUN_KEY));
  const day = openRiftDay(ctx);
  return [
    ...(room ? [{ id: RIFT_RUN_KEY, detail: riftLine(room) }] : []),
    ...(day
      ? [{ id: RIFT_DAYRUN_KEY, title: { text: 'Daily Rift Hunt' }, detail: riftLine(day.room) }]
      : []),
  ];
}

/** Nothing before the first run is over. */
export function riftRecord({ peek }: ReadContext): Line | null {
  const { best, wins } = peekRiftRecord(peek(RIFT_META_KEY));
  return best ? { text: 'Best room {0} · Wins {1}', params: [best, wins] } : null;
}

export const RPG_SAVE_KEYS = ['rpg:save', 'rpg:save:2', 'rpg:save:3'] as const;

interface SlotPeek {
  readonly slot: number;
  readonly save: Record<string, unknown>;
}

function rpgSlots(peek: Peek): SlotPeek[] {
  return RPG_SAVE_KEYS.flatMap((key, i) => {
    const save = peek(key);
    return isRecord(save) &&
      typeof save['name'] === 'string' &&
      typeof save['map'] === 'string' &&
      isRecord(save['bag']) &&
      isRecord(save['flags']) &&
      Array.isArray(save['party'])
      ? [{ slot: i + 1, save }]
      : [];
  });
}

const size = (x: unknown): number => (Array.isArray(x) ? x.length : 0);

export function adventureResume({ peek }: ReadContext): Resume[] {
  return rpgSlots(peek).map(({ slot, save }) => ({
    id: `rpg:${slot}`,
    title: { text: 'Adventure · Slot {0}', params: [slot] },
    detail: {
      text: '{0} · Badges {1} · Caught {2}',
      params: [save['name'] as string, size(save['badges']), size(save['caught'])],
    },
  }));
}

/** The Adventure dates its outbreaks and boards by the local day, not UTC. */
export function localDay(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const speciesLabel = (slug: string): string =>
  slug === 'nidoran-f' ? 'Nidoran♀' : slug.charAt(0).toUpperCase() + slug.slice(1);

/** Today's outbreak and notice board progress of every saved game that has them. */
export function adventureNews(peek: Peek, today: string): Line[] {
  return rpgSlots(peek).flatMap(({ slot, save }) => {
    const news: Line[] = [];
    const outbreak = save['outbreak'];
    if (isRecord(outbreak) && outbreak['day'] === today) {
      const route = /^route-(\d+)$/.exec(String(outbreak['map']))?.[1];
      const species = outbreak['species'];
      if (route && typeof species === 'string' && /^[a-z-]+$/.test(species))
        news.push({
          text: 'Slot {0}: {1} outbreak on {2}',
          params: [slot, speciesLabel(species), `Route ${route}`],
          translate: [1, 2],
        });
    }
    const board = save['board'];
    if (isRecord(board) && board['day'] === today && isRecord(board['towns'])) {
      const tasks = Object.values(board['towns']).flatMap((town) =>
        isRecord(town) && Array.isArray(town['done']) ? (town['done'] as unknown[]) : [],
      );
      if (tasks.length)
        news.push({
          text: 'Slot {0}: notice board tasks done {1}/{2}',
          params: [slot, tasks.filter((d) => d === true).length, tasks.length],
        });
    }
    return news;
  });
}
