import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BattleRecord, CoachResult } from '../../../game/coach/types';
import { COACH_KEY, COACH_RUNNER, CoachCardComponent } from './coach-card';
import { COACH_SLICE_MS, runCoach, type CoachHandlers } from './coach-runner';

const record: BattleRecord = {
  v: 1,
  seed: 's',
  teams: [[], []],
  aiTier: 'strong',
  steps: [],
  check: '',
};

describe('runCoach', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Every step takes 5 ms of the mocked clock. */
  function job(steps: number) {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return function* (): Generator<number, CoachResult, undefined> {
      for (let i = 1; i <= steps; i++) {
        now += 5;
        yield i / steps;
      }
      return { kind: 'none' };
    };
  }
  const handlers = () => ({ progress: vi.fn(), done: vi.fn() });

  it('gives way before a slice would run too long', () => {
    const seen = handlers();
    runCoach(record, seen, job(10));
    vi.advanceTimersToNextTimer();
    // Two steps of 5 ms: a third would break the budget.
    expect(COACH_SLICE_MS).toBeLessThan(15);
    expect(seen.progress).toHaveBeenCalledExactlyOnceWith(0.2);
    vi.runAllTimers();
    expect(seen.done).toHaveBeenCalledExactlyOnceWith({ kind: 'none' });
  });

  it('says nothing more once cancelled', () => {
    const seen = handlers();
    const cancel = runCoach(record, seen, job(10));
    vi.advanceTimersToNextTimer();
    cancel();
    vi.runAllTimers();
    expect(seen.done).not.toHaveBeenCalled();
  });

  it('turns a crash into "unavailable"', () => {
    const seen = handlers();
    runCoach(record, seen, () => {
      throw new Error('boom');
    });
    vi.runAllTimers();
    expect(seen.done).toHaveBeenCalledWith({ kind: 'unavailable' });
  });
});

describe('CoachCardComponent', () => {
  let handlers: CoachHandlers;
  const cancel = vi.fn();
  const run = vi.fn((_record: BattleRecord, h: CoachHandlers) => {
    handlers = h;
    return cancel;
  });

  beforeEach(() => {
    localStorage.removeItem(COACH_KEY);
    run.mockClear();
    cancel.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: COACH_RUNNER, useValue: run }] });
  });

  async function card() {
    const fixture = TestBed.createComponent(CoachCardComponent);
    fixture.componentRef.setInput('record', record);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => el.textContent!.replace(/\s+/g, ' ') };
  }

  it('shows the turning point with both choices and the reason', async () => {
    const { fixture, text } = await card();
    expect(text()).toContain('Looking at the fight again…');
    handlers.done({
      kind: 'advice',
      turn: 3,
      replacement: false,
      actual: { kind: 'move', index: 0, tera: false, move: 'quick-attack' },
      better: { kind: 'move', index: 1, tera: false, move: 'thunderbolt' },
      winsActual: 3,
      winsBetter: 22,
      samples: 32,
      me: 'pikachu',
      foe: 'gyarados',
      reason: { kind: 'ko-sure', accuracy: 100 },
    });
    await fixture.whenStable();
    expect(text()).toContain('Turning point: turn 3');
    expect(text()).toContain('Pikachu against Gyarados');
    expect(text()).toContain('You chose Quick Attack');
    expect(text()).toContain('22 of 32 test replays won');
    expect(text()).toContain('Thunderbolt would always have knocked out Gyarados.');
  });

  it('computes nothing while switched off and remembers that', async () => {
    const { fixture, el } = await card();
    el.querySelector<HTMLButtonElement>('.coach-off')!.click();
    await fixture.whenStable();
    expect(cancel).toHaveBeenCalled();
    expect(localStorage.getItem(COACH_KEY)).toBe('off');

    run.mockClear();
    const second = await card();
    expect(run).not.toHaveBeenCalled();
    second.el.querySelector<HTMLButtonElement>('.coach-ask')!.click();
    await second.fixture.whenStable();
    expect(run).toHaveBeenCalledOnce();
  });

  it('keeps keyboard focus on the button that takes over', async () => {
    const { fixture, el } = await card();
    document.body.append(el);
    for (const [press, expected] of [
      ['.coach-off', '.coach-ask'],
      ['.coach-ask', '.coach-off'],
    ]) {
      el.querySelector<HTMLButtonElement>(press!)!.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(el.querySelector(expected!));
    }
    el.remove();
  });

  it('stops when the screen is left', async () => {
    const { fixture } = await card();
    fixture.destroy();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('shows nothing when the fight cannot be looked at', async () => {
    const { fixture, el } = await card();
    handlers.done({ kind: 'unavailable' });
    await fixture.whenStable();
    expect(el.textContent!.trim()).toBe('');
  });
});
