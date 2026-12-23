/**
 * Seeded generators for an Ascension Spire run: the per-floor node choices, the
 * CPU encounters, the reward drafts and the shops. Everything derives from the
 * run seed + floor so a given seed always produces the same climb (daily runs).
 */
import { SeededRng } from '../../core/utils/rng';
import { HELD_ITEMS, type AiTier } from '../engine';
import { unownedRelics } from '../run/run-economy';
import { foeLevelBonus, type PactId } from '../run/pacts';
import { PHASED_BOSS_BONUS, spireBossScript, spireOmen } from '../run/run-rules';
import { RELICS, rewardChoiceBonus, type Relic, type RelicId } from './relics';
import type { FoeSpec, RewardOption, ShopEntry, SpireNode, SpireNodeType } from './spire-types';
import type { IconName } from '../../core/ui/icon/icons.data';

export const TOTAL_FLOORS = 15;
export const BOSS_FLOORS: readonly number[] = [5, 10, 15];
const DEX_MAX = 1025;

const FOE_NAMES = [
  'Wanderer Kade',
  'Seeker Iyla',
  'Ronin Vex',
  'Adept Sol',
  'Nomad Bryn',
  'Drifter Wren',
];
const BOSS_NAMES = ['Warden of Ash', 'The Tide Sovereign', 'Stormcaller Prime', 'The Hollow Crown'];
const CHIMERA_KEEPERS = ['Geneweaver Syl', 'Dr. Helix', 'The Splice Warden', 'Curator Myx'];
/** A stitched-together tease for chimera boss doors — hints, never spoils. */
const CHIMERA_BLURB = 'A guardian of the floor. Something in there sounds… stitched together.';

const NODE_META: Record<SpireNodeType, { label: string; icon: IconName; blurb: string }> = {
  battle: { label: 'Battle', icon: 'swords', blurb: 'A challenger blocks the stair.' },
  elite: { label: 'Elite', icon: 'skull', blurb: 'A tougher foe — richer rewards.' },
  boss: { label: 'Boss', icon: 'crown', blurb: 'A guardian of the floor.' },
  rest: { label: 'Rest', icon: 'heart', blurb: 'Recover your party’s HP.' },
  treasure: { label: 'Treasure', icon: 'gem', blurb: 'Coins and a free relic.' },
  event: { label: 'Event', icon: 'sparkles', blurb: 'An uncertain encounter.' },
  shop: { label: 'Shop', icon: 'gem', blurb: 'Spend your coins.' },
};

export function isBossFloor(floor: number): boolean {
  return BOSS_FLOORS.includes(floor);
}

export function aiTierForFloor(floor: number): AiTier {
  if (floor <= 4) return 'basic';
  if (floor <= 9) return 'strong';
  return 'elite';
}

/** No Pokémon in the Spire ever exceeds this level. */
export const LEVEL_CAP = 100;
/** The level the party fights at when the caller does not pass one. */
export const DEFAULT_PARTY_LEVEL = 65;
/** Extra levels an Elite node's team brings. */
export const ELITE_LEVEL_BONUS = 3;

/**
 * Foe level, centred on the party: a dozen levels below it on floor 1, climbing 1.5 per
 * floor (+4 for a boss, +2 when it has a phase, +3 for an elite, +2 per ascension tier), and never above
 * {@link LEVEL_CAP}. Tied to the party instead of a fixed ramp, the early floors are no
 * longer trivial and high ascensions no longer field level-119 bosses.
 */
export function foeLevel(
  floor: number,
  boss: boolean,
  ascension = 0,
  partyLevel = DEFAULT_PARTY_LEVEL,
  elite = false,
  bossBonus = 4,
): number {
  const raw =
    partyLevel -
    12 +
    floor * 1.5 +
    (boss ? bossBonus : 0) +
    (elite ? ELITE_LEVEL_BONUS : 0) +
    Math.max(0, ascension) * 2;
  return Math.max(1, Math.min(LEVEL_CAP, Math.round(raw)));
}

/** One AI tier up (Elite nodes think harder). */
export function tougherTier(tier: AiTier): AiTier {
  const ladder: readonly AiTier[] = ['basic', 'strong', 'elite'];
  const i = ladder.indexOf(tier);
  return ladder[Math.min(ladder.length - 1, Math.max(0, i) + 1)]!;
}

