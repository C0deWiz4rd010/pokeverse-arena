/**
 * Recorded runs of the roguelike modes (Ascension Spire, Odyssey): a script plays the real service
 * with made-up downloads, and after every action all public signals and the raw text of the stored
 * keys are hashed. A refactoring of the run code must leave every hash alone, down to the order of
 * the fields in a save. The spec next to each service holds its scripts, the expected hashes are in
 * `run-trace.hashes.json` beside it; a failure names the script, the action and what it changed.
 *
 * An intended change of a mode regenerates them, no source edit needed:
 *
 *   PowerShell: $env:GOLDEN_UPDATE='1'; npx ng test --no-watch --include "src/app/features/**\/*.trace.spec.ts"; Remove-Item Env:GOLDEN_UPDATE
 *   bash:       GOLDEN_UPDATE=1 npx ng test --no-watch --include 'src/app/features/**\/*.trace.spec.ts'
 *
 * Commit the JSON with the change and say why the runs changed. A JSON marked `stale` fails the
 * suite until it is regenerated.
 */
import type { Signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../app/core/api/pokeapi.client';
import { BattlerFactory } from '../app/core/battle/battler-factory';
import { SeededRng } from '../app/core/utils/rng';
import { POKEMON_TYPES } from '../app/core/utils/type-chart';
import type { Battler } from '../app/game/engine';
import { makeMove } from './battle';

/** The public signals of a service. */
export type SignalName<S> = {
  [K in keyof S]-?: S[K] extends Signal<unknown> ? K : never;
}[keyof S] &
  string;

/** What is recorded of a mode. */
export interface TraceMode<S> {
  readonly service: Type<S>;
  /**
   * Every public signal, or it does not compile. `false` leaves out one that was added later, so
   * that the old recordings stay valid.
   */
  readonly signals: Readonly<Record<SignalName<S>, boolean>>;
  /** Recorded are the storage keys starting with one of these: only what the mode owns. */
  readonly stored: readonly string[];
}

export interface TraceCase<S> {
  readonly name: string;
  play(run: RunTracer<S>): Promise<void>;
}

interface Recording {
  /** Number of actions and a hash over all of them. */
  readonly hash: string;
  /** Four hex digits per action, to find the first one that differs. */
  readonly steps: string;
}

export interface TraceFile {
  readonly note: string;
  readonly stale: boolean;
  readonly runs: Readonly<Record<string, Recording>>;
}

/** Noon of the first day of every recording (UTC). */
const FIRST_DAY = Date.UTC(2026, 11, 23, 12);
const DAY = 86_400_000;
const STEP_DIGITS = 4;

/* ------------------------------------------------------------ made-up downloads */

const isBase = (id: number): boolean => id % 3 === 1;

/** Three stages per line (1 → 2 → 3, 4 → 5 → 6 …), evolving at different levels. */
function evolution(id: number): { readonly to: number; readonly level: number } | null {
  if (id % 3 === 0) return null;
  return { to: id + 1, level: isBase(id) ? 16 + (id % 7) : 28 + (id % 9) };
}

/** A Pokémon with values of its own, so that a mix-up between two members shows. */
export function traceMon(id: number, level: number, over: Partial<Battler> = {}): Battler {
  const stat = (k: number) => 40 + ((id * 7 + k * 13) % 60) + level;
  return {
    id,
    name: `mon-${id}`,
    level,
    types: [POKEMON_TYPES[id % POKEMON_TYPES.length]!],
    stats: {
      hp: 60 + (id % 37) + level * 2,
      attack: stat(1),
      defense: stat(2),
      'special-attack': stat(3),
      'special-defense': stat(4),
      speed: stat(5),
    },
    moves: [makeMove({ name: `Move ${id}` }), makeMove({ name: `Other ${id}`, power: 60 })],
    sprite: `sprite-${id}`,
    ...over,
  };
}

/** Stands in for the Pokémon data of the net: at once, held back or failing. */
class Downloads {
  offline = false;
  private gate: Promise<void> = Promise.resolve();

  /** Everything asked for from now on waits until the returned function is called. */
  hold(): () => void {
    let release!: () => void;
    this.gate = new Promise((resolve) => (release = resolve));
    const mine = this.gate;
    return () => {
      release();
      if (this.gate === mine) this.gate = Promise.resolve();
    };
  }

  readonly factory = {
    buildBattler: (idOrName: number | string, level = 50): Promise<Battler> =>
      this.get(() => traceMon(Number(String(idOrName).replace('mon-', '')), level)),
  };

  readonly api = {
    species: (name: string) =>
      this.get(() => {
        const id = Number(name.replace('mon-', ''));
        // A few lines cannot be looked up: such a Pokémon never evolves.
        if (id % 11 === 0) throw new Error('no such species');
        return { evolution_chain: { url: `https://x/evolution-chain/${id - ((id - 1) % 3)}/` } };
      }),
    evolutionChain: (id: number) => this.get(() => ({ id, chain: this.link(id) })),
  };

  private async get<T>(answer: () => T): Promise<T> {
    const { offline } = this;
    await this.gate;
    if (offline) throw new Error('offline');
    return answer();
  }

  private link(id: number, minLevel?: number): unknown {
    const next = evolution(id);
    return {
      species: { name: `mon-${id}`, url: `https://x/pokemon-species/${id}/` },
      evolution_details:
        minLevel === undefined
          ? []
          : [{ min_level: minLevel, trigger: { name: 'level-up', url: '' } }],
      evolves_to: next ? [this.link(next.to, next.level)] : [],
    };
  }
}

/* ------------------------------------------------------------------- recording */

const MASK = 0xffffffff;

/** Two FNV-1a runs with different starts: 64 bits, fast enough for some megabytes. */
function hashText(text: string): string {
  let a = 2166136261;
  let b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  const hex = (n: number) => ((n & MASK) >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}

/**
 * Lets everything run that does not wait for a held download. The made-up downloads only use
 * promises, and those are all through before the next message is delivered, however slow the
 * computer is. (A timer would do as well, but takes 15 ms each on Windows.)
 */
async function settled(): Promise<void> {
  const { port1, port2 } = new MessageChannel();
  await new Promise((resolve) => {
    port1.onmessage = resolve;
    port2.postMessage(null);
  });
  port1.close();
}

type View = ReadonlyMap<string, string>;

/** Plays one script on a mode and records it. */
export class RunTracer<S> {
  readonly downloads = new Downloads();
  /** Phases, messages and errors that were on screen, for the check of what the scripts reach. */
  readonly seen = new Set<string>();
  /** What the first action with another hash than `expected` changed. */
  difference = '';
  private readonly names: readonly SignalName<S>[];
  private readonly steps: string[] = [];
  private view: View = new Map();
  private failure: unknown;
  private service!: S;

  constructor(
    private readonly mode: TraceMode<S>,
    private readonly expected?: Recording,
  ) {
    this.names = (Object.keys(mode.signals) as SignalName<S>[])
      .filter((name) => mode.signals[name])
      .sort();
    this.loadPage();
  }

  get svc(): S {
    return this.service;
  }

  get recording(): Recording {
    const steps = this.steps.join('');
    return { hash: `${this.steps.length}:${hashText(steps + this.chain)}`, steps };
  }
  private chain = '';

  /** Do something and record the state right after the call and once everything has settled. */
  async act(label: string, action: (svc: S) => unknown): Promise<void> {
    const done = Promise.resolve(action(this.service));
    done.catch((error: unknown) => (this.failure ??= error));
    const atOnce = this.look();
    await settled();
    if (this.failure) throw this.failure as Error;
    this.note(label, atOnce, this.look());
  }

  /** The page is loaded again: a new service on the same storage. */
  async reload(): Promise<void> {
    await this.act('reload', () => this.loadPage());
  }

  /** Put a save into the storage and load the page. */
  async loadSave(key: string, data: unknown): Promise<void> {
    localStorage.setItem(`pv:${key}`, JSON.stringify({ v: 1, data }));
    await this.reload();
  }

  /** The same, but this tab stays open: another one wrote it. */
  writeElsewhere(key: string, data: unknown): void {
    localStorage.setItem(`pv:${key}`, JSON.stringify({ v: 1, data }));
  }

  stored(key: string): unknown {
    const raw = localStorage.getItem(`pv:${key}`);
    return raw === null ? null : (JSON.parse(raw) as { data: unknown }).data;
  }

  /** `days` later, still at noon; the open page notices it when it is looked at again. */
  async laterBy(days: number): Promise<void> {
    vi.setSystemTime(Date.now() + days * DAY);
    await this.act(`${days} day(s) later`, () => window.dispatchEvent(new Event('focus')));
  }

  /**
   * Midnight passes while the page stays open in front of the player. No event tells it, so
   * `DailyService.today` is still the old day and only `dailyKey()` knows the new one.
   */
  async midnightUnnoticed(): Promise<void> {
    vi.setSystemTime(Date.now() + DAY);
    await this.act('midnight, unnoticed', () => undefined);
  }

  /**
   * The next `parts` answers of an action that asks for several things in a row arrive one by one,
   * and none of the follow-ups gets behind the held download of somebody else. Returns the release
   * of what is asked for after them.
   */
  async partsArrive(name: string, release: () => void, parts: number): Promise<() => void> {
    let late = release;
    for (let i = 0; i < parts; i++) {
      const next = this.downloads.hold();
      await this.act(`a part of ${name} arrives`, late);
      late = next;
    }
    return late;
  }

  /** Every action of `play` without a connection. */
  async offline(play: () => Promise<void>): Promise<void> {
    this.downloads.offline = true;
    await play();
    this.downloads.offline = false;
  }

  /** Every action of `play` while nothing can be saved. */
  async storageFull(play: () => Promise<void>): Promise<void> {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    await play();
    setItem.mockRestore();
  }

  private loadPage(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: BattlerFactory, useValue: this.downloads.factory },
        { provide: PokeApiClient, useValue: this.downloads.api },
      ],
    });
    this.service = TestBed.inject(this.mode.service);
  }

  private look(): View {
    const view = new Map<string, string>();
    for (const name of this.names) {
      const value = (this.service[name] as Signal<unknown>)();
      view.set(name, JSON.stringify(value) ?? 'undefined');
      if (typeof value === 'string') this.seen.add(value);
    }
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    for (const key of keys.sort()) {
      if (this.mode.stored.some((own) => key.startsWith(own)))
        view.set(key, localStorage.getItem(key) ?? '');
    }
    return view;
  }

  private note(label: string, atOnce: View, after: View): void {
    const text = (view: View) => [...view].map(([k, v]) => `${k}=${v}`).join('\n');
    const full = hashText(`${label}\n${text(atOnce)}\n${text(after)}`);
    const index = this.steps.length;
    const step = full.slice(0, STEP_DIGITS);
    this.steps.push(step);
    this.chain = hashText(this.chain + full);
    const at = index * STEP_DIGITS;
    if (this.expected && !this.difference) {
      if (this.expected.steps.slice(at, at + STEP_DIGITS) !== step) {
        const changed = (from: View, to: View) =>
          [...new Set([...from.keys(), ...to.keys()])]
            .filter((k) => from.get(k) !== to.get(k))
            .map((k) => `  ${k}: ${(to.get(k) ?? '(gone)').slice(0, 600)}`);
        this.difference = [
          `action ${index + 1} "${label}" went another way. Now it changes only`,
          ...changed(this.view, atOnce),
          ...changed(atOnce, after).map((line) => `${line} (once everything had arrived)`),
        ].join('\n');
      }
    }
    this.view = after;
  }
}

