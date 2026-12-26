import { TestBed } from '@angular/core/testing';
import { SPECIES_NAMES_DE_LOADER, SpeciesNamesService } from '../../core/api/species-names';
import { DE } from '../../core/i18n/de';
import { I18nService } from '../../core/i18n/i18n.service';
import { RiftBossBarComponent } from './boss-bar';
import { RiftBossCallComponent } from './boss-call';
import type { BossCall } from './boss-feed';
import type { BossView } from './controls/hud-state';

const SNORLAX: BossView = { id: 'snorlax', hp: 6700, maxHp: 6700, phase: 1 };

describe('RiftBossBarComponent', () => {
  async function open(boss: BossView) {
    const fixture = TestBed.createComponent(RiftBossBarComponent);
    const show = async (view: BossView) => {
      fixture.componentRef.setInput('boss', view);
      await fixture.whenStable();
    };
    await show(boss);
    const el = fixture.nativeElement as HTMLElement;
    return { el, show, fixture, meter: () => el.querySelector('[role="meter"]')! };
  }
  const shareOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.fill')!.style.scale;

  it('is a meter with the name and the HP of the boss', async () => {
    const { el, meter } = await open(SNORLAX);
    const read = (name: string) => meter().getAttribute(`aria-${name}`);
    expect(['label', 'valuemin', 'valuenow', 'valuemax', 'valuetext'].map(read)).toEqual([
      'Snorlax',
      '0',
      '6700',
      '6700',
      '6700 / 6700',
    ]);
    expect(el.querySelector('.name')!.textContent).toBe('Snorlax');
    expect(shareOf(el)).toBe('1 1');
    expect(el.querySelector('.half')).not.toBeNull();
    expect(el.querySelector('.phase')).toBeNull();
  });

  it('shrinks with its HP down to nothing', async () => {
    const { el, show, meter } = await open(SNORLAX);
    await show({ ...SNORLAX, hp: 1675 });
    expect(shareOf(el)).toBe('0.25 1');
    expect(meter().getAttribute('aria-valuenow')).toBe('1675');
    await show({ ...SNORLAX, hp: 0 });
    expect(shareOf(el)).toBe('0 1');
    await show({ ...SNORLAX, hp: 0, maxHp: 0 });
    expect(shareOf(el)).toBe('0 1');
  });

  it('says in words that the second phase has begun', async () => {
    const { el, show } = await open(SNORLAX);
    await show({ ...SNORLAX, hp: 3000, phase: 2 });
    expect(el.querySelector('.phase')!.textContent).toBe('Phase 2');
  });

  it('knows the German name and changes sides with the buttons', async () => {
    const names = { de: ['Relaxo'], slugs: ['snorlax'], moves: {}, abilities: {} };
    TestBed.overrideProvider(SPECIES_NAMES_DE_LOADER, { useValue: async () => names });
    const { el, fixture, meter } = await open(SNORLAX);
    await TestBed.inject(I18nService).set('de');
    await TestBed.inject(SpeciesNamesService).load();
    fixture.componentRef.setInput('swap', true);
    await fixture.whenStable();
    expect(meter().getAttribute('aria-label')).toBe('Relaxo');
    expect(el.classList).toContain('swap');
  });
});

describe('RiftBossCallComponent', () => {
  async function read(call: BossCall): Promise<(string | null)[]> {
    const fixture = TestBed.createComponent(RiftBossCallComponent);
    fixture.componentRef.setInput('call', call);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    // Both decide where it stands.
    expect([...el.classList]).toEqual(expect.arrayContaining([call.kind, call.side]));
    return [...el.querySelectorAll('p')].map((p) => p.textContent!.trim());
  }

  it('calls out the name with a hint, the second phase, and the end', async () => {
    const [name, hint] = await read({ kind: 'comes', id: 'steelix', side: 'below' });
    expect(name).toBe('Steelix');
    expect(DE[hint!]).toBeTruthy();
    expect(await read({ kind: 'second', id: 'steelix', side: 'above' })).toEqual(['Phase 2']);
    const end = await read({ kind: 'defeated', id: 'steelix', side: 'above' });
    expect(end).toEqual(['Steelix is defeated!']);
  });
});
