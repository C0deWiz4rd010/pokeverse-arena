/**
 * The Hatchery page: it owns the screens (start, family tree, choice, week, result), the tabs, the
 * dialogs, the questions before a press that breaks a promise, the live region, the focus, the
 * sounds, and the short moments in which presses are ignored. Long searches start only after the
 * browser has drawn.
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, Scroll } from '@angular/router';
import { CryService } from '../../core/audio/cry.service';
import { SfxService } from '../../core/audio/sfx.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmService, type ConfirmOptions } from '../../core/ui/confirm/confirm.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { ShortcutsService } from '../../core/ui/keyboard';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { childrenOf } from '../../game/modes/hatchery/meta';
import { animalOf } from '../../game/modes/hatchery/stable';
import { pickSize } from '../../game/modes/hatchery/start';
import { actionsOf, type Tip } from '../../game/modes/hatchery/tip';
import type { HatcheryAction, HatcheryState } from '../../game/modes/hatchery/types';
import { isCalm } from '../poker/count-up';
import { HatcheryAnimalMenuComponent } from './animal-menu';
import { HatcheryAnimalSheetComponent } from './animal-sheet';
import { HatcheryBroodComponent } from './brood';
import { connectControls } from './controls';
import { DrawnDirective } from './drawn';
import { HatcheryEndComponent } from './end';
import { HatcheryAssets } from './hatchery-assets';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { HatcheryHeirComponent } from './heir';
import { HatcheryLineageComponent } from './lineage';
import { HatcheryMarketComponent } from './market';
import { SHORT, injectMedia } from './media';
import { readyFor } from './needs';
import { HatcheryNestComponent, type Place } from './nest';
import { FIRST_WEEK, HEADINGS, HatcheryNews, type News, type Tab } from './news';
import { HatcheryOrderStripComponent } from './order-strip';
import { HatcheryOrdersComponent } from './orders';
import { comingOf, couplesOf } from './outlook';
import { painted } from './painted';
import { HatcheryPickComponent } from './pick';
import { HatcheryPlaceSheetComponent } from './place-sheet';
import { NEW_PAUSE_MS, PAUSE_MS, PressLock } from './press-lock';
import { EMPTY_NEST, giveUpOf, questionFor } from './questions';
import { HatcheryReplaceComponent } from './replace-dialog';
import { HatcheryStableComponent } from './stable';
import { HatcheryStartComponent, type Trip } from './start';
import { HatcheryTrainSheetComponent } from './train-sheet';
import { TREE_LINK, injectTreeExit, injectTreeOpen } from './tree-place';
import { HatcheryWeekReportComponent } from './week-report';

type Screen = 'start' | 'tree' | 'loading' | 'offline' | 'gone' | 'pick' | 'run' | 'result';
type Dialog =
  | { readonly t: 'place'; readonly at: Place }
  | { readonly t: 'animal'; readonly id: number }
  | { readonly t: 'details'; readonly id: number }
  | { readonly t: 'train'; readonly id: number | null }
  | { readonly t: 'report'; readonly before: HatcheryState }
  | { readonly t: 'replace'; readonly trip: Trip };

interface Message {
  readonly text: string;
  readonly kind: 'done' | 'refused' | 'tip';
  readonly tip?: Tip;
  readonly seed: string;
  readonly rev: number;
}

const HEADING: Readonly<Record<Screen, string>> = {
  ...HEADINGS,
  tree: 'pv-hatchery-lineage h2, .notice p',
  loading: '.notice p',
  offline: '.notice p',
  gone: '.notice p',
};
const TABS: readonly Tab[] = ['nest', 'stable', 'orders'];
/** Share of the screen by which the gamepad moves the family tree. */
const PAGE = 0.6;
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
/** A held Enter would press one button after the other while the focus moves on. */
const ignoreHeldEnter = (event: KeyboardEvent): void => {
  if (!event.repeat || event.key !== 'Enter') return;
  if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
};

