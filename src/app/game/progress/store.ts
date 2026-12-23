import type { KeyValueStore } from '../../core/storage/envelope-store';
import type { ProgressEvent } from './events';
import { EMPTY_JOURNAL, JOURNAL_KEY, addBattle, asJournal, type Journal } from './journal';
import { SPECIES_KEY, addToSpecies, asSpeciesLog, type SpeciesLog } from './species';

export function readJournal(store: KeyValueStore): Journal {
  return store.read(JOURNAL_KEY, EMPTY_JOURNAL, asJournal);
}

/**
 * Book one event that happened on `day`. The stored values are read again every time, so two
 * tabs add up instead of overwriting each other.
 */
export function applyProgress(store: KeyValueStore, event: ProgressEvent, day: string): void {
  store.write(JOURNAL_KEY, addBattle(readJournal(store), event, day));
  const species = store.read<SpeciesLog>(SPECIES_KEY, {}, asSpeciesLog);
  store.write(SPECIES_KEY, addToSpecies(species, event));
}
