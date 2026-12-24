import { computed, signal } from '@angular/core';
import { tr, type I18nText } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { itemName, type Battler, type ItemId } from '../../game/engine';
import { healScale, type PactId } from '../../game/run/pacts';
import {
  ITEM_SELL_VALUE,
  coinsEarned,
  firstFreeHolder,
  giveItem,
  grantRelic,
} from '../../game/run/run-economy';
import { healFractions } from '../../game/run/run-match';
import type { PendingItem, RunCore, RunExtras } from '../../game/run/run-snapshot';
import { relicById, type RelicId } from '../../game/spire/relics';

const PARTY_CAP = 6;

/** A held item waiting for its holder (the whole party already holds something). */
export interface BagItemChoice extends PendingItem {
  readonly name: string;
}

/** The message for a relic the player owns already: English source text and its parameters. */
export type DuplicateRelicText = (
  relic: I18nText,
  refund: number,
) => readonly [text: string, params: readonly unknown[]];

/** An item of a newer version keeps its id as its name. */
const nameOf = (id: ItemId) => itemName(id) || id;

/**
 * What the player carries through a run of a roguelike mode (Ascension Spire, Odyssey): party with
 * its HP, coins, relics and held items, and the message about what just happened to them. The
 * services show these very signals under their own names; when to save stays with them.
 */
export class RunBag {
  readonly party = signal<Battler[]>([]);
  /** Carried HP per party member (0..1 of the maximum). */
  readonly hpFraction = signal<number[]>([]);
  readonly coins = signal(0);
  readonly relics = signal<RelicId[]>([]);
  /** Pacts sworn for the run (one of them halves all healing). */
  readonly pacts = signal<readonly PactId[]>([]);
  /** English source text plus its `{0}` parameters (the template translates it). */
  readonly toast = signal<string | null>(null);
  readonly toastParams = signal<readonly unknown[]>([]);
  /** A held item waiting for the player to pick its holder. */
  readonly itemChoice = signal<BagItemChoice | null>(null);

  /** The party as it stands (for the held-item picker). */
  readonly partyMembers = this.party.asReadonly();
  readonly partyView = computed(() =>
    this.party().map((m, i) => ({ mon: m, hpPct: Math.round((this.hpFraction()[i] ?? 0) * 100) })),
  );
  readonly relicList = computed(() =>
    this.relics()
      .map((id) => relicById(id))
      .filter((r) => !!r),
  );

  constructor(private readonly duplicateText: DuplicateRelicText) {}

  /** A new run: a healthy party and nothing else. */
  start(party: Battler[], pacts: readonly PactId[]): void {
    this.party.set(party);
    this.hpFraction.set(party.map(() => 1));
    this.coins.set(0);
    this.relics.set([]);
    this.pacts.set(pacts);
  }

  /** Everything as it was in a saved run. */
  restore(run: RunCore & RunExtras): void {
    this.party.set(run.party);
    this.hpFraction.set(run.hpFraction);
    this.coins.set(run.coins);
    this.relics.set(run.relics);
    this.pacts.set(run.pacts ?? []);
    const pending = run.pendingItem;
    this.itemChoice.set(pending ? { ...pending, name: nameOf(pending.item) } : null);
    this.say(null);
  }

  /** The bag's part of a save (the order of the fields is the order in the stored text). */
  contents(): Omit<RunCore, 'seed'> {
    return {
      coins: this.coins(),
      relics: this.relics(),
      party: this.party(),
      hpFraction: this.hpFraction(),
    };
  }

  say(text: string | null, params: readonly unknown[] = []): void {
    this.toast.set(text);
    this.toastParams.set(params);
  }

  isFull(): boolean {
    return this.party().length >= PARTY_CAP;
  }

  /** A new member joins at full health. */
  join(mon: Battler): void {
    this.party.update((p) => [...p, mon]);
    this.hpFraction.update((hp) => [...hp, 1]);
  }

  /** Heal everyone by `fraction` (this revives the fainted too). */
  heal(fraction: number): void {
    this.hpFraction.update((hp) => healFractions(hp, fraction * healScale(this.pacts())));
  }

  /** Earn coins; relics can raise the amount. */
  addCoins(n: number): void {
    const gain = coinsEarned(n, this.relics());
    if (gain > 0) this.coins.update((c) => c + gain);
  }

  /** A relic the player owns already turns into coins. */
  addRelic(id: RelicId): void {
    const grant = grantRelic(this.relics(), id);
    const name = tr(relicById(id)?.name ?? id);
    if (grant.duplicate) {
      this.addCoins(grant.refund);
      this.say(...this.duplicateText(name, grant.refund));
      return;
    }
    this.relics.set([...grant.relics]);
    this.say('Relic gained: {0}', [name]);
  }

  /**
   * Give an item to the first member without one. When the whole party already holds something,
   * the player picks whom to give it to (or sells it) — nothing is overwritten silently. Returns
   * true when the item was placed right away.
   */
  offerItem(item: ItemId, then: BagItemChoice['then']): boolean {
    const free = firstFreeHolder(this.party());
    if (free >= 0) this.placeItem(free, item);
    else this.itemChoice.set({ item, name: nameOf(item), then });
    return free >= 0;
  }

  /**
   * The waiting item goes to the member at `index`, whose old item is swapped out. Returns what
   * comes next, or null when there was nothing to decide.
   */
  giveChoiceTo(index: number): BagItemChoice['then'] | null {
    const choice = this.itemChoice();
    if (!choice || index < 0 || index >= this.party().length) return null;
    this.itemChoice.set(null);
    this.placeItem(index, choice.item);
    return choice.then;
  }

  /** Sell the waiting item for a few coins; returns the same as {@link giveChoiceTo}. */
  sellChoice(): BagItemChoice['then'] | null {
    const choice = this.itemChoice();
    if (!choice) return null;
    this.itemChoice.set(null);
    this.addCoins(ITEM_SELL_VALUE);
    this.say('Sold {0} for coins.', [tr(choice.name)]);
    return choice.then;
  }

  private placeItem(index: number, item: ItemId): void {
    const { party, replaced } = giveItem(this.party(), index, item);
    this.party.set(party);
    const name = tr(titleCase(party[index]!.name));
    if (replaced)
      this.say('{0} swapped {1} for {2}.', [name, tr(nameOf(replaced)), tr(nameOf(item))]);
    else this.say('{0} now holds {1}.', [name, tr(nameOf(item))]);
  }
}
