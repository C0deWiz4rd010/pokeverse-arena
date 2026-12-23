import type { Battler } from '../../engine';
import { makePartyMon } from '../party';
import type { RpgSave } from '../rpg-types';
import { defaultSave, sanitizeSave } from '../save';
import { depthsMapId } from './ids';
import { floorPlan } from './layout';
import {
  buyReward,
  chooseRelic,
  depthsTeam,
  descend,
  drinkSpring,
  endRun,
  enterDepths,
  guardianWon,
  leaveDepths,
  mineVein,
} from './run';
import { compass, exchangeMenu } from './script';

const champion = (): RpgSave => ({
  ...defaultSave('Red'),
  map: 'cave',
  x: 5,
  y: 2,
  party: [makePartyMon('pikachu', 25, 40, 100)],
  flags: { 'beat-champion': true },
});
const entered = (): RpgSave => enterDepths(champion(), 1, '2026-01-01');
const picked = (save: RpgSave): RpgSave => chooseRelic(save, save.depths!.run!.offer![0]!);
const shards = (save: RpgSave, n: number): RpgSave => ({
  ...save,
  depths: { ...save.depths!, run: { ...save.depths!.run!, shards: n } },
});

/** Run on to the next floor, taking whatever relic waits. */
const down = (save: RpgSave): RpgSave => descend(save.depths!.run!.offer ? picked(save) : save);