/**
 * Seeded chance (in %) that a boss floor's guardian is a secret chimera keeper.
 * The first boss stays classic so early climbs teach the vanilla fight; the
 * summit carries the best odds — a run has roughly a 1-in-2 shot at meeting one.
 */
export function chimeraChance(floor: number): number {
  if (floor < 10) return 0;
  return floor >= TOTAL_FLOORS ? 40 : 25;
}

/** Options for {@link generateFoe}: the party's level and whether it is an Elite node. */
export interface FoeOptions {
  readonly partyLevel?: number;
  readonly elite?: boolean;
  /** Level bonus of a boss (4 unless it has a phase). */
  readonly bossBonus?: number;
  /** Extra levels from a pact, on top of the curve (never past {@link LEVEL_CAP}). */
  readonly levelBonus?: number;
}

/**
 * Build a CPU encounter for a floor. Elite foes are really tougher: +3 levels, one AI tier
 * up and held items on two of their Pokémon. Species are distinct within a team.
 */
export function generateFoe(
  floor: number,
  seed: string | number,
  boss = false,
  ascension = 0,
  options: FoeOptions = {},
): FoeSpec {
  const elite = !boss && !!options.elite;
  const rng = new SeededRng(`foe-${seed}-${floor}-${boss ? 'b' : 'n'}`);
  const chimera = boss && rng.int(1, 100) <= chimeraChance(floor);
  // A chimera keeper fields 3 regular mons — the fused ace is appended as #4.
  const count = boss && !chimera ? 4 : 3;
  const species: number[] = [];
  while (species.length < count) {
    const id = rng.int(1, DEX_MAX);
    if (!species.includes(id)) species.push(id);
  }
  let fusion: FoeSpec['fusion'];
  if (chimera) {
    const head = rng.int(1, DEX_MAX);
    let body = rng.int(1, DEX_MAX);
    if (body === head) body = (body % DEX_MAX) + 1;
    fusion = { head, body };
  }
  const baseTier: AiTier = boss ? 'elite' : aiTierForFloor(floor);
  const items = elite
    ? rng
        .shuffle(HELD_ITEMS)
        .slice(0, 2)
        .map((i) => i.id)
    : undefined;
  const baseLevel = foeLevel(floor, boss, ascension, options.partyLevel, elite, options.bossBonus);
  return {
    name: boss ? (chimera ? rng.pick(CHIMERA_KEEPERS) : rng.pick(BOSS_NAMES)) : rng.pick(FOE_NAMES),
    species,
    level: Math.min(LEVEL_CAP, baseLevel + (options.levelBonus ?? 0)),
    ...(options.levelBonus ? { baseLevel } : {}),
    aiTier: elite ? tougherTier(baseTier) : baseTier,
    boss,
    ...(fusion ? { fusion } : {}),
    ...(items ? { items } : {}),
    ...(elite ? { elite: true } : {}),
  };
}

/** The rules a run generates its floors under (absent: a run from before ruleset 1). */
export interface FloorRules {
  readonly pacts: readonly PactId[];
}

/**
 * The 1–3 node choices offered at a floor (a single boss on boss floors). The two optional
 * nodes are always different types, so their ids never collide.
 */
export function generateFloorChoices(
  floor: number,
  seed: string | number,
  ascension = 0,
  partyLevel = DEFAULT_PARTY_LEVEL,
  rules?: FloorRules,
): SpireNode[] {
  const common: FoeOptions = {
    partyLevel,
    ...(rules ? { bossBonus: PHASED_BOSS_BONUS, levelBonus: foeLevelBonus(rules.pacts) } : {}),
  };
  const omened = (foe: FoeSpec): FoeSpec => {
    if (!rules || !(foe.boss || foe.elite)) return foe;
    const omen = spireOmen(seed, floor, {
      node: foe.boss ? 'boss' : 'elite',
      ascension,
      pacts: rules.pacts,
      ...(foe.boss ? { script: spireBossScript(seed, floor, !!foe.fusion) } : {}),
    });
    return omen ? { ...foe, omen } : foe;
  };
  if (isBossFloor(floor)) {
    return [node('boss', floor, omened(generateFoe(floor, seed, true, ascension, common)))];
  }
  const rng = new SeededRng(`map-${seed}-${floor}`);
  const battle = node('battle', floor, generateFoe(floor, seed, false, ascension, common));
  const second = rng.pick<SpireNodeType>(['elite', 'treasure', 'event']);
  const third = rng.pick<SpireNodeType>(
    (['rest', 'shop', 'treasure'] as SpireNodeType[]).filter((t) => t !== second),
  );
  return [
    battle,
    second === 'elite'
      ? node(
          'elite',
          floor,
          omened(generateFoe(floor, `${seed}-e`, false, ascension, { ...common, elite: true })),
        )
      : node(second, floor),
    node(third, floor),
  ];
}

