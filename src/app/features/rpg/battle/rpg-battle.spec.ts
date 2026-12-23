import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RpgBattleComponent } from './rpg-battle';
import { RpgService } from '../rpg.service';
import { BattleService } from '../../battle/battle.service';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { CryService } from '../../../core/audio/cry.service';
import { SfxService } from '../../../core/audio/sfx.service';
import { MusicService } from '../../../core/audio/music.service';
import { HeavyAssetPolicy } from '../../../core/update/heavy-assets';
import type { Battler } from '../../../game/engine';
import { makePartyMon } from '../../../game/rpg/party';
import type { PartyMon } from '../../../game/rpg/rpg-types';

/** `weakling` has 1 HP and one PP; `brute` hits hard enough to knock anything out. */
function battler(species: string): Battler {
  const brute = species === 'brute';
  return {
    id: brute ? 68 : 25,
    name: species,
    level: 20,
    types: ['normal'],
    stats: {
      hp: 100,
      attack: brute ? 500 : 20,
      defense: 50,
      'special-attack': 20,
      'special-defense': 50,
      speed: brute ? 200 : 10,
    },
    moves: [{ name: 'pound', type: 'normal', power: 40, accuracy: 0, damageClass: 'physical', pp: 5 }],
    sprite: `${species}.png`,
  } as Battler;
}

