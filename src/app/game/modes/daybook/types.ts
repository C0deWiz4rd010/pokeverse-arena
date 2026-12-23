import type { DexTextLang } from '../../../core/api/dex-texts';
import type { Trait } from '../../../core/api/trait-index';
import type { PokemonType } from '../../../core/utils/type-chart';

/** The four puzzles of a page, in the order they are solved. */
export type PuzzleKind = 'dossier' | 'cry' | 'lineup' | 'bridge';
export type Status = 'open' | 'solved' | 'failed';
export type DaybookScreen = 'solve' | 'solved' | 'result';
export type DaybookStep = 0 | 1 | 2 | 3;

export interface DossierState {
  readonly answer: number;
  /** Language of the Pokédex text, fixed at booking: the other language would be a free clue. */
  readonly textLang: DexTextLang;
  /** Hints revealed, in the fixed order of the ladder. */
  readonly hints: number;
  /** Wrong and right guesses (species ids), oldest first. */
  readonly guesses: readonly number[];
  readonly status: Status;
}

export interface CryState {
  readonly answer: number;
  readonly guesses: readonly number[];
  /** 'card' = the fact card replaced the cry (one way). */
  readonly mode: 'audio' | 'card';
  readonly status: Status;
}

export interface LineupState {
  /** Sorted by height or by weight. */
  readonly key: 'h' | 'w';
  /** The five species in their start order. */
  readonly ids: readonly number[];
  /** The player's current order. */
  readonly order: readonly number[];
  /** The order at the first check; its correct places are locked. */
  readonly first: readonly number[] | null;
  readonly checks: 0 | 1 | 2;
  /**
   * 'solved' = all five right; 'failed' = not all right after the second check (checks 2, still
   * scores) or given up (checks < 2, scores 0).
   */
  readonly status: Status;
}

export interface BridgeState {
  readonly start: number;
  readonly goal: number;
  /** Starts with `start`; the goal is appended when solved. */
  readonly path: readonly number[];
  readonly undos: number;
  readonly status: Status;
}

/** A stored run of one page. Scores are always derived from it, never stored. */
export interface DaybookState {
  /** Version of the generators. */
  readonly gen: 1;
  /** Counts accepted actions, so a second tab cannot overwrite newer progress. */
  readonly rev: number;
  /** Day the page was built for (UTC, 'YYYY-MM-DD'). */
  readonly date: string;
  readonly step: DaybookStep;
  readonly screen: DaybookScreen;
  readonly dossier: DossierState;
  readonly cry: CryState;
  readonly lineup: LineupState;
  readonly bridge: BridgeState;
}

export type DaybookAction =
  | { readonly t: 'guess'; readonly id: number }
  | { readonly t: 'hint' }
  | { readonly t: 'card' }
  /** Move a lineup card to position `to` (0–4). */
  | { readonly t: 'move'; readonly id: number; readonly to: number }
  | { readonly t: 'check' }
  /** Pick the next species of the bridge. */
  | { readonly t: 'stepTo'; readonly id: number }
  | { readonly t: 'undo' }
  | { readonly t: 'giveUp' }
  | { readonly t: 'next' };

export interface DaybookCtx {
  readonly traits: readonly Trait[];
}

/** The two answers that are drawn from the history of the last 30 days. */
export interface DaybookAnswers {
  readonly dossier: number;
  readonly cry: number;
}

/** What the lineup and bridge generators produce. */
export type LineupDraw = Pick<LineupState, 'key' | 'ids' | 'order'>;
export type BridgeDraw = Pick<BridgeState, 'start' | 'goal'>;

/** One stretch of a Pokédex text; masked stretches hold the hidden word for the reveal. */
export interface RedactSegment {
  readonly text: string;
  readonly masked: boolean;
}

export interface Redaction {
  readonly segments: readonly RedactSegment[];
  /** Non-whitespace characters outside the masks. */
  readonly readable: number;
}

/** What one wrong guess says about the target. */
export interface GuessFeedback {
  readonly id: number;
  /** Each type of the guessed species and whether the target has it too. */
  readonly types: readonly { readonly type: PokemonType; readonly hit: boolean }[];
  /** The target's generation compared with the guess. */
  readonly generation: 'later' | 'earlier' | 'same';
  /** The target's weight compared with the guess. */
  readonly weight: 'heavier' | 'lighter' | 'same';
  /** Same evolution family as the target. */
  readonly family: boolean;
}

export type Scores = readonly [number, number, number, number];

/** One day in the archive; `complete` is false for a page that was closed unfinished. */
export interface DayEntry {
  readonly day: string;
  readonly scores: Scores;
  readonly complete: boolean;
}

export interface DaybookMeta {
  readonly v: 1;
  /** Newest first, at most 30. */
  readonly history: readonly DayEntry[];
  /** Day of the last completed page. */
  readonly lastDay: string | null;
  readonly streak: number;
  readonly best: number;
  /** Completed pages ever. */
  readonly pages: number;
  /** Pages with 400 points. */
  readonly perfect: number;
  /** Bridges crossed in three links. */
  readonly shortBridges: number;
}
