import type { KeyValueStore } from '../../core/storage/envelope-store';
import type { ProgressEvent } from './events';
import { EMPTY_JOURNAL, JOURNAL_KEY, addToJournal, asJournal, type Journal } from './journal';
import { SPECIES_KEY, addToSpecies, asSpeciesLog, type SpeciesLog } from './species';

export function readJournal(store: KeyValueStore): Journal {
  return store.read(JOURNAL_KEY, EMPTY_JOURNAL, asJournal);
}

export function readSpecies(store: KeyValueStore): SpeciesLog {
  return store.read<SpeciesLog>(SPECIES_KEY, {}, asSpeciesLog);
}

/**
 * Book one event that happened on `day`. The stored values are read again every time, so two
 * tabs add up instead of overwriting each other.
 */
export function applyProgress(store: KeyValueStore, event: ProgressEvent, day: string): void {
  // Pages report every visit: write only what is new.
  const journal = readJournal(store);
  const nextJournal = addToJournal(journal, event, day);
  if (nextJournal !== journal) store.write(JOURNAL_KEY, nextJournal);
  const species = readSpecies(store);
  const nextSpecies = addToSpecies(species, event);
  if (nextSpecies !== species) store.write(SPECIES_KEY, nextSpecies);
}
