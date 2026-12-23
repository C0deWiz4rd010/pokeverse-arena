import { Component, signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import type { Battler, BattleEvent, SideIndex } from '../../game/engine';
import {
  BattlePresenterBase,
  hpPercent,
  isIndirectDamage,
  type FloatNum,
  type LogLine,
} from './battle-presenter';
import type { BattleFxComponent } from './pixi/battle-fx';
import type { Impact } from '../../game/battle/impact';
import type { VoiceSpec } from '../../game/battle/impact-voice';

/**
 * Longer than any turn takes to play. Not `runAllTimersAsync`: spec files share one window, and an
 * endless animation left over from another file would keep it from ever finishing.
 */
const PLAYED_MS = 60_000;

const fxStub = () => ({
  cast: vi.fn<(side: SideIndex, type: string) => void>(),
  impact: vi.fn<(side: SideIndex, type: string, crit?: boolean, power?: number) => void>(),
  chip: vi.fn<(side: SideIndex) => void>(),
  setTimeScale: vi.fn<(scale: number) => void>(),
});

/** The smallest possible host: the presenter pipeline with a spy FX layer. */
@Component({ selector: 'pv-presenter-host', template: '' })
class PresenterHost extends BattlePresenterBase {
  readonly fxSpy = fxStub();
  protected readonly fx = signal<BattleFxComponent | undefined>(
    this.fxSpy as unknown as BattleFxComponent,
  );
  protected override showTurnSeparators = true;
  protected override scaleVisualTimers = true;
  protected syncSide(): void {}
}

type Internals = {
  fxSpy: ReturnType<typeof fxStub>;
  playEvents: (events: BattleEvent[]) => Promise<void>;
  skipTurn: () => void;
  pulseEnter: (side: SideIndex) => void;
  spawnFloat: (side: SideIndex, text: string, cls: string) => void;
  log: () => LogLine[];
  playerActive: WritableSignal<Battler | null>;
  floats: () => FloatNum[];
  busy: WritableSignal<boolean>;
  skipping: () => boolean;
  speed: WritableSignal<number>;
  enterMine: () => boolean;
  pHp: WritableSignal<number>;
  pMax: WritableSignal<number>;
  fHp: WritableSignal<number>;
  fMax: WritableSignal<number>;
  pHpPct: () => number;
  punch: () => { side: SideIndex; impact: Impact } | null;
  shakeSide: () => SideIndex | null;
  flashSide: () => SideIndex | null;
};

const move = (side: SideIndex): BattleEvent => ({
  kind: 'move',
  side,
  attacker: side === 0 ? 'alpha' : 'beta',
  move: 'tackle',
});
const dmg = (side: SideIndex, remainingHp: number): BattleEvent => ({
  kind: 'damage',
  side,
  amount: 10,
  effectiveness: 1,
  crit: false,
  remainingHp,
  maxHp: 100,
});
const note = (text: string): BattleEvent => ({ kind: 'status', text });

describe('BattlePresenterBase', () => {
  let fixture: ComponentFixture<PresenterHost>;
  let play: Mock<(name: string) => void>;
  let fire: Mock<(pattern: string) => void>;
  let thump: Mock<(spec: VoiceSpec) => void>;
  let reducedMotion: boolean;

  beforeEach(() => {
    localStorage.removeItem('pv:battle:speed');
    vi.useFakeTimers();
    play = vi.fn();
    fire = vi.fn();
    thump = vi.fn();
    reducedMotion = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play, impact: thump } },
        {
          provide: HapticsService,
          useValue: { fire, reducedMotion: () => reducedMotion },
        },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function mount(): Internals {
    fixture = TestBed.createComponent(PresenterHost);
    fixture.detectChanges();
    const c = fixture.componentInstance as unknown as Internals;
    c.pHp.set(100);
    c.pMax.set(100);
    c.fHp.set(100);
    c.fMax.set(100);
    return c;
  }

  const sounds = () => play.mock.calls.map(([name]) => name);

  it('shows the display name where an engine line carries the slug', async () => {
    const host = mount();
    host.playerActive.set({ name: 'mr-mime' } as Battler);
    const done = host.playEvents([{ kind: 'status', text: "mr-mime's Flash Fire activated!" }]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(host.log().at(-1)!.text).toBe("Mr Mime's Flash Fire activated!");
  });

  it('adds a "Turn N" divider for the engine turn events', async () => {
    const c = mount();
    const done = c.playEvents([{ kind: 'turn', turn: 3 }, move(0), dmg(1, 80)]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.log()[0]).toEqual({ text: 'Turn {0}', tone: 'turn', params: [3] });
    expect(c.log()[1]!.text).toBe('Alpha used Tackle!');
  });

  it('names the owner in the log only where a host tells whose Pokémon it is', async () => {
    const events: BattleEvent[] = [
      move(0),
      { kind: 'miss', side: 0, attacker: 'alpha', move: 'tackle' },
      { kind: 'switch', side: 1, name: 'beta', text: 'beta was sent out!' },
      { kind: 'faint', side: 1, name: 'beta' },
    ];
    const c = mount();
    let done = c.playEvents(events);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.log().some((l) => 'who' in l)).toBe(false);
    (c as unknown as { who: (side: SideIndex) => string }).who = (side) => ['Anna', 'Ben'][side]!;
    done = c.playEvents(events);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(
      c
        .log()
        .slice(4)
        .map((l) => l.who),
    ).toEqual(['Anna', 'Anna', 'Ben', 'Ben']);
  });

  it('gives indirect damage its own puff and sound instead of the last move impact', async () => {
    const c = mount();
    const done = c.playEvents([
      move(0),
      dmg(1, 80), // the hit
      dmg(0, 90), // recoil on the mover
      note('Alpha is hit with recoil!'),
      move(1),
      dmg(0, 70), // the foe's hit
      dmg(0, 60), // end-of-turn burn on the player, explained by the next line
      note('Alpha was hurt by its burn!'),
      { kind: 'switch', side: 1, name: 'gamma', text: 'Gamma was sent out!' },
      dmg(1, 70), // entry hazards: no move resolving
    ]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.fxSpy.impact).toHaveBeenCalledTimes(2);
    expect(c.fxSpy.impact.mock.calls.map(([side]) => side)).toEqual([1, 0]);
    expect(c.fxSpy.chip).toHaveBeenCalledTimes(3);
    expect(thump).toHaveBeenCalledTimes(2);
    expect(sounds().filter((s) => s === 'down')).toHaveLength(3);
    expect(fire.mock.calls.filter(([p]) => p === 'impact')).toHaveLength(2);
    expect(c.floats().map((f) => f.cls)).toEqual([]); // all faded by now
    expect(c.pHp()).toBe(60);
    expect(c.fHp()).toBe(70);
  });

  it('keeps a hit a hit when a status line of its own follows (confusion, next mover)', async () => {
    const c = mount();
    const done = c.playEvents([
      move(0),
      dmg(1, 70), // Dynamic Punch
      note('Beta became confused!'),
      move(1),
      dmg(0, 70),
      note('Alpha shook off the taunt!'),
    ]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.fxSpy.impact).toHaveBeenCalledTimes(2);
    expect(c.fxSpy.chip).not.toHaveBeenCalled();
  });

  it('marks indirect damage numbers with their own float class', async () => {
    const c = mount();
    const done = c.playEvents([move(0), dmg(0, 90), note('Alpha is hit with recoil!')]);
    await vi.advanceTimersByTimeAsync(520); // past the move beat, into the recoil beat
    expect(c.floats().map((f) => f.cls)).toEqual(['indirect']);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
  });

  it('skipping a turn finishes it at once, silently, but still applies HP and the log', async () => {
    const c = mount();
    c.busy.set(true);
    const done = c.playEvents([move(0), dmg(1, 40), { kind: 'faint', side: 1, name: 'beta' }]);
    expect(sounds()).toEqual(['whoosh']);
    c.skipTurn();
    expect(c.skipping()).toBe(true);
    await done;
    expect(c.fHp()).toBe(40);
    expect(c.log().map((l) => l.text)).toContain('Beta fainted!');
    expect(sounds()).toEqual(['whoosh']);
    expect(fire).not.toHaveBeenCalled();
    expect(c.fxSpy.impact).not.toHaveBeenCalled();
    expect(c.floats()).toEqual([]);
    // The skip covered that batch only.
    expect(c.skipping()).toBe(false);
  });

  it('holds the hit stop before the HP drops, then shakes with a sized number', async () => {
    const c = mount();
    const done = c.playEvents([move(0), dmg(1, 80)]);
    await vi.advanceTimersByTimeAsync(520); // the move beat: contact
    expect(c.flashSide()).toBe(1);
    expect(thump).toHaveBeenCalledTimes(1);
    expect(c.shakeSide()).toBeNull();
    expect(c.fHp()).toBe(100);
    const freeze = thump.mock.calls[0]![0].impact.freezeMs;
    await vi.advanceTimersByTimeAsync(freeze);
    expect(c.fHp()).toBe(80);
    expect(c.shakeSide()).toBe(1);
    expect(c.punch()?.side).toBe(1);
    expect(c.floats().map((f) => f.cls)).toEqual(['normal tier-solid']);
    expect(c.fxSpy.impact).toHaveBeenCalledWith(1, 'normal', false, c.punch()!.impact.power);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.punch()).toBeNull();
  });

  it('has no hit stop with reduced motion', async () => {
    reducedMotion = true;
    const c = mount();
    const done = c.playEvents([move(0), dmg(1, 80)]);
    await vi.advanceTimersByTimeAsync(520);
    expect(c.fHp()).toBe(80);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
  });

  it('resolves the hit stop when the turn is skipped', async () => {
    const c = mount();
    c.busy.set(true);
    const done = c.playEvents([move(0), dmg(1, 40)]);
    await vi.advanceTimersByTimeAsync(520);
    c.skipTurn();
    await done;
    expect(c.fHp()).toBe(40);
    expect(c.punch()).toBeNull();
    expect(c.fxSpy.impact).not.toHaveBeenCalled();
  });

  it('gives a hit that takes nothing only a dull thud', async () => {
    const c = mount();
    const done = c.playEvents([
      move(0),
      { ...(dmg(1, 100) as Extract<BattleEvent, { kind: 'damage' }>), effectiveness: 2 },
    ]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(thump.mock.calls[0]![0].impact.effect).toBe('immune');
    expect(c.fxSpy.impact).not.toHaveBeenCalled();
    expect(fire).not.toHaveBeenCalled();
    expect(c.log().map((l) => l.text)).toEqual(['Alpha used Tackle!']);
  });

  it('says an immunity and does not shake', async () => {
    const c = mount();
    const done = c.playEvents([
      move(0),
      { ...(dmg(1, 100) as Extract<BattleEvent, { kind: 'damage' }>), effectiveness: 0 },
    ]);
    await vi.advanceTimersByTimeAsync(520);
    expect(c.shakeSide()).toBeNull();
    expect(c.flashSide()).toBeNull();
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.log().at(-1)!.text).toBe("It doesn't affect the foe…");
  });

  it('logs the boss phase and intent lines', async () => {
    const c = mount();
    const done = c.playEvents([
      { kind: 'phase', side: 1, script: 'fury', text: 'Beta flies into a fury!' },
      { kind: 'intent', side: 1, move: 'hyper-beam', type: 'normal', text: 'Beta gathers power!' },
    ]);
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(c.log().map((l) => l.text)).toEqual(['Beta flies into a fury!', 'Beta gathers power!']);
  });

  it('ignores a skip when no turn is playing', () => {
    const c = mount();
    c.skipTurn();
    expect(c.skipping()).toBe(false);
  });

  it('stops sounds, vibrations and FX when the component is destroyed mid-turn', async () => {
    const c = mount();
    const done = c.playEvents([move(0), dmg(1, 50), move(1), dmg(0, 50)]);
    expect(sounds()).toEqual(['whoosh']);
    fixture.destroy();
    play.mockClear();
    await vi.advanceTimersByTimeAsync(PLAYED_MS);
    await done;
    expect(play).not.toHaveBeenCalled();
    expect(fire).not.toHaveBeenCalled();
    expect(c.fxSpy.impact).not.toHaveBeenCalled();
    expect(c.fHp()).toBe(100); // the loop stopped at the destroy
  });

  it('scales the send-in pulse and the floating numbers with the battle speed', async () => {
    const c = mount();
    c.speed.set(3);
    c.pulseEnter(0);
    await Promise.resolve();
    expect(c.enterMine()).toBe(true);
    c.spawnFloat(1, '-12', 'normal');
    await vi.advanceTimersByTimeAsync(200); // 520 / 3 ≈ 173 ms
    expect(c.enterMine()).toBe(false);
    expect(c.floats()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200); // 1100 / 3 ≈ 367 ms
    expect(c.floats()).toEqual([]);
  });

  it('hands the speed to the FX layer and to CSS', () => {
    const c = mount();
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.style.getPropertyValue('--battle-speed')).toBe('1');
    expect(c.fxSpy.setTimeScale).toHaveBeenLastCalledWith(1);
    c.speed.set(2);
    TestBed.tick();
    expect(host.style.getPropertyValue('--battle-speed')).toBe('2');
    expect(c.fxSpy.setTimeScale).toHaveBeenLastCalledWith(2);
  });

  it('exposes HP as a rounded percentage', () => {
    const c = mount();
    c.pHp.set(1);
    c.pMax.set(3);
    expect(c.pHpPct()).toBe(33);
  });
});