function node(type: SpireNodeType, floor: number, foe?: FoeSpec): SpireNode {
  const m = NODE_META[type];
  const blurb = foe?.fusion ? CHIMERA_BLURB : m.blurb;
  return { id: `${type}-${floor}`, type, label: m.label, icon: m.icon, blurb, foe };
}

/**
 * A reward draft after winning a fight. Every option names what it gives (the relic, the
 * held item; recruits are named once the service has built them), relics the player
 * already owns are never offered, and an Elite win always includes a relic.
 */
export function generateRewards(
  floor: number,
  seed: string | number,
  relics: readonly RelicId[],
  options: { readonly guaranteeRelic?: boolean; readonly exclude?: readonly number[] } = {},
): RewardOption[] {
  const rng = new SeededRng(`reward-${seed}-${floor}`);
  const count = 3 + rewardChoiceBonus(relics);
  const out: RewardOption[] = [];
  const free = unownedRelics(RELICS, relics);
  const pool = (['mon', 'item', 'relic', 'heal', 'coins'] as const).filter(
    (k) => k !== 'relic' || free.length > 0,
  );
  let kinds = rng.shuffle([...pool]);
  if (options.guaranteeRelic && free.length) {
    kinds = ['relic', ...kinds.filter((k) => k !== 'relic')];
  }
  for (let i = 0; i < Math.min(count, kinds.length); i++) {
    out.push(rewardOption(kinds[i]!, rng, floor, free, options.exclude ?? []));
  }
  return out;
}

function rewardOption(
  kind: RewardOption['kind'],
  rng: SeededRng,
  floor: number,
  freeRelics: readonly Relic[],
  exclude: readonly number[],
): RewardOption {
  switch (kind) {
    case 'mon': {
      let dex = rng.int(1, DEX_MAX);
      // Never offer a species that is already in the party.
      for (let guard = 0; exclude.includes(dex) && guard < 20; guard++) dex = rng.int(1, DEX_MAX);
      return {
        kind,
        label: 'Recruit a Pokémon',
        icon: 'sparkles',
        blurb: 'Add a fresh ally to your party.',
        payload: dex,
      };
    }
    case 'item': {
      const item = rng.pick(HELD_ITEMS);
      return {
        kind,
        label: item.name,
        icon: 'gem',
        blurb: 'A held item — choose who carries it.',
        payload: item.id,
      };
    }
    case 'relic': {
      const relic = rng.pick(freeRelics.length ? freeRelics : RELICS);
      return { kind, label: relic.name, icon: 'crown', blurb: relic.blurb, payload: relic.id };
    }
    case 'heal':
      return {
        kind,
        label: 'Potion',
        icon: 'heart',
        blurb: 'Heal your party by 40%.',
        payload: 0.4,
      };
    default:
      return {
        kind: 'coins',
        label: 'Coin Pouch',
        icon: 'gem',
        blurb: 'A handful of coins.',
        payload: 30 + floor * 6,
      };
  }
}

/** Shop stock for a floor (never a relic the player already owns). */
export function generateShop(
  floor: number,
  seed: string | number,
  owned: readonly RelicId[] = [],
): ShopEntry[] {
  const rng = new SeededRng(`shop-${seed}-${floor}`);
  const items = rng.shuffle(HELD_ITEMS).slice(0, 3);
  const out: ShopEntry[] = items.map((it) => ({
    kind: 'item',
    label: it.name,
    icon: 'gem',
    cost: 40 + floor * 4,
    payload: it.id,
  }));
  const free = unownedRelics(RELICS, owned);
  if (free.length) {
    const relic = rng.pick(free); // one pick: the label must name the relic that is actually sold
    out.push({
      kind: 'relic',
      label: relic.name,
      icon: 'crown',
      cost: 80 + floor * 6,
      payload: relic.id,
    });
  }
  out.push({ kind: 'heal', label: 'Full Restore', icon: 'heart', cost: 50, payload: 1 });
  return out;
}
