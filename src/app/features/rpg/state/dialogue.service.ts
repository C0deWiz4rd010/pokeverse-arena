import { Injectable, inject, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import type { ScriptNode } from '../../../game/rpg/rpg-types';
import { nextEffect, pushBranch, startScript, type ScriptEffect, type ScriptStack } from '../../../game/rpg/script';
import { RpgStore } from './rpg-store';

/** Active dialogue box state (null when no box is shown). */
export interface DialogueState {
  readonly speaker?: string;
  readonly text: string;
  readonly choices?: readonly string[];
  /** Character key for the speaker's faceset portrait (boy/girl/prof/…). */
  readonly portrait?: string;
}

/** Well-known speakers whose lines run outside an NPC interaction. */
const SPEAKER_PORTRAITS: Record<string, string> = {
  'Prof. Oak': 'prof',
  Mom: 'girl',
};

/** An effect that changes the game; lines and choices are handled here. */
export type GameEffect = Exclude<ScriptEffect, { kind: 'say' | 'choice' | 'mood' }>;

/** The dialogue box and the running script behind it. */
@Injectable({ providedIn: 'root' })
export class DialogueService {
  private readonly store = inject(RpgStore);
  private readonly i18n = inject(I18nService);

  /** Active dialogue box (set by the script VM). */
  readonly dialogue = signal<DialogueState | null>(null);
  /** The running script's mood, heard in the music. */
  readonly mood = signal<'sad' | null>(null);
  private stack: ScriptStack = [];
  /** Counts `run()` calls, so an effect that starts a new script ends the old loop. */
  private generation = 0;
  private choiceBranches: readonly (readonly ScriptNode[])[] = [];
  /** The character key whose faceset accompanies the running script's lines. */
  private portrait: string | null = null;

  /** Run a script up to its first pause; `apply` carries out what changes the game. */
  run(nodes: readonly ScriptNode[], portrait: string | undefined, apply: (effect: GameEffect) => void): void {
    this.generation++;
    this.mood.set(null);
    this.portrait = portrait ?? null;
    this.stack = startScript(nodes);
    this.store.phase.set('dialogue');
    this.advance(apply);
  }

  /** Advance past the current line; resolves the next pause or ends the script. */
  advance(apply: (effect: GameEffect) => void): void {
    if (this.dialogue()?.choices) return; // must pick a choice
    this.dialogue.set(null);
    const generation = this.generation;
    for (let e = this.next(); e; e = this.next()) {
      if (e === 'pause') return;
      if (e.kind === 'mood') {
        this.mood.set(e.mood);
        continue;
      }
      apply(e);
      if (generation !== this.generation) return; // the effect ran a script of its own
      if (this.store.phase() !== 'dialogue') {
        this.mood.set(null);
        return; // the effect changed phase (battle/shop)
      }
    }
    this.mood.set(null);
    if (this.store.phase() === 'dialogue') this.store.phase.set('overworld');
  }

  /** Drop the box and whatever was left of the script. */
  stop(): void {
    this.dialogue.set(null);
    this.mood.set(null);
    this.stack = [];
  }

  /**
   * Run up to the next thing to do: a line or choice is shown (`'pause'`), a game effect is handed
   * back, and null means the script is over.
   */
  private next(): 'pause' | Exclude<ScriptEffect, { kind: 'say' | 'choice' }> | null {
    const r = nextEffect(this.stack, (flag) => this.store.hasFlag(flag));
    this.stack = r.stack;
    const e = r.effect;
    if (e?.kind === 'say') {
      const portrait = e.speaker ? this.portrait ?? SPEAKER_PORTRAITS[e.speaker] : undefined;
      this.dialogue.set({ speaker: e.speaker ? this.i18n.t(e.speaker) : e.speaker, text: this.i18n.t(e.say), portrait });
      return 'pause';
    }
    if (e?.kind === 'choice') {
      this.choiceBranches = e.options.map((o) => o.then);
      this.dialogue.set({ text: this.i18n.t(e.choice), choices: e.options.map((o) => this.i18n.t(o.label)) });
      return 'pause';
    }
    return e;
  }

  /** Take a choice: its branch runs next. */
  choose(index: number, apply: (effect: GameEffect) => void): void {
    const branch = this.choiceBranches[index] ?? [];
    this.choiceBranches = [];
    this.dialogue.set(null);
    this.stack = pushBranch(this.stack, branch);
    this.advance(apply);
  }
}
