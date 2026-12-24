import { Component } from '@angular/core';
import { DeferBlockState, TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { SfxService } from '../../../core/audio/sfx.service';
import { HapticsService } from '../../../core/haptics/haptics.service';
import type { Battler, BattleMove } from '../../../game/engine';
import {
  makeTrainer,
  type BracketMatch,
  type MatchOutcome,
  type PlayerMatchSetup,
} from '../../../game/tournament';
import { BattleFxComponent } from '../../battle/pixi/battle-fx';
import { COACH_RUNNER } from '../../battle/coach/coach-card';
import { TournamentMatchComponent } from './tournament-match';
import { appStore } from '../../../core/storage/envelope-store';
import { HeavyAssetPolicy } from '../../../core/update/heavy-assets';
import { readJournal } from '../../../game/progress/store';

/**
 * Longer than any turn takes to play. Not `runAllTimersAsync`: spec files share one window, and an
 * endless animation left over from another file would keep it from ever finishing.
 */
const PLAYED_MS = 60_000;

/** PixiJS cannot run in jsdom — a no-op layer with the same selector replaces it. */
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
const uTurn: BattleMove = {
  name: 'U-turn',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
  pivot: true,
};

const mon = (
  name: string,
  o: Partial<Omit<Battler, 'stats'>> & { stats?: Partial<Battler['stats']> } = {},
): Battler => {
  const { stats, ...rest } = o;
  return {
    id: name.length * 100 + name.charCodeAt(0),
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
    moves: [tackle],
    sprite: `${name}.png`,
    ...rest,
  };
};

/** Hits first and hard, survives the foe's pokes. */
const bruiser = (name: string, o: Partial<Battler> = {}): Battler =>
  mon(name, { stats: { hp: 400, attack: 300, speed: 200 }, ...o });
/** Falls over to a single hit. */
const frail = (name: string, o: Partial<Battler> = {}): Battler =>
  mon(name, { stats: { hp: 20, defense: 1, speed: 1 }, ...o });
/** Hits first and kills a frail mon in one hit. */
const slayer = (name: string): Battler =>
  mon(name, { stats: { hp: 400, attack: 400, speed: 300, defense: 400 } });
/** Soaks up everything without dying. */
const wall = (name: string, o: Partial<Battler> = {}): Battler =>
  mon(name, { stats: { hp: 2000, defense: 1000, 'special-defense': 1000, speed: 1 }, ...o });

function setupFor(
  playerTeam: Battler[],
  foeTeam: Battler[],
  extra: Partial<PlayerMatchSetup> = {},
): PlayerMatchSetup {
  const player = makeTrainer(0, true, playerTeam);
  const foe = makeTrainer(1, false, foeTeam);
  const match: BracketMatch = {
    id: 'm-test',
    round: 'r16',
    slot: 0,
    a: player,
    b: foe,
    winner: null,
    played: false,
  };
  return { match, round: 'r16', player, foe, playerTeam, foeTeam, ...extra };
}

type Internals = {
  busy: () => boolean;
  done: () => boolean;
  awaitingSwitch: () => boolean;
  pivoting: () => boolean;
  switchOpen: () => boolean;
  pivotMove: () => number | null;
  skipping: () => boolean;
  announcement: () => string;
  teraArmed: () => boolean;
  canTera: () => boolean;
  canSwitch: () => boolean;
  struggling: () => boolean;
  foeQuip: () => string | null;
  playerWon: () => boolean;
  speed: () => number;
  log: () => { text: string; tone?: string; params?: readonly (string | number)[] }[];
  pHp: () => number;
  fHp: () => number;
  moveSlots: () => { pp: number; maxPp: number | null; locked: boolean }[];
  playerTray: () => { index: number; active: boolean; fainted: boolean; switchable: boolean }[];
  ruleBanner: () => string | null;
  useMove: (i: number) => Promise<void>;
  onTraySelect: (side: 0 | 1, i: number) => Promise<void>;
  toggleSwitch: () => void;
  toggleTera: () => void;
  cycleSpeed: () => void;
  continue: () => void;
  syncSide: (side: 0 | 1) => void;
};

describe('TournamentMatchComponent', () => {
  let fixture: ComponentFixture<TournamentMatchComponent>;
  let outcomes: MatchOutcome[];
  let play: Mock<(name: string) => void>;

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers();
    outcomes = [];
    play = vi.fn<(name: string) => void>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play, impact: () => {} } },
        { provide: HapticsService, useValue: { fire: () => {}, reducedMotion: () => false } },
        // The search itself has its own specs.
        { provide: COACH_RUNNER, useValue: () => () => {} },
      ],
    });
    TestBed.overrideComponent(TournamentMatchComponent, {
      remove: { imports: [BattleFxComponent] },
      add: { imports: [StubFx] },
    });
    // The `@defer` block of the background needs it.
    await TestBed.compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function mount(setup: PlayerMatchSetup): Internals {
    fixture = TestBed.createComponent(TournamentMatchComponent);
    fixture.componentRef.setInput('setup', setup);
    fixture.componentInstance.finished.subscribe((o) => outcomes.push(o));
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

  /** Keep firing move 1 until the match is over. */
  async function fightToTheEnd(c: Internals): Promise<void> {
    let guard = 0;
    while (!c.done() && guard++ < 60) {
      press('1');
      await settle();
    }
  }

  it('opens with the intro log and both trays', () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [frail('Gamma')]));
    const text = logText(c);
    expect(text[0]).toContain('wants to battle!');
    expect(text).toContain('Go, Alpha!');
    expect(text.some((t) => t.includes('sent out Gamma'))).toBe(true);
    expect(el().querySelectorAll('.tray .ball')).toHaveLength(3);
    expect(el().querySelectorAll('pv-move-button')).toHaveLength(1);
    expect(c.moveSlots()).toEqual([
      { move: tackle, pp: Infinity, maxPp: null, locked: false, repeated: false },
    ]);
    expect(c.canSwitch()).toBe(true);
    expect(c.canTera()).toBe(true);
  });

  it('reads a turn out once, when it has played: the log itself is not live', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [bruiser('Gamma')]));
    await settle();
    press('1');
    await settle();
    const status = el().querySelector('.sr-only[role=status]')!;
    expect(status.textContent).toContain('used Tackle!');
    expect(status.textContent).not.toContain('wants to battle');
    expect(el().querySelector('.log')!.getAttribute('aria-live')).toBeNull();
    expect(c.log().length).toBeGreaterThan(0);
  });

  it('banners the special rules of the mode', () => {
    expect(
      mount(setupFor([bruiser('A')], [frail('B')], { rules: { inverse: true } })).ruleBanner(),
    ).toContain('Inverse');
    fixture.destroy();
    expect(
      mount(
        setupFor([bruiser('A')], [frail('B')], { rules: { weatherBoostType: 'fire' } }),
      ).ruleBanner(),
    ).toContain('Fire-type moves are boosted');
    fixture.destroy();
    expect(mount(setupFor([bruiser('A')], [frail('B')])).ruleBanner()).toBeNull();
  });

  it('a number key plays the move: log, damage and the busy lock', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    const foeFull = c.fHp();
    press('1');
    expect(c.busy()).toBe(true);
    press('1'); // ignored while busy
    await settle();
    expect(c.busy()).toBe(false);
    expect(logText(c)).toContain('Alpha used Tackle!');
    expect(c.fHp()).toBeLessThan(foeFull);
  });

  it('ignores modifier shortcuts and unrelated keys', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    press('1', { ctrlKey: true });
    press('x');
    press('9');
    await settle();
    expect(logText(c).some((t) => t.includes('used'))).toBe(false);
  });

  it('wins a match, shows the victory card and emits the outcome with remaining HP', async () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [frail('Gamma')]));
    await fightToTheEnd(c);
    expect(c.done()).toBe(true);
    expect(c.playerWon()).toBe(true);
    expect(logText(c)).toContain('Match won!');
    expect(el().querySelector('.result.win')).not.toBeNull();

    el().querySelector<HTMLButtonElement>('.continue')!.click();
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]!.playerWon).toBe(true);
    expect(outcomes[0]!.playerFinalHp).toHaveLength(2);
    expect(outcomes[0]!.playerFinalHp[0]).toBeGreaterThan(0);

    press('1'); // a finished match ignores keys
    expect(c.busy()).toBe(false);
  });

  it('loses a match and reports it', async () => {
    const c = mount(setupFor([frail('Fragile')], [slayer('Slayer')]));
    await fightToTheEnd(c);
    expect(c.done()).toBe(true);
    expect(c.playerWon()).toBe(false);
    expect(logText(c)).toContain('You were knocked out…');
    expect(el().querySelector('.result.win')).toBeNull();
    // Only a host with a bracket sends the player "back to bracket".
    const back = () => el().querySelector('.continue')!.textContent!.trim();
    expect(back()).toBe('Continue');
    fixture.componentRef.setInput('backLabel', 'Back to bracket');
    fixture.detectChanges();
    expect(back()).toBe('Back to bracket');
    c.continue();
    // The foe's final HP is reported too (real KO counts in league standings).
    expect(outcomes).toEqual([{ playerWon: false, playerFinalHp: [0], foeFinalHp: [400] }]);
  });

  describe('battle diary', () => {
    const diary = () => readJournal(appStore);

    it('counts a win once, for the mode of the host, before the last turn has played', async () => {
      const c = mount(
        setupFor(
          [bruiser('Alpha', { id: 6 }), bruiser('Beta', { id: 9 })],
          [frail('Gamma', { id: 25 })],
        ),
      );
      fixture.componentRef.setInput('diaryMode', 'spire');
      press('1');
      expect(c.done()).toBe(false);
      expect(diary().modes).toEqual({ spire: { n: 1, w: 1 } });
      await settle();
      c.continue();
      expect(diary().modes).toEqual({ spire: { n: 1, w: 1 } });
      // Beta stayed on the bench.
      expect(diary().recent).toMatchObject([
        { m: 'spire', won: true, turns: 1, used: [6], foes: [25] },
      ]);
    });

    it('lists everyone who was on the field, and nobody else', async () => {
      const c = mount(
        setupFor(
          [
            frail('Fragile', { id: 1 }),
            { ...slayer('Slayer'), id: 2 },
            frail('Benched', { id: 3 }),
          ],
          [
            mon('Gamma', { id: 25, stats: { attack: 400, speed: 100, hp: 20, defense: 1 } }),
            frail('Delta', { id: 26 }),
          ],
        ),
      );
      press('1'); // Fragile falls first
      await settle();
      expect(c.awaitingSwitch()).toBe(true);
      expect(diary().recent).toEqual([]);
      await Promise.all([c.onTraySelect(0, 1), settle()]);
      await fightToTheEnd(c);
      expect(c.playerWon()).toBe(true);
      expect(diary().recent).toHaveLength(1);
      expect(diary().recent[0]).toMatchObject({ m: 'tournament', used: [1, 2], foes: [25, 26] });
    });

    it('counts a loss, but not a fight that was left', async () => {
      mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
      press('1');
      await settle();
      fixture.destroy();
      expect(diary().modes).toEqual({});

      const c = mount(setupFor([frail('Fragile')], [slayer('Slayer')]));
      await fightToTheEnd(c);
      expect(diary().modes).toEqual({ tournament: { n: 1, w: 0 } });
    });
  });

  it('settles the result exactly once, as soon as the battle ends', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [frail('Gamma')]));
    const settled: MatchOutcome[] = [];
    fixture.componentInstance.settled.subscribe((o) => settled.push(o));
    press('1');
    // Already there while the last turn is still playing: leaving now must not lose the win.
    expect(c.done()).toBe(false);
    expect(settled).toHaveLength(1);
    expect(settled[0]!.playerWon).toBe(true);
    await settle();
    expect(outcomes).toHaveLength(0);
    c.continue();
    expect(settled).toHaveLength(1);
    expect(outcomes).toEqual(settled);
  });

  it('keeps replacing a CPU Pokémon that faints to hazards on the way in', async () => {
    const spikes: BattleMove = {
      name: 'Spikes',
      type: 'ground',
      power: 0,
      accuracy: 0,
      damageClass: 'status',
      setsHazard: 'spikes',
    };
    const c = mount(
      setupFor(
        [slayer('Slayer')].map((m) => ({ ...m, moves: [spikes, tackle] })),
        [frail('Lead'), frail('Second'), frail('Third')],
        { foeStartHp: [20, 1, 1] },
      ),
    );
    press('1');
    await settle();
    press('2');
    await settle();
    expect(c.done()).toBe(true);
    expect(c.playerWon()).toBe(true);
  });

  it('shows a newcomer at the HP it came in with, not at the end-of-turn HP', async () => {
    const beta = bruiser('Beta', { stats: { ...bruiser('B').stats, hp: 500 } });
    const c = mount(setupFor([bruiser('Alpha'), beta], [slayer('Slayer')]));
    press('s');
    press('2');
    await vi.advanceTimersByTimeAsync(100); // inside the send-out beat, before the foe's hit
    expect(c.pHp()).toBe(500);
    await settle();
    expect(c.pHp()).toBeLessThan(500);
  });

  it('forces a replacement after a faint and resumes with the chosen mon', async () => {
    const c = mount(setupFor([frail('Fragile'), bruiser('Backup')], [slayer('Slayer')]));
    press('1');
    await settle();
    expect(c.awaitingSwitch()).toBe(true);
    expect(c.pivoting()).toBe(false);
    expect(c.busy()).toBe(false);
    expect(el().querySelector('.switch-prompt')!.textContent).toContain('fainted');
    expect(logText(c)).toContain('Choose your next Pokémon!');
    // Moves are locked while the tray is open: the move key is swallowed.
    expect(c.playerTray().filter((t) => t.switchable)).toHaveLength(1);
    expect(c.canTera()).toBe(false);
    press('t');
    expect(c.teraArmed()).toBe(false);
    expect(c.announcement()).toBe('Choose your next Pokémon!');
    expect(el().querySelector('.sr-only[role=status]')!.textContent).toContain('Choose your next');

    // The digits follow the tray: slot 1 is the fainted lead, slot 3 does not exist.
    press('1');
    press('3');
    press('Escape'); // a forced switch cannot be dismissed
    expect(c.awaitingSwitch()).toBe(true);
    expect(c.switchOpen()).toBe(true);
    const keys = [...el().querySelectorAll('.tray .ball .ball-key')].map((k) => k.textContent);
    expect(keys).toEqual(['2']);

    press('2');
    await settle();
    expect(c.awaitingSwitch()).toBe(false);
    expect(c.switchOpen()).toBe(false);
    expect(c.playerTray().find((t) => t.active)!.index).toBe(1);
    expect(logText(c).some((t) => t.includes('Backup'))).toBe(true);
    expect(el().querySelector('.controls')).not.toBeNull();
  });

  it('focuses the first ball that can be sent out when a replacement is needed', async () => {
    mount(setupFor([frail('Fragile'), bruiser('Backup')], [slayer('Slayer')]));
    press('1');
    await settle();
    await settle();
    expect(document.activeElement?.classList.contains('switchable')).toBe(true);
  });

  it('a pivot move with one possible replacement switches it in right after the hit', async () => {
    const lead = bruiser('Pivoter', { moves: [uTurn] });
    const c = mount(setupFor([lead, bruiser('Next')], [wall('Wallop')]));
    press('1');
    await settle();
    expect(c.awaitingSwitch()).toBe(false);
    expect(c.pivotMove()).toBeNull();
    expect(c.playerTray().find((t) => t.active)!.index).toBe(1);
    const text = logText(c);
    expect(text.indexOf('Pivoter used U Turn!')).toBeGreaterThanOrEqual(0);
    // The newcomer arrives within the same turn — before the foe's attack.
    expect(text.findIndex((t) => t.includes('Next'))).toBeLessThan(
      text.indexOf('Wallop used Tackle!'),
    );
  });

  it('a pivot move with a choice asks who comes in before the move is used', async () => {
    const lead = bruiser('Pivoter', { moves: [uTurn] });
    const c = mount(setupFor([lead, bruiser('Second'), bruiser('Third')], [wall('Wallop')]));
    press('1');
    fixture.detectChanges();
    expect(c.busy()).toBe(false);
    expect(c.pivotMove()).toBe(0);
    expect(c.switchOpen()).toBe(true);
    expect(el().querySelector('.pivot-prompt')!.textContent).toContain('U Turn');
    expect(logText(c).some((t) => t.includes('used'))).toBe(false);

    // Escape backs out without using the move.
    press('Escape');
    expect(c.pivotMove()).toBeNull();
    expect(c.switchOpen()).toBe(false);

    press('1');
    press('3'); // party slot 3 = Third
    await settle();
    expect(c.pivotMove()).toBeNull();
    expect(c.playerTray().find((t) => t.active)!.index).toBe(2);
    expect(logText(c)).toContain('Pivoter used U Turn!');
    expect(c.awaitingSwitch()).toBe(false);
  });

  it('S opens the switch tray and a tray ball swaps the active Pokémon (taking a turn)', async () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [wall('Wallop')]));
    press('s');
    expect(c.switchOpen()).toBe(true);
    expect(c.playerTray().filter((t) => t.switchable)).toHaveLength(1);

    const ball = el().querySelectorAll<HTMLButtonElement>('.tray .ball')[1]!;
    fixture.detectChanges();
    expect(ball.disabled).toBe(false);
    ball.click();
    await settle();
    expect(c.switchOpen()).toBe(false);
    expect(c.playerTray().find((t) => t.active)!.index).toBe(1);
    expect(logText(c).some((t) => t.includes('Beta'))).toBe(true);

    press('s'); // toggles open then closed again
    press('s');
    expect(c.switchOpen()).toBe(false);
  });

  it('Escape closes the manual switch tray and digits pick tray slots while it is open', async () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [wall('Wallop')]));
    press('s');
    press('1'); // slot 1 is the active Alpha: not a move while the tray is open
    expect(logText(c).some((t) => t.includes('used'))).toBe(false);
    press('Escape');
    expect(c.switchOpen()).toBe(false);
    press('s');
    press('2');
    await settle();
    expect(c.playerTray().find((t) => t.active)!.index).toBe(1);
  });

  it('labels every tray ball with its HP and keeps the closed tray focusable', () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [wall('Wallop')]));
    const balls = [...el().querySelectorAll<HTMLButtonElement>('.tray .ball')];
    expect(balls[0]!.getAttribute('aria-label')).toBe('Alpha — in battle, 400/400 HP');
    expect(balls[1]!.getAttribute('aria-label')).toBe('Beta — 400/400 HP');
    expect(balls[1]!.disabled).toBe(false);
    expect(balls[1]!.getAttribute('aria-disabled')).toBe('true');
    balls[1]!.click(); // closed tray: a click does nothing
    expect(c.busy()).toBe(false);
    c.toggleSwitch();
    fixture.detectChanges();
    expect(balls[1]!.getAttribute('aria-label')).toBe('Send out Beta — 400/400 HP');
    expect(balls[1]!.getAttribute('aria-disabled')).toBe('false');
  });

  it('gives the HP meters a name and a value text', () => {
    mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    const bars = [...el().querySelectorAll('.hpbar[role=progressbar]')];
    expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual(['Wallop HP', 'Alpha HP']);
    expect(bars[1]!.getAttribute('aria-valuenow')).toBe('100');
    expect(bars[1]!.getAttribute('aria-valuetext')).toBe('400 of 400 HP');
  });

  it('separates turns in the log', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    press('1');
    await settle();
    expect(c.log().find((l) => l.tone === 'turn')).toEqual({
      text: 'Turn {0}',
      tone: 'turn',
      params: [1],
    });
    expect(el().querySelector('.log [data-tone=turn]')!.textContent).toContain('Turn 1');
  });

  it('shows the remaining PP inside the move button', async () => {
    mount(setupFor([bruiser('Alpha', { moves: [{ ...tackle, pp: 5 }] })], [wall('Wallop')]));
    expect(el().querySelector('pv-move-button .stat.pp')!.textContent).toContain('PP 5/5');
    press('1');
    await settle();
    expect(el().querySelector('pv-move-button .stat.pp')!.textContent).toContain('PP 4/5');
  });

  it('Space skips the turn that is playing: no more sounds, same result', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    const foeFull = c.fHp();
    press('1');
    expect(c.busy()).toBe(true);
    fixture.detectChanges();
    expect(el().querySelector('.skip-chip')).not.toBeNull();
    play.mockClear();
    press(' ');
    await settle();
    expect(c.busy()).toBe(false);
    expect(c.skipping()).toBe(false);
    expect(c.fHp()).toBeLessThan(foeFull);
    expect(play).not.toHaveBeenCalled();
    expect(logText(c)).toContain('Wallop used Tackle!');
  });

  it('leaving mid-turn stops the remaining sounds', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    press('1');
    expect(c.busy()).toBe(true);
    fixture.destroy();
    play.mockClear();
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    expect(play).not.toHaveBeenCalled();
  });

  it('seeds the battle from the setup when the host passes an attempt seed', async () => {
    const foeHpAfterOneTurn = async (seed?: string): Promise<number> => {
      const c = mount(
        setupFor([bruiser('Alpha')], [wall('Wallop')], seed === undefined ? {} : { seed }),
      );
      press('1');
      await settle();
      const hp = c.fHp();
      fixture.destroy();
      return hp;
    };
    // Same seed → same battle; the default (the match id) stays deterministic too.
    expect(await foeHpAfterOneTurn('attempt-1')).toBe(await foeHpAfterOneTurn('attempt-1'));
    expect(await foeHpAfterOneTurn()).toBe(await foeHpAfterOneTurn());
    // Different attempt seeds roll different damage.
    const rolls = new Set<number>();
    for (const seed of ['a-1', 'a-2', 'a-3', 'a-4', 'a-5', 'a-6', 'a-7', 'a-8'])
      rolls.add(await foeHpAfterOneTurn(seed));
    expect(rolls.size).toBeGreaterThan(1);
  });

  it('does not open the tray with nobody to switch to', () => {
    const c = mount(setupFor([bruiser('Solo')], [wall('Wallop')]));
    expect(c.canSwitch()).toBe(false);
    press('s');
    expect(c.switchOpen()).toBe(false);
  });

  it('ignores tray taps on the foe, on the active mon or on fainted mons', async () => {
    const c = mount(setupFor([bruiser('Alpha'), bruiser('Beta')], [wall('Wallop')]));
    await c.onTraySelect(1, 1);
    await c.onTraySelect(0, 0); // the active one is not a switch target
    await c.onTraySelect(0, 7);
    await settle();
    expect(c.playerTray().find((t) => t.active)!.index).toBe(0);
    expect(logText(c).some((t) => t.includes('used'))).toBe(false);
  });

  it('T arms Terastallization (and again disarms) and the next move uses it once', async () => {
    const c = mount(setupFor([bruiser('Alpha', { teraType: 'ghost' })], [wall('Wallop')]));
    expect(el().querySelector('.tera-btn')!.textContent).toContain('Ghost');
    press('t');
    expect(c.teraArmed()).toBe(true);
    press('t');
    expect(c.teraArmed()).toBe(false);

    el().querySelector<HTMLButtonElement>('.tera-btn')!.click();
    expect(c.teraArmed()).toBe(true);
    press('1');
    await settle();
    expect(c.teraArmed()).toBe(false);
    expect(c.canTera()).toBe(false); // once per battle
    expect(el().querySelector('.tera-btn')).toBeNull();
    expect(logText(c).some((t) => /tera/i.test(t))).toBe(true);
  });

  it('cannot arm Tera while busy or when it is gone', async () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    press('1');
    c.toggleTera();
    expect(c.teraArmed()).toBe(false);
    c.toggleSwitch(); // busy → ignored
    expect(c.switchOpen()).toBe(false);
    await settle();
  });

  it('shows Struggle when every move is out of PP', async () => {
    const lastResort: BattleMove = { ...tackle, pp: 1 };
    const c = mount(setupFor([bruiser('Alpha', { moves: [lastResort] })], [wall('Wallop')]));
    expect(c.moveSlots()[0]).toMatchObject({ pp: 1, maxPp: 1 });
    press('1');
    await settle();
    expect(c.struggling()).toBe(true);
    const btn = el().querySelector<HTMLButtonElement>('.struggle')!;
    expect(btn).not.toBeNull();
    btn.click();
    await settle();
    expect(logText(c).filter((t) => t.includes('used')).length).toBeGreaterThanOrEqual(2);
  });

  it('keys for a depleted move do nothing', async () => {
    const twoMoves = bruiser('Alpha', {
      moves: [
        { ...tackle, pp: 1 },
        { ...tackle, name: 'Slam' },
      ],
    });
    const c = mount(setupFor([twoMoves], [wall('Wallop')]));
    press('1');
    await settle();
    press('1'); // out of PP
    await settle();
    expect(logText(c).filter((t) => t === 'Alpha used Tackle!')).toHaveLength(1);
    press('2');
    await settle();
    expect(logText(c)).toContain('Alpha used Slam!');
  });

  it('cycles the playback speed and remembers it', () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    expect(c.speed()).toBe(1);
    el().querySelector<HTMLButtonElement>('.speed-chip')!.click();
    expect(c.speed()).toBe(2);
    c.cycleSpeed();
    c.cycleSpeed();
    expect(c.speed()).toBe(1);
    c.cycleSpeed();
    expect(localStorage.getItem('pv:battle:speed')).toContain('2');
  });

  it('the foe ace taunts when it takes the field, then the banner clears', async () => {
    const c = mount(
      setupFor([bruiser('Alpha')], [frail('Opener'), frail('Ace')], { foeAce: 'Behold my ace!' }),
    );
    expect(c.foeQuip()).toBeNull();
    press('1');
    await vi.advanceTimersByTimeAsync(2500);
    fixture.detectChanges();
    expect(c.foeQuip()).toBe('Behold my ace!');
    expect(el().querySelector('.ace-quip')!.textContent).toContain('Behold my ace!');
    expect(logText(c)).toContain('Behold my ace!');
    await vi.advanceTimersByTimeAsync(3500);
    expect(c.foeQuip()).toBeNull();
  });

  it('shows the quip immediately for a lone ace only when the foe has a party', () => {
    const c = mount(setupFor([bruiser('Alpha')], [frail('Solo')], { foeAce: 'Hmph.' }));
    expect(c.foeQuip()).toBeNull();
  });

  it('resyncs a side mid-animation from the engine', () => {
    const c = mount(setupFor([bruiser('Alpha')], [wall('Wallop')]));
    c.syncSide(0);
    c.syncSide(1);
    expect(c.pHp()).toBeGreaterThan(0);
  });

  it('shows the omen instead of the rule banner and why a move is locked', async () => {
    const roar: BattleMove = { ...tackle, name: 'Roar' };
    const c = mount(
      setupFor([bruiser('Alpha', { moves: [tackle, roar] })], [wall('Gamma')], {
        rules: { omens: ['no-repeat'], inverse: true },
      }),
    );
    expect(el().querySelector('.rule-banner')).toBeNull();
    expect(el().querySelector('.omen-chip')?.textContent).toContain('Stage Fright');
    // Every move keeps a line for the note, so none of them grows when it appears.
    expect(el().querySelectorAll('.move-slot .lock-note')).toHaveLength(2);
    press('1');
    await settle();
    expect(c.moveSlots().map((m) => m.locked)).toEqual([true, false]);
    expect(el().querySelector('.move-slot .lock-note')?.textContent).toContain('used last turn');
    expect(el().querySelectorAll('.move-slot .lock-note')).toHaveLength(2);
  });

  it('keeps Tera and Switch visible but off under a pact, and their keys do nothing', async () => {
    const c = mount(
      setupFor([bruiser('Alpha'), bruiser('Beta')], [wall('Gamma')], {
        teraLocked: true,
        noSwitch: true,
      }),
    );
    expect(el().querySelector<HTMLButtonElement>('.tera-btn')?.disabled).toBe(true);
    expect(el().querySelector<HTMLButtonElement>('.switch-btn')?.disabled).toBe(true);
    expect(el().textContent).toContain('Unlit Crystal');
    expect(el().textContent).toContain('No Retreat');
    press('t');
    press('s');
    expect(c.teraArmed()).toBe(false);
    expect(c.switchOpen()).toBe(false);
  });

  it('announces a boss strike with the barrier gone, after the barrier showed', async () => {
    mount(setupFor([slayer('Alpha')], [mon('Gamma', { stats: { speed: 1 } })], { boss: 'fury' }));
    expect(el().textContent).toContain('Shield holds until half HP');
    expect(el().querySelector('.barrier-tick')).not.toBeNull();
    // The room for the announcement is there before it, so the controls below never move.
    expect(el().querySelector('.intent-slot')).not.toBeNull();
    let guard = 0;
    while (!el().querySelector('.intent-chip') && guard++ < 40) {
      press('1');
      await settle();
    }
    expect(el().querySelector('.intent-chip')?.textContent).toContain('Heavy attack next turn');
    expect(el().querySelector('.barrier-tick')).toBeNull();
  });

  it('puts the play of the battle under Continue after a win, never the coach', async () => {
    const c = mount(setupFor([slayer('Alpha')], [frail('Gamma')]));
    await fightToTheEnd(c);
    const result = [...el().querySelector('.result')!.children].map((e) => e.tagName);
    expect(result).toEqual(['P', 'BUTTON', 'PV-HIGHLIGHT-CARD']);
  });

  it('puts the coach under Continue after a loss, never the highlight', async () => {
    const c = mount(setupFor([frail('Alpha')], [slayer('Gamma')]));
    await fightToTheEnd(c);
    const result = [...el().querySelector('.result')!.children].map((e) => e.tagName);
    expect(result).toEqual(['P', 'BUTTON', 'PV-COACH-CARD']);
  });

  describe('battle background', () => {
    const wear = (id: string, owned: Record<string, number>) => {
      appStore.write('shop:owned', owned);
      appStore.write('shop:worn', { backdrop: id });
    };
    const scenery = async () => {
      for (const block of await fixture.getDeferBlocks())
        await block.render(DeferBlockState.Complete);
      return el().querySelector('.arena pv-battle-backdrop')?.getAttribute('data-scenery') ?? null;
    };
    const duel = () => setupFor([bruiser('Alpha')], [wall('Gamma')]);

    it('shows the one that is worn', async () => {
      wear('backdrop:night-mountains', { 'backdrop:night-mountains': 900 });
      mount(duel());
      expect(await scenery()).toBe('peak');
    });

    it('stays plain with none in use, and with one that was not bought', async () => {
      mount(duel());
      expect(await scenery()).toBeNull();
      fixture.destroy();
      wear('backdrop:cave', { 'backdrop:beach': 150 });
      mount(duel());
      expect(await scenery()).toBeNull();
      expect(el().querySelector('.arena.scenic')).toBeNull();
    });

    it('loads nothing on Data Saver', async () => {
      wear('backdrop:beach', { 'backdrop:beach': 150 });
      vi.spyOn(TestBed.inject(HeavyAssetPolicy), 'decorPictures').mockReturnValue(false);
      mount(duel());
      expect(await fixture.getDeferBlocks()).toHaveLength(0);
      expect(await scenery()).toBeNull();
    });
  });
});
