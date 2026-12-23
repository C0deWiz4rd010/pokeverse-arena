/** Crystal Depths run rules; every function is pure and hands back the same save when nothing changes. */
import { SeededRng } from '../../../core/utils/rng';
import type { Battler } from '../../engine';
import { applyRelicsToTeam, coinMultiplier, rewardChoiceBonus, type RelicId } from '../../spire/relics';
import { addItem } from '../inventory';
import type { DepthsBuyId, DepthsRun, DepthsState, RpgSave } from '../rpg-types';
import { DEPTHS_RELICS, depthsMapId } from './ids';
import { floorPlan } from './layout';
import { DEPTHS_REWARDS, boughtFlag } from './tables';

const CAP = 99999;
const LAST_FLOOR = 999;
const MAX_LIFT = 996;
/** Beside Petra in the Rocky Cave, looking at her. */
const ENTRANCE = { map: 'cave', x: 5, y: 2, facing: 'up' } as const;

export const NO_DEPTHS: DepthsState = { shards: 0, deepest: 0, best: 0, guardians: 0, runs: 0, lift: 1 };

const add = (a: number, b: number): number => Math.min(CAP, a + b);

/** What a wipe lets the player keep of the shards carried. */
export const salvage = (run: DepthsRun): number => Math.floor(run.shards * 0.25);

export function wardenDue(run: DepthsRun): boolean {
  return run.floor % 5 === 0 && run.beaten < run.floor;
}

/** Relics to pick from: seeded by how many are held, so a reload cannot reroll them. */
function rollOffer(seed: number, held: readonly RelicId[]): RelicId[] {
  const pool = DEPTHS_RELICS.filter((id) => !held.includes(id));
  return new SeededRng(`${seed}:relic:${held.length}`).shuffle(pool).slice(0, 3 + rewardChoiceBonus(held));
}

function withRun(save: RpgSave, run: DepthsRun, records: Partial<DepthsState> = {}): RpgSave {
  return { ...save, depths: { ...(save.depths ?? NO_DEPTHS), ...records, run } };
}

/** Stand on the entrance of the run's floor. */
function arrive(save: RpgSave, run: DepthsRun): RpgSave {
  const map = depthsMapId(run);
  const { spawn, facing } = floorPlan(map)!;
  const deepest = Math.max(save.depths?.deepest ?? 0, run.floor);
  return { ...withRun(save, run, { deepest }), map, x: spawn.x, y: spawn.y, facing };
}

/** Start a run on floor 1 or where the lift goes. */
export function enterDepths(save: RpgSave, floor: number, day: string): RpgSave {
  const depths = save.depths ?? NO_DEPTHS;
  if (!save.flags['beat-champion'] || save.map !== ENTRANCE.map || depths.run) return save;
  if (floor !== 1 && floor !== depths.lift) return save;
  const seed = SeededRng.hashString(`${save.rng.seed}:depths:${day}:${depths.runs}`) >>> 0;
  const run: DepthsRun = { seed, floor, relics: [], offer: rollOffer(seed, []), used: [], beaten: 0, shards: 0 };
  return arrive({ ...save, depths: { ...depths, runs: add(depths.runs, 1) } }, run);
}

export function chooseRelic(save: RpgSave, id: RelicId): RpgSave {
  const run = save.depths?.run;
  if (!run?.offer?.includes(id)) return save;
  const next: DepthsRun = { ...run, relics: [...run.relics, id] };
  delete (next as { offer?: unknown }).offer;
  return withRun(save, next);
}

/** Down the stairs: not with a relic waiting, and not past an unbeaten Warden. */
export function descend(save: RpgSave): RpgSave {
  const run = save.depths?.run;
  if (!run || run.offer?.length || wardenDue(run) || run.floor >= LAST_FLOOR) return save;
  return arrive(save, { ...run, floor: run.floor + 1, used: [] });
}

