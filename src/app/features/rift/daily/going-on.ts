/** What going on with the open Daily Run does, in plain words and before it is done. */
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import type { NextStart } from '../../../game/rift/daily';
import { reduceRun } from '../../../game/rift/run';
import type { RiftState } from '../../../game/rift/types';

/** `pays`: the end of the run brings coins, and all of them. */
export function goingOn(run: RiftState, next: NextStart, pays: boolean): I18nText {
  if (run.phase !== 'room') return tr('You go on exactly where you stopped.');
  switch (next) {
    case 'free':
      return tr(
        'This room begins anew. You can do that 2 more times: now for free, and the next time with only half your HP.',
      );
    case 'half':
      return tr(
        'This room begins anew for the last time, and it costs half your HP: you start with {0} instead of {1}.',
        // The rules themselves say how much that is. The seed only matters for cards.
        [reduceRun(run, { t: 'resume' }, '')?.hp ?? run.hp, run.hp],
      );
    default:
      return tr(
        pays
          ? 'You have begun this room anew twice already, so the run is over now. You still get the coins for the zones you have cleared.'
          : 'You have begun this room anew twice already, so the run is over now.',
      );
  }
}