/** Play one script with a fixed clock and fixed luck; both are put back afterwards. */
async function record<S>(
  mode: TraceMode<S>,
  script: TraceCase<S>,
  expected?: Recording,
): Promise<RunTracer<S>> {
  const luck = new SeededRng(`luck of ${script.name}`);
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: FIRST_DAY });
  const random = vi.spyOn(Math, 'random').mockImplementation(() => luck.next());
  try {
    const run = new RunTracer(mode, expected);
    await script.play(run);
    return run;
  } finally {
    TestBed.resetTestingModule();
    random.mockRestore();
    vi.useRealTimers();
    localStorage.clear();
  }
}

/* ------------------------------------------------------------------ the tests */

interface NodeLike {
  readonly env?: Readonly<Record<string, string | undefined>>;
  cwd?(): string;
}

const nodeProcess = (globalThis as unknown as { process?: NodeLike }).process;
const UPDATE = nodeProcess?.env?.['GOLDEN_UPDATE'] === '1';

/** Node only; the specifier stays out of the bundle. */
async function writeFile(path: string, text: string): Promise<void> {
  const specifier = 'node:fs';
  const fs = (await import(/* @vite-ignore */ specifier)) as {
    writeFileSync(path: string, data: string): void;
  };
  fs.writeFileSync(`${nodeProcess?.cwd?.() ?? '.'}/${path}`, text);
}