@Component({
  selector: 'pv-hatchery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrawnDirective,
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
    HatcheryHeirComponent,
    HatcheryLineageComponent,
    HatcheryEndComponent,
    HatcheryPlaceSheetComponent,
    HatcheryAnimalMenuComponent,
    HatcheryAnimalSheetComponent,
    HatcheryTrainSheetComponent,
    HatcheryWeekReportComponent,
    HatcheryReplaceComponent,
  ],
  providers: [HatcheryAssets, HatcheryService, HatcheryWords, HatcheryNews],
  host: { '[attr.data-locked]': "locked() || starting() ? '' : null" },
  templateUrl: './hatchery.html',
  styleUrl: './hatchery.scss',
})
export class HatcheryComponent {
  protected readonly hatchery = inject(HatcheryService);
  protected readonly words = inject(HatcheryWords);
  private readonly news = inject(HatcheryNews);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly sfx = inject(SfxService);
  private readonly cry = inject(CryService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The buttons name their keys, unless the player has switched those off. */
  protected readonly keys = inject(ShortcutsService).enabled;
  /** The last press came from the gamepad. */
  protected readonly byPad = inject(OverlayService).byPad;

  /** The nest stays in sight beside the tabs. */
  protected readonly wide = injectMedia(`(min-width: 768px), ${SHORT}`);
  /** No room above the nest: there the orders stand over the eggs. */
  protected readonly short = injectMedia(SHORT);

  private readonly inRun = signal(false);
  protected readonly tab = signal<Tab>('nest');
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly live = signal('');
  private readonly lock = new PressLock();
  /** Presses do nothing now. */
  protected readonly locked = this.lock.locked;
  /** Something is being worked out, and has been drawn before. */
  protected readonly busy = signal(false);
  protected readonly starting = signal<Trip | null>(null);
  protected readonly offline = signal<Trip | null>(null);
  protected readonly blocked = signal(false);
  /** What the last press brought, or why it did nothing; any change makes it old. */
  private readonly said = signal<Message | null>(null);
  /** Where the focus goes once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  /** The page changed by itself: the focus needs a place only if its own is gone. */
  private readonly rescue = signal(false);
  /** What had the focus before the first dialog; a second one knows only the button in the first. */
  private opener: Element | null = null;
  /** The run whose empty nest was asked about; once is enough. */
  private emptyAsked: string | null = null;

  /** The address asks for the family tree. It lies over whatever else is open. */
  private readonly treeOpen = injectTreeOpen();
  protected readonly closeTree = injectTreeExit();

  protected readonly state = this.hatchery.state;
  protected readonly screen = computed<Screen>(() => {
    if (this.treeOpen()) {
      const status = this.hatchery.status();
      return status === 'ready' ? 'tree' : status;
    }
    const state = this.state();
    if (!this.inRun() || !state) return 'start';
    if (state.phase === 'end') return 'result';
    const status = this.hatchery.status();
    if (status !== 'ready') return status;
    if (!this.hatchery.fits()) return 'gone';
    return state.phase === 'pick' ? 'pick' : 'run';
  });

  protected readonly isClosing = computed(() => this.state()?.phase === 'closing');
  /** Somebody can become the heir, and nobody was chosen yet. */
  protected readonly isHeirOpen = computed(() => {
    const state = this.state();
    return state?.phase === 'closing' && state.heir === null && childrenOf(state).length > 0;
  });
  /** Whether the open run is a scored one, and of which day, for the question before it is lost. */
  protected readonly openDay = computed(() => {
    const day = this.hatchery.open()?.day;
    return day && day !== this.hatchery.today() ? 'older' : day !== undefined;
  });
  protected readonly isDaily = computed(() => this.hatchery.run()?.day !== undefined);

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

  /** Its menu or its sheet is open. */
  protected readonly pupil = computed(() => {
    const open = this.dialog();
    const state = this.state();
    const isOpen = open?.t === 'animal' || open?.t === 'details';
    return isOpen && state ? animalOf(state, open.id) : null;
  });

  constructor() {
    effect(() => {
      const notice = this.hatchery.notice();
      if (notice) untracked(() => this.heed(notice.kind));
    });
    let wasOpen = false;
    effect(() => {
      const isOpen = this.treeOpen();
      if (isOpen !== wasOpen) untracked(() => this.turnTo(isOpen));
      wasOpen = isOpen;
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

    connectControls({
      locked: () => this.locked() || this.starting() !== null,
      hasTabs: () => this.screen() === 'run' && !this.isClosing(),
      turnTab: (to) => this.turnTab(TABS.indexOf(this.tab()), to),
      closeDialog: () => (this.dialog()?.t === 'report' ? this.closeReport() : this.close()),
      back: () => this.goBack(),
      details: (focused) => this.lookAt(focused),
      leave: () => {
        const isOpen = this.treeOpen();
        if (isOpen) this.closeTree();
        return isOpen;
      },
      scrolls: (isUp) => this.scrollTree(isUp),
    });

    // The router scrolls after the focus has moved: to the top when it knows no old place, as after
    // a reload. Then the link that has the focus could be far below.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof Scroll && !event.position) queueMicrotask(() => this.showLink());
      });

    const onReturn = () => this.hatchery.refresh();
    document.addEventListener('visibilitychange', onReturn);
    document.addEventListener('keydown', ignoreHeldEnter, true);
    this.host.addEventListener('click', this.lock.guard, true);
    inject(DestroyRef).onDestroy(() => {
      this.unlock();
      // A question that nobody can answer any more.
      this.confirm.answer(false);
      document.removeEventListener('visibilitychange', onReturn);
      document.removeEventListener('keydown', ignoreHeldEnter, true);
      this.host.removeEventListener('click', this.lock.guard, true);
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
    const selector = wanted && !isLost ? wanted : HEADING[screen];
    const opener = !wanted && this.opener instanceof HTMLElement ? this.opener : null;
    const target = opener?.isConnected ? opener : this.host.querySelector<HTMLElement>(selector);
    this.opener = null;
    if (wanted && screen === 'loading') return;
    if (!target) {
      // All is drawn, so it will not come. Kept, it would take the focus away at some later press.
      this.wanted.set(null);
      this.rescue.set(!!wanted);
      return;
    }
    target.focus({ preventScroll: true, ...(this.byPad() && { focusVisible: true }) });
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

  /* ------------------------------------------------------------- the family tree */

  /** It was laid over the page, or taken away: the focus goes back to where it came from. */
  private turnTo(isOpen: boolean): void {
    if (isOpen) {
      // They would lie over it, about something that cannot be seen any more.
      this.confirm.answer(false);
      this.dialog.set(null);
      this.opener = null;
      this.wanted.set(HEADING.tree);
      return;
    }
    const state = this.inRun() ? this.state() : null;
    const hasLink = this.hatchery.meta().lineage.length > 0;
    if (state && state.phase !== 'end') this.wanted.set(this.headingOf(state));
    else if (hasLink) this.wanted.set(TREE_LINK);
    else this.wanted.set(state ? this.headingOf(state) : HEADING.start);
  }

  /** Its part of the page may come late, when it had to be fetched, and so may the word that it cannot. */
  protected treeReady(): void {
    const active = document.activeElement;
    if (!active || active === document.body) this.wanted.set(HEADING.tree);
  }

  /** It has nothing to step to but its button, so up and down move the page. */
  private scrollTree(isUp: boolean): boolean {
    if (this.screen() !== 'tree') return false;
    scrollBy({ top: (isUp ? -PAGE : PAGE) * innerHeight, behavior: isCalm() ? 'auto' : 'smooth' });
    return true;
  }

  /** Bring the link of this page that has the focus back into sight. */
  private showLink(): void {
    const link = document.activeElement;
    if (!link?.matches(TREE_LINK) || !this.host.contains(link)) return;
    if (link.getBoundingClientRect().bottom > innerHeight * 0.8) {
      link.scrollIntoView({ block: 'center' });
    }
  }

  /* ------------------------------------------------------------- locks */

  protected pause(ms = PAUSE_MS): void {
    this.lock.rest(ms);
  }

  private unlock(): void {
    this.busy.set(false);
    this.lock.free();
  }

  /** Every dialog comes this way: the second half of a double tap must not press a button in it. */
  protected unfold(dialog: Dialog): void {
    // An answer from before is about something else; a tip is still good.
    if (this.said()?.kind !== 'tip') this.said.set(null);
    if (!this.dialog()) this.opener = document.activeElement;
    this.dialog.set(dialog);
    this.pause();
  }

  /** The same the other way round: the page behind it lies under the finger now. */
  protected close(): void {
    this.dialog.set(null);
    this.rescue.set(true);
    this.pause();
  }

  /**
   * Ask, and take no answer in the first moment: the second half of a double tap would answer what
   * nobody could read yet. Whoever takes the question away ends the lock before.
   */
  private async answerTo(question: ConfirmOptions): Promise<boolean> {
    this.lock.hold();
    void painted().then(() => {
      if (this.locked()) this.pause();
    });
    let yes: boolean;
    do yes = await this.confirm.ask(question);
    while (this.locked());
    return yes;
  }

  /* ------------------------------------------------------------- start and end */

  protected ask(trip: Trip = 'free'): void {
    if (this.starting()) return;
    if (this.hatchery.open()) this.unfold({ t: 'replace', trip });
    else void this.start(trip);
  }

  protected async start(trip: Trip): Promise<void> {
    if (this.starting()) return;
    this.dialog.set(null);
    this.offline.set(null);
    this.blocked.set(false);
    this.starting.set(trip);
    await painted();
    const result = await (trip === 'daily' ? this.hatchery.startDaily() : this.hatchery.start());
    this.starting.set(null);
    if (result === 'started') {
      this.sfx.play('select');
      return this.enter();
    }
    this.inRun.set(false);
    this.offline.set(result === 'offline' ? trip : null);
    this.blocked.set(result === 'blocked');
    const button = trip === 'daily' ? '[data-daily]' : '[data-new]';
    this.wanted.set(result === 'offline' ? button : '.note p');
  }

  protected async resume(): Promise<void> {
    if (this.starting()) return;
    this.dialog.set(null);
    this.offline.set(null);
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
    if (state.phase === 'pick') {
      const [heir] = state.stable;
      return [
        this.i18n.t('Who comes along? Choose {0}.', [pickSize(state)]),
        ...(heir ? [this.i18n.t('{0} comes along as your heir.', [this.words.who(heir)])] : []),
      ].join(' ');
    }
    if (state.phase === 'end') return this.news.outcome(state);
    const where = `${this.words.week(state)}. ${this.i18n.t('{0} Taler', [state.money])}. ${points}.`;
    // The daily run begins right here, without a choice before it.
    return state.rev ? where : `${where} ${this.i18n.t(FIRST_WEEK)}`;
  }

  protected home(): void {
    this.sfx.play('back');
    if (this.treeOpen()) return this.closeTree();
    this.inRun.set(false);
    this.wanted.set(HEADING.start);
    this.pause(NEW_PAUSE_MS);
  }

  protected async retry(): Promise<void> {
    const state = this.state();
    if (state && !this.treeOpen()) this.wanted.set(this.headingOf(state));
    await this.hatchery.load();
  }

  protected reload(): void {
    location.reload();
  }

  protected async giveUp(): Promise<void> {
    if (this.locked()) return;
    const asked = this.hatchery.run();
    const yes = await this.answerTo(giveUpOf(this.state(), this.isDaily(), this.words));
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
    this.turnTab(0, { at: to });
  }

  /** The focus goes along, so that the next step starts at the tab. */
  private turnTab(from: number, to: { readonly at: number } | { readonly step: number }): void {
    const tab = TABS.at(('at' in to ? to.at : from + to.step) % TABS.length)!;
    this.show(tab);
    this.wanted.set(`#tab-${tab}`);
  }

  /** B of the gamepad: out of a tab to the nest. The other screens have a button for it. */
  private goBack(): void {
    if (this.screen() === 'run' && !this.isClosing()) this.turnTab(0, { at: 0 });
  }

  /** Y of the gamepad: all about the animal that has the focus, in the stable or in the nest. */
  private lookAt(focused: Element | null): void {
    if (this.screen() !== 'run' || this.isClosing()) return;
    const { animal, place, itemOf } =
      focused?.closest<HTMLElement>('[data-animal], [data-place], [data-item-of]')?.dataset ?? {};
    const id = animal ? Number(animal) : this.state()!.places[Number(place ?? itemOf) - 1];
    if (id) this.unfold({ t: 'details', id });
    else this.refuse(this.i18n.t('Choose a Pokémon in the stable or in the nest first.'));
  }

  protected openOrders(): void {
    this.show('orders');
    this.wanted.set('#hatchery-orders');
  }

  /** Whoever is chosen is saved at once, so a reload on the closing day keeps it. */
  protected chooseHeir(id: number | null): void {
    const now = this.state()?.heir ?? null;
    // The rules take the one who is chosen back by the same press.
    const press = id ?? now;
    if (id === now || press === null) return;
    this.sfx.play('select');
    void this.hatchery.dispatch({ t: 'heir', id: press });
  }

  protected place(at: Place, id: number | null): void {
    this.dialog.set(null);
    void this.act({ t: 'place', at, id });
  }

  /** With a bracer there are two things to hold, so the sheet of the animal asks which one. */
  protected hold(id: number): void {
    const state = this.state()!;
    if (state.owned.bracer) return this.unfold({ t: 'details', id });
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

  /** A press in the menu or the sheet of an animal, which stays open as long as there is more to do in it. */
  protected async inMenu(action: HatcheryAction): Promise<void> {
    if (action.t === 'place') this.dialog.set(null);
    await this.act(action);
    if (this.isAboutAnimal() && !this.pupil()) {
      this.dialog.set(null);
      this.wanted.set('#hatchery-stable');
      return;
    }
    await painted();
    // The button of the judge, or of the forgotten move, is gone; without the focus Escape is too.
    if (!this.isAboutAnimal() || document.activeElement !== document.body) return;
    this.host.querySelector<HTMLElement>('[role="dialog"] [data-autofocus]')?.focus();
  }

  private isAboutAnimal(): boolean {
    const open = this.dialog()?.t;
    return open === 'animal' || open === 'details';
  }

  protected endWeek(): void {
    void this.act({ t: this.isClosing() ? 'finish' : 'endWeek' });
  }

  /** The first press tells the next step, the second one does it. */
  protected async tip(): Promise<void> {
    if (this.locked()) return;
    const old = this.message()?.tip;
    if (old && this.canFollow()) return this.follow(old);
    this.lock.hold();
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
    this.lock.hold();
    if (SLOW.has(action.t)) {
      this.busy.set(true);
      await painted();
    }
    const question = questionFor(action, before, {
      words: this.words,
      data: this.hatchery.data(),
      broken: (one) => this.hatchery.broken(one),
      isEmptyAsked: this.emptyAsked === run.seed,
    });
    if (question) {
      this.busy.set(false);
      const yes = await this.answerTo(question);
      if (this.hatchery.run() !== run) return false;
      // Only now it was read; a question that another tab took away does not count.
      if (question === EMPTY_NEST) this.emptyAsked = run.seed;
      if (!yes) return false;
      this.lock.hold();
      this.busy.set(SLOW.has(action.t));
      await painted();
    }
    const notice = this.hatchery.notice()?.n;
    // Saved in here, before anything is told.
    await this.hatchery.dispatch(action);
    this.busy.set(false);
    const heard = this.hatchery.notice();
    const isSynced = heard?.n !== notice && heard?.kind === 'synced';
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

  /** Words, sound and focus for what an action brought. */
  private arrive(action: HatcheryAction, before: HatcheryState, state: HatcheryState): void {
    this.said.set(null);
    if (action.t === 'endWeek') return this.report(before, state);
    this.tellNews(this.news.of(action, before, state));
  }

  private tellNews({ sound, text, say, focus, tab, closes }: News): void {
    this.sfx.play(sound);
    if (closes) this.dialog.set(null);
    if (tab) this.tab.set(tab);
    if (focus) this.wanted.set(focus);
    if (text) this.tell(text);
    if (say) this.say(say);
  }

  private report(before: HatcheryState, { last, stable }: HatcheryState): void {
    const isBorn = !!last?.hatched.length;
    this.sfx.play(isBorn ? 'catch' : last?.laid.length ? 'item' : 'whoosh');
    const first = isBorn && stable.find(({ id }) => id === last.hatched[0]);
    if (first && !isCalm()) this.cry.play(first.dex);
    this.tab.set('nest');
    this.dialog.set({ t: 'report', before });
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
