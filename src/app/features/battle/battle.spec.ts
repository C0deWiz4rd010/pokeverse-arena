import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import { SPECIES_NAMES_DE_LOADER } from '../../core/api/species-names';
import { GERMAN_BUNDLE_LOADER, I18nService } from '../../core/i18n/i18n.service';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { HapticsService } from '../../core/haptics/haptics.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { dailyMatchup, dailyKey } from '../../game/daily/daily';
import type { Battler, BattleMove } from '../../game/engine';
import { PokedexService } from '../pokedex/pokedex.service';
import { BattleComponent } from './battle';
import { BattleFxComponent } from './pixi/battle-fx';
import { appStore } from '../../core/storage/envelope-store';
import { readJournal } from '../../game/progress/store';

/**
 * Longer than any turn takes to play. Not `runAllTimersAsync`: spec files share one window, and an
 * endless animation left over from another file would keep it from ever finishing.
 */
const PLAYED_MS = 60_000;

@Component({ selector: 'pv-battle-fx', template: '' })
class StubFx {
  cast(): void {}
  impact(): void {}
  chip(): void {}
  setTimeScale(): void {}
}

const tackle: BattleMove = {
  name: 'Tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
};

const mon = (id: number, name: string, stats: Partial<Battler['stats']>, moves = [tackle]) =>
  ({
    id,
    name,
    level: 50,
    types: ['normal'],
    stats: {
      hp: 200,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
      ...stats,
    },
    moves,
    sprite: `${name}.png`,
  }) as Battler;

const bruiser = (id: number, moves = [tackle]) =>
  mon(id, `bruiser-${id}`, { hp: 400, attack: 300, speed: 200 }, moves);
const frail = (id: number) => mon(id, `frail-${id}`, { hp: 20, defense: 1, speed: 1 });
const slayer = (id: number) =>
  mon(id, `slayer-${id}`, { hp: 400, attack: 400, speed: 300, defense: 400 });
const wall = (id: number, moves = [tackle]) =>
  mon(id, `wall-${id}`, { hp: 2000, defense: 1000, 'special-defense': 1000, speed: 1 }, moves);

type Internals = {
  phase: () => string;
  mode: () => string;
  error: () => string | null;
  busy: () => boolean;
  winner: () => 0 | 1 | null;
  log: () => { text: string; tone?: string; params?: readonly (string | number)[] }[];
  skipping: () => boolean;
  resultAnnouncement: () => string;
  playerInput: () => string;
  playerHp: () => number;
  oppHp: () => number;
  struggling: () => boolean;
  blockedMoves: () => boolean[];
  weather: () => string;
  speed: () => number;
  start: () => Promise<void>;
  surpriseMe: () => Promise<void>;
  startDaily: () => Promise<void>;
  useMove: (i: number) => Promise<void>;
  rematch: () => void;
  newBattle: () => void;
  shareDaily: () => Promise<void>;
  setPlayerInput: (e: Event) => void;
  cycleSpeed: () => void;
};