describe('hpPercent', () => {
  it('rounds and clamps to 0–100', () => {
    expect(hpPercent(1, 3)).toBe(33);
    expect(hpPercent(2, 3)).toBe(67);
    expect(hpPercent(150, 100)).toBe(100);
    expect(hpPercent(-5, 100)).toBe(0);
    expect(hpPercent(5, 0)).toBe(0);
  });
});

describe('isIndirectDamage', () => {
  const hit = dmg(1, 50) as Extract<BattleEvent, { kind: 'damage' }>;

  it('is a hit only on the side opposite the resolving move, with no explanation after it', () => {
    expect(isIndirectDamage(hit, 0, undefined)).toBe(false);
    expect(isIndirectDamage(hit, 0, { kind: 'faint', side: 1, name: 'b' })).toBe(false);
  });

  it('is indirect with no move resolving, on the mover itself, or when explained next', () => {
    expect(isIndirectDamage(hit, null, undefined)).toBe(true);
    expect(isIndirectDamage(hit, 1, undefined)).toBe(true);
    expect(isIndirectDamage(hit, 0, note('Beta is hurt by poison!'))).toBe(true);
    expect(isIndirectDamage(hit, 0, { kind: 'substitute', side: 1, up: true, text: 'sub' })).toBe(
      true,
    );
  });
});
