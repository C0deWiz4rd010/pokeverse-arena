/**
 * The Hatchery page: it owns the screens (start, choice, week, result), the tabs, the dialogs, the
 * questions before a press that breaks a promise, the live region, the focus, the sounds, and the
 * short moments in which presses are ignored. Long searches start only after the browser has drawn.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CryService } from '../../core/audio/cry.service';
import { SfxService } from '../../core/audio/sfx.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmService, type ConfirmOptions } from '../../core/ui/confirm/confirm.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { animalOf } from '../../game/modes/hatchery/stable';
import { actionsOf, type Tip } from '../../game/modes/hatchery/tip';
import type { HatcheryAction, HatcheryState, Order } from '../../game/modes/hatchery/types';
import { isCalm } from '../poker/count-up';
import { HatcheryAnimalMenuComponent } from './animal-menu';
import { HatcheryBroodComponent } from './brood';
import { HatcheryEndComponent } from './end';
import { HatcheryAssets } from './hatchery-assets';
import { HatcheryWords, ITEM_NAMES } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { HatcheryMarketComponent } from './market';
import { SHORT, injectMedia } from './media';
import { readyFor } from './needs';
import { HatcheryNestComponent, type Place } from './nest';
import { HatcheryOrderStripComponent } from './order-strip';
import { HatcheryOrdersComponent } from './orders';
import { comingOf, couplesOf, isParent } from './outlook';
import { painted } from './painted';
import { HatcheryPickComponent } from './pick';
import { HatcheryPlaceSheetComponent } from './place-sheet';
import { HatcheryReplaceComponent } from './replace-dialog';
import { HatcheryStableComponent } from './stable';
import { HatcheryStartComponent } from './start';
import { HatcheryTrainSheetComponent } from './train-sheet';
import { HatcheryWeekReportComponent } from './week-report';

type Screen = 'start' | 'loading' | 'offline' | 'gone' | 'pick' | 'run' | 'result';
export type Tab = 'nest' | 'stable' | 'orders';
type Dialog =
  | { readonly t: 'place'; readonly at: Place }
  | { readonly t: 'animal'; readonly id: number }
  | { readonly t: 'train'; readonly id: number | null }
  | { readonly t: 'report'; readonly before: HatcheryState }
  | { readonly t: 'replace' };

interface Message {
  readonly text: string;
  readonly kind: 'done' | 'refused' | 'tip';
  readonly tip?: Tip;
  readonly seed: string;
  readonly rev: number;
}

/** Presses are ignored this long after an action, so that a double tap is only one. */
export const PAUSE_MS = 300;
/** Longer on a new screen: its buttons lie where the last one was pressed. */
export const NEW_PAUSE_MS = 700;

const HEADING: Readonly<Record<Screen, string>> = {
  start: '#hatchery-start',
  loading: '.notice p',
  offline: '.notice p',
  gone: '.notice p',
  pick: '#hatchery-pick',
  run: '#hatchery-week',
  result: '#hatchery-end',
};
const TABS: readonly Tab[] = ['nest', 'stable', 'orders'];
/** These search for new clients or plans, which can take a while on a slow phone. */
const SLOW: ReadonlySet<HatcheryAction['t']> = new Set([
  'pick',
  'deliver',
  'buy',
  'sell',
  'forget',
  'upgrade',
  'dismiss',
  'endWeek',
]);
const EMPTY_NEST: ConfirmOptions = {
  title: 'End the week without a pair?',
  text: 'No pair that fits is in the nest, so nobody lays an egg this week.',
  confirm: 'End week',
};

/** A held Enter would press one button after the other while the focus moves on. */
const ignoreHeldEnter = (event: KeyboardEvent): void => {
  if (!event.repeat || event.key !== 'Enter') return;
  if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
};