describe('BattleComponent', () => {
  let fixture: ComponentFixture<BattleComponent>;
  let build: Mock<(id: string | number, level?: number) => Promise<Battler>>;
  let roster: (id: number) => Battler;
  let toast: ReturnType<typeof vi.fn>;
  let play: Mock<(name: string) => void>;
  let randomIds: number[];

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    play = vi.fn<(name: string) => void>();
    randomIds = [11, 22, 33, 44];
    roster = (id) => (id % 2 === 0 ? wall(id) : bruiser(id));
    build = vi.fn((id: string | number) => {
      if (id === 'missingno') return Promise.reject(new Error('404'));
      return Promise.resolve(roster(Number(id)));
    });
    toast = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play, impact: () => {} } },
        {
          provide: GERMAN_BUNDLE_LOADER,
          useValue: () => Promise.resolve({ DE: {}, DE_PATTERNS: [] }),
        },
        {
          provide: SPECIES_NAMES_DE_LOADER,
          useValue: () =>
            Promise.resolve({
              de: ['Bisasam', 'Bisaknosp', 'Glurak'],
              slugs: ['bulbasaur', 'ivysaur', 'charizard'],
              moves: { flamethrower: 'Flammenwurf' },
              abilities: {},
            }),
        },
        { provide: HapticsService, useValue: { fire: () => {}, reducedMotion: () => false } },
        { provide: ToastService, useValue: { show: toast } },
        {
          provide: BattlerFactory,
          useValue: {
            buildBattler: build,
            randomId: (exclude?: number) => {
              const id = randomIds.shift() ?? 99;
              return id === exclude ? id + 1 : id;
            },
          },
        },
        {
          provide: PokedexService,
          useValue: {
            names: signal(['bulbasaur', 'ivysaur']),
            entries: signal([]),
            ensureLoaded: () => Promise.resolve(),
          },
        },
      ],
    });
    TestBed.overrideComponent(BattleComponent, {
      remove: { imports: [BattleFxComponent] },
      add: { imports: [StubFx] },
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const stubNav = (props: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(props))
      Object.defineProperty(navigator, k, { value: v, configurable: true });
  };

  function mount(daily?: string): Internals {
    fixture = TestBed.createComponent(BattleComponent);
    if (daily !== undefined) fixture.componentRef.setInput('daily', daily);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as Internals;
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const press = (key: string, init: KeyboardEventInit = {}) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    fixture.detectChanges();
  };
  const logText = (c: Internals) => c.log().map((l) => l.text);

  async function fightToTheEnd(c: Internals): Promise<void> {
    let guard = 0;
    while (c.phase() === 'fighting' && guard++ < 60) {
      press('1');
      await settle();
    }
  }

  it('starts in setup with the name autocomplete and the daily card', () => {
    const c = mount();
    expect(c.phase()).toBe('setup');
    expect(el().querySelectorAll('#dex-names option')).toHaveLength(2);
    const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
    expect(el().querySelector('.daily')!.textContent).toContain(day.format(new Date(dailyKey())));
    expect(el().querySelector('.daily-hint')).not.toBeNull();
  });

  it('fights the typed Pokémon (trimmed, lower-cased) against a different random foe', async () => {
    const c = mount();
    const input = el().querySelector<HTMLInputElement>('input[type=text]')!;
    input.value = '  PIKACHU  ';
    c.setPlayerInput({ target: input } as unknown as Event);
    expect(c.playerInput()).toBe('  PIKACHU  ');
    roster = (id) => bruiser(id);
    build.mockImplementation((id: string | number) =>
      Promise.resolve(bruiser(typeof id === 'number' ? id : 25)),
    );
    await c.start();
    expect(build.mock.calls[0]![0]).toBe('pikachu');
    expect(c.phase()).toBe('fighting');
    expect(c.mode()).toBe('free');
    fixture.detectChanges();
    const text = logText(c);
    expect(text[0]).toBe('A wild Bruiser 11 appeared!');
    expect(text[1]).toBe('Go, Bruiser 25!');
    expect(el().querySelectorAll('pv-move-button')).toHaveLength(1);
  });

  it('a blank name rolls a random fighter; Surprise me clears the field first', async () => {
    const c = mount();
    await c.start();
    expect(build.mock.calls[0]![0]).toBe(11);
    expect(build.mock.calls[1]![0]).toBe(22);

    c.newBattle();
    fixture.detectChanges();
    el().querySelector<HTMLInputElement>('input[type=text]')!.value = 'mew';
    c.setPlayerInput({ target: el().querySelector('input[type=text]') } as unknown as Event);
    await c.surpriseMe();
    expect(c.playerInput()).toBe('');
    expect(c.phase()).toBe('fighting');
  });

  it('reports an unknown Pokémon and stays in setup', async () => {
    const c = mount();
    const input = el().querySelector<HTMLInputElement>('input[type=text]')!;
    input.value = 'missingno';
    c.setPlayerInput({ target: input } as unknown as Event);
    await c.start();
    expect(c.phase()).toBe('setup');
    expect(c.error()).toContain('Could not load');
    fixture.detectChanges();
    expect(el().querySelector('.err')!.getAttribute('role')).toBe('alert');
  });

  it('plays turns by key, locks input while busy and ignores modifier keys', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : wall(id));
    const c = mount();
    await c.start();
    const before = c.oppHp();
    press('1', { ctrlKey: true });
    expect(c.busy()).toBe(false);
    press('1');
    expect(c.busy()).toBe(true);
    press('1'); // ignored: busy
    await settle();
    expect(c.busy()).toBe(false);
    expect(c.oppHp()).toBeLessThan(before);
    expect(logText(c)).toContain('Bruiser 11 used Tackle!');
  });

  it('keys do nothing outside a fight', () => {
    const c = mount();
    press('1');
    expect(c.busy()).toBe(false);
    expect(c.phase()).toBe('setup');
  });

  it('a win shows the result and lets you rematch or start over', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : frail(id));
    const c = mount();
    await c.start();
    await fightToTheEnd(c);
    expect(c.phase()).toBe('done');
    expect(c.winner()).toBe(0);
    expect(logText(c)).toContain('You won the battle!');
    expect(el().querySelector('.result.win')).not.toBeNull();

    c.rematch();
    expect(c.phase()).toBe('fighting');
    expect(c.winner()).toBeNull();
    expect(c.playerHp()).toBeGreaterThan(0);
    expect(logText(c)[0]).toContain('appeared');

    c.newBattle();
    expect(c.phase()).toBe('setup');
    expect(c.log()).toEqual([]);
    c.rematch(); // nobody left to rematch
    expect(c.phase()).toBe('setup');
  });

  it('a loss reports the defeat', async () => {
    roster = (id) => (id === 11 ? frail(id) : slayer(id));
    const c = mount();
    await c.start();
    await fightToTheEnd(c);
    expect(c.winner()).toBe(1);
    expect(logText(c)).toContain('You were defeated…');
    expect(el().querySelector('.result.loss')).not.toBeNull();
  });

  it('shows Struggle when every move is out of PP and blocks the empty move key', async () => {
    const onePp: BattleMove = { ...tackle, pp: 1 };
    roster = (id) => (id === 11 ? bruiser(id, [onePp]) : wall(id));
    const c = mount();
    await c.start();
    expect(c.blockedMoves()).toEqual([false]);
    press('1');
    await settle();
    expect(c.blockedMoves()).toEqual([true]);
    expect(c.struggling()).toBe(true);
    const struggle = el().querySelector<HTMLButtonElement>('.struggle')!;
    expect(struggle).not.toBeNull();
    struggle.click();
    await settle();
    expect(logText(c).filter((t) => t.includes('Bruiser 11 used')).length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('shows the remaining PP on each move and keeps the pressed move focusable', async () => {
    const fivePp: BattleMove = { ...tackle, pp: 5 };
    roster = (id) => (id === 11 ? bruiser(id, [fivePp]) : wall(id));
    const c = mount();
    await c.start();
    fixture.detectChanges();
    const pp = () => el().querySelector('pv-move-button .stat.pp')!.textContent;
    expect(pp()).toContain('PP 5/5');
    press('1');
    fixture.detectChanges();
    expect(c.busy()).toBe(true);
    // Busy only dims the moves; the button is not disabled, so focus is not lost.
    expect(el().querySelector<HTMLButtonElement>('pv-move-button button.mv')!.disabled).toBe(false);
    expect(el().querySelector('.moves')!.getAttribute('aria-busy')).toBe('true');
    await settle();
    expect(pp()).toContain('PP 4/5');
  });

  it('Space skips the turn that is playing; the Skip chip appears only meanwhile', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : wall(id));
    const c = mount();
    await c.start();
    fixture.detectChanges();
    expect(el().querySelector('.skip-chip')).toBeNull();
    const before = c.oppHp();
    press('1');
    fixture.detectChanges();
    expect(el().querySelector('.skip-chip')).not.toBeNull();
    play.mockClear();
    press(' ');
    await settle();
    expect(c.busy()).toBe(false);
    expect(c.skipping()).toBe(false);
    expect(c.oppHp()).toBeLessThan(before);
    expect(play).not.toHaveBeenCalled();
    expect(el().querySelector('.skip-chip')).toBeNull();
  });

  it('marks each turn in the log and names the HP meters', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : wall(id));
    const c = mount();
    await c.start();
    press('1');
    await settle();
    expect(c.log().some((l) => l.tone === 'turn' && l.params?.[0] === 1)).toBe(true);
    expect(el().querySelector('.log-lines [data-tone=turn]')!.textContent).toContain('Turn 1');
    const bars = [...el().querySelectorAll('.hpbar[role=progressbar]')];
    expect(bars[0]!.getAttribute('aria-label')).toBe('Wall 22 HP');
    expect(bars[0]!.getAttribute('aria-valuetext')).toMatch(/^\d+ of 2000 HP$/);
    expect(Number.isInteger(Number(bars[0]!.getAttribute('aria-valuenow')))).toBe(true);
  });

  it('announces the outcome in a live region', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : frail(id));
    const c = mount();
    await c.start();
    expect(c.resultAnnouncement()).toBe('');
    await fightToTheEnd(c);
    expect(c.resultAnnouncement()).toBe('Victory!');
    expect(el().querySelector('.sr-only[role=status]')!.textContent).toContain('Victory!');
  });

  it('reads a turn out once, when it has played: the log itself is not live', async () => {
    roster = (id) => wall(id);
    const c = mount();
    await c.start();
    await settle();
    press('1');
    await settle();
    const status = el().querySelector('.sr-only[role=status]')!;
    expect(status.textContent).toContain('used Tackle!');
    expect(status.textContent).not.toContain('appeared');
    expect(el().querySelector('.log')!.getAttribute('aria-live')).toBeNull();
  });

  it('the verdict is announced once, not repeated by the last log line', async () => {
    roster = (id) => (id === 11 ? bruiser(id) : frail(id));
    const c = mount();
    await c.start();
    await fightToTheEnd(c);
    const said = el().querySelector('.sr-only[role=status]')!.textContent!;
    expect(said).toContain('Victory!');
    expect(said).not.toContain('You won the battle!');
  });

  it('accepts and suggests German names in the German UI', async () => {
    vi.useRealTimers();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    const c = mount();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        [...el().querySelectorAll<HTMLOptionElement>('#dex-names option')].map((o) => o.value),
      ).toEqual(['Bisasam', 'Bisaknosp']);
    });
    const input = el().querySelector<HTMLInputElement>('input[type=text]')!;
    input.value = 'Glurak';
    c.setPlayerInput({ target: input } as unknown as Event);
    void c.start();
    await vi.waitFor(() => expect(build.mock.calls[0]?.[0]).toBe('charizard'));
  });

  it('cycles and persists the playback speed', () => {
    const c = mount();
    c.cycleSpeed();
    expect(c.speed()).toBe(2);
    expect(localStorage.getItem('pv:battle:speed')).toContain('2');
  });

  describe('battle diary', () => {
    const modes = () => readJournal(appStore).modes;

    it('counts a quick battle the moment it is decided, and its rematch as a new one', async () => {
      roster = (id) => (id === 11 ? bruiser(id) : frail(id));
      const c = mount();
      await c.start();
      press('1');
      expect(c.phase()).toBe('fighting'); // the last turn is still playing
      expect(modes()).toEqual({ quick: { n: 1, w: 1 } });
      await settle();
      expect(readJournal(appStore).recent).toMatchObject([
        { m: 'quick', won: true, turns: 1, used: [11], foes: [22] },
      ]);
      c.rematch();
      await fightToTheEnd(c);
      expect(modes()).toEqual({ quick: { n: 2, w: 2 } });
    });

    it('counts the daily battle once a day, however often it is replayed', async () => {
      const m = dailyMatchup(dailyKey());
      roster = (id) => (id === m.playerId ? frail(id) : slayer(id));
      const c = mount();
      await c.startDaily();
      await fightToTheEnd(c);
      expect(modes()).toEqual({ daily: { n: 1, w: 0 } });
      c.rematch();
      await fightToTheEnd(c);
      // The setup page offers a replay of today's battle, too.
      c.newBattle();
      await c.startDaily();
      await fightToTheEnd(c);
      expect(c.phase()).toBe('done');
      expect(modes()).toEqual({ daily: { n: 1, w: 0 } });
    });

    it('counts a daily battle that was left and then fought to the end', async () => {
      const m = dailyMatchup(dailyKey());
      roster = (id) => (id === m.playerId ? bruiser(id) : frail(id));
      await mount().startDaily();
      fixture.destroy();
      const c = mount();
      await c.startDaily();
      // For the streak the attempt that was left is a loss; the diary has seen nothing yet.
      expect(localStorage.getItem('pv:daily:record')).toContain('"plays":1');
      expect(modes()).toEqual({});
      await fightToTheEnd(c);
      expect(modes()).toEqual({ daily: { n: 1, w: 1 } });
      c.newBattle();
      await c.startDaily();
      await fightToTheEnd(c);
      expect(modes()).toEqual({ daily: { n: 1, w: 1 } });
    });

    it('books a daily battle that ends after midnight on its own day', async () => {
      vi.setSystemTime(new Date('2026-12-23T23:59:00Z'));
      const c = mount();
      roster = (id) =>
        id === dailyMatchup('2026-12-23').playerId || id === dailyMatchup('2026-12-24').playerId
          ? bruiser(id)
          : frail(id);
      await c.startDaily();
      vi.setSystemTime(new Date('2026-12-24T00:01:00Z'));
      await fightToTheEnd(c);
      expect(readJournal(appStore).days.map((d) => d.d)).toEqual(['2026-12-23']);
      // So the battle of the new day still counts.
      c.newBattle();
      await c.startDaily();
      await fightToTheEnd(c);
      expect(modes()).toMatchObject({ daily: { n: 2 } });
    });
  });

  describe('daily challenge', () => {
    const m = dailyMatchup(dailyKey());

    it('loads the seeded matchup and feeds the streak on the first win', async () => {
      roster = (id) => (id === m.playerId ? bruiser(id) : frail(id));
      const c = mount();
      await c.startDaily();
      expect(c.mode()).toBe('daily');
      expect(build).toHaveBeenCalledWith(m.playerId, m.level);
      expect(build).toHaveBeenCalledWith(m.opponentId, m.level);
      await fightToTheEnd(c);
      expect(c.winner()).toBe(0);
      expect(toast).toHaveBeenCalledTimes(1);
      expect((toast.mock.calls[0]![0] as { title: string }).title).toContain('streak');

      // A retry replays the exact same seeded battle but no longer counts.
      c.rematch();
      expect(c.mode()).toBe('daily');
      await fightToTheEnd(c);
      expect(toast).toHaveBeenCalledTimes(1);
    });

    it('a loss is recorded as the day’s counted attempt', async () => {
      roster = (id) => (id === m.playerId ? frail(id) : slayer(id));
      const c = mount();
      await c.startDaily();
      await fightToTheEnd(c);
      expect(c.winner()).toBe(1);
      fixture.detectChanges();
      expect(toast).not.toHaveBeenCalled();
      expect(localStorage.getItem('pv:daily:record')).toContain('"plays":1');
    });

    it('a rematch after midnight does not count for the new day', async () => {
      roster = (id) => (id === m.playerId ? frail(id) : slayer(id));
      const c = mount();
      await c.startDaily();
      await fightToTheEnd(c);
      const record = localStorage.getItem('pv:daily:record');
      expect(record).toContain('"plays":1');

      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
      c.rematch();
      await fightToTheEnd(c);
      expect(c.phase()).toBe('done');
      expect(localStorage.getItem('pv:daily:record')).toBe(record);
    });

    it('leaving while the challengers load does not spend the attempt', async () => {
      roster = (id) => bruiser(id);
      const c = mount();
      const started = c.startDaily();
      fixture.destroy();
      await started;
      expect(c.phase()).toBe('loading');
      expect(localStorage.getItem('pv:daily:pending')).toBeNull();
    });

    it('a deep link (?daily=1) starts the challenge by itself', async () => {
      roster = (id) => bruiser(id);
      const c = mount('1');
      await vi.advanceTimersByTimeAsync(PLAYED_MS);
      expect(c.mode()).toBe('daily');
      expect(c.phase()).toBe('fighting');
    });

    it('any other daily value does not auto-start', () => {
      const c = mount('0');
      expect(c.phase()).toBe('setup');
    });

    it('falls back to free mode with an error when a challenger fails to load', async () => {
      build.mockRejectedValue(new Error('offline'));
      const c = mount();
      await c.startDaily();
      expect(c.mode()).toBe('free');
      expect(c.phase()).toBe('setup');
      expect(c.error()).toContain('Could not load today');
    });

    async function finishedDaily(): Promise<Internals> {
      roster = (id) => (id === m.playerId ? bruiser(id) : frail(id));
      const c = mount();
      await c.startDaily();
      await fightToTheEnd(c);
      toast.mockClear();
      return c;
    }

    it('shares through the native share sheet when available', async () => {
      const share = vi.fn(() => Promise.resolve());
      stubNav({ share });
      const c = await finishedDaily();
      await c.shareDaily();
      expect(share).toHaveBeenCalledTimes(1);
      const text = (share.mock.calls[0] as unknown as [{ text: string }])[0].text;
      expect(text).toContain(`PokéVerse Daily`);
      expect(text).toContain('Won in');
      expect(toast).not.toHaveBeenCalled();
    });

    it('copies the result when sharing is unavailable', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      stubNav({ clipboard: { writeText } });
      const c = await finishedDaily();
      await c.shareDaily();
      expect(writeText).toHaveBeenCalledTimes(1);
      expect((toast.mock.calls[0]![0] as { title: string }).title).toContain('copied');
    });

    it('falls back to the clipboard when the share sheet is dismissed', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      stubNav({ share: () => Promise.reject(new Error('abort')), clipboard: { writeText } });
      const c = await finishedDaily();
      await c.shareDaily();
      expect(writeText).toHaveBeenCalled();
    });

    it('says so when neither sharing nor copying works', async () => {
      stubNav({ clipboard: { writeText: () => Promise.reject(new Error('no')) } });
      const c = await finishedDaily();
      await c.shareDaily();
      expect((toast.mock.calls[0]![0] as { title: string }).title).toContain('Could not copy');
    });
  });
});
