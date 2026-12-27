import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import { SfxService } from '../../../core/audio/sfx.service';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { ModesStore } from '../../../core/modes/modes.store';
import { dailyHero } from '../../../game/rift/daily';
import { SETTLE_MS } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { CLEARED, walkTo } from '../run/walk.testing';
import { slugOf } from '../start/heroes';
import { RiftDailyComponent } from './daily-page';

const TODAY = '2026-12-27';

describe('The page of the Daily Run', () => {
  let fixture: ComponentFixture<RiftDailyComponent>;
  let el: HTMLElement;
  let rift: RiftService;
  let heard: string[];

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TODAY}T21:30:00Z`));
    TestBed.configureTestingModule({ providers: [provideRouter([]), OptionsMenu, RiftService] });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation(() => undefined);
    rift = TestBed.inject(RiftService);
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    localStorage.clear();
  });

  function show(): void {
    heard = [];
    const menu = TestBed.inject(OptionsMenu);
    menu.daily = { begin: () => heard.push('begin'), resume: () => heard.push('resume') };
    vi.spyOn(menu, 'close').mockImplementation(() => void heard.push('close'));
    fixture = TestBed.createComponent(RiftDailyComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const text = (selector = '.camp') =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const names = () => [...el.querySelectorAll('.bar button')].map((one) => one.textContent.trim());
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((one) => one.textContent.trim() === name)!;
  const click = (name: string) => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
    button(name).click();
    fixture.detectChanges();
  };
  const goTo = (when: string) => {
    vi.setSystemTime(new Date(when));
    vi.advanceTimersByTime(15_000);
    fixture.detectChanges();
  };

  it('says who plays, what is different, what it brings and until when', () => {
    show();
    const name = TestBed.inject(SpeciesNamesService).name(slugOf(dailyHero(TODAY)));
    expect(text('pv-rift-hero-face')).toContain(name);
    expect(text('.coins')).toBe('Up to 80 coins today');
    expect(text('.facts')).toBe('Streak 0Best: 0 of 15 rooms New in 2 h 30 min');
    const rules = text('.rules');
    for (const part of [
      'the same rooms and the same foes',
      'Risk level 1 · Foes and bosses have 15% more HP.',
      'Rift Camp does not count',
      'brings 20 coins, and winning brings 20 more',
      'If you end it yourself, it brings no coins',
      'the second time with half your HP. The third time the run is over.',
    ]) {
      expect(rules).toContain(part);
    }
    expect(names()).toEqual(['Start the Daily Run', 'Back']);
  });

  it('says beside the button that there is one try, as long as it begins one', async () => {
    show();
    expect(text('.bar .once')).toBe('You have one try today.');
    fixture.destroy();
    await rift.startDaily();
    show();
    expect(el.querySelector('.once')).toBeNull();
    goTo('2026-12-28T00:00:10Z');
    expect(text('.today .once')).toBe('You have one try today.');
    expect(el.querySelectorAll('.once')).toHaveLength(1);
  });

  it('begins once, and not with an old press', () => {
    show();
    button('Start the Daily Run').click();
    expect(heard).toEqual([]);
    click('Start the Daily Run');
    button('Start the Daily Run').click();
    expect(heard).toEqual(['begin']);
  });

  it('says when no coins are left for today, and that playing is still worth it', () => {
    TestBed.inject(ModesStore).award('safari', 150);
    show();
    expect(text('.coins')).toBe('Daily coin limit reached.');
    expect(text()).toContain('You can still play for your streak and for Rift shards.');
  });

  it('says before going on how often the room can begin anew, and what that costs', async () => {
    await rift.startDaily();
    const { hp } = rift.play()!.state();
    show();
    expect(names()).toEqual(['Continue', 'Back']);
    expect(text('.where')).toContain('Blossom Meadow, room 1 of 5');
    expect(text('.cost')).toContain('2 more times: now for free');
    await rift.resumeDaily();
    fixture.detectChanges();
    expect(text('.cost')).toContain(`for the last time`);
    expect(text('.cost')).toContain(`you start with ${Math.floor(hp / 2)} instead of ${hp}.`);
    await rift.resumeDaily();
    fixture.detectChanges();
    expect(rift.play()!.state().hp).toBe(Math.floor(hp / 2));
    // No zone is cleared yet, so there is nothing to promise.
    expect(text('.cost')).toMatch(/twice already, so the run is over now\.$/);
    expect(el.querySelector('.coins')).toBeNull();
    expect(names()).toEqual(['Show the result', 'Back']);
    click('Show the result');
    button('Show the result').click();
    expect(heard).toEqual(['resume']);
  });

  it('promises no coins that the limit would cut when going on ends the run', async () => {
    await rift.startDaily();
    const run = rift.play()!;
    while (run.state().room < 5) {
      if (run.state().phase === 'room') run.act(CLEARED);
      walkTo(run, 'room');
    }
    for (let n = 0; n < 2; n++) await rift.resumeDaily();
    TestBed.inject(ModesStore).award('safari', 140);
    show();
    expect(text('.cost')).toMatch(/twice already, so the run is over now\.$/);
    expect(text('.coins')).toBe('Up to 10 coins today');
    expect(text()).toContain('You can also finish this run tomorrow and get its coins then.');
    TestBed.inject(ModesStore).award('safari', 10);
    fixture.detectChanges();
    expect(text('.coins')).toBe('Daily coin limit reached.');
    expect(text()).toContain('You can also finish this run tomorrow and get its coins then.');
    // Tomorrow the limit is a new one, and the promise holds.
    goTo('2026-12-28T00:00:10Z');
    expect(text('.cost')).toContain('You still get the coins for the zones you have cleared.');
    expect(text()).not.toContain('You can also finish this run tomorrow');
  });

  it('promises the coins of the cleared zones when going on ends the run', async () => {
    await rift.startDaily();
    const run = rift.play()!;
    while (run.state().room < 5) {
      if (run.state().phase === 'room') run.act(CLEARED);
      walkTo(run, 'room');
    }
    for (let n = 0; n < 2; n++) await rift.resumeDaily();
    show();
    expect(text('.cost')).toContain('You still get the coins for the zones you have cleared.');
    expect(el.querySelector('.coins')).toBeNull();
    // What is left to earn is that of the next day.
    goTo('2026-12-28T00:00:10Z');
    expect(text('.coins')).toBe('Up to 80 coins today');
  });

  it('costs nothing between two rooms', async () => {
    await rift.startDaily();
    walkTo(rift.play()!, 'offer');
    show();
    expect(text('.cost')).toBe('You go on exactly where you stopped.');
  });

  it('offers the older run and the one of today, and asks before the older one ends', async () => {
    await rift.startDaily();
    rift.play()!.act(CLEARED);
    show();
    goTo('2026-12-28T00:00:10Z');
    expect(text('#rift-daily-about')).toBe('Your older Daily Run is still open');
    // Three in the bar would leave a small phone with large text nothing to read.
    expect(names()).toEqual(['Continue', 'Back']);
    expect(text('pv-rift-hero-face + .today button')).toBe('Start today’s run');
    click('Start today’s run');
    expect(text('pv-rift-daily-ask')).toContain('then ends and brings no coins.');
    expect(text('pv-rift-daily-ask')).toMatch(/You keep its \d+ Rift shards?\./);
    expect(document.activeElement!.textContent.trim()).toBe('Keep the older run');
    // The second press of a double one does not answer.
    button('End it and start today’s run').click();
    click('Keep the older run');
    expect([el.querySelector('pv-rift-daily-ask'), heard]).toEqual([null, []]);
    click('Start today’s run');
    click('End it and start today’s run');
    expect(el.querySelector('pv-rift-daily-ask')).toBeNull();
    expect(heard).toEqual(['begin']);
  });

  it('is only to be read when today is done, until the next day begins', async () => {
    await rift.startDaily();
    rift.play()!.act({ t: 'down', ticks: 1, kills: 0 });
    show();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(text('#rift-daily-about')).toBe('You have played today');
    });
    expect(text('.score')).toBe('0 of 15 rooms done');
    expect(el.querySelector('.rules, .coins')).toBeNull();
    expect(names()).toEqual(['Back']);
    click('Back');
    expect(heard).toEqual(['close']);
    goTo('2026-12-28T00:00:10Z');
    // What the button does has changed under the finger.
    button('Start the Daily Run').click();
    expect(heard).toEqual(['close']);
    click('Start the Daily Run');
    expect(heard).toEqual(['close', 'begin']);
  });

  it('closes with Escape, and leaves an open free run alone', async () => {
    await rift.start(4);
    show();
    expect(text()).toContain('Your open free run stays as it is.');
    expect(document.activeElement).toBe(el.querySelector('#rift-daily'));
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(heard).toEqual(['close']);
  });

  it('speaks German', async () => {
    vi.useRealTimers();
    await german();
    await rift.startDaily();
    show();
    expect(text()).toContain('Tageslauf');
    expect(text()).toContain('2-mal: jetzt kostenlos');
    expect(text()).not.toMatch(/\b(the|you|your|run|and|with|room|coins)\b/i);
  });
});
