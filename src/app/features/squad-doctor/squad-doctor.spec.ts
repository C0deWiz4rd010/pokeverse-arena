import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import shipped from '../../../../public/data/traits.json';
import { FORM_INDEX_LOADER } from '../../core/api/form-index';
import { TRAIT_INDEX_LOADER, parseTraits } from '../../core/api/trait-index';
import type { PokemonType } from '../../core/utils/type-chart';
import { rateTeam, type RatedMember } from '../../game/team/team-rating';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { SquadDoctorComponent, type DoctorHighlight } from './squad-doctor';

const traits = parseTraits(shipped);
const member = (id: number, name: string, types: PokemonType[]) => ({
  uid: `m${id}`,
  id,
  name,
  nickname: '',
  types,
  baseStats: {
    hp: 80,
    attack: 80,
    defense: 80,
    'special-attack': 80,
    'special-defense': 80,
    speed: 80,
  },
});

async function render(members = [member(1, 'bird', ['flying']), member(2, 'moth', ['bug'])]) {
  const team = signal(members);
  const ratedTeam = () => team().map((m): RatedMember => ({ name: m.name, types: m.types }));
  const store = {
    team,
    ratedTeam: signal(ratedTeam()),
    rating: () => rateTeam(ratedTeam()),
    pending: signal([]),
    canUndo: signal(true),
    swap: vi.fn().mockResolvedValue(true),
    undo: vi.fn().mockReturnValue(true),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: TeamBuilderService, useValue: store },
      { provide: TRAIT_INDEX_LOADER, useValue: async () => traits },
      { provide: FORM_INDEX_LOADER, useValue: async () => [] },
    ],
  });
  const fixture = TestBed.createComponent(SquadDoctorComponent);
  const highlights: (DoctorHighlight | null)[] = [];
  fixture.componentInstance.highlight.subscribe((h) => highlights.push(h));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, store, highlights };
}

describe('SquadDoctorComponent', () => {
  it('asks for a Pokémon first', async () => {
    const { el } = await render([]);
    expect(el.textContent).toContain('Add at least one Pokémon first.');
  });

  it('marks the members of the chosen shared weakness', async () => {
    const { fixture, el, highlights } = await render();
    const rock = [...el.querySelectorAll<HTMLButtonElement>('.findings button')].find((b) =>
      b.textContent!.includes('Rock'),
    )!;
    rock.click();
    await fixture.whenStable();
    expect(highlights.at(-1)).toEqual({ type: 'rock', uids: ['m1', 'm2'] });
  });

  it('keeps the chosen finding and the filters when it is opened again', async () => {
    const { fixture, el } = await render();
    const chosen = (root: HTMLElement) =>
      root.querySelector('.findings [aria-checked="true"]')!.textContent!.trim();
    [...el.querySelectorAll<HTMLButtonElement>('.findings button')].at(-1)!.click();
    el.querySelectorAll<HTMLInputElement>('details input')[3]!.click();
    await fixture.whenStable();
    const before = chosen(el);
    expect(before).not.toBe('Show all');
    fixture.destroy();
    const again = TestBed.createComponent(SquadDoctorComponent);
    await again.whenStable();
    const root = again.nativeElement as HTMLElement;
    expect(chosen(root)).toBe(before);
    expect(root.querySelectorAll<HTMLInputElement>('details input')[3]!.checked).toBe(true);
  });

  it('says when a shared weakness gets worse', async () => {
    const { el } = await render([
      member(1, 'a', ['normal']),
      member(2, 'b', ['ice']),
      member(3, 'c', ['bug']),
      member(4, 'd', ['psychic']),
    ]);
    const bad = [...el.querySelectorAll('.lines .bad')].map((l) => l.textContent);
    expect(bad.some((l) => /Now 3 instead of 2 are weak to Fire/.test(l!))).toBe(true);
  });

  it('tries a suggestion through the team builder', async () => {
    const { fixture, el, store } = await render();
    el.querySelector<HTMLButtonElement>('.cards .btn-primary')!.click();
    await fixture.whenStable();
    expect(store.swap).toHaveBeenCalledWith(null, expect.any(String));
    expect(el.querySelector('.joined')).not.toBeNull();
  });
});
