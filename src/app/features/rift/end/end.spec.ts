import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { german } from '../../../../testing/german';
import { SfxService } from '../../../core/audio/sfx.service';
import { ModesStore } from '../../../core/modes/modes.store';
import type { RiftState } from '../../../game/rift/types';
import { SETTLE_MS } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import type { RiftRun } from '../run/rift-run';
import { walkTo } from '../run/walk.testing';
import { RiftEndComponent } from './end';

const META = 'pv:modes:rift:meta';

describe('The result of a run', () => {
  let fixture: ComponentFixture<RiftEndComponent>;
  let el: HTMLElement;
  let rift: RiftService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), OptionsMenu, RiftService],
    });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation(() => undefined);
    rift = TestBed.inject(RiftService);
  });
  afterEach(() => {
    el.remove();
    vi.useRealTimers();
    localStorage.clear();
  });

  const flush = () => new Promise((resolve) => setTimeout(resolve));
  function show(state: RiftState): void {
    // Only now: what is settled before needs real time.
    vi.useFakeTimers();
    fixture = TestBed.createComponent(RiftEndComponent);
    fixture.componentRef.setInput('state', state);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const started = async (): Promise<RiftRun> => {
    await rift.start(4);
    return rift.play()!;
  };
  const text = (selector = 'section') =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const rows = () =>
    [...el.querySelectorAll('dl > div')].map((row) =>
      [...row.children].map((part) => part.textContent.trim()).join(': '),
    );
  const buttons = () => [...el.querySelectorAll<HTMLElement>('.cards-actions button')];
  const click = (target: HTMLElement) => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
    target.click();
    fixture.detectChanges();
  };

  it('tells how far you came, what you got and what you own', async () => {
    const run = await started();
    walkTo(run, 'offer');
    run.act({ t: 'pick', i: 0 });
    walkTo(run, 'room');
    const { shards, ticks, build } = run.state();
    run.act({ t: 'down', ticks: 60 * 75 - ticks, kills: 9 });
    await flush();
    show(run.state());
    expect(document.activeElement).toBe(el.querySelector('h2'));
    expect(text('h2')).toBe('The run is over');
    expect(text('#rift-how')).toContain('worn out');
    expect(rows()).toEqual([
      'Your Pokémon: Charmander',
      'Room reached: 2 of 15',
      'Time in the rooms: 1:15',
      `Foes defeated: ${run.state().kills}`,
      `Rift shards from this run: ${shards}`,
      `All your Rift shards: ${shards}`,
    ]);
    expect(el.querySelectorAll('.build li')).toHaveLength(build.boons.length + build.items.length);
    expect(el.querySelector('.note, #rift-help')).toBeNull();
  });

  it('celebrates a win, and does not blame anybody for ending it', async () => {
    const won = walkTo(await started(), 'end').state();
    show(won);
    expect(text('h2')).toBe('You made it!');
    expect(rows()[1]).toBe('Room reached: 15 of 15');
    el.remove();
    show({ ...won, won: false, hp: 20 });
    expect(text('#rift-how')).toBe('You have ended it yourself.');
  });

  it('says what the first win paid, and why it was not all of it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') });
    TestBed.inject(ModesStore).award('safari', 120);
    const won = walkTo(await started(), 'end').state();
    await flush();
    show(won);
    expect(text()).toContain('Your first win');
    expect(text('pv-payout-line')).toMatch(/\+30 coins.*Daily coin limit reached\./);
    el.remove();
    vi.useRealTimers();
    const run = await started();
    run.act({ t: 'quit' });
    await flush();
    show(run.state());
    expect(el.querySelector('pv-payout-line')).toBeNull();
  });

  it('counts the rooms begun anew, and names the help in a friendly way', async () => {
    const run = await started();
    run.act({ t: 'resume' });
    run.act({ t: 'assist', assist: { tempo: 85, warnPct: 160, damagePct: 100 } });
    run.act({ t: 'assist', assist: { tempo: 100, warnPct: 100, damagePct: 100 } });
    run.act({ t: 'quit' });
    show(run.state());
    expect(rows()).toContain('Rooms begun anew: 1');
    expect(text('#rift-help')).toBe('This is how you made it fit you');
    const help = [...el.querySelectorAll('[aria-labelledby="rift-help"] li')];
    expect(help.map((one) => one.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Tempo 85%',
      'Warnings 160%',
    ]);
  });

  it('says it when the browser could not save, and tries again', async () => {
    const run = await started();
    const write = Storage.prototype.setItem.bind(localStorage);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === META) throw new DOMException('full', 'QuotaExceededError');
      write(key, value);
    });
    run.act({ t: 'quit' });
    await flush();
    show(run.state());
    expect(el.querySelector('.note')!.getAttribute('role')).toBe('alert');
    expect(text('.note')).toContain('does not count yet');
    expect(text('dl')).not.toContain('All your Rift shards');
    spy.mockRestore();
    click(el.querySelector<HTMLElement>('.note button')!);
    vi.useRealTimers();
    await flush();
    fixture.detectChanges();
    expect(el.querySelector('.note')).toBeNull();
    expect(text('dl')).toContain('All your Rift shards');
  });

  it('says that a run which was only tried out does not count', () => {
    rift.startTrial(4, 'a');
    const run = rift.play()!;
    run.act({ t: 'quit' });
    show(run.state());
    expect(text('.note')).toContain('was not saved');
    expect(el.querySelector('.note button')).toBeNull();
  });

  it('leads to the next run, to another Pokémon and out, but not with an old press', async () => {
    const run = await started();
    run.act({ t: 'quit' });
    show(run.state());
    const heard: string[] = [];
    fixture.componentInstance.playAgain.subscribe(() => heard.push('again'));
    fixture.componentInstance.another.subscribe(() => heard.push('another'));
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const isStep = (one: HTMLElement) => !['Options', 'Help'].includes(one.textContent.trim());
    for (const one of buttons().filter(isStep)) one.click();
    expect([heard, go.mock.calls]).toEqual([[], []]);
    click(buttons()[0]!);
    click(buttons()[1]!);
    click(buttons().at(-1)!);
    expect([heard, go.mock.calls]).toEqual([['again', 'another'], [['/play']]]);
  });

  it('speaks German', async () => {
    await german();
    const run = await started();
    run.act({ t: 'assist', assist: { tempo: 85, warnPct: 130, damagePct: 70 } });
    run.act({ t: 'quit' });
    show(run.state());
    expect(rows()[0]).toBe('Dein Pokémon: Glumanda');
    expect(text()).toContain('So hast Du es Dir passend gemacht');
    expect(text()).not.toMatch(/\b(Rift|Room|Warnings|Damage|Play)\b/);
  });
});
