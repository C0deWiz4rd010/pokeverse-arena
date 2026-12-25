/**
 * What the Daybook writes, recorded before its course of a run moved into a shared file: scripted
 * days play the real service with a fixed clock, and after every action the changed values of
 * `pv:modes:*` and `pv:progress:journal` are compared with `daybook.trace.json`. A refactoring must
 * leave that file alone. Of a step it holds, each only where there is something to say:
 *
 * - `gives`: what the method returned;
 * - `writes`: every write in its order, `-run` for a removal, `@…` for the lock it was made under
 *   (a tab can die between two writes, so the order is part of the behaviour);
 * - `shows`: the public signals of a tab that say something new;
 * - `saved`: the changed fields (the whole value when it is new, `null` when it was removed, the
 *   number of an earlier step that left the very same long text);
 * - `raw`: a hash of the raw text of all these values, which also sees the order of the fields.
 *
 * An intended change is recorded anew, and the commit says why:
 *
 *   PowerShell: $env:GOLDEN_UPDATE='1'; npx ng test --no-watch --include "src/app/features/daybook/daybook.trace.spec.ts"; Remove-Item Env:GOLDEN_UPDATE
 *   bash:       GOLDEN_UPDATE=1 npx ng test --no-watch --include src/app/features/daybook/daybook.trace.spec.ts
 *   then:       npx prettier --write src/app/features/daybook/daybook.trace.json
 *
 * `daybook.run-v375.json` is a save of v3.7.5 and stays as it is: it is only written while it is `{}`.
 */
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { ModesStore } from '../../core/modes/modes.store';
import { appStore } from '../../core/storage/envelope-store';
import { isRecord } from '../../core/storage/guards';
import { SeededRng } from '../../core/utils/rng';
import { solution } from '../../game/modes/daybook/page.testing';
import type { DaybookAction, DaybookState } from '../../game/modes/daybook/types';
import { DaybookAssets } from './daybook-assets';
import { DaybookService } from './daybook.service';
import { loaders } from './daybook.testing';
import oldSaveJson from './daybook.run-v375.json';
import traceJson from './daybook.trace.json';

const FOLDER = 'src/app/features/daybook';
const RUN = 'pv:modes:daybook:run';
const DAILY = 'pv:modes:daybook:daily';
const META = 'pv:modes:daybook:meta';

type Saves = Readonly<Record<string, string>>;

interface Step {
  readonly do: string;
  readonly gives?: unknown;
  readonly writes?: string;
  readonly shows?: Readonly<Record<string, unknown>>;
  readonly saved?: Readonly<Record<string, unknown>>;
  readonly raw?: string;
}

interface TraceFile {
  readonly note: string;
  readonly scripts: Readonly<Record<string, readonly Step[]>>;
}

/** The saves of a player in the middle of a page, as they lay in the browser. */
interface OldSave {
  readonly note: string;
  readonly now: string;
  readonly saves: Readonly<Record<string, unknown>>;
}

const expected = traceJson as unknown as Partial<TraceFile>;
const oldSave = oldSaveJson as unknown as Partial<OldSave>;

const nodeProcess = (
  globalThis as unknown as {
    process?: { env?: Readonly<Record<string, string | undefined>>; cwd?(): string };
  }
).process;
const UPDATE = nodeProcess?.env?.['GOLDEN_UPDATE'] === '1';

/** Node only; the specifier stays out of the bundle. */
async function writeJson(name: string, value: unknown): Promise<void> {
  const specifier = 'node:fs';
  const fs = (await import(/* @vite-ignore */ specifier)) as {
    writeFileSync(path: string, data: string): void;
  };
  const text = `${JSON.stringify(value)}\n`;
  fs.writeFileSync(`${nodeProcess?.cwd?.() ?? '.'}/${FOLDER}/${name}`, text);
}

const isRecorded = (slot: string): boolean =>
  slot.startsWith('pv:modes:') || slot.startsWith('pv:progress:journal');
const shortName = (slot: string): string => slot.replace(/^pv:(modes:daybook:)?/, '');

