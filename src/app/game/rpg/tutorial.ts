/** The hints that explain the first Adventure battle while it is played. Pure. */
import type { Guard } from '../../core/storage/guards';
import type { RpgSave } from './rpg-types';
import { xpForLevel } from './xp';

/** SaveService key; progress rather than a setting, so a reset brings the hints back. */
export const LESSON_KEY = 'tutorial:battle';

/** `wanted`: the next battle (or the one under way) is explained. */
export type LessonState = 'wanted' | 'done';

export const asLessonState: Guard<LessonState> = (v) => (v === 'wanted' || v === 'done' ? v : undefined);

export type LessonId = 'start' | 'moves' | 'potion' | 'catch' | 'switch';

/** What the player has in front of them while choosing. */
export interface LessonView {
  readonly menu: 'main' | 'fight' | 'pokemon' | 'bag' | 'pp' | 'done';
  readonly turns: number;
  readonly wild: boolean;
  /** The own Pokémon fainted and another one has to come out. */
  readonly forced: boolean;
  readonly hpPct: number;
  readonly foeHpPct: number;
  readonly hasPotion: boolean;
  readonly hasBall: boolean;
  readonly canCatch: boolean;
}

export interface LessonHint {
  readonly id: LessonId;
  readonly text: string;
  /** The command the hint talks about. */
  readonly mark: 'fight' | 'bag' | null;
}

const HINTS: Readonly<Record<LessonId, Omit<LessonHint, 'id'>>> = {
  start: { text: 'Your turn! Press “Fight”.', mark: 'fight' },
  moves: { text: 'Pick a move. “×2” means it hits extra hard.', mark: null },
  potion: { text: 'Your Pokémon is hurt. A Potion from the Bag helps.', mark: 'bag' },
  catch: { text: 'It is getting tired. Try a Poké Ball from the Bag!', mark: 'bag' },
  switch: { text: 'Send out another Pokémon.', mark: null },
};

/** At or below this share of HP a Potion is worth a turn. */
const HURT = 35;
/** From here on a ball has a fair chance. */
const TIRED = 50;

function due(v: LessonView, seen: ReadonlySet<LessonId>): LessonId | undefined {
  const main = v.menu === 'main';
  const rows: readonly (readonly [LessonId, boolean])[] = [
    ['switch', v.forced],
    ['potion', main && v.hpPct <= HURT && v.hasPotion],
    ['catch', main && v.wild && v.canCatch && v.hasBall && v.foeHpPct <= TIRED],
    ['moves', v.menu === 'fight'],
    ['start', main && v.turns === 0],
  ];
  return rows.find(([id, now]) => now && !seen.has(id))?.[0];
}

/** The one hint for this moment, or null; hints in `seen` have done their work. */
export function lessonHint(v: LessonView, seen: ReadonlySet<LessonId>): LessonHint | null {
  const id = due(v, seen);
  return id ? { id, ...HINTS[id] } : null;
}

/** Explain the battle that is about to start? Unasked only to someone who has never fought. */
export function shouldTeach(state: LessonState | null, battled: boolean): boolean {
  return state === null ? !battled : state === 'wanted';
}

/** The level of the partner Oak gives. */
const FIRST_LEVEL = 5;

/** Whether this adventure has seen a battle, told from what a battle leaves behind. */
export function hasBattled(save: RpgSave): boolean {
  return (
    save.badges.length > 0 ||
    save.caught.length > 1 ||
    // every opponent is noted when its battle starts
    save.seen.some((id) => !save.caught.includes(id)) ||
    save.box.length > 0 ||
    save.party.some((m) => m.level > FIRST_LEVEL || m.xp > xpForLevel(FIRST_LEVEL)) ||
    !!save.nuzlocke?.fallen.length ||
    Object.keys(save.flags).some((flag) => flag.startsWith('beat-'))
  );
}
