/** The E modes; their ids are part of storage keys and seeds, so they never change. */
export const MODE_IDS = ['daybook', 'safari', 'poker', 'hatchery', 'rift'] as const;

export type ModeId = (typeof MODE_IDS)[number];
