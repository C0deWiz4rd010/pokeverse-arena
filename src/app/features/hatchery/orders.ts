/** The orders: who asks for what, what of it is there already, and what is still missing. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import type { IconName } from '../../core/ui/icon/icons.data';
import { spriteUrl } from '../../core/utils/dex';
import { BIG } from '../../game/modes/hatchery/order';
import type {
  HatcheryAction,
  HatcheryState,
  Order,
  OrderState,
} from '../../game/modes/hatchery/types';
import { FaceComponent } from '../rpg/ui/face';
import { CLIENT_LOOKS } from './client-looks';
import { HatcheryWords, SURE_ICONS } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { eggFor, needsOf, readyFor, worthOf, type Need } from './needs';
import { hasRoom, slowStart } from './outlook';

const NEED_ICONS: Readonly<Record<Need['state'], IconName>> = {
  here: 'check',
  egg: 'egg',
  learn: 'target',
  missing: 'x',
};
/** More buttons than this for one order would hide the next one. */
const MOST_READY = 3;

/** Input: `state`. Outputs: `act`, `giveUp`. */
@Component({
  selector: 'pv-hatchery-orders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, FaceComponent],
  templateUrl: './orders.html',
  styleUrl: './orders.scss',
  host: { '[class.last-day]': "state().phase === 'closing'" },
})
export class HatcheryOrdersComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);
  protected readonly icons = SURE_ICONS;
  protected readonly needIcons = NEED_ICONS;

  readonly state = input.required<HatcheryState>();
  readonly act = output<HatcheryAction>();
  readonly giveUp = output<void>();

  protected readonly hasRoom = computed(() => hasRoom(this.state()));
  protected readonly slowStart = computed(() => {
    const data = this.hatchery.data();
    return data && slowStart(this.state(), data);
  });

  protected readonly cards = computed(() => {
    const state = this.state();
    const sure = this.hatchery.orderStates();
    // On the closing day only these are left to do, so they must not lie below the others.
    const isReady = (order: Order) => readyFor(state, order).length > 0;
    const orders =
      state.phase === 'closing'
        ? [...state.orders.filter(isReady), ...state.orders.filter((one) => !isReady(one))]
        : state.orders;
    return orders.map((order) => {
      const certainty = sure.get(order.no) ?? 'luck';
      const ready = readyFor(state, order).slice(0, MOST_READY);
      const egg = eggFor(state, order);
      const isBig = order.kind === BIG;
      // On the closing day nobody breeds or learns any more, so a list of needs would mislead.
      const isOver = state.phase === 'closing';
      const needs = ready.length || egg || isOver ? [] : this.needs(order, state);
      return {
        no: order.no,
        isBig,
        look: CLIENT_LOOKS[order.client]!,
        sprite: spriteUrl(order.dex),
        name: this.words.species(order.dex),
        moves: order.moves.map((id) => this.words.move(id)),
        due: this.words.due(order, state),
        sure: certainty,
        sureText: this.words.sure(certainty, order, state),
        must: isBig ? this.i18n.t('Nature: {0}', [this.words.nature(order.nature)]) : '',
        wish: this.wish(order),
        points: this.worth(order),
        ready: ready.map(({ animal, points }) => ({
          id: animal.id,
          name: this.words.who(animal),
          points,
        })),
        egg: egg
          ? this.i18n.t('It is in the egg already! {0}.', [this.words.left(egg.left, state)])
          : '',
        needs,
        why: this.why(certainty, needs),
        canDismiss: certainty === 'none' && !isBig && state.phase === 'week',
      };
    });
  });

  private needs(order: Order, state: HatcheryState) {
    return needsOf(state, order, this.hatchery.data()!).map((need) => ({
      state: need.state,
      text: this.words.need(need, order),
    }));
  }

  /** With every need ticked a plain "not possible" would be a riddle. */
  private why(sure: OrderState, needs: readonly { state: Need['state'] }[]): string {
    if (sure !== 'none' || !needs.length || needs.some(({ state }) => state === 'missing'))
      return '';
    return this.i18n.t('But the weeks left are too few, or they do not fit together.');
  }

  /** What makes the client even happier. Nobody has to do it. */
  private wish(order: Order): string {
    const value = this.words.stat(order.stat);
    return order.kind === BIG
      ? this.i18n.t('A high value in {0} brings extra points.', [value])
      : this.i18n.t('The nature {0} and a high value in {1} bring extra points.', [
          this.words.nature(order.nature),
          value,
        ]);
  }

  /** The least and the most that it can bring. */
  private worth(order: Order): string {
    const [least, most] = worthOf(order);
    return this.i18n.t('{0} to {1} points', [least, most]);
  }
}