export function guardianWon(save: RpgSave, floor: number): RpgSave {
  const run = save.depths?.run;
  if (!run || floor % 5 !== 0 || run.beaten >= floor) return save;
  const gain = Math.round((floor / 5) * 10 * coinMultiplier(run.relics));
  const offer = rollOffer(run.seed, run.relics);
  return withRun(
    save,
    { ...run, beaten: floor, shards: add(run.shards, gain), ...(offer.length ? { offer } : {}) },
    {
      lift: Math.max(save.depths!.lift, Math.min(MAX_LIFT, floor + 1)),
      guardians: add(save.depths!.guardians, 1),
    },
  );
}

/** The run when an unspent `feature` stands at (x,y) of the current floor. */
function featureAt(save: RpgSave, feature: 'vein' | 'spring', x: number, y: number): DepthsRun | null {
  const run = save.depths?.run;
  const sign = floorPlan(save.map)?.map.signs.find((s) => s.x === x && s.y === y);
  return run && sign?.text === `depths:${feature}` && !run.used.includes(`${x},${y}`) ? run : null;
}

/** Break shards off a vein, once per visit; null when it is dull. */
export function mineVein(save: RpgSave, x: number, y: number): { save: RpgSave; gain: number } | null {
  const run = featureAt(save, 'vein', x, y);
  if (!run) return null;
  const gain = Math.round((3 + Math.floor(run.floor / 5)) * coinMultiplier(run.relics));
  return { gain, save: withRun(save, { ...run, shards: add(run.shards, gain), used: [...run.used, `${x},${y}`] }) };
}

/** Living partners heal 30% and lose their status; null when the spring is dry. */
export function drinkSpring(save: RpgSave, x: number, y: number): RpgSave | null {
  const run = featureAt(save, 'spring', x, y);
  if (!run) return null;
  const party = save.party.map((m) =>
    m.currentHp > 0
      ? { ...m, currentHp: Math.min(m.maxHp, m.currentHp + Math.ceil(m.maxHp * 0.3)), status: 'none' as const }
      : m,
  );
  return withRun({ ...save, party }, { ...run, used: [...run.used, `${x},${y}`] });
}

/** Close the run and bank its shards: all when leaving, a quarter after a wipe. */
export function endRun(save: RpgSave, how: 'left' | 'wiped'): RpgSave {
  const run = save.depths?.run;
  if (!run) return save;
  const banked = how === 'left' ? run.shards : salvage(run);
  const depths = { ...save.depths!, shards: add(save.depths!.shards, banked), best: Math.max(save.depths!.best, banked) };
  delete (depths as { run?: unknown }).run;
  return { ...save, depths };
}

export function leaveDepths(save: RpgSave): RpgSave {
  return save.depths?.run ? { ...endRun(save, 'left'), ...ENTRANCE } : save;
}

/** Petra's stall: each reward once. */
export function buyReward(save: RpgSave, id: DepthsBuyId): { save: RpgSave; result: 'bought' | 'poor' | 'gone' } {
  const reward = DEPTHS_REWARDS.find((r) => r.id === id);
  const flag = boughtFlag(id);
  if (!reward || save.flags[flag]) return { save, result: 'gone' };
  const depths = save.depths ?? NO_DEPTHS;
  if (depths.shards < reward.cost) return { save, result: 'poor' };
  const paid = { ...save, depths: { ...depths, shards: depths.shards - reward.cost }, flags: { ...save.flags, [flag]: true } };
  return { save: addItem(paid, reward.item, reward.qty), result: 'bought' };
}

/**
 * Relics on the freshly built team. HP stays: max HP is saved and battle results clamp to it. The
 * relic for the lead goes to the member at `lead`, since fainted ones may stand in front of it.
 */
export function depthsTeam(team: readonly Battler[], relics: readonly RelicId[], lead = 0): Battler[] {
  const order = [lead, ...team.keys()].filter((v, i, all) => team[v] && all.indexOf(v) === i);
  const boosted = applyRelicsToTeam(order.map((i) => team[i]!), relics);
  return team.map((m, i) => {
    const b = boosted[order.indexOf(i)]!;
    return { ...b, stats: { ...b.stats, hp: m.stats.hp } };
  });
}
