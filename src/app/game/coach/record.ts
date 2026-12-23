/** Notes a match as it is played and plays it again, with a fork before every player decision. */
import { TeamBattle, type BattleEvent, type SideIndex, type TeamAction } from '../engine';
import type { BattleRecord, BattleSetupRecord, CoachChoice, RecordStep } from './types';

/** What the player has seen of the foe's team, as party indices. */
export interface Knowledge {
  readonly items: ReadonlySet<number>;
  readonly onField: ReadonlySet<number>;
}

export interface DecisionPoint {
  /** The battle as it stood before the decision; fork it, never play it. */
  readonly state: TeamBattle;
  /** A replacement (after a faint or a pivot) instead of a turn. */
  readonly forced: boolean;
  readonly actual: CoachChoice;
  /** What the foe really did that turn; only explanations may look at it, never the playouts. */
  readonly foeAction: TeamAction | null;
  readonly turn: number;
  readonly knowledge: Knowledge;
  /** Everything that happened from this decision up to the next one. */
  readonly events: readonly BattleEvent[];
}

const FNV_OFFSET = 0x811c9dc5;

function fnv(hash: number, text: string): number {
  let h = hash;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

function hashEvents(hash: number, events: readonly BattleEvent[]): number {
  return events.reduce((h, ev) => fnv(h, JSON.stringify(ev)), hash);
}

export function createBattle(setup: BattleSetupRecord, seed = setup.seed): TeamBattle {
  return new TeamBattle(setup.teams[0], setup.teams[1], seed, {
    rules: setup.rules,
    aiTier: setup.aiTier,
    startHpA: setup.startHpA,
    startHpB: setup.startHpB,
    field: setup.field,
    boss: setup.boss,
    teraLocked: setup.teraLocked,
    noSwitch: setup.noSwitch,
  });
}

/**
 * The match screen's notes. Call `turn` with both actions, `send` for every replacement of either
 * side and `events` with every event list the engine returns, all in the order of the engine calls.
 */
export class BattleJournal {
  private readonly steps: RecordStep[] = [];
  private hash = FNV_OFFSET;

  constructor(private readonly setup: BattleSetupRecord) {}

  turn(a: TeamAction, b: TeamAction): void {
    this.steps.push({ t: 'turn', a: { ...a }, b: { ...b } });
  }

  send(side: SideIndex, to: number): void {
    this.steps.push({ t: 'send', side, to });
  }

  events(events: readonly BattleEvent[]): void {
    this.hash = hashEvents(this.hash, events);
  }

  finish(): BattleRecord {
    return { ...this.setup, v: 1, steps: [...this.steps], check: this.hash.toString(16) };
  }
}

export function moveName(tb: TeamBattle, index: number): string {
  return tb.active(0).battler.moves[index]?.name ?? 'struggle';
}

export function partyName(tb: TeamBattle, to: number): string {
  return tb.state.parties[0][to]?.battler.name ?? '';
}

function choiceOf(tb: TeamBattle, a: TeamAction): CoachChoice | null {
  if (a.type === 'switch') return { kind: 'switch', to: a.to, name: partyName(tb, a.to) };
  if (a.type !== 'move') return null;
  const choice = {
    kind: 'move',
    index: a.index,
    tera: a.tera === true,
    move: moveName(tb, a.index),
  } as const;
  return typeof a.pivotTo === 'number'
    ? { ...choice, pivotTo: a.pivotTo, pivotName: partyName(tb, a.pivotTo) }
    : choice;
}

/** Follows which foe Pokémon and items the events have shown. */
class Sight {
  private readonly items = new Set<number>();
  private readonly onField: Set<number>;
  private active: number;

  constructor(tb: TeamBattle) {
    this.active = tb.state.active[1];
    this.onField = new Set([this.active]);
  }

  see(tb: TeamBattle, events: readonly BattleEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'switch' && ev.side === 1) {
        const snap = tb.switchSnapshot(ev);
        const i = tb.state.parties[1].findIndex(
          (s) => s.battler.id === snap?.battler.id && s.battler.name === snap.battler.name,
        );
        if (i >= 0) this.active = i;
        this.onField.add(this.active);
      } else if (ev.kind === 'item' && ev.side === 1) {
        this.items.add(this.active);
      }
    }
  }

  now(): Knowledge {
    return { items: new Set(this.items), onField: new Set(this.onField) };
  }
}

/** The match once more, or null when it does not come out the same. */
export function replay(record: BattleRecord): { points: DecisionPoint[]; end: TeamBattle } | null {
  const tb = createBattle(record);
  const sight = new Sight(tb);
  const points: (DecisionPoint & { events: BattleEvent[] })[] = [];
  let hash = FNV_OFFSET;

  for (const step of record.steps) {
    let events: BattleEvent[];
    if (step.t === 'turn' || step.side === 0) {
      const state = tb.fork(`${record.seed}|coach|point|${points.length}`);
      const actual: CoachChoice | null =
        step.t === 'turn'
          ? choiceOf(tb, step.a)
          : { kind: 'send', to: step.to, name: partyName(tb, step.to) };
      if (!actual) return null;
      const point = {
        state,
        actual,
        forced: step.t === 'send',
        turn: tb.state.turn + (step.t === 'turn' ? 1 : 0),
        knowledge: sight.now(),
        foeAction: step.t === 'turn' ? step.b : null,
        events: [] as BattleEvent[],
      };
      if (step.t === 'turn') {
        // The CPU draws from the battle RNG, so it must choose again before the turn.
        const foe = tb.chooseAction(1);
        if (JSON.stringify(foe) !== JSON.stringify(step.b)) return null;
        events = tb.takeTurn(step.a, foe);
      } else {
        events = tb.forceSwitch(0, step.to);
      }
      points.push(point);
    } else {
      events = tb.forceSwitch(1, step.to);
    }
    sight.see(tb, events);
    points.at(-1)?.events.push(...events);
    hash = hashEvents(hash, events);
  }
  return hash.toString(16) === record.check ? { points, end: tb } : null;
}