export interface TraceSuite<S> {
  readonly mode: TraceMode<S>;
  readonly cases: readonly TraceCase<S>[];
  /** Path of the JSON with the expected hashes, from the repo root, and its content. */
  readonly path: string;
  readonly expected: TraceFile;
  /** Phases, messages and errors at least one script must bring onto the screen. */
  readonly reached: readonly string[];
}

/** Defines the tests of one mode. */
export function traceSuite<S>({ mode, cases, path, expected, reached }: TraceSuite<S>): void {
  const done = new Map<string, Promise<RunTracer<S>>>();
  const play = (script: TraceCase<S>): Promise<RunTracer<S>> => {
    let run = done.get(script.name);
    if (!run) done.set(script.name, (run = record(mode, script, expected.runs[script.name])));
    return run;
  };

  it.runIf(UPDATE)('records the runs anew (GOLDEN_UPDATE=1)', async () => {
    const runs: Record<string, Recording> = {};
    for (const script of cases) runs[script.name] = (await play(script)).recording;
    const note = 'Generated by *.trace.spec.ts with GOLDEN_UPDATE=1 — do not edit by hand.';
    const fresh: TraceFile = { note, stale: false, runs };
    await writeFile(path, `${JSON.stringify(fresh, null, 2)}\n`);
  });

  describe.skipIf(UPDATE)('recorded runs', () => {
    it('has a current recording of every script', () => {
      expect(expected.stale, `${path} is marked stale: record anew with GOLDEN_UPDATE=1`).toBe(
        false,
      );
      expect(Object.keys(expected.runs).sort()).toEqual(cases.map((c) => c.name).sort());
    });

    it.each(cases.map((script) => [script.name, script] as const))('%s', async (_, script) => {
      const run = await play(script);
      const { hash } = run.recording;
      const before = expected.runs[script.name]?.hash;
      expect(hash, `"${script.name}": ${run.difference || 'more or fewer actions'}\n`).toBe(before);
    });
  });

  it('the scripts reach what they are meant to guard', async () => {
    const seen = new Set<string>();
    // One after the other: they share the storage and the clock.
    for (const script of cases) for (const text of (await play(script)).seen) seen.add(text);
    expect(reached.filter((text) => !seen.has(text))).toEqual([]);
  });
}
