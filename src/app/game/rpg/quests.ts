/**
 * Quest log — the adventure's milestones as pure predicates over the save.
 * The field menu renders these as a checklist; the objective banner keeps
 * pointing at the next undone step. Data + predicates only, fully testable.
 */
import { rivalStage } from './rival';
import type { RpgSave } from './rpg-types';

/** Species that are out at night: the bats, ghosts and night birds, and what the dark waters give. */
export const NOCTURNAL_DEX: readonly number[] = [35, 41, 92, 124, 131, 163, 167, 170, 198, 200, 228];
/** Set once one of {@link NOCTURNAL_DEX} was caught at night. */
export const NIGHT_CATCH_FLAG = 'night-catch';

/** Set once a rematch of the league tier was won. */
export const REMATCH_WON_FLAG = 'rematch-won';

export interface Quest {
  readonly id: string;
  readonly title: string;
  /** Where to go / what to do while the quest is open. */
  readonly hint: string;
  /** Replaces `hint` where the way there moves with the story. */
  readonly hintFor?: (g: RpgSave) => string;
  readonly done: (g: RpgSave) => boolean;
}

/** Where Blue can be fought now, by {@link rivalStage}; stages already won count as `beatRival`. */
function rivalHint(g: RpgSave): string {
  switch (rivalStage(g)) {
    case 0:
      return 'Choose your partner first. Blue will not be far behind.';
    case 1:
      return g.flags['beat-rival-1']
        ? 'No fight is due now. Blue will wait in Stonehollow once you have the Hive Badge.'
        : 'Blue waits in Verdant Town. Press A to challenge him.';
    case 2:
      return 'Blue waits on the Stonehollow square. Press A to challenge him.';
    case 3:
      return 'Blue is at Glimmer Cove, east of Route 4. Press A to challenge him.';
    case 4:
      return 'Blue waits on Victory Pass. Press A to challenge him.';
    case 5:
      return 'Blue waits at the Starfall Crater. Press A to challenge him.';
  }
}

/** Any meeting after the first counts: the one on the square expires once he moves on. */
function beatRival(g: RpgSave): boolean {
  return ['beat-rival', 'beat-rival-3', 'beat-rival-4', 'beat-rival-5'].some((flag) => g.flags[flag]);
}

