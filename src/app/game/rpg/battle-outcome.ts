/**
 * What a battle starts with and leaves behind: the checkpoint, rewards, catches, burials, wipes and
 * evolutions. Pure; callers store the returned save.
 */
import { areaOf } from './depths/ids';
import { endRun } from './depths/run';
import { buryFainted, consumeEncounter } from './nuzlocke';
import { PARTY_MAX, healParty, partyAlive } from './party';
import { NIGHT_CATCH_FLAG, NOCTURNAL_DEX } from './quests';
import { getMap } from './maps';
import type { BattleSetup, FallenMon, NuzlockeState, PartyMon, RpgSave, TrainerDef } from './rpg-types';
import type { TimeBand } from './time';

/** Set together with the last burial of a Nuzlocke run, so a reload can't undo the game over. */
export const RUN_OVER_FLAG = 'run-over';

export function withoutBattle(save: RpgSave): RpgSave {
  const next = { ...save };
  delete next.battle;
  return next;
}

/**
 * Put the battle's checkpoint in place as it starts, so leaving while it loads is no way out.
 * Nuzlocke rule 1: the first wild battle on a map is its only catch chance, spent right here.
 */
export function openCheckpoint(save: RpgSave, setup: BattleSetup): { save: RpgSave; catchAllowed: boolean } {
  let next = save;
  let catchAllowed = true;
  if (setup.kind === 'wild' && save.nuzlocke) {
    const r = consumeEncounter(save.nuzlocke, areaOf(save.map));
    catchAllowed = r.catchAllowed;
    if (r.state !== save.nuzlocke) next = { ...save, nuzlocke: r.state };
  }
  return {
    catchAllowed,
    save: {
      ...next,
      battle: { setup, catchAllowed, active: 0, foeActive: 0, participants: [], mine: [], foe: [] },
    },
  };
}

export function trainerSetup(trainer: TrainerDef, portrait?: string): BattleSetup {
  return {
    kind: 'trainer',
    foeSpecies: trainer.team[0]!.species,
    foeLevel: trainer.team[0]!.level,
    foeCatchRate: 0,
    trainerName: trainer.name,
    team: trainer.team,
    reward: trainer.reward,
    winFlag: trainer.flag,
    defeatText: trainer.defeat,
    badge: trainer.badge,
    ending: trainer.ending,
    portrait,
  };
}

/** A beaten trainer again: half the reward, and badge and epilogue only the first time. */
export function rematchOf(trainer: TrainerDef): TrainerDef {
  return {
    ...trainer,
    reward: Math.max(10, Math.floor(trainer.reward / 2)),
    intro: 'Show me how much stronger you have become!',
    badge: undefined,
    ending: undefined,
  };
}

/** Put a new partner in the party (or the box if it is full) and record the dex entry. */
export function placeMon(save: RpgSave, mon: PartyMon): { save: RpgSave; where: 'party' | 'box' } {
  const next = { ...save };
  let where: 'party' | 'box';
  if (next.party.length < PARTY_MAX) {
    next.party = [...next.party, mon];
    where = 'party';
  } else {
    next.box = [...next.box, mon];
    where = 'box';
  }
  return { save: recordCaught(next, mon.dexId), where };
}

export function recordCaught(save: RpgSave, dexId: number): RpgSave {
  return {
    ...save,
    seen: save.seen.includes(dexId) ? save.seen : [...save.seen, dexId],
    caught: save.caught.includes(dexId) ? save.caught : [...save.caught, dexId],
  };
}

/** A wild catch: like {@link placeMon}, plus the night-owl milestone. */
export function addCatch(save: RpgSave, mon: PartyMon, band: TimeBand): { save: RpgSave; where: 'party' | 'box' } {
  const placed = placeMon(save, mon);
  if (band !== 'night' || !NOCTURNAL_DEX.includes(mon.dexId)) return placed;
  return { where: placed.where, save: { ...placed.save, flags: { ...placed.save.flags, [NIGHT_CATCH_FLAG]: true } } };
}

