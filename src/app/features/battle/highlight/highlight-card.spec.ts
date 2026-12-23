import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../../core/audio/sfx.service';
import { HapticsService } from '../../../core/haptics/haptics.service';
import type { MomentFighter, ScoredMoment } from '../../../game/battle/highlight';
import { HighlightCardComponent } from './highlight-card';

const fighter = (id: number, name: string): MomentFighter => ({
  id,
  name,
  level: 50,
  types: ['psychic'],
  sprite: 'x.png',
  moves: [],
});

const moment: ScoredMoment = {
  side: 0,
  turn: 7,
  order: 3,
  attacker: fighter(65, 'alakazam'),
  target: fighter(94, 'gengar'),
  move: 'psychic',
  moveType: 'psychic',
  hits: 1,
  maxHp: 212,
  hpBefore: 212,
  hpAfter: 0,
  share: 1,
  effectiveness: 2,
  crit: false,
  ko: true,
  clutch: false,
  comeback: false,
  finalBlow: false,
  score: 190,
  reason: 'one-hit',
};

describe('HighlightCardComponent', () => {
  const sound = vi.fn();
  let written: string[];

  beforeEach(() => {
    written = [];
    sound.mockClear();
    localStorage.removeItem('pv:battle:speed');
    vi.stubGlobal('navigator', {
      clipboard: { writeText: (t: string) => Promise.resolve(void written.push(t)) },
    });
    TestBed.configureTestingModule({
      providers: [{ provide: SfxService, useValue: { impact: sound, play: vi.fn() } }],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function card(dailyKey: string | null = null) {
    const fixture = TestBed.createComponent(HighlightCardComponent);
    fixture.componentRef.setInput('moment', moment);
    fixture.componentRef.setInput('dailyKey', dailyKey);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const bar = () => el.querySelector<HTMLElement>('.hl-bar span')!.style.width;
    const replay = () => el.querySelector<HTMLButtonElement>('.hl-replay')!;
    return { fixture, el, bar, replay };
  }

  it('shows the end of the move at rest, without playing', async () => {
    const { el, bar } = await card();
    expect(el.textContent).toContain('One-hit knockout');
    expect(el.textContent).toContain('Alakazam used Psychic on Gengar!');
    expect(el.querySelector('.hl-num')?.textContent).toContain('-212');
    expect(bar()).toBe('0%');
    expect(sound).not.toHaveBeenCalled();
  });

  it('plays the move again: wind-up, hit, settle', async () => {
    const { fixture, el, bar, replay } = await card();
    vi.useFakeTimers();
    replay().click();
    fixture.detectChanges();
    expect(bar()).toBe('100%');
    expect(replay().getAttribute('aria-disabled')).toBe('true');
    vi.advanceTimersByTime(420);
    expect(sound).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(bar()).toBe('0%');
    vi.advanceTimersByTime(500);
    fixture.detectChanges();
    expect(replay().getAttribute('aria-disabled')).toBeNull();
    expect(el.querySelector('[role=status]')?.textContent).toContain(
      'Replay: Alakazam used Psychic. Gengar lost 100% of its HP.',
    );
  });

  it('only swaps before and after with reduced motion', async () => {
    TestBed.inject(HapticsService).reducedMotion.set(true);
    const { fixture, el, bar, replay } = await card();
    vi.useFakeTimers();
    replay().click();
    fixture.detectChanges();
    expect(bar()).toBe('100%');
    expect(el.querySelector('.hl-stage.still')).not.toBeNull();
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(bar()).toBe('0%');
    expect(sound).toHaveBeenCalledOnce();
  });

  it('shares the move, but not the matchup of a Daily', async () => {
    const open = await card();
    open.el.querySelector<HTMLButtonElement>('.hl-share')!.click();
    await open.fixture.whenStable();
    const daily = await card('2026-07-03');
    daily.el.querySelector<HTMLButtonElement>('.hl-share')!.click();
    await daily.fixture.whenStable();
    expect(written[0]).toContain('Alakazam: Psychic → Gengar');
    expect(written[1]).toContain('#3 · 2026-07-03');
    expect(written[1]).not.toMatch(/Alakazam|Gengar|Psychic/);
  });
});
