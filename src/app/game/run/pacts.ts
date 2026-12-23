/**
 * Pacts: handicaps chosen at the start of a run and locked until it ends. Their only reward
 * is a seal, a mark earned once per (mode, pact, milestone): nothing that could be farmed.
 */
export type PactId = 'unlit-crystal' | 'no-retreat' | 'short-rations' | 'iron-foes';

export interface PactDef {
  readonly id: PactId;
  /** English source strings (the UI translates them). */
  readonly name: string;
  readonly rule: string;
  readonly weight: number;
}

export const PACTS: readonly PactDef[] = [
  { id: 'unlit-crystal', name: 'Unlit Crystal', rule: 'You cannot Terastallize.', weight: 1 },
  {
    id: 'no-retreat',
    name: 'No Retreat',
    rule: 'No switching by choice; moves like U-turn still switch.',
    weight: 1,
  },
  {
    id: 'short-rations',
    name: 'Short Rations',
    rule: 'All healing between fights is halved.',
    weight: 2,
  },
  { id: 'iron-foes', name: 'Iron Foes', rule: 'Foes are 3 levels higher.', weight: 3 },
];

export const MAX_PACT_WEIGHT = 5;
const IRON_FOES_LEVELS = 3;

export function pactById(id: PactId): PactDef {
  return PACTS.find((p) => p.id === id)!;
}

export function pactWeight(pacts: readonly PactId[]): number {
  return pacts.reduce((sum, id) => sum + pactById(id).weight, 0);
}

export function fitsPact(chosen: readonly PactId[], id: PactId): boolean {
  return pactWeight(chosen) + pactById(id).weight <= MAX_PACT_WEIGHT;
}

/** Known ids without duplicates; whatever would exceed the weight limit is dropped in order. */
export function sanitizePacts(raw: unknown): PactId[] {
  const out: PactId[] = [];
  if (!Array.isArray(raw)) return out;
  for (const value of raw as unknown[]) {
    const id = PACTS.find((p) => p.id === value)?.id;
    if (id && !out.includes(id) && fitsPact(out, id)) out.push(id);
  }
  return out;
}

/** Factor on all healing between fights. */
export function healScale(pacts: readonly PactId[]): number {
  return pacts.includes('short-rations') ? 0.5 : 1;
}

/** Extra levels of every foe. */
export function foeLevelBonus(pacts: readonly PactId[]): number {
  return pacts.includes('iron-foes') ? IRON_FOES_LEVELS : 0;
}

/* ---------------------------------------------------------------- seals */

export type SealMode = 'spire' | 'odyssey';

/** Spire floors / Odyssey waves whose guardian grants a seal. */
export const SEAL_MILESTONES: Readonly<Record<SealMode, readonly number[]>> = {
  spire: [5, 10, 15],
  odyssey: [10, 20, 30],
};

export const SEALS_KEY = 'pacts:earned';

export function sealId(mode: SealMode, pact: PactId, milestone: number): string {
  return `${mode}:${pact}:${milestone}`;
}

const ALL_SEALS: ReadonlySet<string> = new Set(
  (['spire', 'odyssey'] as const).flatMap((mode) =>
    PACTS.flatMap((p) => SEAL_MILESTONES[mode].map((m) => sealId(mode, p.id, m))),
  ),
);

/** Stored seal ids, unknown ones dropped. */
export function parseSeals(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      (raw as unknown[]).filter((s): s is string => typeof s === 'string' && ALL_SEALS.has(s)),
    ),
  ];
}

/** The earned list after beating the guardian of `milestone`; the same list when nothing is new. */
export function earnSeals(
  earned: readonly string[],
  mode: SealMode,
  pacts: readonly PactId[],
  milestone: number,
): readonly string[] {
  if (!SEAL_MILESTONES[mode].includes(milestone)) return earned;
  const fresh = pacts.map((p) => sealId(mode, p, milestone)).filter((s) => !earned.includes(s));
  return fresh.length ? [...earned, ...fresh] : earned;
}

/** Which milestones of `pact` have their seal, in milestone order. */
export function sealMarks(earned: readonly string[], mode: SealMode, pact: PactId): boolean[] {
  return SEAL_MILESTONES[mode].map((m) => earned.includes(sealId(mode, pact, m)));
}