/** Nuzlocke writeback: the fainted move to the memorial and leave the party. */
export function buryParty(
  save: RpgSave & { nuzlocke: NuzlockeState },
  party: PartyMon[],
): { save: RpgSave; survivors: PartyMon[]; lost: FallenMon[] } {
  const r = buryFainted(save.nuzlocke, party);
  const next: RpgSave = { ...save, party: r.survivors, nuzlocke: r.state };
  if (!r.survivors.length && r.lost.length) next.flags = { ...save.flags, [RUN_OVER_FLAG]: true };
  return { save: withoutBattle(next), survivors: r.survivors, lost: r.lost };
}

/** A camp meal lasts until the next Center visit or wipe; the day's claims stay. */
function withoutMeal(save: RpgSave): RpgSave {
  if (!save.camp?.meal) return save;
  const camp = { ...save.camp };
  delete camp.meal;
  return { ...save, camp };
}

/** Heal for free and return to the last Center; a Depths run ends here. */
export function whiteout(save: RpgSave): RpgSave {
  const ended = withoutMeal(endRun(save, 'wiped'));
  return withoutBattle({
    ...ended,
    party: healParty(ended.party),
    map: ended.respawn.map,
    x: ended.respawn.x,
    y: ended.respawn.y,
    facing: 'down',
  });
}

/** Outside the door we came in through (interiors), else right where we stand. */
function respawnHere(save: RpgSave): RpgSave['respawn'] {
  if (getMap(save.map)?.outdoor) return { map: save.map, x: save.x, y: save.y };
  const door = save.doorReturn;
  return door ? { map: door.map, x: door.x, y: door.y } : save.respawn;
}

/** A Pokémon Center visit; this is now where a whiteout returns to. */
export function healAtCenter(save: RpgSave): RpgSave {
  return withoutMeal({ ...save, party: healParty(save.party), respawn: respawnHere(save) });
}

/**
 * What a loaded save without a usable party needs: a finished Nuzlocke run ends, a fainted team
 * wakes at the Center, and an empty team (left behind by an older double knock-out bug) is refilled
 * from the box, or gets to choose a new partner.
 */
export type WipeVerdict = 'none' | 'run-over' | 'bury' | 'whiteout' | 'refill' | 'choose-starter';

export function wipeVerdict(save: RpgSave): WipeVerdict {
  if (save.flags[RUN_OVER_FLAG]) return 'run-over';
  if (partyAlive(save.party)) return 'none';
  if (save.party.length) return save.nuzlocke ? 'bury' : 'whiteout';
  if (!save.flags['starter'] && !save.nuzlocke?.fallen.length) return 'none'; // a brand-new game
  return save.box.length ? 'refill' : 'choose-starter';
}

export function refillFromBox(save: RpgSave): RpgSave {
  return { ...save, party: save.box.slice(0, PARTY_MAX), box: save.box.slice(PARTY_MAX) };
}

export function clearStarter(save: RpgSave): RpgSave {
  const flags = { ...save.flags };
  delete flags['starter'];
  return { ...save, flags };
}

/** Evolve one party member, keeping its HP ratio; null if it is no longer in the party. */
export function evolveMon(save: RpgSave, uid: string, to: string, toId: number, maxHp: number): RpgSave | null {
  const idx = save.party.findIndex((m) => m.uid === uid);
  if (idx < 0) return null;
  const mon = save.party[idx]!;
  const ratio = mon.maxHp > 0 ? mon.currentHp / mon.maxHp : 1;
  const evolved = { ...mon, species: to, dexId: toId, maxHp, currentHp: Math.max(1, Math.round(maxHp * ratio)) };
  return recordCaught({ ...save, party: save.party.map((m, i) => (i === idx ? evolved : m)) }, toId);
}