@Component({
  selector: 'pv-hatchery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IconComponent,
    PageHeaderComponent,
    SpinnerComponent,
    HatcheryStartComponent,
    HatcheryPickComponent,
    HatcheryNestComponent,
    HatcheryBroodComponent,
    HatcheryStableComponent,
    HatcheryMarketComponent,
    HatcheryOrdersComponent,
    HatcheryOrderStripComponent,
    HatcheryEndComponent,
    HatcheryPlaceSheetComponent,
    HatcheryAnimalMenuComponent,
    HatcheryTrainSheetComponent,
    HatcheryWeekReportComponent,
    HatcheryReplaceComponent,
  ],
  providers: [HatcheryAssets, HatcheryService, HatcheryWords],
  host: { '[attr.data-locked]': "locked() || starting() ? '' : null" },
  templateUrl: './hatchery.html',
  styleUrl: './hatchery.scss',
})
export class HatcheryComponent {
  protected readonly hatchery = inject(HatcheryService);
  protected readonly words = inject(HatcheryWords);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly sfx = inject(SfxService);
  private readonly cry = inject(CryService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The nest stays in sight beside the tabs. */
  protected readonly wide = injectMedia(`(min-width: 768px), ${SHORT}`);
  /** No room above the nest: there the orders stand over the eggs. */
  protected readonly short = injectMedia(SHORT);

  private readonly inRun = signal(false);
  protected readonly tab = signal<Tab>('nest');
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly live = signal('');
  /** Presses do nothing now. */
  protected readonly locked = signal(false);
  /** Something is being worked out, and has been drawn before. */
  protected readonly busy = signal(false);
  protected readonly starting = signal(false);
  protected readonly offline = signal(false);
  protected readonly blocked = signal(false);
  /** What the last press brought, or why it did nothing; any change makes it old. */
  private readonly said = signal<Message | null>(null);
  /** Where the focus goes once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  /** The page changed by itself: the focus needs a place only if its own is gone. */
  private readonly rescue = signal(false);
  /** The run whose empty nest was asked about; once is enough. */
  private emptyAsked: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly state = this.hatchery.state;
  protected readonly screen = computed<Screen>(() => {
    const state = this.state();
    if (!this.inRun() || !state) return 'start';
    if (state.phase === 'end') return 'result';
    const status = this.hatchery.status();
    if (status !== 'ready') return status;
    if (!this.hatchery.fits()) return 'gone';
    return state.phase === 'pick' ? 'pick' : 'run';
  });

  protected readonly isClosing = computed(() => this.state()?.phase === 'closing');
  /** On the closing day nobody breeds any more: only the orders are left. */
  protected readonly shown = computed<Tab>(() => (this.isClosing() ? 'orders' : this.tab()));
  protected readonly tabs = computed(() => {
    const state = this.state()!;
    return [
      // Beside the nest its tab holds the training and the eggs.
      { id: TABS[0]!, name: this.wide() ? 'Eggs' : 'Nest', count: 0 },
      { id: TABS[1]!, name: 'Stable', count: state.visitors.filter((one) => one).length },
      { id: TABS[2]!, name: 'Orders', count: this.readyCount() },
    ];
  });
  protected readonly readyCount = computed(() => {
    const state = this.state();
    return state ? state.orders.filter((order) => readyFor(state, order).length).length : 0;
  });

  protected readonly message = computed(() => {
    const said = this.said();
    const run = this.hatchery.run();
    return said && said.seed === run?.seed && said.rev === run.state.rev ? said : null;
  });
  /** The tip on screen can be done by one more press. */
  protected readonly canFollow = computed(() => {
    const { kind, tip } = this.message() ?? {};
    return kind === 'tip' && !!tip && tip.t !== 'ready' && actionsOf(this.state()!, tip).length > 0;
  });

  /** What the last press in the menu of an animal brought; the bar behind it cannot be seen. */
  protected readonly answer = computed(() => {
    const said = this.message();
    return said && said.kind !== 'tip' ? said.text : '';
  });

  /** What the week will bring, on its button. */
  protected readonly ahead = computed(() => {
    const [state, data] = [this.state(), this.hatchery.data()];
    if (!data || state?.phase !== 'week') return '';
    const { born, laid } = comingOf(state, data);
    if (born.length > 1) return this.i18n.t('{0} eggs hatch', [born.length]);
    if (born.length) return this.i18n.t('{0} hatches', [this.words.species(born[0]!)]);
    return laid ? this.i18n.t('A new egg is coming') : '';
  });

  protected readonly pupil = computed(() => {
    const open = this.dialog();
    const state = this.state();
    return open?.t === 'animal' && state ? animalOf(state, open.id) : null;
  });

  constructor() {
    effect(() => {
      const notice = this.hatchery.notice();
      if (notice) untracked(() => this.heed(notice.kind));
    });
    // Signals are read so this runs again once the screen it waits for exists.
    afterRenderEffect(() => {
      const wanted = this.wanted();
      const rescue = this.rescue();
      const screen = this.screen();
      this.state();
      this.dialog();
      this.tab();
      if (!wanted && !rescue) return;
      untracked(() => this.moveFocus(wanted, screen));
    });

    const onReturn = () => this.hatchery.refresh();
    document.addEventListener('visibilitychange', onReturn);
    document.addEventListener('keydown', ignoreHeldEnter, true);
    this.host.addEventListener('click', this.guardClick, true);
    inject(DestroyRef).onDestroy(() => {
      this.unlock();
      // A question that nobody can answer any more.
      this.confirm.answer(false);
      document.removeEventListener('visibilitychange', onReturn);
      document.removeEventListener('keydown', ignoreHeldEnter, true);
      this.host.removeEventListener('click', this.guardClick, true);
    });
  }

  /* ------------------------------------------------------------- focus and words */

  private moveFocus(wanted: string | null, screen: Screen): void {
    if (!wanted) {
      this.rescue.set(false);
      const active = document.activeElement;
      if (active && active !== document.body) return;
    }
    if (this.dialog()) return;
    const isLost = screen === 'loading' || screen === 'offline' || screen === 'gone';
    const target = this.host.querySelector<HTMLElement>(
      wanted && !isLost ? wanted : HEADING[screen],
    );
    if (!target || (wanted && screen === 'loading')) return;
    target.focus({ preventScroll: true });
    if (wanted) {
      if (target.matches('h2')) document.documentElement.scrollTop = 0;
      const { top, bottom } = target.getBoundingClientRect();
      // The bar covers the lower end, and is in sight itself.
      if (target.closest('.bar')) return this.settleFocus();
      if (top < 0 || bottom > innerHeight * 0.75) target.scrollIntoView({ block: 'center' });
    }
    this.settleFocus();
  }

  private settleFocus(): void {
    this.wanted.set(null);
    this.rescue.set(false);
  }

  /** The same words twice are only read twice when something has changed. */
  private say(text: string): void {
    this.live.update((old) => (old === text ? `${text}\u00a0` : text));
  }

  private tell(text: string, kind: Message['kind'] = 'done', tip?: Tip): void {
    const run = this.hatchery.run();
    if (!run || !text) return this.said.set(null);
    this.said.set({ text, kind, seed: run.seed, rev: run.state.rev, ...(tip && { tip }) });
    this.say(text);
  }

  /** Why a press does nothing. In a dialog the reason stands beside the button too. */
  protected refuse(text: string): void {
    this.sfx.play('error');
    this.tell(text, 'refused');
  }

  /** Another tab played on, or the browser refused to save. */
  private heed(kind: 'synced' | 'unsaved'): void {
    if (kind === 'unsaved') {
      const text = "Your browser can't save right now.";
      this.say(this.i18n.t(text));
      this.toasts.show({ title: text, icon: 'triangle-alert', kind: 'error' });
      return;
    }
    // Dialogs and questions were about an older state.
    this.confirm.answer(false);
    this.dialog.set(null);
    this.unlock();
    if (!this.inRun()) return;
    this.tell(this.i18n.t('Updated from another tab.'));
    this.rescue.set(true);
  }

  /* ------------------------------------------------------------- locks */

  /** Also a tap made during the lock that a busy phone hands over only after it. */
  private readonly guardClick = (event: Event): void => {
    if (!this.locked() && event.timeStamp >= this.freeSince) return;
    event.stopPropagation();
    event.preventDefault();
  };

  private freeSince = 0;

  protected pause(ms = PAUSE_MS): void {
    this.locked.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // Read from an event, so that it is the same clock as that of the taps.
      this.freeSince = new Event('free').timeStamp;
      this.locked.set(false);
    }, ms);
  }

  private unlock(): void {
    clearTimeout(this.timer);
    this.busy.set(false);
    this.locked.set(false);
  }

  /** Every dialog comes this way: the second half of a double tap must not press a button in it. */
  protected unfold(dialog: Dialog): void {
    // An answer from before is about something else; a tip is still good.
    if (this.said()?.kind !== 'tip') this.said.set(null);
    this.dialog.set(dialog);
    this.pause();
  }

  /** The same the other way round: the page behind it lies under the finger now. */
  protected close(): void {
    this.dialog.set(null);
    this.pause();
  }

  /**
   * Ask, and take no answer in the first moment: the second half of a double tap would answer what
   * nobody could read yet. Whoever takes the question away ends the lock before.
   */
  private async answerTo(question: ConfirmOptions): Promise<boolean> {
    clearTimeout(this.timer);
    this.locked.set(true);
    void painted().then(() => {
      if (this.locked()) this.pause();
    });
    let yes: boolean;
    do yes = await this.confirm.ask(question);
    while (this.locked());
    return yes;
  }

  /* ------------------------------------------------------------- start and end */

  protected ask(): void {
    if (this.starting()) return;
    if (this.hatchery.open()) this.unfold({ t: 'replace' });
    else void this.start();
  }

  protected async start(): Promise<void> {
    if (this.starting()) return;
    this.dialog.set(null);
    this.offline.set(false);
    this.blocked.set(false);
    this.starting.set(true);
    await painted();
    const result = await this.hatchery.start();
    this.starting.set(false);
    if (result === 'started') {
      this.sfx.play('select');
      return this.enter();
    }
    this.inRun.set(false);
    this.offline.set(result === 'offline');
    this.blocked.set(result === 'blocked');
    this.wanted.set(result === 'offline' ? '[data-new]' : '.note p');
  }

  protected async resume(): Promise<void> {
    if (this.starting()) return;
    this.dialog.set(null);
    this.offline.set(false);
    this.blocked.set(false);
    if (await this.hatchery.resume()) this.enter();
  }

  /** Show the run of the slot where it stands. */
  protected enter(): void {
    const state = this.state();
    if (!state) return;
    this.said.set(null);
    this.tab.set('nest');
    this.inRun.set(true);
    this.wanted.set(this.headingOf(state));
    this.say(this.standing(state));
    this.pause(NEW_PAUSE_MS);
  }

  private headingOf({ phase }: HatcheryState): string {
    return HEADING[phase === 'pick' ? 'pick' : phase === 'end' ? 'result' : 'run'];
  }

  private standing(state: HatcheryState): string {
    const points = this.i18n.t('{0} points', [state.points]);
    if (state.phase === 'pick') return this.i18n.t('Who comes along? Choose {0}.', [6]);
    if (state.phase === 'end') return points;
    return `${this.words.week(state)}. ${this.i18n.t('{0} Taler', [state.money])}. ${points}.`;
  }

  protected home(): void {
    this.sfx.play('back');
    this.inRun.set(false);
    this.wanted.set(HEADING.start);
    this.pause(NEW_PAUSE_MS);
  }

  protected async retry(): Promise<void> {
    const state = this.state();
    if (state) this.wanted.set(this.headingOf(state));
    await this.hatchery.load();
  }

  protected reload(): void {
    location.reload();
  }

  protected async giveUp(): Promise<void> {
    if (this.locked()) return;
    const asked = this.hatchery.run();
    const yes = await this.answerTo({
      title: 'Give up',
      text: "Give up this run? Its points won't count for your reputation.",
      confirm: 'Give up',
      danger: true,
    });
    if (yes && this.hatchery.run() === asked) await this.act({ t: 'end' });
  }

  /* ------------------------------------------------------------- the week */

  protected show(tab: Tab): void {
    if (tab === this.tab()) return;
    this.sfx.play('tap');
    this.tab.set(tab);
    // An answer belongs to the tab it was given on; a tip is good on all of them.
    if (this.said()?.kind !== 'tip') this.said.set(null);
  }

  /** Arrows, Home and End move along the tabs, as in every list of tabs. */
  protected onTabKey(event: KeyboardEvent): void {
    const at = TABS.indexOf(this.tab());
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const tab = TABS.at(to % TABS.length)!;
    this.show(tab);
    this.wanted.set(`#tab-${tab}`);
  }

  protected openOrders(): void {
    this.show('orders');
    this.wanted.set('#hatchery-orders');
  }

  protected place(at: Place, id: number | null): void {
    this.dialog.set(null);
    void this.act({ t: 'place', at, id });
  }

  /** With a bracer there are two things to hold, so the menu of the animal asks which one. */
  protected hold(id: number): void {
    const state = this.state()!;
    if (state.owned.bracer) return this.unfold({ t: 'animal', id });
    const next = state.items.everstone === id ? null : id;
    void this.act({ t: 'hold', item: 'everstone', id: next });
  }

  protected async learn({ id, move }: { id: number; move: number }): Promise<void> {
    this.dialog.set(null);
    const state = this.state()!;
    const at = state.places.indexOf(id);
    // Nobody can sit in the nest and learn; the sheet has told so.
    if (at >= 0) await this.hatchery.dispatch({ t: 'place', at: at as Place, id: null });
    await this.act({ t: 'train', id, move });
  }

  /** A press in the menu of an animal, which stays open as long as there is more to do in it. */
  protected async inMenu(action: HatcheryAction): Promise<void> {
    if (action.t === 'place') this.dialog.set(null);
    await this.act(action);
    if (this.dialog()?.t === 'animal' && !this.pupil()) {
      this.dialog.set(null);
      this.wanted.set('#hatchery-stable');
      return;
    }
    await painted();
    // The button of the judge, or of the forgotten move, is gone; without the focus Escape is too.
    if (this.dialog()?.t !== 'animal' || document.activeElement !== document.body) return;
    this.host.querySelector<HTMLElement>('[role="dialog"] [data-autofocus]')?.focus();
  }

  protected endWeek(): void {
    void this.act({ t: this.isClosing() ? 'finish' : 'endWeek' });
  }

  /** The first press tells the next step, the second one does it. */
  protected async tip(): Promise<void> {
    if (this.locked()) return;
    const old = this.message()?.tip;
    if (old && this.canFollow()) return this.follow(old);
    clearTimeout(this.timer);
    this.locked.set(true);
    this.busy.set(true);
    await painted();
    if (!old) await this.hatchery.dispatch({ t: 'tip' });
    const tip = this.hatchery.tip();
    this.busy.set(false);
    this.pause(PAUSE_MS);
    this.sfx.play('tap');
    if (!tip) return;
    this.tell(this.words.tip(tip, this.state()!), 'tip', tip);
  }

  private async follow(tip: Tip): Promise<void> {
    const actions = actionsOf(this.state()!, tip);
    // All but the last one are only on the way: nothing is told of them.
    for (const action of actions.slice(0, -1)) await this.hatchery.dispatch(action);
    const last = actions.at(-1);
    if (last) await this.act(last);
    // Now both are in the nest, which matters more than the stone.
    if (tip.t === 'pair') {
      this.tab.set('nest');
      this.wanted.set('[data-week]');
      this.said.set(null);
      const data = this.hatchery.data()!;
      this.say(this.words.couple(couplesOf(this.state()!, data)[0]!, data));
    }
  }

  /* ------------------------------------------------------------- one action */

  /** Whether it was done. A press during the pause, or one the player takes back, is not. */
  protected async act(action: HatcheryAction): Promise<boolean> {
    const run = this.hatchery.run();
    const before = this.state();
    if (!run || !before || this.locked()) return false;
    clearTimeout(this.timer);
    this.locked.set(true);
    if (SLOW.has(action.t)) {
      this.busy.set(true);
      await painted();
    }
    const question = this.question(action, before, run.seed);
    if (question) {
      this.busy.set(false);
      const yes = await this.answerTo(question);
      if (this.hatchery.run() !== run) return false;
      // Only now it was read; a question that another tab took away does not count.
      if (question === EMPTY_NEST) this.emptyAsked = run.seed;
      if (!yes) return false;
      this.locked.set(true);
      this.busy.set(SLOW.has(action.t));
      await painted();
    }
    const notice = this.hatchery.notice()?.n;
    // Saved in here, before anything is told.
    await this.hatchery.dispatch(action);
    this.busy.set(false);
    const news = this.hatchery.notice();
    const isSynced = news?.n !== notice && news?.kind === 'synced';
    const state = this.state();
    if (!state || isSynced || state.rev === before.rev) {
      this.unlock();
      return false;
    }
    // First the end of the lock: whatever goes wrong with a sound, the page takes presses again.
    this.pause(
      state.phase !== before.phase || state.week !== before.week ? NEW_PAUSE_MS : PAUSE_MS,
    );
    this.arrive(action, before, state);
    return true;
  }

  /** What has to be asked before a press; null = nothing. */
  private question(
    action: HatcheryAction,
    state: HatcheryState,
    seed: string,
  ): ConfirmOptions | null {
    const namesOf = (orders: readonly Order[]) =>
      this.words.list(orders.map(({ dex }) => this.words.species(dex)));
    // What is ready and not handed over is lost for good, however sure it was.
    if (action.t === 'finish') {
      const ready = state.orders.filter((order) => readyFor(state, order).length);
      return ready.length
        ? {
            title: 'Finish the run?',
            text:
              ready.length > 1
                ? 'The orders for {0} are ready. Finish without handing them over?'
                : 'The order for {0} is ready. Finish without handing it over?',
            params: [namesOf(ready)],
            confirm: 'Finish the run',
            danger: true,
          }
        : null;
    }
    // The rules know which actions can make a certain order uncertain; the others break nothing.
    const broken = this.hatchery.broken(action);
    if (broken.length) {
      return {
        title: 'Really do this?',
        text:
          broken.length > 1
            ? 'If you do this, the orders for {0} are no longer certain.'
            : 'If you do this, the order for {0} is no longer certain.',
        params: [namesOf(broken)],
        confirm: 'Do it anyway',
        danger: true,
      };
    }
    if (action.t !== 'endWeek' || this.emptyAsked === seed) return null;
    const hasPair = couplesOf(state, this.hatchery.data()!).some(({ egg }) => egg);
    return hasPair ? null : EMPTY_NEST;
  }

  /** Words, sound and focus for what an action brought. */
  private arrive(action: HatcheryAction, before: HatcheryState, state: HatcheryState): void {
    this.said.set(null);
    switch (action.t) {
      case 'pick':
        this.sfx.play('select');
        this.tab.set('nest');
        this.wanted.set(HEADING.run);
        return this.say(
          this.i18n.t('Your first week! Choose two Pokémon for the nest, or ask for a tip.'),
        );
      case 'place':
        return this.placed(action.at, state);
      case 'hold': {
        this.sfx.play('select');
        const animal = action.id === null ? null : animalOf(state, action.id);
        if (!animal) return this.tell(this.i18n.t('Nobody holds it now.'));
        if (!isParent(state, animal.id, this.hatchery.data()!)) {
          return this.tell(
            this.i18n.t(
              '{0} holds the {1} now. It works once {0} is in the nest with a partner that fits.',
              [this.words.who(animal), this.i18n.t(ITEM_NAMES[action.item])],
            ),
          );
        }
        return this.tell(
          action.item === 'everstone'
            ? this.i18n.t('The Everstone makes sure: the child will be {0}.', [
                this.words.nature(animal.nature),
              ])
            : this.i18n.t('{0} passes on its value: {1}.', [
                this.words.who(animal),
                this.words.stat(state.bracerStat),
              ]),
        );
      }
      case 'train': {
        this.sfx.play('select');
        const animal = action.id === null ? null : animalOf(state, action.id);
        this.wanted.set('[data-train]');
        return this.tell(
          animal
            ? this.words.lesson(animal, action.move, state)
            : this.i18n.t('Nobody is learning now.'),
        );
      }
      case 'deliver':
        return this.delivered(before, state);
      case 'endWeek': {
        const isBorn = !!state.last?.hatched.length;
        this.sfx.play(isBorn ? 'catch' : state.last?.laid.length ? 'item' : 'whoosh');
        const first = isBorn && animalOf(state, state.last.hatched[0]!);
        if (first && !isCalm()) this.cry.play(first.dex);
        this.tab.set('nest');
        return this.dialog.set({ t: 'report', before });
      }
      case 'finish':
      case 'end':
        this.dialog.set(null);
        this.sfx.play(action.t === 'finish' ? 'levelup' : 'back');
        this.wanted.set(HEADING.result);
        return this.say(this.i18n.t('{0} points', [state.points]));
      default:
        return this.traded(action, before, state);
    }
  }

  /** The next empty place, then the end of the week: so the focus leads through a turn. */
  private placed(at: Place, state: HatcheryState): void {
    const all = state.owned.third ? [0, 1, 2] : [0, 1];
    const empty = all.find((one) => state.places[one] === null);
    const animal = animalOf(state, state.places[at]);
    this.wanted.set(
      !animal
        ? `[data-place="${at + 1}"]`
        : empty === undefined
          ? '[data-week]'
          : `[data-place="${empty + 1}"]`,
    );
    this.tab.set('nest');
    const data = this.hatchery.data()!;
    const couple = couplesOf(state, data)[at === 2 ? 1 : 0]!;
    this.sfx.play(couple.a && couple.b && !couple.egg ? 'error' : 'select');
    // The eyes read it below the places.
    this.say(this.words.couple(couple, data));
  }

  private delivered(before: HatcheryState, state: HatcheryState): void {
    const last = state.delivered.at(-1)!;
    this.sfx.play('levelup');
    this.dialog.set(null);
    this.tab.set('orders');
    const [next] = state.orders.filter(({ no }) => !before.orders.some((one) => one.no === no));
    this.wanted.set(next ? `[data-order="${next.no}"]` : '#hatchery-orders');
    const words = this.i18n.t('{0} is happy in its new home! You get {1} points and {1} Taler.', [
      this.words.who(last.animal),
      last.points,
    ]);
    this.tell(
      next ? `${words} ${this.i18n.t('New order: {0}.', [this.words.order(next)])}` : words,
    );
  }

  /** What was bought, sold, sent away, looked at or forgotten, and who came for it. */
  private traded(action: HatcheryAction, before: HatcheryState, state: HatcheryState): void {
    const old = 'id' in action && action.id !== null ? animalOf(before, action.id) : null;
    const name = old ? this.words.who(old) : '';
    let text = '';
    switch (action.t) {
      case 'buy':
        text = this.i18n.t('{0} moves in.', [this.words.who(before.visitors[action.i]!)]);
        this.wanted.set('#hatchery-stable');
        break;
      case 'sell':
        text = this.i18n.t('{0} moves to another stable.', [name]);
        break;
      case 'upgrade':
        text = this.i18n.t('The nest has something new.');
        this.wanted.set('#hatchery-stable');
        break;
      case 'judge':
        text = this.i18n.t('The judge has looked at {0}.', [name]);
        break;
      case 'forget':
        text = this.i18n.t('{0} has forgotten {1}.', [name, this.words.move(action.move)]);
        break;
      case 'dismiss':
        text = this.i18n.t('The client looks for somebody else.');
        this.wanted.set('#hatchery-orders');
        break;
      default:
        break;
    }
    this.sfx.play(action.t === 'dismiss' ? 'back' : 'item');
    const [next] = state.orders.filter(({ no }) => !before.orders.some((one) => one.no === no));
    if (next) text += ` ${this.i18n.t('New order: {0}.', [this.words.order(next)])}`;
    this.tell(text);
    // The menu shows the values; the ears would have to search for what they have paid for.
    if (action.t === 'judge' && old) this.say(`${text} ${this.words.values(old)}`);
  }

  /** The report is read: the new week begins at its heading. */
  protected closeReport(): void {
    this.dialog.set(null);
    this.wanted.set(HEADING.run);
    const state = this.state();
    if (state) this.say(this.standing(state));
    this.pause(NEW_PAUSE_MS);
  }
}
