/** Before week 1: which animals come along. It always tells what the choice means for the orders. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { pickSize, suggestion, type PickPreview } from '../../game/modes/hatchery/start';
import { CLIENTS } from '../../game/modes/hatchery/draw';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { FaceComponent } from '../rpg/ui/face';
import { HatcheryAnimalComponent } from './animal-line';
import { CLIENT_LOOKS } from './client-looks';
import { HatcheryWords, SURE_ICONS } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { needsOf } from './needs';
import { painted } from './painted';

const NEED_ICONS = { here: 'check', egg: 'egg', learn: 'target', missing: 'x' } as const;

/**
 * Inputs: `state`, `busy` = the first week is being made, `news` = something came from outside. Outputs: `go` with the ids, `refused` =
 * why a press does nothing, `giveUp`.
 */
@Component({
  selector: 'pv-hatchery-pick',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, FaceComponent, HatcheryAnimalComponent],
  templateUrl: './pick.html',
  styleUrl: './pick.scss',
})
export class HatcheryPickComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(HatcheryWords);
  protected readonly icons = SURE_ICONS;
  protected readonly needIcons = NEED_ICONS;
  protected readonly CLIENTS = CLIENTS;

  readonly state = input.required<HatcheryState>();
  readonly busy = input(false);
  readonly news = input('');
  readonly go = output<readonly number[]>();
  readonly refused = output<string>();

  /** Six, or seven with a gift of the reputation. */
  protected readonly size = computed(() => pickSize(this.state()));
  /** It waits in the stable already and takes none of the places. */
  protected readonly heir = computed(() => this.state().stable[0] ?? null);
  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  /** Only as long as it is about the same animals; the choice itself is not saved. */
  protected readonly chosen = linkedSignal<HatcheryState['offer'], readonly number[]>({
    source: () => this.state().offer,
    computation: () => [],
  });

  protected readonly big = computed(() => {
    const [order] = this.state().orders;
    return (
      order && {
        order,
        look: CLIENT_LOOKS[order.client]!,
        sprite: spriteUrl(order.dex),
        name: this.words.species(order.dex),
        moves: order.moves.map((id) => this.words.move(id)).join(' + '),
        nature: this.words.nature(order.nature),
      }
    );
  });
  /** What the big order needs, and whether the chosen ones bring it. */
  protected readonly needs = computed(() => {
    const state = this.state();
    const chosen = this.chosen();
    const order = this.big()?.order;
    if (!order) return [];
    const stable = [...state.stable, ...state.offer.filter(({ id }) => chosen.includes(id))];
    return needsOf({ ...state, stable }, order, this.hatchery.data()!).map((need) => ({
      state: need.state,
      text: this.words.need(need, order),
    }));
  });

  /** Worked out after the press is seen, because a search can take a while. */
  private readonly told = signal<{
    readonly of: readonly number[];
    readonly preview: PickPreview;
  } | null>(null);
  /** The verdict about exactly these animals; null while it is worked out or some are missing. */
  protected readonly preview = computed(() => {
    const told = this.told();
    return told?.of === this.chosen() ? told.preview : null;
  });
  protected readonly isWhole = computed(() => this.chosen().length === this.size());

  protected readonly hint = computed(() => {
    const missing = this.size() - this.chosen().length;
    if (missing > 0) return this.i18n.t('Choose {0} more', [missing]);
    const preview = this.preview();
    if (!preview) return this.i18n.t('Asking the clients…');
    return preview.clients < CLIENTS
      ? this.i18n.t('Too few clients would come. Swap a Pokémon or press Suggest.')
      : this.i18n.t('These can start!');
  });

  /**
   * Why the last press did nothing. It stands in the bar, the only part that is in sight wherever
   * the list has been scrolled to, until the choice or the verdict changes.
   */
  protected readonly refusal = linkedSignal<unknown, string>({
    source: () => [this.chosen(), this.preview()],
    computation: () => '',
  });

  constructor() {
    effect((onCleanup) => {
      const ids = this.chosen();
      if (!this.isWhole()) return;
      let isOld = false;
      onCleanup(() => (isOld = true));
      void painted().then(() => {
        if (isOld) return;
        const preview = untracked(() => this.hatchery.preview(ids));
        if (preview) this.told.set({ of: ids, preview });
      });
    });
  }

  protected toggle(id: number): void {
    const chosen = this.chosen();
    if (chosen.includes(id)) return this.chosen.set(chosen.filter((one) => one !== id));
    if (chosen.length < this.size()) return this.chosen.set([...chosen, id]);
    this.refuse(
      this.i18n.t('You have {0} already. Tap one of them to leave it here.', [chosen.length]),
    );
  }

  private refuse(text: string): void {
    this.refusal.set(text);
    this.refused.emit(text);
  }

  protected suggest(): void {
    this.chosen.set(suggestion(this.state()));
  }

  protected start(): void {
    const preview = this.preview();
    if (this.isWhole() && preview && preview.clients >= CLIENTS) this.go.emit(this.chosen());
    else this.refuse(this.hint());
  }
}