describe('RpgBattleComponent', () => {
  let svc: RpgService;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn(), impact: vi.fn() } },
        { provide: CryService, useValue: { play: vi.fn(), impact: vi.fn() } },
        { provide: MusicService, useValue: { duck: vi.fn() } },
        {
          provide: HeavyAssetPolicy,
          useValue: { animatedSprites: () => false, heavyFx: () => false, lean: () => true },
        },
        {
          provide: PokeApiClient,
          useValue: {
            pokemon: (name: string) => Promise.resolve({ id: battler(name).id, name }),
            species: () => Promise.reject(new Error('offline')),
          },
        },
        {
          provide: BattleService,
          useValue: {
            buildBattler: (name: string) => Promise.resolve(battler(name)),
            buildBattlerFromDto: (dto: { name: string }) => Promise.resolve(battler(dto.name)),
          },
        },
      ],
    });
    svc = TestBed.inject(RpgService);
  });

  afterEach(() => vi.useRealTimers());

  const mon = (species: string, hp = 100, extra: Partial<PartyMon> = {}): PartyMon => ({
    ...makePartyMon(species, 25, 20, 100),
    currentHp: hp,
    ...extra,
  });

  function start(party: PartyMon[], foe = 'dummy', nuzlocke = false): void {
    svc.newGame('Red', 1, nuzlocke);
    svc.game.set({ ...svc.game()!, party, flags: { starter: true } });
    svc.startEncounter({ kind: 'wild', foeSpecies: foe, foeLevel: 5, foeCatchRate: 100 });
  }

  async function mount(): Promise<ComponentFixture<RpgBattleComponent>> {
    const fixture = TestBed.createComponent(RpgBattleComponent);
    await run(fixture);
    return fixture;
  }

  async function run(fixture: ComponentFixture<RpgBattleComponent>, ms = 20000): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const button = (f: ComponentFixture<unknown>, text: string) =>
    [...el(f).querySelectorAll('button')].find((b) => b.textContent!.includes(text));

  async function press(f: ComponentFixture<RpgBattleComponent>, text: string): Promise<void> {
    const b = button(f, text);
    expect(b, `button ${text}`).toBeDefined();
    b!.click();
    await run(f);
  }

  it('offers Struggle when every move is out of PP', async () => {
    start([mon('weakling')]);
    const f = await mount();
    const side = (f.componentInstance as unknown as { tb: { active(n: 0): { pp: number[] } } }).tb;
    side.active(0).pp = [0];
    (f.componentInstance as unknown as { syncAll(): void }).syncAll();
    await press(f, 'Fight');
    await press(f, 'Struggle');
    expect(svc.game()!.battle!.foe[0]!.hp).toBeLessThan(100);
  });

  it('checkpoints every turn and resumes the same fight after leaving', async () => {
    start([mon('weakling')]);
    let f = await mount();
    await press(f, 'Fight');
    await press(f, 'Pound');
    const saved = svc.game()!.battle!;
    const foeHp = saved.foe[0]!.hp;
    const myHp = svc.game()!.party[0]!.currentHp;
    expect(foeHp).toBeLessThan(100);
    expect(myHp).toBeLessThan(100);
    f.destroy();

    svc.exitToTitle();
    svc.battleSetup.set(null);
    svc.continue(1);
    expect(svc.phase()).toBe('battle');
    f = await mount();
    expect(svc.game()!.party[0]!.currentHp).toBe(myHp);
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(svc.game()!.battle!.foe[0]!.hp).toBeLessThan(foeHp);
    expect(svc.game()!.battle!.mine[0]!.pp).toEqual([3]);
  });

  it('counts a loss even when the page is left during the knock-out animation', async () => {
    start([mon('weakling')], 'brute', true);
    const f = await mount();
    await press(f, 'Fight');
    button(f, 'Pound')!.click(); // resolved at once, animation still pending
    expect(svc.game()!.party[0]!.currentHp).toBe(0);
    f.destroy();
    await vi.advanceTimersByTimeAsync(5000);

    svc.continue(1);
    await mount();
    expect(svc.phase()).toBe('title');
    expect(svc.slots()[0]!.empty).toBe(true);
  });

  it('writes back an eaten berry', async () => {
    start([mon('weakling', 40, { heldItem: 'sitrus-berry' })]);
    const f = await mount();
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(svc.game()!.party[0]!.heldItem).toBeUndefined();
  });

  it('shows Continue only once the result is booked, and hides the fainted foe', async () => {
    start([mon('brute')], 'dummy');
    const f = await mount();
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(button(f, 'Continue')).toBeDefined();
    expect(el(f).querySelector('.foe .sprite')!.classList).toContain('gone');
    expect(svc.game()!.battle).toBeUndefined();
  });

  it('decides the whiteout from the survivors, not from who won', async () => {
    start([mon('weakling', 40)]);
    const f = await mount();
    const inner = f.componentInstance as unknown as {
      tb: { active(n: 0): { currentHp: number } };
      finalize(won: boolean, ran: boolean): Promise<void>;
    };
    inner.tb.active(0).currentHp = 0; // double knock-out, "won" by the engine
    void inner.finalize(true, false);
    await run(f);
    expect(svc.phase()).toBe('overworld');
    expect(svc.game()!.party[0]!.currentHp).toBe(100);
  });

  it('brings the meal and friendship into the fight, for the own side only', async () => {
    start([mon('brute', 100, { happiness: 159 })], 'dummy');
    svc.game.set({ ...svc.game()!, camp: { meal: 'salad' } });
    const f = await mount();
    const inner = f.componentInstance as unknown as { tb: { active(n: 0 | 1): { battler: Battler; maxHp: number } } };
    expect(inner.tb.active(0).battler.stats.speed).toBe(220);
    expect(inner.tb.active(0).maxHp).toBe(100);
    expect(inner.tb.active(1).battler.stats.speed).toBe(10);
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(svc.party()[0]!.happiness).toBeGreaterThanOrEqual(161);
  });

  it('puts new trust into the result, after the XP, even without the evolution lookup', async () => {
    start([mon('brute', 100, { happiness: 159 })], 'dummy');
    const f = await mount();
    await press(f, 'Fight');
    await press(f, 'Pound');
    const inner = f.componentInstance as unknown as { resultLines(): { text: string }[] };
    const texts = inner.resultLines().map((l) => l.text);
    expect(texts.indexOf('{0} trusts you completely.')).toBeGreaterThan(texts.indexOf('{0} gained {1} XP!'));
    expect(el(f).querySelector('.rb-gains')!.textContent).toContain('Brute trusts you completely.');
    expect(svc.toast()).toBeNull();
  });

  it('keeps the result lines as templates and uses plain groups for the commands', async () => {
    start([mon('brute')], 'dummy');
    const f = await mount();
    expect(el(f).querySelector('.rb-cmd')!.getAttribute('role')).toBe('group');
    await press(f, 'Fight');
    await press(f, 'Pound');
    const inner = f.componentInstance as unknown as { resultLines(): { text: string }[] };
    expect(inner.resultLines()[0]!.text).toBe('{0} gained {1} XP!');
    expect(el(f).querySelector('.rb-gains li')!.textContent).toMatch(/^Brute gained \d+ XP!$/);
  });

  it('leaves the Bag with Escape', async () => {
    start([mon('weakling')]);
    const f = await mount();
    await press(f, 'Bag');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await run(f, 10);
    expect(button(f, 'Fight')).toBeDefined();
  });

  it('rolls a catch from the saved stream: a reload before the throw cannot change it', async () => {
    start([mon('weakling')]);
    const draws: number[] = [];
    const draw = svc.catchRng;
    vi.spyOn(svc, 'catchRng').mockImplementation(() => {
      const rng = draw()!;
      const value = rng.next();
      draws.push(value);
      return { next: () => value } as typeof rng;
    });
    let f = await mount();
    const key = 'pv:rpg:save';
    const beforeThrow = localStorage.getItem(key)!;
    await press(f, 'Bag');
    await press(f, 'Poké Ball');
    const lines = () => [...el(f).querySelectorAll('.rb-log li')].map((li) => li.textContent!.trim());
    const outcome = (all: string[]) => all.find((l) => /Gotcha|broke free/.test(l));
    const first = outcome(lines());
    expect(first).toBeDefined();
    f.destroy();

    localStorage.setItem(key, beforeThrow);
    svc.phase.set('title');
    svc.battleSetup.set(null);
    svc.continue(1);
    f = await mount();
    await press(f, 'Bag');
    await press(f, 'Poké Ball');
    expect(draws).toHaveLength(2);
    expect(draws[1]).toBe(draws[0]);
    expect(outcome(lines())).toBe(first);
  });
  /** Every ball of the stream lands (or not) as the test says. */
  const throwing = (value: number) => vi.spyOn(svc, 'catchRng').mockReturnValue({ next: () => value } as never);

  it('wobbles as often as the roll earned, then shows the dex card and takes a nickname', async () => {
    start([mon('weakling')]);
    throwing(0);
    const f = await mount();
    await press(f, 'Bag');
    await press(f, 'Poké Ball');
    const wobbles = [...el(f).querySelectorAll('.rb-log li')].map((li) => li.textContent!.trim()).filter((l) => l.startsWith('…'));
    expect(wobbles).toEqual(['… … …']);
    expect(el(f).querySelector('.caught .new')).not.toBeNull();
    const input = el(f).querySelector<HTMLInputElement>('.caught input')!;
    input.value = 'Sparky';
    input.dispatchEvent(new Event('input'));
    await press(f, 'Continue');
    expect(svc.game()!.party.map((m) => m.nickname)).toContain('Sparky');
    expect(svc.phase()).toBe('overworld');
  });

  it('breaks free at once on a hopeless throw, and the foe takes its turn', async () => {
    start([mon('weakling')]);
    throwing(0.9999);
    const f = await mount();
    await press(f, 'Bag');
    await press(f, 'Poké Ball');
    const lines = [...el(f).querySelectorAll('.rb-log li')].map((li) => li.textContent!.trim());
    expect(lines).not.toContain('…');
    expect(lines.some((l) => l.includes('broke free'))).toBe(true);
    expect(el(f).querySelector('.ball-path')).toBeNull();
    expect(button(f, 'Fight')).toBeDefined();
  });

  it('fills an XP card through several levels and skips to the end with one tap', async () => {
    start([mon('brute', 100, { level: 5, xp: 125 })]);
    svc.startEncounter({ kind: 'wild', foeSpecies: 'dummy', foeLevel: 60, foeCatchRate: 100 });
    const f = await mount();
    await press(f, 'Fight');
    button(f, 'Pound')!.click();
    await vi.advanceTimersByTimeAsync(3000);
    f.detectChanges();
    el(f).querySelector<HTMLElement>('.rb-result')!.click();
    await run(f, 100);
    const level = svc.game()!.party[0]!.level;
    expect(level).toBeGreaterThan(6);
    expect(el(f).querySelector('.xp-card .lv')!.textContent).toContain(String(level));
    expect(button(f, 'Continue')).toBeDefined();
  });

  it('opens a trainer fight with the versus screen and ends it with the defeat line', async () => {
    svc.newGame('Ash', 1);
    svc.game.set({ ...svc.game()!, party: [mon('brute')], flags: { starter: true } });
    svc.startTrainer(
      { name: 'Lass Mia', team: [{ species: 'dummy', level: 5 }], reward: 100, intro: 'Hi!', defeat: 'Oh no!', flag: 'beat-x' },
      'girl',
    );
    const f = TestBed.createComponent(RpgBattleComponent);
    await run(f, 100);
    expect(el(f).querySelector('.vs')!.textContent).toContain('Ash');
    expect(el(f).querySelectorAll('.vs pv-face')).toHaveLength(2);
    el(f).querySelector<HTMLElement>('.vs')!.click();
    await run(f);
    expect(el(f).querySelector('.vs')).toBeNull();
    expect(button(f, 'Run')!.disabled).toBe(true);
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(el(f).querySelector('.rb-says')!.textContent).toContain('Oh no!');
  });

  it('starts with the PP the Pokémon has left and keeps what remains', async () => {
    start([mon('brute', 100, { moves: ['pound'], pp: [2] })]);
    const f = await mount();
    await press(f, 'Fight');
    await press(f, 'Pound');
    expect(svc.game()!.party[0]!.pp).toEqual([1]);
  });

  it('gives a rematch ace its field', async () => {
    svc.newGame('Red', 1);
    svc.game.set({ ...svc.game()!, party: [mon('brute')], flags: { starter: true } });
    svc.startEncounter({
      kind: 'trainer',
      foeSpecies: 'dummy',
      foeLevel: 5,
      foeCatchRate: 0,
      team: [{ species: 'dummy', level: 5 }],
      elite: { ai: 'elite', teraAce: 0, weather: 'sandstorm' },
    });
    const f = await mount();
    const inner = f.componentInstance as unknown as {
      tb: { state: { field: { weather: string }; parties: { battler: Battler }[][] } };
    };
    expect(inner.tb.state.field.weather).toBe('sand');
    expect(inner.tb.state.parties[1]![0]!.battler.teraType).toBeDefined();
    expect(inner.tb.state.parties[0]![0]!.battler.teraType).toBeUndefined();
  });

  it('gives PP back with an Ether in battle and counts turns for the Quick Ball', async () => {
    start([mon('brute', 100, { moves: ['pound'], pp: [1] })]);
    svc.game.set({ ...svc.game()!, bag: { ether: 1 } });
    const f = await mount();
    await press(f, 'Bag');
    await press(f, 'Ether');
    await press(f, 'Pound');
    expect(svc.game()!.party[0]!.pp).toEqual([5]);
    expect(svc.game()!.bag.ether).toBeUndefined();
    expect(svc.game()!.battle!.turns).toBe(1);
  });
});
