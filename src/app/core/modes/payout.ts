/** What a daily run was paid, and the words for coins that are missing, the same in every mode. */

/** Coins of a run just settled: `granted` is less than `due` when the daily cap cut it. */
export interface Payout {
  readonly day: string;
  readonly granted: number;
  readonly due: number;
  /** The browser refused to save: nothing is paid yet, and settling again tries it once more. */
  readonly unsaved?: true;
}

/** Why fewer coins came than the run earned, as sentences to translate; none when all came. */
export function missingCoins({ granted, due, unsaved }: Payout): readonly string[] {
  if (granted >= due && !unsaved) return [];
  if (!unsaved) return ['Daily coin limit reached.'];
  const refused = "Your browser can't save right now.";
  return due ? [refused, 'You get your coins once it works again.'] : [refused];
}