export const QUESTS: readonly Quest[] = [
  { id: 'starter', title: 'Choose your first Pokémon', hint: 'Prof. Oak has three partners waiting.', done: (g) => !!g.flags['starter'] },
  { id: 'first-battle', title: 'Survive a wild battle', hint: 'Step into the tall grass south of town.', done: (g) => !!g.flags['first-battle'] },
  { id: 'catch', title: 'Catch a wild Pokémon', hint: 'Weaken it first, then throw a Poké Ball.', done: (g) => g.caught.length >= 2 },
  { id: 'bugcatcher', title: 'Beat Bug Catcher Sam', hint: 'He guards the grass in Verdant Town.', done: (g) => !!g.flags['beat-bugcatcher'] },
  { id: 'badge1', title: 'Earn the Hive Badge', hint: 'Route 1 leads south to the Oakhaven Gym.', done: (g) => g.badges.includes('Hive Badge') },
  { id: 'rival', title: 'Defeat your rival', hint: 'Blue waits on the Stonehollow square. Press A to challenge him.', hintFor: rivalHint, done: beatRival },
  { id: 'badge2', title: 'Earn the Boulder Badge', hint: 'Route 2 and the cave lead to Stonehollow.', done: (g) => g.badges.includes('Boulder Badge') },
  { id: 'badge3', title: 'Earn the Knuckle Badge', hint: 'Past the ranger, Route 3 leads to Sunreach.', done: (g) => g.badges.includes('Knuckle Badge') },
  { id: 'badge4', title: 'Earn the Tide Badge', hint: 'South of Sunreach, Route 4 leads to Mistfall.', done: (g) => g.badges.includes('Tide Badge') },
  { id: 'cove', title: 'Explore Glimmer Cove', hint: 'Fishers report glowing shards east of Route 4.', done: (g) => !!g.flags['visited:glimmer-cove'] },
  // Night wilds on the routes, in the cave and in the bay.
  { id: 'nightowl', title: 'Catch a nocturnal Pokémon', hint: 'Ghosts and night birds come out after dark. The map shows what you saw at night.', done: (g) => !!g.flags[NIGHT_CATCH_FLAG] },
  { id: 'party6', title: 'Assemble a full team of six', hint: 'Catch and carry six Pokémon at once.', done: (g) => g.party.length >= 6 },
  { id: 'dex10', title: 'Register 10 caught species', hint: 'The tall grass changes route to route.', done: (g) => g.caught.length >= 10 },
  { id: 'rod', title: 'Get the Old Rod', hint: 'Fisher Finn idles by the Verdant Town pond.', done: (g) => !!g.flags['got-rod'] },
  { id: 'hooked', title: 'Hook a wild Pokémon', hint: 'Face the water and press A with the Old Rod.', done: (g) => !!g.flags['hooked'] },
  { id: 'elite', title: 'Defeat the Elite duo', hint: 'Victory Pass east of Mistfall climbs to Crownspire.', done: (g) => !!g.flags['beat-elite-1'] && !!g.flags['beat-elite-2'] },
  { id: 'champion', title: 'Become the Champion', hint: 'Aria waits on the Elite Hall dais.', done: (g) => !!g.flags['beat-champion'] },
  { id: 'crater', title: 'Reach the Starfall Crater', hint: 'The road east of Stonehollow opens for the Champion.', done: (g) => !!g.flags['visited:starfall-crater'] },
  { id: 'rival-final', title: 'Settle it with Blue', hint: 'Blue waits at the Starfall Crater.', done: (g) => !!g.flags['beat-rival-5'] },
  { id: 'depths5', title: 'Reach floor 5 of the Crystal Depths', hint: 'Champions only: ask Petra in the Rocky Cave.', done: (g) => (g.depths?.deepest ?? 0) >= 5 },
  { id: 'depths15', title: 'Reach floor 15 of the Crystal Depths', hint: 'Champions only: ask Petra in the Rocky Cave.', done: (g) => (g.depths?.deepest ?? 0) >= 15 },
  { id: 'travel', title: 'Travel with the world map', hint: 'Heal at a Center, then open the Map and pick that town.', done: (g) => !!g.flags['travelled'] },
  { id: 'rematch', title: 'Win a league rematch', hint: 'As Champion, talk to a beaten leader again.', done: (g) => !!g.flags[REMATCH_WON_FLAG] },
];

export interface QuestEntry {
  readonly quest: Quest;
  readonly done: boolean;
  readonly hint: string;
}

/** Every quest with its live done/undone state (done first? no — keep story order). */
export function questLog(g: RpgSave): QuestEntry[] {
  return QUESTS.map((quest) => ({ quest, done: quest.done(g), hint: quest.hintFor?.(g) ?? quest.hint }));
}

export function questProgress(g: RpgSave): { done: number; total: number } {
  return { done: QUESTS.reduce((n, q) => n + (q.done(g) ? 1 : 0), 0), total: QUESTS.length };
}

/** The banner's next step, derived from progress flags ('' without a game). */
export function objectiveFor(g: RpgSave | null): string {
  if (!g) return '';
  if (!g.flags['starter'] || g.party.length === 0) return '▶ Choose your first Pokémon';
  if (g.flags['beat-champion']) {
    return g.flags['beat-rival-5']
      ? '👑 CHAMPION! Gym leaders and the league await a tougher rematch.'
      : '▶ Blue waits at the Starfall Crater, east of Stonehollow';
  }
  if (!g.badges.length) {
    if (!g.flags['first-battle']) return '▶ Step into the tall grass to find a wild Pokémon';
    if (!g.flags['beat-bugcatcher']) return '▶ Catch & train, then beat a Trainer';
  }
  if (!g.badges.includes('Hive Badge')) return '▶ Head south to Route 1 → the Oakhaven Gym';
  if (!g.badges.includes('Boulder Badge')) return '▶ Through Route 2 & the cave → the Stonehollow Gym';
  if (!g.badges.includes('Knuckle Badge')) return '▶ South past the ranger → Route 3 → the Sunreach Gym';
  if (!g.badges.includes('Tide Badge')) return '▶ South from Sunreach → Route 4 → the Mistfall Gym';
  return '▶ East from Mistfall → Victory Pass → the Elite Hall';
}
