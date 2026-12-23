import { Component, input, output, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBattler } from '../../../testing/battle';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import type { SideIndex } from '../../game/engine';
import type { TeamSet } from '../../game/team/team-set';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { DuelComponent } from './duel';
import { DuelMatchComponent, type DuelMatchSetup } from './duel-match';
import { asSavedDuel } from './duel-save';
import { DuelTeamsService } from './duel-teams.service';

@Component({ selector: 'pv-duel-match', template: '' })
class StubMatch {
  static last: StubMatch;
  readonly setup = input.required<DuelMatchSetup>();
  readonly wins = input<unknown>();
  readonly settled = output<SideIndex>();
  readonly ended = output<void>();
  readonly rematch = output<void>();
  readonly changeTeams = output<void>();
  readonly resetSeries = output<void>();
  constructor() {
    StubMatch.last = this;
  }
}

const trait = (id: number): Trait =>
  ({
    id,
    name: `mon-${id}`,
    types: [POKEMON_TYPES[id % POKEMON_TYPES.length]!],
    legendary: false,
    mythical: false,
    baby: false,
    evolvesFrom: null,
    chain: id,
    stats: [80, 80, 80, 80, 80, 80],
  }) as unknown as Trait;

const set = (id: number, nickname = ''): TeamSet => ({
  id,
  nickname,
  ability: '',
  moves: ['hyper-beam'],
  level: 50,
  natureName: '',
});

