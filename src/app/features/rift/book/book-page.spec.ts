import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { german } from '../../../../testing/german';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BOON_IDS } from '../../../game/rift/boons';
import { BOSSES, FOES, KITS } from '../../../game/rift/data/kits';
import { ITEM_IDS } from '../../../game/rift/items';
import { EMPTY_RIFT_META, type RiftMeta } from '../../../game/rift/meta';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { RiftBookComponent } from './book-page';

const EVERYTHING: Partial<RiftMeta> = {
  runs: 60,
  wins: 40,
  risk: 5,
  won: KITS.map(({ species }) => species),
  seen: {
    boons: BOON_IDS,
    items: ITEM_IDS,
    foes: FOES.map(({ species }) => species),
    bosses: BOSSES.map(({ slug }) => slug),
  },
};

describe('The collector’s book', () => {
  let fixture: ComponentFixture<RiftBookComponent>;
  let el: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [OptionsMenu, RiftService] });
  });
  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  async function show(change: Partial<RiftMeta> = {}): Promise<void> {
    const data = { ...EMPTY_RIFT_META, ...change };
    localStorage.setItem('pv:modes:rift:meta', JSON.stringify({ v: 1, data }));
    fixture = TestBed.createComponent(RiftBookComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }
  const tidy = (one: Element) => one.textContent.replace(/\s+/g, ' ').trim();
  const text = (selector = '.camp') => tidy(el.querySelector(selector)!);
  const texts = (selector: string) => [...el.querySelectorAll(selector)].map(tidy);
  const chapter = (name: string) =>
    [...el.querySelectorAll('pv-rift-fold')].find((one) =>
      tidy(one.querySelector('summary')!).startsWith(name),
    )!;
  /** Each block on a line of its own, which `textContent` would glue together. */
  const entries = (name: string) =>
    [...chapter(name).querySelectorAll('li')].map((li) => {
      const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
      const parts: string[] = [];
      while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? '');
      return parts.join(' ').replace(/\s+/g, ' ').trim();
    });

  it('is honest about being empty and gives nothing away', async () => {
    await show();
    expect(text('#rift-book-about')).toContain('Still empty!');
    expect(text('.progress')).toBe('0 of 55 discovered');
    expect(texts('.sums li')).toEqual([
      '0 of 24 cards',
      '0 of 8 items',
      '0 of 20 foes',
      '0 of 3 bosses',
      'Won with 0 of 18 Pokémon',
      'Risk levels: open after your first win in a free run',
    ]);
    expect(texts('summary')).toEqual([
      ...['Fire', 'Electric', 'Ice', 'Water', 'Grass', 'Rock'].map((name) => `${name} 0 of 4`),
      'Items 0 of 8',
      'Blossom Meadow 0 of 7',
      'Crystal Cave 0 of 8',
      'Starfall Crater 0 of 8',
      'Your wins 0 of 18',
    ]);
    // No names, no numbers of cards, and no pictures but those of the Pokémon you can play.
    const all = text();
    for (const secret of ['Caterpie', 'Snorlax', 'Giratina', 'Leftovers', 'burns foes', 'Rank']) {
      expect(all).not.toContain(secret);
    }
    expect(el.querySelectorAll('img')).toHaveLength(18);
    expect(el.querySelectorAll('.entries li:not(.blank)')).toHaveLength(0);
  });

  it('says where to look for what is missing', async () => {
    await show({ camp: { ...EMPTY_RIFT_META.camp, packs: [1] } });
    expect(text('pv-rift-fold')).toContain('In every run there are 4 of 6 families.');
    expect(entries('Fire')[3]).toBe(
      'Always Not seen yet It only comes once your attacks or cards can burn foes.',
    );
    const items = entries('Items');
    const daily = items.filter((one) => one.includes('It can turn up in the Daily Run.'));
    // Scope Lens and Metronome: the other pack is bought.
    expect([items.length, daily.length]).toEqual([8, 2]);
    expect(tidy(chapter('Crystal Cave'))).toContain(
      'You meet these foes in rooms 6 to 9. The boss waits in room 10.',
    );
    expect(entries('Crystal Cave').at(-1)).toBe('? Boss: Not met yet');
  });

  it('shows what you know with every rank, and only that', async () => {
    await show({
      runs: 3,
      wins: 1,
      won: [25],
      risk: 1,
      seen: { boons: ['fire-dodge'], items: ['leftovers'], foes: [703], bosses: ['snorlax'] },
      camp: { ...EMPTY_RIFT_META.camp, heroes: [94] },
    });
    expect(text('.progress')).toBe('4 of 55 discovered');
    expect(texts('.sums li').slice(-2)).toEqual([
      'Won with 1 of 18 Pokémon',
      'Highest open risk level: 1 of 5',
    ]);
    const fire = entries('Fire');
    expect(fire[2]).toMatch(
      /^Dodge Rank 1: .* with power 12\. Rank 2: .* with power 18\. Works at most every 4 seconds\.$/,
    );
    expect(fire[0]).toBe('Attack 1 Not seen yet');
    expect(tidy(chapter('Fire'))).toContain('With 2 different cards: Burns last 2 times as long.');
    expect(tidy(chapter('Ice'))).not.toContain('With 2 different cards');
    expect(entries('Items')[1]).toMatch(/^Leftovers Every 10 seconds/);
    expect(entries('Crystal Cave')).toContain(
      'Carbink Slow and tough. Hits from the front hurt it much less.',
    );
    expect(entries('Blossom Meadow').at(-1)).toMatch(/^Snorlax Boss: It jumps right at you/);
    const wins = entries('Your wins');
    expect(wins[0]).toBe('Pikachu Won');
    expect(wins[1]).toBe('Bulbasaur Not yet');
    expect(wins).toContain('Gengar Not yet');
    expect(wins).toContain('Clefairy Not yet. You get it in the Rift Camp.');
  });

  it('is full at some time, and claims nothing about the Pokédex', async () => {
    await show(EVERYTHING);
    expect(text('#rift-book-about')).toContain('You have met everything');
    expect(text('.progress')).toBe('55 of 55 discovered');
    expect(el.querySelectorAll('.blank')).toHaveLength(0);
    expect(text()).not.toContain('In every run there are 4 of 6 families');
    expect(text('.note')).toContain('nothing here counts for your Pokédex');
    expect(localStorage.getItem('pv:world:caught')).toBeNull();
  });

  it('speaks German without a gap', async () => {
    await german();
    await show(EVERYTHING);
    expect(text('h2')).toBe('Sammelbuch');
    expect(texts('.sums li').at(-1)).toBe('Höchste offene Risikostufe: 5 von 5');
    expect(entries('Deine Siege')).toContain('Evoli Gewonnen');
    expect(tidy(chapter('Kristallhöhle'))).toContain('Räumen 6 bis 9');
    await TestBed.inject(I18nService).set('en');
  });

  it('puts the focus on its heading and has one way out, which rests for a moment', async () => {
    await show();
    expect(document.activeElement?.id).toBe('rift-book');
    const close = vi.spyOn(TestBed.inject(OptionsMenu), 'close');
    const back = el.querySelector<HTMLElement>('.bar [data-pad-back]')!;
    back.click();
    expect(close).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(back.getAttribute('aria-disabled')).toBeNull(), {
      timeout: 8000,
    });
    back.click();
    expect(close).toHaveBeenCalledOnce();
  });
});