/** The fields that differ, by path. */
function changes(
  before: unknown,
  after: unknown,
  path = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  if (isRecord(before) && isRecord(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      changes(before[key], after[key], path ? `${path}.${key}` : key, out);
  } else if (JSON.stringify(before) !== JSON.stringify(after)) {
    out[path] = after === undefined ? '(gone)' : after;
  }
  return out;
}

/** One open page: everything but the storage and the language is its own. */
class Tab {
  private readonly injector: EnvironmentInjector;
  readonly book: DaybookService;

  constructor(readonly stubs: ReturnType<typeof loaders>) {
    this.injector = createEnvironmentInjector(
      [ModesStore, DaybookAssets, DaybookService, ...stubs.providers],
      TestBed.inject(EnvironmentInjector),
    );
    this.book = this.injector.get(DaybookService);
  }

  get store(): ModesStore {
    return this.injector.get(ModesStore);
  }

  close(): void {
    this.injector.destroy();
  }

  /** What the player sees; null = not there. */
  view(): Record<string, unknown> {
    const { book } = this;
    const state = book.state();
    const payout = book.payout();
    const notice = book.notice();
    return {
      page: state && `${state.date}${book.practice() ? ' (practice)' : ''}`,
      rev: state && state.rev,
      puzzle: state && `${state.step + 1} ${state.screen}`,
      today: book.today(),
      status: book.status(),
      resume: book.resumePuzzle(),
      stale: book.staleDay(),
      done: book.todayEntry()?.scores.join('+') ?? null,
      streak: book.streak(),
      pages: book.meta().pages,
      paid: payout && `${payout.granted} of ${payout.due} for ${payout.day}`,
      notice: notice && `${notice.n} ${notice.kind}`,
    };
  }
}

/** Plays a script and writes down what every action did. */
class Tracer {
  readonly steps: Step[] = [];
  private readonly tabs = new Map<string, Tab>();
  private readonly shown = new Map<string, Record<string, unknown>>();
  private known: Saves = {};
  /** Raw values and the first step that left them. */
  private readonly seen = new Map<string, number>();
  /** The writes of the current action and the storage after each of them. */
  private writes: string[] = [];
  private after: Saves[] = [];
  private lock: string | null = null;
  /** Locks another tab holds, no locks at all (a sandboxed frame), slots that cannot be written. */
  readonly taken = new Set<string>();
  sandboxed = false;
  readonly refused = new Set<string>();

  private readonly set = Storage.prototype.setItem.bind(localStorage);
  private readonly remove = Storage.prototype.removeItem.bind(localStorage);

  constructor() {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((slot, value) => {
      if (this.refused.has(slot)) throw new DOMException('full', 'QuotaExceededError');
      this.set(slot, value);
      this.noteWrite(shortName(slot));
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((slot) => {
      this.remove(slot);
      this.noteWrite(`-${shortName(slot)}`);
    });
    // Granted later, as in a browser. Everything done under a lock here is synchronous.
    const request = async (name: string, ...rest: unknown[]): Promise<unknown> => {
      const work = rest.at(-1) as (lock: object | null) => unknown;
      await Promise.resolve();
      if (this.sandboxed) throw new DOMException('refused', 'SecurityError');
      if (this.taken.has(name)) return work(null);
      this.lock = name;
      try {
        return work({ name });
      } finally {
        this.lock = null;
      }
    };
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((list) => {
      (list as Uint32Array).fill(20_261_223);
      return list;
    });
  }

  private noteWrite(what: string): void {
    this.writes.push(this.lock === null ? what : `${what} @${this.lock}`);
    this.after.push(this.saves());
  }

  saves(): Saves {
    return Object.fromEntries(
      Object.entries({ ...localStorage })
        .filter(([slot]) => isRecorded(slot))
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ) as Saves;
  }

  /** Put the storage back, without a trace. */
  restore(saves: Saves): void {
    for (const slot of Object.keys(this.saves())) this.remove(slot);
    for (const [slot, raw] of Object.entries(saves)) this.set(slot, raw);
  }

  at(time: string): void {
    vi.setSystemTime(new Date(time));
  }

  book(tab = 'A'): DaybookService {
    return this.tabs.get(tab)!.book;
  }

  page(tab = 'A'): DaybookState {
    return this.book(tab).state()!;
  }

  /** Let the effects run and everything end that nobody waits for. */
  private async quiet(): Promise<void> {
    for (let i = 0; i < 2; i++) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  async step(label: string, act: () => unknown): Promise<void> {
    this.writes = [];
    this.after = [];
    const result = await act();
    await this.quiet();
    this.note(label, result);
  }

  private note(label: string, result?: unknown): void {
    const now = this.saves();
    const saved: Record<string, unknown> = {};
    for (const slot of new Set([...Object.keys(this.known), ...Object.keys(now)])) {
      const before = this.known[slot];
      const after = now[slot];
      if (before === after) continue;
      if (after === undefined) {
        saved[shortName(slot)] = null;
        continue;
      }
      const value: unknown = JSON.parse(after);
      const fields = before === undefined ? value : changes(JSON.parse(before), value);
      // The same long text as after an earlier step is not repeated.
      const seen = this.seen.get(after);
      const long = JSON.stringify(fields).length > 200;
      saved[shortName(slot)] = long && seen ? `as after step ${seen}` : fields;
      if (!seen) this.seen.set(after, this.steps.length + 1);
    }
    const shows: Record<string, unknown> = {};
    for (const [name, tab] of this.tabs) {
      const view = tab.view();
      const news = changes(this.shown.get(name) ?? {}, view);
      if (Object.keys(news).length) shows[name] = news;
      this.shown.set(name, view);
    }
    this.known = now;
    this.steps.push({
      do: label,
      ...(result === undefined ? {} : { gives: result }),
      ...(this.writes.length ? { writes: this.writes.join(', ') } : {}),
      ...(Object.keys(shows).length ? { shows } : {}),
      ...(Object.keys(saved).length
        ? { saved, raw: SeededRng.hashString(JSON.stringify(now)).toString(16) }
        : {}),
    });
  }

  /** Open the page, or load it again. */
  open(tab = 'A', opts: { offline?: boolean } = {}): Promise<void> {
    const again = this.tabs.has(tab);
    const how = `${again ? 'reload' : 'open'}${opts.offline ? ' without the data' : ''}`;
    return this.step(`${tab}: ${how}`, () => this.load(tab, opts.offline));
  }

  private load(tab: string, offline = false): void {
    this.tabs.get(tab)?.close();
    const stubs = loaders();
    if (offline) stubs.traits.mockRejectedValue(new Error('offline'));
    this.tabs.set(tab, new Tab(stubs));
  }

  /** The data can be had again. */
  online(tab = 'A'): void {
    this.tabs.get(tab)!.stubs.traits.mockReset();
  }

  start(tab = 'A', why = ''): Promise<void> {
    return this.step(`${tab}: start${why && ` (${why})`}`, () => this.book(tab).start());
  }

  resume(tab = 'A'): Promise<void> {
    return this.step(`${tab}: resume`, () => this.book(tab).resume());
  }

  refresh(tab = 'A'): Promise<void> {
    return this.step(`${tab}: refresh`, () => this.book(tab).refresh());
  }

  practise(day?: string, tab = 'A'): Promise<void> {
    return this.step(`${tab}: practise ${day ?? 'a random page'}`, () =>
      this.book(tab).practise(day),
    );
  }

  act(action: DaybookAction, tab = 'A'): Promise<void> {
    const { t, ...rest } = action;
    const label = [t, ...Object.values(rest)].join(' ');
    return this.step(`${tab}: ${label}`, () => this.book(tab).dispatch(action));
  }

  /** The `storage` events of the last action. */
  hear(): Promise<void> {
    const slots = this.writes.map((what) => what.replace(/^-| @.*$/g, ''));
    return this.step('the tabs hear of it', () => {
      for (const slot of new Set(slots)) {
        const key = ['run', 'meta', 'daily'].includes(slot) ? `modes:daybook:${slot}` : slot;
        appStore.handleStorageEvent({ key: `pv:${key}` });
      }
    });
  }

  /** Solve the puzzle on screen at full marks, except for its last action. */
  async nearly(tab = 'A'): Promise<DaybookAction> {
    const actions = solution(this.page(tab));
    for (const action of actions.slice(0, -1)) await this.act(action, tab);
    return actions.at(-1)!;
  }

  async solve(tab = 'A'): Promise<void> {
    await this.act(await this.nearly(tab), tab);
  }

  /** Solve everything that is left, up to the result. */
  async fill(tab = 'A'): Promise<void> {
    while (this.page(tab).screen !== 'result') {
      if (this.page(tab).screen === 'solve') await this.solve(tab);
      await this.act({ t: 'next' }, tab);
    }
  }

  /** The short way: give up all puzzles that are left but the bridge. */
  async rush(tab = 'A'): Promise<void> {
    while (this.page(tab).step < 3) {
      if (this.page(tab).screen === 'solve') await this.act({ t: 'giveUp' }, tab);
      await this.act({ t: 'next' }, tab);
    }
  }

  /**
   * The same action again and again, and each time the tab dies after another of its writes.
   * Returns what each death left behind.
   */
  async deaths(
    label: string,
    act: () => Promise<unknown>,
    then?: () => Promise<void>,
  ): Promise<Saves[]> {
    const base = this.saves();
    const left: Saves[] = [];
    let count = 1;
    for (let n = 1; n <= count; n++) {
      this.restore(base);
      this.known = base;
      this.load('A');
      await this.quiet();
      this.writes = [];
      this.after = [];
      await act();
      await this.quiet();
      count = this.after.length;
      left.push(this.after[n - 1]!);
      this.restore(left.at(-1)!);
      this.writes = this.writes.slice(0, n);
      this.tabs.get('A')!.close();
      this.tabs.delete('A');
      this.note(`A: ${label}, and the tab dies after write ${n} of ${count}`);
      await this.open();
      await then?.();
    }
    return left;
  }

  /** The tab dies after the first write of its next action, while the others stay open. */
  async dies(action: DaybookAction, tab: string): Promise<void> {
    this.writes = [];
    this.after = [];
    await this.book(tab).dispatch(action);
    await this.quiet();
    this.restore(this.after[0]!);
    this.writes = this.writes.slice(0, 1);
    this.tabs.get(tab)!.close();
    this.tabs.delete(tab);
    this.note(`${tab}: ${action.t}, and the tab dies after the first write`);
  }

  close(): void {
    for (const tab of this.tabs.values()) tab.close();
    this.tabs.clear();
  }
}

/** A species that is not the answer. */
const wrong = (answer: number, n = 0): number => [25, 143, 6].filter((id) => id !== answer)[n]!;

const SCRIPTS: Readonly<Record<string, (run: Tracer) => Promise<void>>> = {
  async 'day 1: a full page'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.act({ t: 'hint' });
    await run.practise();
    await run.act({ t: 'hint' });
    await run.step('A: start twice at once', () =>
      Promise.all([run.book().start(), run.book().start()]),
    );
    const miss = wrong(run.page().dossier.answer);
    await run.act({ t: 'guess', id: miss });
    await run.act({ t: 'guess', id: miss });
    await run.act({ t: 'next' });
    await run.act({ t: 'hint' });
    await run.open();
    await run.solve();
    await run.act({ t: 'hint' });
    await run.open();
    await run.act({ t: 'next' });

    await run.act({ t: 'card' });
    await run.act({ t: 'guess', id: wrong(run.page().cry.answer, 1) });
    await run.open();
    await run.solve();
    await run.act({ t: 'next' });

    await run.act({ t: 'check' });
    await run.act({ t: 'check' });
    await run.open();
    await run.solve();
    await run.act({ t: 'next' });

    await run.act(solution(run.page())[0]!);
    await run.act({ t: 'undo' });
    await run.open();
    await run.solve();
    await run.refresh();
    await run.open();
    await run.start('A', 'filled, before the result');
    await run.act({ t: 'next' });
    await run.act({ t: 'next' });
    await run.open();
    await run.start('A', 'today is done');
    await run.resume();
    await run.practise('2026-12-23');
  },

  async 'day 2: over midnight'(run) {
    run.at('2026-12-23T23:58:00Z');
    await run.open();
    await run.start();
    await run.solve();
    run.at('2026-12-24T00:05:00Z');
    await run.refresh();
    await run.act({ t: 'next' });
    await run.solve();
    await run.act({ t: 'next' });
    await run.solve();
    await run.act({ t: 'next' });
    await run.solve();
    await run.start('A', 'the old page is filled and paid');
    await run.step('another mode pays 50', () => TestBed.inject(ModesStore).award('safari', 50));
    await run.fill();

    run.at('2026-12-25T10:00:00Z');
    await run.refresh();
    await run.practise('2026-12-23');
    await run.act({ t: 'hint' });
    await run.start('A', 'a practice page is open');
    await run.rush();
    run.sandboxed = true;
    await run.act({ t: 'giveUp' });
    run.sandboxed = false;
    await run.act({ t: 'next' });
  },

  async 'day 3: closed unfinished'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.start();
    await run.act({ t: 'hint' });
    await run.solve();
    await run.act({ t: 'next' });
    await run.act({ t: 'guess', id: wrong(run.page().cry.answer) });

    run.at('2026-12-24T09:00:00Z');
    await run.open('A', { offline: true });
    await run.act({ t: 'card' });
    await run.start('A', 'no data');
    await run.practise('2026-12-23');
    run.online();
    await run.practise('2026-12-23');
    await run.open();
    await run.practise('2026-12-23');
    await run.resume();
    await run.act({ t: 'card' });
    TestBed.inject(I18nService).locale.set('de');
    await run.start('A', 'the old page is open, in German');
    await run.act({ t: 'hint' });

    run.at('2026-12-26T09:00:00Z');
    await run.open();
    await run.start('A', 'the old page is open, a day was missed');
    await run.practise('2026-12-24');
  },

  async 'a start that fails'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.start();
    await run.solve();

    run.at('2026-12-24T12:00:00Z');
    run.taken.add('pv-modes-daily:daybook');
    await run.start('A', 'the old page is open, another tab is booking');
    run.taken.clear();
    run.refused.add(DAILY);
    await run.start('A', 'the day cannot be booked');
    run.refused.clear();
    run.refused.add(RUN);
    await run.start('A', 'the page cannot be saved');
    run.refused.clear();
    await run.start('A', 'the day is booked, the page is missing');

    run.refused.add(RUN);
    await run.act({ t: 'hint' });
    await run.act({ t: 'hint' });
    run.refused.clear();
    await run.act({ t: 'hint' });
    await run.rush();
    await run.fill();

    await run.step('the finished page is lost', () => localStorage.removeItem(RUN));
    await run.open();
    await run.start('A', 'the day is over, the page is missing');
  },

  async 'a stored run without a day'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.start();
    await run.solve();
    // The service never writes one: a Daybook page without a day is a practice page, in memory only.
    await run.step('the stored page loses its day', () => {
      const raw = JSON.parse(localStorage.getItem(RUN)!) as { data: { day?: string } };
      delete raw.data.day;
      localStorage.setItem(RUN, JSON.stringify(raw));
    });
    run.at('2026-12-24T12:00:00Z');
    await run.open();
    await run.resume();
    await run.start();
  },

  async 'a tab that dies between two writes'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.deaths(
      'start',
      () => run.book().start(),
      () => run.start(),
    );
    await run.rush();
    const last = await run.nearly();
    const [unpaid] = await run.deaths('the last link', () => run.book().dispatch(last));

    // Filled but not paid, and the data is missing until the next day's page is asked for.
    await run.step('back to the first of these deaths', () => run.restore(unpaid!));
    run.at('2026-12-24T12:00:00Z');
    await run.open('A', { offline: true });
    run.online();
    await run.start('A', 'the old page is filled, but not paid');
    await run.act({ t: 'giveUp' });

    run.at('2026-12-25T12:00:00Z');
    const [, closed] = await run.deaths(
      'start over an open page',
      () => run.book().start(),
      () => run.start(),
    );

    // The archive already holds the closed page, but its run is still there and can be played.
    await run.step('back to the second of these deaths', () => run.restore(closed!));
    await run.open();
    await run.resume();
    await run.act({ t: 'next' });
    await run.rush();
    await run.solve();
  },

  async 'saves that do not fit together'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open();
    await run.start();
    await run.rush();
    const last = await run.nearly();
    run.refused.add(RUN);
    await run.act(last);
    run.refused.clear();
    await run.open();
    await run.act(last);
    await run.act({ t: 'next' });

    // The next day is booked, the finished page stays, and the archive no longer knows it.
    run.at('2026-12-24T12:00:00Z');
    run.refused.add(RUN);
    await run.start('A', 'the page cannot be saved');
    run.refused.clear();
    await run.step('the archive is lost', () => localStorage.removeItem(META));
    await run.open();
    await run.resume();
    await run.start();
  },

  async 'two tabs'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open('A');
    await run.open('B');
    await run.start('A');
    await run.start('B', 'the other tab has the page');
    await run.act({ t: 'hint' }, 'B');
    await run.act({ t: 'giveUp' }, 'A');
    await run.act({ t: 'hint' }, 'A');
    await run.hear();
    await run.rush('B');
    await run.fill('B');
    await run.act({ t: 'hint' }, 'A');
    await run.start('A', 'the other tab filled the page');

    run.at('2026-12-24T12:00:00Z');
    await run.start('B');
    await run.hear();
    await run.act({ t: 'hint' }, 'A');
    await run.practise(undefined, 'B');
    await run.solve('A');
    await run.hear();
    await run.act({ t: 'next' }, 'A');

    // B did not hear of that last step.
    run.at('2026-12-25T12:00:00Z');
    await run.start('B', 'the old page has moved on in the other tab');
    await run.act({ t: 'card' }, 'A');
    await run.step('the page is removed', () => localStorage.removeItem(RUN));
    await run.act({ t: 'hint' }, 'A');
    await run.refresh('B');
    await run.refresh('B');
  },

  async 'two tabs, and one only learns that the page is filled'(run) {
    run.at('2026-12-23T12:00:00Z');
    await run.open('A');
    await run.open('B');
    await run.start('B');
    await run.hear();
    await run.rush('B');
    await run.solve('B');
    await run.hear();
    await run.act({ t: 'next' }, 'B');
    await run.hear();

    // B saves the filled page and is gone before it is paid. A has not heard of it and pays.
    run.at('2026-12-24T12:00:00Z');
    await run.start('B');
    await run.hear();
    await run.rush('B');
    await run.dies(await run.nearly('B'), 'B');
    await run.start('A', 'the other tab died before the page was paid');
    await run.start('A', 'the page is paid');

    run.at('2026-12-25T12:00:00Z');
    await run.open('B');
    await run.start('B');
    await run.rush('B');
    await run.dies(await run.nearly('B'), 'B');
    await run.resume('A');
    await run.refresh('A');
    await run.resume('A');
    await run.open('A');
  },

  async 'two tabs at the same moment'(run) {
    const both = (what: string, act: (book: DaybookService) => Promise<unknown>) =>
      run.step(`A and B: ${what}`, () => Promise.all([act(run.book('A')), act(run.book('B'))]));
    run.at('2026-12-23T12:00:00Z');
    await run.open('A');
    await run.open('B');
    await both('start', (book) => book.start());
    await both('hint', (book) => book.dispatch({ t: 'hint' }));

    // Without the data a tab does not even look whether the other one is further.
    await run.open('B', { offline: true });
    await run.act({ t: 'hint' }, 'A');
    await run.act({ t: 'hint' }, 'B');
    await run.start('B', 'no data, but the page is there');
    await run.open('B');

    run.at('2026-12-24T12:00:00Z');
    await both('start over the open page', (book) => book.start());
    await run.hear();
  },
};

