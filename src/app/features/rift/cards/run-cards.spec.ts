import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SfxService } from '../../../core/audio/sfx.service';
import { german } from '../../../../testing/german';
import { shardsMore } from '../../../game/rift/risk';
import { maxHpOf } from '../../../game/rift/run';
import type { RiftState } from '../../../game/rift/types';
import { RiftRun, startRun } from '../run/rift-run';
import { walkTo } from '../run/walk.testing';
import { SETTLE_MS } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { CardMenu } from './card-menu';
import { RiftCardsComponent } from './run-cards';

describe('the pages between two fights', () => {
  let fixture: ComponentFixture<RiftCardsComponent>;
  let el: HTMLElement;
  let run: RiftRun;
  const entered = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    entered.mockClear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), CardMenu, OptionsMenu] });
    vi.spyOn(TestBed.inject(SfxService), 'play').mockImplementation(() => undefined);
  });
  afterEach(() => {
    el.remove();
    vi.useRealTimers();
  });

  function show(what: RiftRun): void {
    run = what;
    fixture = TestBed.createComponent(RiftCardsComponent);
    fixture.componentRef.setInput('run', run);
    fixture.componentRef.setInput('mode', 'keys');
    fixture.componentInstance.enter.subscribe(entered);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const text = (selector = 'section') =>
    el.querySelector(selector)!.textContent.replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [...el.querySelectorAll<HTMLElement>(selector)];
  const click = (target: HTMLElement) => {
    vi.advanceTimersByTime(SETTLE_MS);
    fixture.detectChanges();
    target.click();
    fixture.detectChanges();
  };
  /** The same run with something else in it. */
  const having = (from: RiftRun, change: Partial<RiftState>) =>
    new RiftRun(from.seed, { ...from.state(), ...change });
  /** Rich or poor, for the trader. */
  const withSparks = (from: RiftRun, sparks: number) => having(from, { sparks });

  it('begin every page at its heading and let nothing count in the first moment', () => {
    for (const phase of ['offer', 'fork', 'shop', 'rest', 'riddle'] as const) {
      show(walkTo(startRun('a'), phase));
      expect(document.activeElement).toBe(el.querySelector('h2'));
      const before = run.state();
      for (const button of all('.cards-page button')) button.click();
      expect(run.state()).toBe(before);
      expect(all('.card').every((card) => card.ariaDisabled === 'true')).toBe(true);
      el.remove();
    }
  });

  it('show where you are, your HP and your Sparks', () => {
    show(walkTo(startRun('a'), 'offer'));
    const line = text('pv-rift-line');
    expect(line).toContain('Blossom Meadow');
    expect(line).toContain('Room 1 of 5');
    expect(line).toContain('10 Sparks');
    expect(line).toMatch(/50 \/ \d+/);
    const steps = ['here', 'ahead', 'ahead', 'ahead', 'ahead'];
    all('.dot').forEach((dot, i) => expect([...dot.classList]).toContain(steps[i]));
    expect(all('.dot.boss')).toEqual([all('.dot')[4]]);
    click(all('.card')[0]!);
    expect(text('pv-rift-line')).toContain('1 of 5 rooms done');
    expect(entered).not.toHaveBeenCalled();
  });

  it('open the menu with Escape and with the button', () => {
    show(walkTo(startRun('a'), 'fork'));
    const menu = TestBed.inject(CardMenu).open;
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(menu()).toBe(true);
    menu.set(false);
    el.querySelector<HTMLElement>('pv-rift-line button')!.click();
    expect(menu()).toBe(true);
  });

  it('count the bonus of the risk level into the Rift shards of a door', () => {
    const fork = walkTo(startRun('a'), 'fork');
    const shown = (risk: RiftState['risk']) => {
      show(having(fork, { risk, shards: 40 }));
      const found = all('.card').map((door) => /(\d+) Rift shards?/.exec(door.textContent)?.[1]);
      el.remove();
      return found.map(Number);
    };
    const plain = shown(0);
    expect(plain).toEqual(run.map.doors[1]!.map((kind) => (kind === 'elite' ? 4 : 2)));
    expect(shown(5)).toEqual(plain.map((more) => shardsMore({ shards: 40, risk: 5 }, more)));
    expect(shown(5)).not.toEqual(plain);
  });

  it('say behind which door what is waiting, and what you get there', () => {
    show(walkTo(startRun('a'), 'fork'));
    const kinds = run.map.doors[1]!;
    const doors = all('.card').map((door) => door.textContent.replace(/\s+/g, ' '));
    kinds.forEach((kind, i) => {
      expect(doors[i]).toContain(kind === 'elite' ? 'Elite' : 'Battle');
      expect(doors[i]).toContain(kind === 'elite' ? '20 Sparks' : '10 Sparks');
      expect(doors[i]).toMatch(/Reward:.*Rift shards/);
    });
    click(all('.card')[1]!);
    expect(run.state()).toMatchObject({ phase: 'room', room: 1, path: [0, 1] });
    expect(entered).toHaveBeenCalledOnce();
  });

  it('offer "Take nothing" after a fight only if the rules allow it', () => {
    show(walkTo(startRun('a'), 'offer'));
    expect(text().includes('Take nothing')).toBe(run.can({ t: 'skip' }));
  });

  describe('trader', () => {
    it('takes the price, says so and lays out new cards', () => {
      show(withSparks(walkTo(startRun('a'), 'shop'), 45));
      const names = () => all('.card .name').map((name) => name.textContent);
      const before = names();
      click(all('.card')[0]!);
      expect(run.state().sparks).toBe(15);
      expect(names()).not.toEqual(before);
      expect(text('[role="status"]')).toBe('Bought! New cards are on the table.');
      expect(document.activeElement).toBe(el.querySelector('h2'));
    });

    it('says why something cannot be had', () => {
      show(withSparks(walkTo(startRun('a'), 'shop'), 29));
      const why = () => all('.why').map((one) => one.textContent);
      expect(why()).toEqual(Array(3).fill('You are 1 Spark short.'));
      click(all('.card')[0]!);
      expect(run.state().sparks).toBe(29);
      el.remove();
      show(withSparks(run, 9));
      expect(why()).toEqual([
        ...Array<string>(3).fill('You are 21 Sparks short.'),
        'You are 11 Sparks short.',
        'You are 1 Spark short.',
      ]);
    });

    it('heals as long as something is missing', () => {
      show(withSparks(walkTo(startRun('a'), 'shop'), 999));
      const heal = () => all('.more .card')[0]!;
      const { hp } = run.state();
      const amount = Number(/Heal (\d+) HP/.exec(heal().textContent)![1]);
      click(heal());
      expect(run.state().hp).toBe(hp + amount);
      for (let n = 0; n < 5; n++) click(heal());
      expect(heal().textContent).toContain('Your HP are full.');
      const { sparks } = run.state();
      click(heal());
      expect(run.state().sparks).toBe(sparks);
    });

    it('shows on the button itself what a heal has done, and what the next one would do', () => {
      show(having(walkTo(startRun('a'), 'shop'), { sparks: 60, hp: 30 }));
      const max = maxHpOf(run.state());
      const heal = () => all('.more .card')[0]!.textContent.replace(/\s+/g, ' ');
      const amount = Number(/Heal (\d+) HP/.exec(heal())![1]);
      expect(heal()).toContain(`Then you have ${30 + amount} of ${max} HP.`);
      expect(heal()).not.toContain('You now have');
      for (const [times, sparks] of [
        [1, 40],
        [2, 20],
      ] as const) {
        click(all('.more .card')[0]!);
        const now = `You now have ${30 + times * amount} of ${max} HP.`;
        expect(heal()).toContain(`${now} You have ${sparks} Sparks.`);
        // For whoever listens; it changes with every heal, or the second one would not be heard.
        expect(text('[role="status"]')).toBe(`That did you good! ${now}`);
      }
      click(all('.more .card')[1]!);
      expect(heal()).not.toContain('You now have');
    });

    it('lets you go', () => {
      show(walkTo(startRun('a'), 'shop'));
      click(el.querySelector<HTMLElement>('.cards-actions button')!);
      expect(run.state().phase).toBe('fork');
    });
  });

  describe('rest', () => {
    it('says how many HP you get, and gives exactly those', () => {
      show(walkTo(startRun('a'), 'rest'));
      const [amount, then] = /back (\d+) HP.*Then you have (\d+) of/
        .exec(text())!
        .slice(1)
        .map(Number);
      const { hp } = run.state();
      expect(then).toBe(hp + amount!);
      click(all('.card')[0]!);
      expect(run.state()).toMatchObject({ phase: 'fork', hp: then });
    });

    it('asks for nothing when there is nothing to choose', () => {
      const from = walkTo(startRun('a'), 'rest');
      const items = { boons: [{ id: 'ice-first', rank: 2 }], items: ['leftovers'] } as const;
      const hp = maxHpOf({ ...from.state(), build: items });
      show(having(from, { build: items, hp }));
      expect(all('.card.shut')).toHaveLength(all('.card').length);
      expect(text('header p')).toBe(
        'There is nothing to do for you here now. Take a deep breath, then go on.',
      );
      const button = el.querySelector<HTMLElement>('.cards-actions button')!;
      expect(button.textContent.trim()).toBe('Go on');
      click(button);
      expect(run.state().phase).toBe('fork');
      el.remove();
      show(having(from, { build: items, hp: hp - 1 }));
      expect(text('header p')).toBe('Choose one thing before you go on.');
      expect(text('.cards-actions')).toBe('Take nothing');
    });

    it('says at its door what it is worth to you now', () => {
      const from = startRun('a');
      for (const at of ['fork', 'room', 'offer', 'fork'] as const) walkTo(from, at);
      expect(from.map.doors[from.state().room + 1]).toContain('rest');
      const door = (hp: number, rank: 1 | 2) => {
        const build = { boons: [{ id: 'ice-first', rank }], items: ['leftovers'] } as const;
        const max = maxHpOf(from.state());
        show(having(from, { build, hp: Math.min(hp, max) }));
        const words = all('.card').find(
          (card) => card.querySelector('.name')!.textContent === 'Rest',
        )!;
        const said = words.querySelector('.limit')!.textContent;
        el.remove();
        return said.replace(/\d+/, 'N');
      };
      expect([door(9, 1), door(9, 2), door(999, 1), door(999, 2)]).toEqual([
        'You would get back N HP now.',
        'You would get back N HP now. None of your cards can get better.',
        'Your HP are full.',
        'Nothing to gain right now: your HP are full, and none of your cards can get better.',
      ]);
    });

    it('makes a boon better and shows what it was so far', () => {
      const boons = [
        { id: 'ice-first', rank: 2 },
        { id: 'fire-first', rank: 1 },
      ] as const;
      show(having(walkTo(startRun('a'), 'rest'), { build: { boons, items: [] } }));
      expect(all('.card')).toHaveLength(2);
      const card = all('.card')[1]!;
      expect(card.textContent).toContain('Better: rank 2');
      expect(card.textContent).toContain('So far: ');
      click(card);
      expect(run.state().build.boons).toEqual([
        { id: 'ice-first', rank: 2 },
        { id: 'fire-first', rank: 2 },
      ]);
    });

    it('promises for both ranks only what the level of risk leaves of a heal', () => {
      const boons = [{ id: 'grass-first', rank: 1 }] as const;
      const from = walkTo(startRun('a'), 'rest');
      show(having(from, { build: { boons, items: [] }, risk: 4 }));
      const card = all('.card')[1]!.textContent;
      const heals = [...card.matchAll(/get back (\d+) HP/g)].map(([, hp]) => hp);
      expect(heals.sort()).toEqual(['2', '3']);
    });
  });

  describe('riddle', () => {
    it('says at once that the answer is right, and then gives a card', () => {
      show(walkTo(startRun('a'), 'riddle'));
      const { right } = run.riddle();
      expect(text('h2')).toMatch(/^Which type /);
      click(all('.card')[right]!);
      expect(text('h2')).toBe('Right!');
      expect(text()).toContain('Now you may choose a card.');
      expect(all('.mark').map((mark) => mark.textContent.trim())).toEqual(['Right answer']);
      expect(document.activeElement).toBe(el.querySelector('h2'));
      click(el.querySelector<HTMLElement>('.cards-actions button')!);
      expect(el.querySelector('pv-rift-offer')).not.toBeNull();
    });

    it('names the right type after a wrong answer, and what you get all the same', () => {
      show(walkTo(startRun('a'), 'riddle'));
      const { right, answers } = run.riddle();
      const wrong = (right + 1) % 3;
      const { sparks } = run.state();
      click(all('.card')[wrong]!);
      const gained = run.state().sparks - sparks;
      expect(gained).toBeGreaterThan(0);
      expect(text('h2')).toBe('That was not it.');
      expect(text('.truth').toLowerCase()).toMatch(new RegExp(`^${answers[right]} `));
      expect(text()).toContain(`You still get ${gained} Sparks.`);
      expect(all('.told')[right]!.textContent).toContain('Right answer');
      expect(all('.told')[wrong]!.textContent).toContain('Your answer');
      click(el.querySelector<HTMLElement>('.cards-actions button')!);
      expect(el.querySelector('pv-rift-fork')).not.toBeNull();
    });
  });

  it('say it when the browser does not save, and only then', () => {
    show(walkTo(startRun('a'), 'offer'));
    expect(el.querySelector('.cards-news')).toBeNull();
    fixture.componentRef.setInput('unsaved', true);
    fixture.detectChanges();
    expect(text('.cards-news')).toContain('cannot save right now');
  });

  it('speak German', async () => {
    await german();
    show(walkTo(startRun('a'), 'fork'));
    expect(text('h2')).toBe('Wähle eine Tür');
    el.remove();
    show(withSparks(walkTo(startRun('a'), 'shop'), 29));
    expect(text('.why')).toBe('Dir fehlt noch 1 Funke.');
    // The words that are put together in code, which the check of literals cannot see.
    const from = startRun('a');
    for (const at of ['fork', 'room', 'offer', 'fork'] as const) walkTo(from, at);
    const max = maxHpOf(from.state());
    for (const hp of [9, max]) {
      for (const rank of [1, 2] as const) {
        el.remove();
        const build = { boons: [{ id: 'ice-first', rank }], items: [] } as const;
        show(having(from, { build, hp }));
        expect(text('.limit')).toMatch(/KP/);
        expect(text('.limit')).not.toMatch(/HP|cards/);
      }
    }
  });
});
