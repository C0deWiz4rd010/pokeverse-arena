import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flatStats, makeBattler, makeMove } from '../../../testing/battle';
import { SfxService } from '../../core/audio/sfx.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import type { Battler, SideIndex } from '../../game/engine';
import { BattleFxComponent } from '../battle/pixi/battle-fx';
import { DuelMatchComponent, type DuelMatchSetup } from './duel-match';

@Component({ selector: 'pv-battle-fx', template: '' })
class StubFx {
  cast(): void {}
  impact(): void {}
  chip(): void {}
  setTimeScale(): void {}
}

/** Two moves whose names appear nowhere else on the page. */
const mon = (name: string, over: Partial<Battler> = {}): Battler =>
  makeBattler({
    name,
    sprite: `${name}.png`,
    moves: [makeMove({ name: `${name}-jab` }), makeMove({ name: `${name}-kick` })],
    ...over,
  });
const strong = (name: string): Battler => mon(name, { stats: flatStats(300, 300) });
const frail = (name: string): Battler => mon(name, { stats: flatStats(10, 5) });

/**
 * Longer than any turn takes to play. Not `runAllTimersAsync`: spec files share one window, and an
 * endless animation left over from another file would never let it finish.
 */
const TURN_MS = 30_000;

describe('DuelMatchComponent', () => {
  let fixture: ComponentFixture<DuelMatchComponent>;
  let winners: SideIndex[];
  let ended: number;

  beforeEach(() => {
    vi.useFakeTimers();
    winners = [];
    ended = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: () => {}, impact: () => {} } },
        { provide: HapticsService, useValue: { fire: () => {}, reducedMotion: () => true } },
      ],
    });
    TestBed.overrideComponent(DuelMatchComponent, {
      remove: { imports: [BattleFxComponent] },
      add: { imports: [StubFx] },
    });
  });

  afterEach(() => {
    fixture.destroy();
    document.body.replaceChildren();
  });

  function mount(a: Battler[], b: Battler[], over: Partial<DuelMatchSetup> = {}): void {
    fixture = TestBed.createComponent(DuelMatchComponent);
    const setup = { names: ['Anna', 'Ben'], teams: [a, b], seed: 's', tera: true, first: 0 };
    fixture.componentRef.setInput('setup', { ...setup, ...over });
    fixture.componentRef.setInput('wins', [0, 0]);
    fixture.componentInstance.settled.subscribe((side) => {
      winners.push(side);
      fixture.componentRef.setInput('wins', side === 0 ? [1, 0] : [0, 1]);
    });
    fixture.componentInstance.ended.subscribe(() => ended++);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent.replace(/\s+/g, ' ');
  const button = (label: string): HTMLButtonElement => {
    const all = [...el().querySelectorAll('button')];
    const hit = all.find(
      (b) => b.textContent.includes(label) || b.getAttribute('aria-label')?.startsWith(label),
    );
    if (!hit) throw new Error(`no button "${label}" in: ${text()}`);
    return hit;
  };
  const press = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };
  /** The next button only counts after a moment. */
  const later = (ms = 500) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  const play = async () => {
    later();
    press('Show the turn');
    await vi.advanceTimersByTimeAsync(TURN_MS);
    fixture.detectChanges();
  };
  const reveal = (name: string) => {
    later();
    press(`I am ${name}`);
  };
  const choose = (name: string, label: string) => {
    reveal(name);
    press(label);
    press('Lock in');
  };
  const key = (k: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  /** Everything a player could read, hear or find in the page, attributes included. */
  const page = () => document.body.innerHTML.toLowerCase().replace(/-/g, ' ');

  const anna = () => [strong('ant'), strong('ape')];
  const ben = () => [strong('bat'), strong('bee')];

  it('shows neither player the moves or the choice of the other', async () => {
    mount(anna(), ben());
    expect(page()).not.toMatch(/jab|kick/);
    reveal('Anna');
    expect(page()).toContain('ant jab');
    expect(page()).not.toMatch(/(bat|bee) (jab|kick)/);
    press('Ant Kick');
    press('Terastallize');
    press('Lock in');
    // Ben's curtain and Ben's choice: nothing of Anna's.
    expect(el().querySelector('[role=dialog]')).not.toBeNull();
    expect(page()).not.toMatch(/jab|kick|terastal/);
    const covered = el().innerHTML;
    reveal('Ben');
    expect(page()).toContain('bat jab');
    expect(page()).not.toMatch(/(ant|ape) (jab|kick)/);
    press('Bat Jab');
    press('Lock in');
    expect(page()).not.toMatch(/jab|kick|terastal/);
    await play();
    // Now both may know.
    expect(text()).toContain('Anna: Ant used Ant Kick!');
    expect(text()).toContain('Ben: Bat used Bat Jab!');

    // The curtain looks the same whatever was chosen before it.
    fixture.destroy();
    document.body.replaceChildren();
    mount(anna(), ben());
    reveal('Anna');
    press('Switch Pokémon');
    press('Ape');
    press('Lock in');
    expect(el().innerHTML).toBe(covered);
  });

  it('puts the focus where it says nothing about the choice, and never loses it', async () => {
    mount(anna(), ben());
    const focused = () => document.activeElement?.textContent.trim().replace(/\s+/g, ' ');
    expect(focused()).toBe('I am Anna: show my choices');
    reveal('Anna');
    later();
    expect(focused()).toBe('Your choice, Anna Turn 1');
    press('Ant Kick');
    press('Lock in');
    expect(focused()).toBe('I am Ben: show my choices');
    reveal('Ben');
    later();
    expect(focused()).toBe('Your choice, Ben Turn 1');
    press('Bat Jab');
    press('Lock in');
    expect(focused()).toBe('Show the turn');
    later();
    press('Show the turn');
    expect(document.activeElement?.classList).toContain('skip-chip');
    await vi.advanceTimersByTimeAsync(TURN_MS);
    fixture.detectChanges();
    expect(focused()).toBe('Next turn');
    later();
    press('Next turn');
    // Ben still has the device, so he starts.
    expect(focused()).toBe('I am Ben: show my choices');
  });

  it('is not opened by a double tap, a held key or Escape', () => {
    mount(anna(), ben());
    choose('Anna', 'Ant Jab');
    const open = button('I am Ben');
    open.click();
    fixture.detectChanges();
    expect(el().querySelector('pv-duel-pick')).toBeNull();
    later();
    expect(key('Enter', open, { repeat: true }).defaultPrevented).toBe(true);
    key('Escape', open);
    key('1');
    expect(el().querySelector('pv-duel-curtain')).not.toBeNull();
    press('I am Ben');
    expect(el().querySelector('pv-duel-pick')).not.toBeNull();
  });

  it('locks in only a complete choice, which may change until then', () => {
    mount(anna(), ben());
    reveal('Anna');
    press('Lock in');
    expect(el().querySelector('pv-duel-pick')).not.toBeNull();
    key('1');
    expect(document.activeElement?.textContent).toContain('Lock in');
    key('2');
    expect(button('Ant Jab').getAttribute('aria-pressed')).toBe('false');
    expect(button('Ant Kick').getAttribute('aria-pressed')).toBe('true');
    key('s');
    key('1');
    expect(button('Ape').getAttribute('aria-pressed')).toBe('true');
    press('Lock in');
    expect(el().querySelector('pv-duel-curtain')).not.toBeNull();
  });

  it('asks who comes in after a pivot move before it can be locked in', async () => {
    const pivot = makeMove({ name: 'ant-turn', pivot: true });
    const lead = { ...strong('ant'), moves: [pivot] };
    mount([lead, strong('ape'), strong('asp')], ben());
    reveal('Anna');
    press('Ant Turn');
    expect(button('Lock in').getAttribute('aria-disabled')).toBe('true');
    press('Asp');
    press('Lock in');
    choose('Ben', 'Bat Jab');
    await play();
    expect(text()).toContain('Anna: Asp was sent out!');
    expect(text()).toContain('Next turn');
  });

  it('closes the curtain again when the page was in the background', () => {
    mount(anna(), ben());
    reveal('Anna');
    press('Ant Kick');
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    hidden.mockRestore();
    expect(page()).not.toMatch(/jab|kick/);
    reveal('Anna');
    expect(button('Ant Kick').getAttribute('aria-pressed')).toBe('false');
  });

  it('lets the loser of a Pokémon choose the next one in the open', async () => {
    mount([strong('ant')], [frail('bat'), strong('bee'), strong('bug')]);
    choose('Anna', 'Ant Jab');
    choose('Ben', 'Bat Jab');
    await play();
    expect(el().querySelector('pv-duel-curtain')).toBeNull();
    expect(text()).toContain('Your choice, Ben');
    expect(text()).toContain('Bat has fainted. Who comes in?');
    expect(page()).not.toMatch(/(bee|bug) (jab|kick)/);
    press('Bug');
    press('Lock in');
    await vi.advanceTimersByTimeAsync(TURN_MS);
    fixture.detectChanges();
    expect(text()).toContain('Ben: Bug was sent out!');
    expect(text()).toContain('Next turn');
  });

  it.each([0, 1] as const)(
    'reports side %i as the winner once and shows its best move',
    async (side) => {
      const teams = [[strong('ant')], [frail('bat')]];
      mount(teams[side]!, teams[1 - side]!);
      choose('Anna', side === 0 ? 'Ant Jab' : 'Bat Jab');
      choose('Ben', side === 0 ? 'Bat Jab' : 'Ant Jab');
      later();
      press('Show the turn');
      // Counted at once, but the board does not give it away before the turn has played.
      expect(winners).toEqual([side]);
      expect(el().querySelector('.score')!.textContent).toContain('0 : 0');
      await vi.advanceTimersByTimeAsync(TURN_MS);
      fixture.detectChanges();
      expect(winners).toEqual([side]);
      expect(el().querySelector('.result h2')!.textContent).toContain(
        side === 0 ? 'Anna wins!' : 'Ben wins!',
      );
      expect(document.activeElement).toBe(el().querySelector('.result h2'));
      expect(el().querySelector('.score')!.textContent).toContain(side === 0 ? '1 : 0' : '0 : 1');
      expect(el().querySelector('pv-highlight-card')!.textContent).toContain('Ant used Ant Jab');
    },
  );

  it('offers no Terastallizing where the rules forbid it', () => {
    mount(anna(), ben(), { tera: false });
    reveal('Anna');
    expect(text()).not.toContain('Terastallize');
  });

  it('ends only after a yes, also from the curtain', async () => {
    mount(anna(), ben());
    const confirm = TestBed.inject(ConfirmService);
    for (const yes of [false, true]) {
      el().querySelector<HTMLButtonElement>('pv-duel-curtain .end')!.click();
      expect(confirm.current()?.title).toBe('End this duel?');
      confirm.answer(yes);
      await vi.advanceTimersByTimeAsync(0);
      expect(ended).toBe(yes ? 1 : 0);
    }
    expect(winners).toEqual([]);
  });
});
