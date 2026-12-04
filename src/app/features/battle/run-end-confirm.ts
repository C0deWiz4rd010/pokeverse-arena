import type { ConfirmOptions, ConfirmService } from '../../core/ui/confirm/confirm.service';

/** Battle-mode actions that end a run or wipe progress — each needs a confirmation first. */
export type RunEndAction =
  | 'leave-gym'
  | 'forfeit-gauntlet'
  | 'reset-badges'
  | 'abandon-spire'
  | 'abandon-odyssey'
  | 'quit-tournament';

/** A confirmation's fixed wording (the caller adds the `params`). */
export type RunEndPreset = Omit<ConfirmOptions, 'params'>;

/**
 * The wording of every run-ending confirmation, in one place so the battle modes say the same
 * thing the same way. English source text; the confirm dialog translates it (with `params`).
 */
export const RUN_END_CONFIRMS: Readonly<Record<RunEndAction, RunEndPreset>> = {
  'leave-gym': {
    title: 'Leave this gym battle?',
    text: 'Leaving now counts as a loss.',
    confirm: 'Leave',
  },
  'forfeit-gauntlet': {
    title: 'Forfeit the Champion Gauntlet?',
    text: 'Your gauntlet run ends here and counts as a loss.',
    confirm: 'Forfeit',
  },
  'reset-badges': {
    title: 'Reset all badge progress?',
    text: 'Every badge, star rating and the champion title are wiped. Coins are kept. This cannot be undone.',
    confirm: 'Reset',
  },
  'abandon-spire': {
    title: 'Abandon this climb on floor {0}?',
    text: 'The run will be recorded as a loss and its save deleted.',
    confirm: 'Abandon',
  },
  'abandon-odyssey': {
    title: 'Abandon the Odyssey at wave {0}?',
    text: 'The run ends here and its save is deleted.',
    confirm: 'Abandon',
  },
  'quit-tournament': {
    title: 'Quit this tournament?',
    text: 'The bracket is lost — you will have to start a new one.',
    confirm: 'Quit',
  },
};

/**
 * Ask before a run-ending or progress-wiping action (accessible `pvModal` dialog, cancel focused).
 * `params` fill the `{0}` of the title, e.g. the floor or wave reached.
 */
export function confirmRunEnd(
  confirm: Pick<ConfirmService, 'ask'>,
  action: RunEndAction,
  params?: readonly (string | number)[],
): Promise<boolean> {
  const preset = RUN_END_CONFIRMS[action];
  return confirm.ask(params ? { ...preset, params, danger: true } : { ...preset, danger: true });
}