/** The page the save of v3.7.5 was taken from: one paid day, then a page in its third puzzle. */
async function playOldSave(run: Tracer): Promise<void> {
  run.at('2026-12-23T12:00:00Z');
  await run.open();
  await run.start();
  await run.fill();
  run.at('2026-12-24T12:00:00Z');
  await run.start();
  await run.act({ t: 'hint' });
  await run.act({ t: 'guess', id: wrong(run.page().dossier.answer) });
  await run.solve();
  await run.act({ t: 'next' });
  await run.act({ t: 'card' });
  await run.act({ t: 'guess', id: wrong(run.page().cry.answer, 1) });
  await run.solve();
  await run.act({ t: 'next' });
  await run.act({ t: 'check' });
}

describe('the saves of the Daybook', () => {
  let run: Tracer | null = null;

  const begin = (): Tracer => {
    run?.close();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    localStorage.clear();
    localStorage.setItem('pv:locale', 'en');
    run = new Tracer();
    return run;
  };
  const play = async (script: (run: Tracer) => Promise<void>): Promise<Step[]> => {
    const tracer = begin();
    await script(tracer);
    return JSON.parse(JSON.stringify(tracer.steps)) as Step[];
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    run?.close();
    run = null;
    Reflect.deleteProperty(navigator, 'locks');
  });

  it.runIf(UPDATE)('records them anew (GOLDEN_UPDATE=1)', { timeout: 120_000 }, async () => {
    const scripts: Record<string, readonly Step[]> = {};
    for (const [name, script] of Object.entries(SCRIPTS)) scripts[name] = await play(script);
    const note =
      'Generated by daybook.trace.spec.ts with GOLDEN_UPDATE=1 — do not edit by hand. The spec says what the fields mean.';
    await writeJson('daybook.trace.json', { note, scripts } satisfies TraceFile);

    if (oldSave.saves) return;
    const tracer = begin();
    await playOldSave(tracer);
    const saves = Object.entries(tracer.saves()).map(([slot, raw]) => [slot, JSON.parse(raw)]);
    await writeJson('daybook.run-v375.json', {
      note: 'Written by the Daybook of v3.7.5 — an old save, never to be recorded again.',
      now: '2026-12-24T12:00:00Z',
      saves: Object.fromEntries(saves),
    } satisfies OldSave);
  });

  describe.skipIf(UPDATE)('recorded', () => {
    it('has a recording of every script', () => {
      expect(Object.keys(expected.scripts ?? {})).toEqual(Object.keys(SCRIPTS));
    });

    it.each(Object.entries(SCRIPTS))('%s', async (name, script) => {
      const before = expected.scripts?.[name] ?? [];
      const now = await play(script);
      for (let i = 0; i < Math.max(now.length, before.length); i++) {
        const where = `"${name}", step ${i + 1}: ${now[i]?.do ?? before[i]?.do}`;
        expect(now[i], where).toEqual(before[i]);
        // Also the order of the fields in a new value.
        expect(JSON.stringify(now[i]), where).toBe(JSON.stringify(before[i]));
      }
    });
  });

  describe.skipIf(UPDATE)('a page saved by v3.7.5', () => {
    /** A browser that holds that save. */
    const load = async (now = oldSave.now!): Promise<Tracer> => {
      const tracer = begin();
      tracer.at(now);
      tracer.restore(
        Object.fromEntries(
          Object.entries(oldSave.saves!).map(([slot, value]) => [slot, JSON.stringify(value)]),
        ),
      );
      await tracer.open();
      return tracer;
    };
    const saved = (slot: string) =>
      (JSON.parse(localStorage.getItem(`pv:${slot}`)!) as { data: unknown }).data;

    it('is loaded as it is, and nothing is written', async () => {
      const tracer = await load();
      const stored = oldSave.saves![RUN] as { data: { state: DaybookState } };
      expect(tracer.page()).toEqual(stored.data.state);
      expect(tracer.page()).toMatchObject({ date: '2026-12-24', step: 2, screen: 'solve' });
      expect(tracer.book().resumePuzzle()).toBe(3);
      expect(tracer.book().meta()).toMatchObject({ pages: 1, streak: 1 });
      expect(await tracer.book().start()).toBe('started');
      expect(tracer.page()).toEqual(stored.data.state);
      const raw = Object.values(tracer.saves());
      expect(raw).toEqual(Object.values(oldSave.saves!).map((value) => JSON.stringify(value)));
    });

    it('goes on to its end and is paid once', async () => {
      const tracer = await load();
      const { rev } = tracer.page();
      await tracer.solve();
      expect(tracer.page().rev).toBeGreaterThan(rev);
      await tracer.open();
      await tracer.fill();
      await tracer.open();
      const [entry, first] = tracer.book().meta().history;
      expect(first).toEqual({ day: '2026-12-23', scores: [100, 100, 100, 100], complete: true });
      expect(entry).toMatchObject({ day: '2026-12-24', complete: true });
      expect(entry!.scores.slice(0, 2)).toEqual([80, 40]);
      expect(entry!.scores[3]).toBe(100);
      expect(tracer.book().meta()).toMatchObject({ pages: 2, streak: 2, best: 2, perfect: 1 });
      const points = entry!.scores.reduce((a, b) => a + b, 0);
      expect(saved('modes:daybook:daily')).toMatchObject({
        key: '2026-12-24',
        result: points,
        finished: true,
        days: 2,
      });
      expect(saved('modes:coins')).toMatchObject({ day: '2026-12-24' });
      expect(saved('progress:journal')).toMatchObject({
        days: [{ d: '2026-12-23' }, { d: '2026-12-24', acts: ['daybook'] }],
      });
    });

    it('is closed with its points when the next day starts', async () => {
      const tracer = await load('2026-12-25T12:00:00Z');
      expect(tracer.book().staleDay()).toBe('2026-12-24');
      const coins = saved('modes:coins');
      expect(await tracer.book().start()).toBe('started');
      expect(tracer.page()).toMatchObject({ date: '2026-12-25', rev: 0 });
      expect(tracer.book().meta().history[0]).toEqual({
        day: '2026-12-24',
        scores: [80, 40, 0, 0],
        complete: false,
      });
      expect(saved('modes:coins')).toEqual(coins);
    });
  });
});
