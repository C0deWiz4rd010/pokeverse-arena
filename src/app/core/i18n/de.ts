import { DE_UI } from './de.ui';
import { DE_DATA } from './de.data';
import { DE_DATA_GAME } from './de.data.game';
import { DE_DATA_RPG } from './de.data.rpg';
import { DE_DATA_RIFT } from './de.data.rift';
import { DE_DATA_POKER } from './de.data.poker';
import { DE_DATA_SAFARI } from './de.data.safari';
import { DE_DATA_HATCHERY } from './de.data.hatchery';
import { DE_C2_CALC } from './de.c2-calc';
import { DE_C2_FORMS } from './de.c2-forms';
import { DE_C2_SHARE } from './de.c2-share';
import { DE_C2_DUEL } from './de.c2-duel';
import { DE_C3_COINS } from './de.c3-coins';
import { DE_C3_COMFORT } from './de.c3-comfort';
import { DE_C3_PROGRESS } from './de.c3-progress';

/**
 * German translations, keyed by the English source text. The dictionary is split by domain
 * (`de.ui`, `de.data`, `de.data.game`, `de.data.rpg`, `de.data.rift`, `de.data.poker`, `de.data.safari`, `de.data.hatchery`, `de.c2-*`, `de.c3-*`); `npm run i18n:check` fails when a key
 * appears in more than one file, so merging cannot silently override an entry.
 */
export const DE: Readonly<Record<string, string>> = {
  ...DE_UI,
  ...DE_DATA,
  ...DE_DATA_GAME,
  ...DE_DATA_RPG,
  ...DE_DATA_RIFT,
  ...DE_DATA_POKER,
  ...DE_DATA_SAFARI,
  ...DE_DATA_HATCHERY,
  ...DE_C2_CALC,
  ...DE_C2_FORMS,
  ...DE_C2_SHARE,
  ...DE_C2_DUEL,
  ...DE_C3_COINS,
  ...DE_C3_COMFORT,
  ...DE_C3_PROGRESS,
};
