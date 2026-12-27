import { bankRun, noteSeen } from './bank';
import { bookOf, everythingIn, seenIn } from './book';
import { BOON_IDS } from './boons';
import { BOSSES, FOES } from './data/kits';
import { ITEM_IDS } from './items';
import { EMPTY_RIFT_META } from './meta';
import { roomSpec } from './rooms';
import { newRun, offersOf } from './run';
import type { RiftState } from './types';

const FRESH: RiftState = newRun({
  species: 25,
  risk: 0,
  daily: false,
  perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
  assist: { tempo: 100, warnPct: 100, damagePct: 100 },
});

describe('the collector’s book', () => {
  it('has a place for everything there is, and is empty at first', () => {
    const book = bookOf(EMPTY_RIFT_META);
    const all = everythingIn(book);
    expect(all).toHaveLength(BOON_IDS.length + ITEM_IDS.length + FOES.length + BOSSES.length);
    expect(all).toHaveLength(55);
    expect(new Set(all.map(({ id }) => id)).size).toBe(55);
    expect(seenIn(all)).toBe(0);
    expect(book.families.flatMap(({ boons }) => boons.map(({ id }) => id))).toEqual(BOON_IDS);
    expect(book.heroes).toHaveLength(18);
    expect(book.heroes.filter(({ own }) => own)).toHaveLength(6);
    expect(book.heroes.some(({ won }) => won)).toBe(false);
  });

  it('says of every zone which rooms it has, and who lives there', () => {
    for (const { zone, from, to, foes, boss } of bookOf(EMPTY_RIFT_META).zones) {
      const known = foes.map(({ species }) => species);
      // The hint in the book must be true: only here, and nobody else.
      for (let room = 0; room < 15; room++) {
        const isHere = room + 1 >= from && room + 1 <= to;
        const kind = room % 5 === 4 ? 'boss' : 'fight';
        const spec = roomSpec({ room, kind, risk: 0, warnPct: 100 }, 'book');
        expect(spec.zone === zone).toBe(isHere);
        if (spec.boss) expect(spec.boss === boss.id).toBe(room + 1 === to);
        for (const foe of spec.waves.flatMap((wave) => wave.foes)) {
          expect(known.includes(foe.species)).toBe(isHere);
        }
      }
    }
  });

  it('shows what a run has met', () => {
    const seed = 'book-a';
    const offer: RiftState = { ...FRESH, phase: 'offer', path: [0] };
    const meta = noteSeen(EMPTY_RIFT_META, seed, offer);
    const book = bookOf(meta);
    const cards = offersOf(offer, seed).flatMap((card) => (card.t === 'heal' ? [] : [card.id]));
    const seen = everythingIn(book)
      .filter((entry) => entry.seen)
      .map(({ id }) => id);
    expect(seen).toEqual(expect.arrayContaining<unknown>(cards));
    expect(seenIn(book.zones[0]!.foes)).toBeGreaterThan(0);
    expect(seenIn([...book.zones[1]!.foes, ...book.zones[2]!.foes])).toBe(0);
    expect(book.zones.some(({ boss }) => boss.seen)).toBe(false);
  });

  it('knows with whom you have won, and what is yours', () => {
    const camp = { ...EMPTY_RIFT_META.camp, heroes: [94], packs: [2] };
    const end: RiftState = { ...FRESH, species: 35, phase: 'end', won: true, room: 14 };
    const won = { ...end, daily: true, path: Array<number>(15).fill(0) };
    const book = bookOf(bankRun({ ...EMPTY_RIFT_META, camp }, 'rift-2026-12-27', won));
    const hero = (species: number) => book.heroes.find((one) => one.species === species);
    // The Daily Run lends you Pokémon that you do not have.
    expect(hero(35)).toMatchObject({ won: true, own: false });
    expect(hero(94)).toMatchObject({ won: false, own: true });
    const shut = book.items.filter(({ open }) => !open).map(({ id }) => id);
    expect(shut).toEqual(['life-orb', 'shell-bell']);
    expect(book.zones.every(({ boss }) => boss.seen)).toBe(true);
  });
});