describe('DuelComponent', () => {
  let fixture: ComponentFixture<DuelComponent>;
  const roster = signal<TeamSet[]>([]);
  const build = vi.fn<DuelTeamsService['build']>();

  beforeEach(() => {
    roster.set([]);
    build.mockReset();
    build.mockImplementation((sets) =>
      Promise.resolve({
        team: sets.map((s) => makeBattler({ id: s.id, name: `mon-${s.id}` })),
        failed: [],
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: TRAIT_INDEX_LOADER,
          useValue: () => Promise.resolve(Array.from({ length: 90 }, (_, i) => trait(i + 1))),
        },
        { provide: TEAM_DATA_LOADER, useValue: () => Promise.resolve({ forms: [] }) },
        { provide: TeamBuilderService, useValue: { stored: () => roster() } },
      ],
    });
    TestBed.overrideComponent(DuelComponent, {
      remove: { imports: [DuelMatchComponent] },
      add: { imports: [StubMatch] },
    });
  });
  afterEach(() => fixture.destroy());

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(DuelComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    const teams = TestBed.inject(DuelTeamsService);
    vi.spyOn(teams, 'build').mockImplementation(build);
    await settle();
  }
  const settle = async () => {
    fixture.detectChanges();
    // One macrotask: every promise of the stubs is through by then.
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent.replace(/\s+/g, ' ');
  const cards = () => [...el().querySelectorAll<HTMLElement>('pv-duel-player')];
  const lineup = (side: SideIndex) =>
    [...cards()[side]!.querySelectorAll('.lineup strong')].map((s) => s.textContent);
  const press = async (label: string, root: HTMLElement = el()) => {
    const hit = [...root.querySelectorAll('button')].find((b) => b.textContent.includes(label));
    if (!hit) throw new Error(`no button "${label}"`);
    hit.click();
    await settle();
  };
  const stored = () => JSON.parse(localStorage.getItem('pv:duel:match') ?? 'null')?.data;

  it('starts with two random teams at once', async () => {
    await mount();
    expect(lineup(0)).toHaveLength(3);
    expect(lineup(1)).toHaveLength(3);
    const before = [...lineup(0), ...lineup(1)];
    expect(new Set(before).size).toBe(6);
    await press('Roll the random');
    expect([...lineup(0), ...lineup(1)]).not.toEqual(before);
    await press('6');
    expect(lineup(1)).toHaveLength(6);
    await press('Start duel');
    const match = StubMatch.last.setup();
    expect(match.names).toEqual(['Player 1', 'Player 2']);
    expect(match.teams[1]).toHaveLength(6);
    expect(match.tera).toBe(true);
  });

  it('counts the series, takes turns at choosing first and keeps both', async () => {
    await mount();
    await press('Start duel');
    const first = StubMatch.last.setup();
    expect(first.first).toBe(0);
    StubMatch.last.settled.emit(1);
    StubMatch.last.rematch.emit();
    await settle();
    const second = StubMatch.last.setup();
    expect(second.first).toBe(1);
    expect(second.seed).not.toBe(first.seed);
    expect(second.teams).toBe(first.teams);
    StubMatch.last.settled.emit(1);
    StubMatch.last.changeTeams.emit();
    await settle();
    expect(text()).toContain('Player 1 0 : 2 Player 2');
    expect(document.activeElement).toBe(el().querySelector('h1'));
    expect(stored().wins).toEqual([0, 2]);
    // Only the duel's own key: no coins, records or collection.
    expect(Object.keys(localStorage).filter((k) => k !== 'pv:locale')).toEqual(['pv:duel:match']);
    await press('Back to 0 : 0');
    expect(text()).toContain('Player 1 0 : 0 Player 2');
  });

  it('asks before a running fight is left, and only then', async () => {
    await mount();
    const duel = fixture.componentInstance;
    const confirm = TestBed.inject(ConfirmService);
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(duel.canLeave()).toBe(true);
    expect(unload()).toBe(false);
    await press('Start duel');
    expect(unload()).toBe(true);
    const answer = duel.canLeave();
    expect(confirm.current()?.title).toBe('Leave the duel?');
    confirm.answer(false);
    expect(await answer).toBe(false);
    StubMatch.last.settled.emit(0);
    expect(duel.canLeave()).toBe(true);
    await settle();
    expect(unload()).toBe(false);
  });

  it('fields the own team in the chosen order and fills up with random ones', async () => {
    roster.set([set(1, 'Uno'), set(2, 'Dos'), set(3, 'Tres'), set(4, 'Four')]);
    await mount();
    await press('My team', cards()[0]);
    expect(lineup(0)).toEqual(['Uno', 'Dos', 'Tres']);
    await press('Uno', cards()[0]);
    await press('Four', cards()[0]);
    expect(lineup(0)).toEqual(['Dos', 'Tres', 'Four']);
    // Full: another one needs a free place first.
    await press('Uno', cards()[0]);
    expect(lineup(0)).toEqual(['Dos', 'Tres', 'Four']);
    await press('6');
    expect(lineup(0)).toHaveLength(6);
    expect(text()).toContain('Player 1 gets random partners');
    expect(el().innerHTML).not.toMatch(/hyper.beam/i);
  });

  it('fields the rest of the own team first when the teams get bigger', async () => {
    roster.set(['A', 'B', 'C', 'D', 'E', 'F'].map((name, i) => set(i + 1, name)));
    await mount();
    await press('My team', cards()[0]);
    await press('A', cards()[0]!.querySelector<HTMLElement>('.roster')!);
    await press('E', cards()[0]!.querySelector<HTMLElement>('.roster')!);
    expect(lineup(0)).toEqual(['B', 'C', 'E']);
    await press('6');
    expect(lineup(0)).toEqual(['B', 'C', 'E', 'A', 'D', 'F']);
    expect(text()).not.toContain('Player 1 gets random partners');
  });

  it('takes a pasted team without leaving its moves on the screen', async () => {
    await mount();
    const read = vi.spyOn(TestBed.inject(DuelTeamsService), 'read').mockResolvedValue({
      ok: true,
      team: [set(5, 'Red'), set(6), set(7)],
      notes: [{ kind: 'unknown-move', member: 0, value: 'hyper-beam' }],
    });
    await press('Paste a team', cards()[1]);
    expect(text()).toContain('Paste a team for Player 2 first.');
    await press('Start duel');
    expect(build).not.toHaveBeenCalled();
    const area = el().querySelector('textarea')!;
    area.value = 'Red @ hyper-beam';
    area.dispatchEvent(new Event('input'));
    await press('Load team');
    expect(read).toHaveBeenCalledWith('Red @ hyper-beam');
    expect(lineup(1)).toEqual(['Red', 'Mon 6', 'Mon 7']);
    expect(area.value).toBe('');
    expect(el().innerHTML).not.toMatch(/hyper.beam/i);
    expect(text()).toContain('Some details of the text were left out.');
  });

  it('never starts short: names what is missing and offers random ones', async () => {
    roster.set([set(1, 'Uno'), set(2, 'Dos'), set(3, 'Tres')]);
    await mount();
    await press('My team', cards()[0]);
    build.mockImplementation((sets) =>
      Promise.resolve({
        team: sets.filter((s) => s.id !== 2).map((s) => makeBattler({ id: s.id })),
        failed: sets.filter((s) => s.id === 2),
      }),
    );
    await press('Start duel');
    expect(el().querySelector('pv-duel-match')).toBeNull();
    expect(text()).toContain('Could not load: Dos.');
    await press('Take random ones instead');
    const ids = StubMatch.last.setup().teams[0].map((m) => m.id);
    expect(ids).toHaveLength(3);
    expect(ids).not.toContain(2);
  });
});

describe('saved duel', () => {
  it('replaces whatever is damaged', () => {
    expect(asSavedDuel('x')).toBeUndefined();
    const saved = asSavedDuel({
      players: [{ name: 7, source: 'cheat', friend: [{ id: 0 }, set(5)], picks: [1, 1, -2] }],
      rules: { size: 4, tera: 'no' },
      wins: [3, 'x'],
      first: 9,
    })!;
    expect(saved.players[0]).toMatchObject({ name: '', source: 'random', picks: [1] });
    expect(saved.players[0].friend.map((s) => s.id)).toEqual([5]);
    expect(saved.players[1].source).toBe('random');
    expect(saved).toMatchObject({ rules: { size: 3, tera: true }, wins: [3, 0], first: 0 });
  });
});