describe('depths runs', () => {
  it('starts on floor 1 beside the exit with three relics on offer, and only once', () => {
    const save = entered();
    const run = save.depths!.run!;
    expect(save.map).toBe(depthsMapId(run));
    expect({ x: save.x, y: save.y }).toEqual(floorPlan(save.map)!.spawn);
    expect(new Set(run.offer).size).toBe(3);
    expect(save.depths).toMatchObject({ runs: 1, deepest: 1 });
    expect(enterDepths(save, 1, '2026-01-01')).toBe(save);
  });

  it('is for champions, from floor 1 or the lift', () => {
    const save = champion();
    const stranger = { ...save, flags: {} };
    expect(enterDepths(stranger, 1, 'd')).toBe(stranger);
    expect(enterDepths(save, 6, 'd')).toBe(save);
    const lifted = { ...save, depths: { shards: 0, deepest: 5, best: 0, guardians: 1, runs: 1, lift: 6 } };
    expect(enterDepths(lifted, 6, 'd').depths!.run!.floor).toBe(6);
  });

  it('keeps the offer through a reload and holds the stairs until it is taken', () => {
    const save = entered();
    expect(sanitizeSave(JSON.parse(JSON.stringify(save)))).toEqual(save);
    expect(descend(save)).toBe(save);
    const next = picked(save);
    expect(next.depths!.run!.relics).toEqual([save.depths!.run!.offer![0]]);
    expect(chooseRelic(next, save.depths!.run!.offer![1]!)).toBe(next);
    expect(descend(next).depths!.run!.floor).toBe(2);
  });

  it('stops at an unbeaten Warden, and pays for it once', () => {
    let save = picked(entered());
    for (let i = 0; i < 4; i++) save = down(save);
    expect(save.depths!.run!.floor).toBe(5);
    expect(descend(save)).toBe(save);
    const won = guardianWon(save, 5);
    expect(won.depths).toMatchObject({ guardians: 1, lift: 6, run: { beaten: 5 } });
    expect(won.depths!.run!.shards).toBeGreaterThanOrEqual(10);
    expect(won.depths!.run!.offer!.length).toBeGreaterThan(0);
    expect(won.depths!.run!.offer).not.toContain(won.depths!.run!.relics[0]);
    expect(guardianWon(won, 5)).toBe(won);
    expect(down(won).depths!.run!.floor).toBe(6);
    const outside = champion();
    expect(guardianWon(outside, 5)).toBe(outside);
  });

  it('spends each vein and spring once per visit', () => {
    let save = picked(entered());
    const vein = floorPlan(save.map)!.map.signs.find((s) => s.text === 'depths:vein')!;
    const mined = mineVein(save, vein.x, vein.y)!;
    expect(mined.gain).toBeGreaterThanOrEqual(3);
    expect(mineVein(mined.save, vein.x, vein.y)).toBeNull();
    expect(mineVein(save, 0, 0)).toBeNull();

    save = down(down(save));
    const spring = floorPlan(save.map)!.map.signs.find((s) => s.text === 'depths:spring')!;
    const hurt: RpgSave = {
      ...save,
      party: [
        { ...save.party[0]!, currentHp: 10, status: 'poison' },
        { ...save.party[0]!, uid: 'down', currentHp: 0 },
      ],
    };
    const drunk = drinkSpring(hurt, spring.x, spring.y)!;
    expect(drunk.party.map((m) => [m.currentHp, m.status])).toEqual([[40, 'none'], [0, hurt.party[1]!.status]]);
    expect(drinkSpring(drunk, spring.x, spring.y)).toBeNull();
  });

  it('banks everything when leaving and a quarter after a wipe', () => {
    const save = shards(entered(), 43);
    expect(endRun(save, 'left').depths).toMatchObject({ shards: 43, best: 43 });
    expect(endRun(save, 'wiped').depths).toMatchObject({ shards: 10, best: 10 });
    expect(endRun(save, 'left').depths!.run).toBeUndefined();
    const out = leaveDepths(save);
    expect(out).toMatchObject({ map: 'cave', x: 5, y: 2, facing: 'up' });
    expect(leaveDepths(out)).toBe(out);
    expect(endRun(out, 'wiped')).toBe(out);
  });

  it('sells each reward once and never on credit', () => {
    const save = { ...champion(), depths: { shards: 30, deepest: 0, best: 0, guardians: 0, runs: 0, lift: 1 } };
    expect(buyReward(save, 'revives').result).toBe('poor');
    const first = buyReward(save, 'balls');
    expect(first).toMatchObject({ result: 'bought', save: { depths: { shards: 5 }, bag: { 'ultra-ball': 20 } } });
    expect(buyReward(first.save, 'balls')).toEqual({ save: first.save, result: 'gone' });
  });

  it('boosts the team in battle but never its HP', () => {
    const stats = { hp: 100, attack: 100, defense: 100, 'special-attack': 100, 'special-defense': 100, speed: 100 };
    const [out] = depthsTeam([{ stats } as Battler], ['vitamin-boost', 'berserker-band']);
    expect(out!.stats.hp).toBe(100);
    expect(out!.stats.attack).toBe(132);
  });

  it('gives the lead relic to who really leads', () => {
    const stats = { hp: 100, attack: 100, defense: 100, 'special-attack': 100, 'special-defense': 100, speed: 100 };
    const team = ['a', 'b', 'c'].map((name) => ({ name, stats }) as unknown as Battler);
    const out = depthsTeam(team, ['focus-charm'], 1);
    expect(out.map((m) => m.name)).toEqual(['a', 'b', 'c']);
    expect(out.map((m) => m.item)).toEqual([undefined, 'focus-sash', undefined]);
  });
});

describe('depths menus', () => {
  it('pages the stall and drops what is sold', () => {
    const t = (text: string): string => text;
    const menu = (flags: Record<string, boolean>, page: number) =>
      exchangeMenu(99, flags, page, t)[0] as unknown as { options: { label: string }[] };
    expect(menu({}, 0).options).toHaveLength(5);
    expect(menu({}, 2).options).toHaveLength(3);
    expect(menu({ 'depths-bought:balls': true }, 0).options).toHaveLength(5);
    const all = Object.fromEntries(['balls', 'ethers', 'potions', 'revives', 'wise', 'muscle', 'leftovers'].map((id) => [`depths-bought:${id}`, true]));
    expect(exchangeMenu(99, all, 0, t)).toMatchObject([{ say: 'Bought out. You cleared my whole stall!' }]);
  });

  it('names the way to the stairs', () => {
    const from = { x: 5, y: 5 };
    expect([compass(from, { x: 9, y: 5 }), compass(from, { x: 5, y: 1 }), compass(from, { x: 1, y: 9 })]).toEqual(['east', 'north', 'south-west']);
  });
});
