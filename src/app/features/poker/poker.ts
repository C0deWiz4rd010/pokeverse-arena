/**
 * The Dex Poker page: it owns the screens (start, table, shop, result), the chosen cards, the live
 * region, the focus, the dialogs, keys and gamepad, the sounds, and the short moments in which
 * presses are ignored.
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
import { SfxService } from '../../core/audio/sfx.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { GamepadPoller, type PadState } from '../../core/input/gamepad';
import { INPUT_HUB, type InputPress } from '../../core/input/input-hub';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { MAX_SIZE } from '../../game/modes/poker/combo';
import { DECKS, openDecks } from '../../game/modes/poker/decks';
import { missedStar } from '../../game/modes/poker/meta';
import { handCtx } from '../../game/modes/poker/reduce';
import { bestHand, scoreHand } from '../../game/modes/poker/score';
import { MAX_CHARMS } from '../../game/modes/poker/state';
import { targetOf } from '../../game/modes/poker/targets';
import type { DeckId, PokerAction, PokerState } from '../../game/modes/poker/types';
import type { Session } from '../../game/run/session';
import { PokerBookComponent } from './book';
import { injectBookOpen } from './book-place';
import { CountUp, isCalm } from './count-up';
import { PokerDetailsComponent } from './details';
import { HINTS, type Hint } from './hints';
import { PAD, drivePanel, focusByPad } from './pad';
import { PokerPickCardsComponent, type PickKind } from './pick-cards';
import { PokerPickCharmComponent } from './pick-charm';
import { PokerPickStakeComponent } from './pick-stake';
import { PokerAssets } from './poker-assets';
import { PokerWords, type Trade } from './poker-words';
import { PokerService } from './poker.service';
import {
  againstMore,
  againstPlay,
  againstSwap,
  againstTrade,
  placeOf,
  type ShopItem,
} from './reasons';
import { PokerReplaceComponent } from './replace-dialog';
import { PokerResultComponent } from './result';
import type { Message } from './said';
import { PokerShopComponent } from './shop';
import { PokerStartComponent, type Trip } from './start';
import { PokerTableComponent, type Gone } from './table';

type Screen = 'start' | 'book' | 'loading' | 'offline' | 'table' | 'shop' | 'result';
type Dialog =
  | { readonly t: 'details' }
  | { readonly t: 'pick'; readonly kind: PickKind; readonly from?: 'details' }
  | { readonly t: 'charm'; readonly i: number }
  | { readonly t: 'stake'; readonly deck: DeckId }
  | { readonly t: 'replace'; readonly trip: Trip; readonly stake: number };

/** Presses are ignored this long after an action, so that a double tap is only one. */
export const PAUSE_MS = 300;
/**
 * Longer after a sale: the next charm moves under the finger, and a sale cannot be taken back. Even
 * a slow double tap (500 ms on most systems) sells only one.
 */
export const SOLD_PAUSE_MS = 600;
/**
 * Longest when the shop or the result has just come: its buttons lie where `Play` was, and one tap
 * too many would leave the screen before it was seen. The same on the way back to the start page,
 * where a deck lies under the finger.
 */
export const NEW_PAUSE_MS = 700;
/** The cheer for the target keeps this distance to the hit, or their noise would be heard doubled. */
export const CHEER_MS = 200;
/** How long the hand that decides a round stays in sight; it is saved before. A press ends it. */
export const HOLD_MS = 1000;
/** The preview is read out only once the choice has come to rest. */
export const REST_MS = 400;
/** After this the reason for a refused press makes room for the preview again. */
export const REASON_MS = 6000;

const COLUMNS = 4;
const HEADING: Readonly<Record<Screen, string>> = {
  start: '#poker-which',
  book: 'pv-poker-book h2',
  loading: '.notice p',
  offline: '.notice p',
  table: 'pv-poker-table h2',
  shop: 'pv-poker-shop h2',
  result: 'pv-poker-result h2',
};
const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

/** Where the focus comes from into the book. */
const BOOK_LINK = '.album';
/** Share of the screen by which the gamepad moves the book. */
const BOOK_STEP = 0.6;

const ARROWS = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
} as const;

/** Where the shop shows what a trade brought. */
const placeOfTrade = (action: Trade): string =>
  action.t === 'card' || action.t === 'charm' ? placeOf(action) : action.t;

/**
 * A held Enter clicks a button again and again, and the focus moves on meanwhile. So only a new
 * press counts; the other keys check this in the hub.
 */
const ignoreHeldEnter = (event: KeyboardEvent): void => {
  if (!event.repeat || event.key !== 'Enter') return;
  if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
};

@Component({
  selector: 'pv-poker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    SpinnerComponent,
    PokerStartComponent,
    PokerBookComponent,
    PokerTableComponent,
    PokerShopComponent,
    PokerResultComponent,
    PokerDetailsComponent,
    PokerPickCardsComponent,
    PokerPickCharmComponent,
    PokerPickStakeComponent,
    PokerReplaceComponent,
  ],
  providers: [PokerAssets, PokerService, PokerWords],
  host: { '[attr.data-locked]': "locked() ? '' : null" },
  templateUrl: './poker.html',
  styleUrl: './poker.scss',
})
export class PokerComponent {
  protected readonly poker = inject(PokerService);
  private readonly words = inject(PokerWords);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly shortcuts = inject(ShortcutsService);
  private readonly sfx = inject(SfxService);
  private readonly hub = inject(INPUT_HUB);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The address asks for the combo book. It lies over whatever else is open. */
  private readonly bookOpen = injectBookOpen();
  private readonly inRun = signal(false);
  /** The table as it was when the deciding hand was played, until its points are counted. */
  private readonly frozen = signal<Session<PokerState> | null>(null);
  /** Chosen places of one hand, by the star or not; any other hand makes them old. */
  private readonly choice = signal<{
    seed: string;
    rev: number;
    at: readonly number[];
    star: boolean;
  } | null>(null);
  /** What the last press brought or why it did nothing; any change makes it old. */
  private readonly said = signal<(Message & { seed: string; rev: number }) | null>(null);
  /** Set by a press of the player; the focus moves once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  /** The screen changed by itself: the focus needs a place only if its own is gone. */
  private readonly rescue = signal(false);
  /** A continued run still has to be told, once its data are there. */
  private readonly untold = signal(false);
  private readonly count = new CountUp();
  /** The points being counted, those the round had before, and whether five were of a kind. */
  private readonly counting = signal<{ from: number; points: number; five: boolean } | null>(null);
  /** Cards that have just left the hand. */
  private readonly left = signal<Gone | null>(null);
  /** Buttons of the gamepad that are down, and whether the last press came from it. */
  private held = 0;
  protected readonly byPad = inject(OverlayService).byPad;
  /** The target of this round was reached and heard. */
  private isCheered = false;
  private struckAt = 0;
  /** The pause is that of a screen nobody has seen yet, so it holds for all of its buttons. */
  private isUnseen = false;

  private cheering: ReturnType<typeof setTimeout> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private fade: ReturnType<typeof setTimeout> | undefined;
  /** What a press during the count brings on at once. */
  private reveal: (() => void) | null = null;
  private heldSince = 0;

  protected readonly live = signal('');
  protected readonly locked = signal(false);
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly dealing = signal<Trip | null>(null);
  protected readonly offline = signal<Trip | null>(null);
  protected readonly blocked = signal(false);

  /** Whether the open run is a scored one, and of which day, for the question before it is lost. */
  protected readonly openDay = computed(() => {
    const day = this.poker.open()?.day;
    return day && day !== this.poker.today() ? 'older' : day !== undefined;
  });

  protected readonly view = computed(() => this.frozen() ?? this.poker.run());
  protected readonly screen = computed<Screen>(() => {
    const view = this.view();
    if (this.bookOpen()) return 'book';
    if (!this.inRun() || !view) return 'start';
    const status = this.poker.status();
    if (status !== 'ready') return status;
    const { phase } = view.state;
    return phase === 'play' ? 'table' : phase === 'shop' ? 'shop' : 'result';
  });

  protected readonly picked = computed<readonly number[]>(() => {
    const choice = this.choice();
    return choice && this.isNow(choice) ? choice.at : [];
  });
  protected readonly message = computed(() => {
    const said = this.said();
    return said && this.isNow(said) ? said : null;
  });

  /** The points on screen run after the saved ones. */
  protected readonly score = computed(() => {
    const own = this.counting();
    const part = this.count.part();
    if (own && part !== null) return own.from + Math.round(own.points * part);
    // Counted to the end while the table still shows the state before the hand.
    return own && this.frozen() ? own.from + own.points : (this.view()?.state.score ?? 0);
  });
  protected readonly burst = computed(() => {
    const own = this.counting();
    const part = this.count.part();
    if (!own) return null;
    if (part !== null) return Math.round(own.points * part);
    return this.frozen() ? own.points : null;
  });
  protected readonly five = computed(() => this.burst() !== null && this.counting()!.five);
  /** Played cards answer while their points are counted, others are gone after a moment. */
  protected readonly gone = computed(() => {
    const left = this.left();
    const isShown = left?.t === 'swap' ? this.locked() : this.burst() !== null;
    return isShown ? left : null;
  });

  private readonly hand = computed(() => {
    const view = this.view();
    const traits = this.poker.traits();
    if (view?.state.phase !== 'play' || !traits.length) return null;
    const { state, seed } = view;
    return {
      mons: state.hand.map((slot) => traits[state.deck[slot]! - 1]!),
      ctx: handCtx(state, seed),
      traits,
    };
  });
  /** What the chosen cards would bring. */
  protected readonly result = computed(() => {
    const hand = this.hand();
    const picked = this.picked();
    if (!hand || !picked.length) return null;
    const { score, round, stake } = this.view()!.state;
    const result = scoreHand(
      picked.map((i) => hand.mons[i]!),
      hand.ctx,
      hand.traits,
    );
    return { ...result, wins: score + result.points >= targetOf(round, stake) };
  });
  protected readonly preview = computed(() => {
    const result = this.result();
    return result && this.words.preview(result, result.wins);
  });

  /** The best cards of the hand, for the star. */
  private readonly best = computed(() => {
    const hand = this.hand();
    return hand && bestHand(hand.mons, hand.ctx, hand.traits);
  });
  private readonly canWin = computed(() => {
    const best = this.best();
    if (!best) return false;
    const { score, round, stake } = this.view()!.state;
    return score + best.score.points >= targetOf(round, stake);
  });

  /** The hint that helps on this screen now. */
  protected readonly hint = computed<Hint | null>(() => {
    const view = this.view();
    const meta = this.poker.meta();
    if (!view) return null;
    const { state, seed } = view;
    switch (this.screen()) {
      case 'table': {
        if (this.frozen()) return null;
        // The words of a choice are needed themselves, and a swap would take the chosen cards: those
        // of the star are the ones to keep.
        if (this.picked().length) return null;
        if (!meta.hints.star) return 'star';
        return meta.hints.swap || !state.swaps || this.canWin() ? null : 'swap';
      }
      case 'shop': {
        const isOver = againstTrade(this.i18n, state, { t: 'card', i: 0 }, this.poker.traits());
        return meta.hints.buy || isOver ? null : 'buy';
      }
      case 'result':
        return missedStar(meta, seed, state) ? 'star' : null;
      default:
        return null;
    }
  });

  constructor() {
    effect(() => {
      const notice = this.poker.notice();
      if (notice) untracked(() => this.heed(notice.kind));
    });
    effect(() => {
      const screen = this.screen();
      if (!this.untold() || !['table', 'shop', 'result'].includes(screen)) return;
      untracked(() => {
        this.untold.set(false);
        this.say(this.withHint(this.standing()));
      });
    });
    let wasOpen = false;
    effect(() => {
      const isOpen = this.bookOpen();
      if (isOpen !== wasOpen) untracked(() => this.turnTo(isOpen));
      wasOpen = isOpen;
    });
    // Heard at the moment the bar is full.
    effect(() => {
      const view = this.frozen();
      if (!view || !this.counting()) return;
      const { round, stake } = view.state;
      if (this.score() >= targetOf(round, stake)) untracked(() => this.cheer());
    });
    // Signals are read so this runs again once the screen it waits for exists.
    afterRenderEffect(() => {
      const wanted = this.wanted();
      const rescue = this.rescue();
      const screen = this.screen();
      this.view();
      this.dialog();
      if (!wanted && !rescue) return;
      untracked(() => this.moveFocus(wanted, screen));
    });

    // The router scrolls after the focus has moved: back to the old place, but to the top when it
    // knows none, as after a reload. Then the link that has the focus could be far below.
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof Scroll && !event.position) queueMicrotask(() => this.showLink());
      });

    const offInput = this.hub.push({ level: 'menu', press: (press) => this.key(press) });
    const pad = new GamepadPoller((state) => this.drivePad(state));
    pad.start();
    const onReturn = () => this.poker.refresh();
    const putPadDown = () => this.byPad.set(false);
    document.addEventListener('visibilitychange', onReturn);
    document.addEventListener('keydown', ignoreHeldEnter, true);
    document.addEventListener('keydown', putPadDown, true);
    document.addEventListener('pointerdown', putPadDown, true);
    this.host.addEventListener('click', this.guardClick, true);
    inject(DestroyRef).onDestroy(() => {
      offInput();
      pad.stop();
      this.count.stop();
      clearTimeout(this.timer);
      clearTimeout(this.cheering);
      clearTimeout(this.rest);
      clearTimeout(this.fade);
      document.removeEventListener('visibilitychange', onReturn);
      document.removeEventListener('keydown', ignoreHeldEnter, true);
      document.removeEventListener('keydown', putPadDown, true);
      document.removeEventListener('pointerdown', putPadDown, true);
      this.host.removeEventListener('click', this.guardClick, true);
      this.byPad.set(false);
    });
  }

  private isNow({ seed, rev }: { readonly seed: string; readonly rev: number }): boolean {
    const view = this.view();
    return view?.seed === seed && view.state.rev === rev;
  }

  private moveFocus(wanted: string | null, screen: Screen): void {
    if (!wanted) {
      this.rescue.set(false);
      const active = document.activeElement;
      if (active && active !== document.body) return;
    }
    const lost = screen === 'offline' || screen === 'loading';
    const target = this.host.querySelector<HTMLElement>(wanted && !lost ? wanted : HEADING[screen]);
    if (!target || (wanted && screen === 'loading')) return;
    // Who plays with the pad has to see where the focus went.
    target.focus({ preventScroll: true, ...(this.byPad() && { focusVisible: true }) });
    if (wanted) {
      // A new screen starts at its top; anything else only has to be in sight.
      if (target.matches('h2')) {
        // On a phone held sideways the header of the app would leave no room for what is new here.
        const isLow = (screen === 'shop' || screen === 'result') && innerHeight <= 480;
        const above = target.getBoundingClientRect().top + scrollY - 8;
        document.documentElement.scrollTop = isLow ? above : 0;
      }
      const { top, bottom } = target.getBoundingClientRect();
      if (top < 0 || bottom > innerHeight * 0.8) target.scrollIntoView({ block: 'center' });
    }
    this.wanted.set(null);
    this.rescue.set(false);
  }

  /** Another tab played on, or the browser refused to save. */
  private heed(kind: 'synced' | 'unsaved'): void {
    if (kind === 'unsaved') {
      const text = "Your browser can't save right now.";
      this.say(this.i18n.t(text));
      this.toasts.show({ title: text, icon: 'triangle-alert', kind: 'error' });
      return;
    }
    // The dialogs and the count were about an older state.
    this.confirm.answer(false);
    this.dialog.set(null);
    this.unlock();
    if (!this.inRun()) return;
    this.tell({ text: this.i18n.t('Updated from another tab.'), refused: false, at: 'top' });
    this.rescue.set(true);
  }

  /* ------------------------------------------------------------- the combo book */

  /** The book was laid over the page, or taken away: the focus goes back to where it came from. */
  private turnTo(isOpen: boolean): void {
    if (isOpen) return this.wanted.set(HEADING.book);
    const state = this.inRun() && this.poker.state();
    if (state) return this.wanted.set(this.headingOf(state));
    this.wanted.set(this.poker.hasBook() ? BOOK_LINK : HEADING.start);
  }

  /** Bring a link of this page that has the focus back into sight. */
  private showLink(): void {
    const link = document.activeElement;
    if (!link?.matches(BOOK_LINK) || !this.host.contains(link)) return;
    if (link.getBoundingClientRect().bottom > innerHeight * 0.8) {
      link.scrollIntoView({ block: 'center' });
    }
  }

  /* ------------------------------------------------------------- the start page */

  protected start(trip: Trip): void {
    if (this.dealing()) return;
    if (trip !== 'daily' && this.poker.meta().stake[trip] > 1) this.askStake(trip);
    else this.startAt(trip);
  }

  /** The second half of a double tap would start the run before the stakes were seen. */
  private askStake(deck: DeckId): void {
    this.dialog.set({ t: 'stake', deck });
    this.locked.set(true);
    this.isUnseen = true;
    this.pause(PAUSE_MS);
  }

  protected startAt(trip: Trip, stake = 1): void {
    this.dialog.set(null);
    if (this.poker.open()) this.dialog.set({ t: 'replace', trip, stake });
    else void this.deal(trip, stake);
  }

  /** The tile was the way to the stakes, whose dialog is gone: it gets the focus again. */
  protected keepRun(trip: Trip): void {
    if (trip !== 'daily') this.wanted.set(`[data-deck="${trip}"]`);
    this.dialog.set(null);
  }

  protected async deal(trip: Trip, stake = 1): Promise<void> {
    this.dialog.set(null);
    this.offline.set(null);
    this.blocked.set(false);
    this.dealing.set(trip);
    const result = await (trip === 'daily'
      ? this.poker.startDaily()
      : this.poker.start(trip, stake));
    this.dealing.set(null);
    if (result === 'started') {
      this.sfx.play('select');
      return this.enter();
    }
    this.inRun.set(false);
    if (result === 'offline') {
      this.offline.set(trip);
      this.wanted.set(trip === 'daily' ? 'pv-poker-daily .btn' : `[data-deck="${trip}"]`);
    } else {
      this.blocked.set(true);
      this.wanted.set('.note p');
    }
  }

  /** A press on a deck that is not open yet. */
  protected tellShut(deck: DeckId): void {
    const missing = DECKS[deck].open - this.poker.meta().rounds;
    const text = this.i18n.plural(
      missing,
      'Win {0} more round to open this.',
      'Win {0} more rounds to open this.',
    );
    this.say(`${this.words.deck(deck)}: ${text}`);
  }

  protected async resume(): Promise<void> {
    if (this.dealing()) return;
    this.dialog.set(null);
    this.offline.set(null);
    this.blocked.set(false);
    if (await this.poker.resume()) this.enter();
  }

  /** Show the run of the slot where it stands. */
  private enter(): void {
    const state = this.poker.state();
    if (!state) return;
    this.unlock();
    this.choice.set(null);
    this.said.set(null);
    this.untold.set(true);
    this.inRun.set(true);
    this.wanted.set(this.headingOf(state));
  }

  private headingOf({ phase }: PokerState): string {
    return HEADING[phase === 'play' ? 'table' : phase === 'shop' ? 'shop' : 'result'];
  }

  /**
   * A free run with the same deck, at the stake chosen last; a win that has opened a new one asks.
   * The run of the day may be a deck that is not open yet.
   */
  protected again(): void {
    const deck = this.poker.state()?.deckId;
    const { rounds, pick } = this.poker.meta();
    if (!deck || this.dealing() || !openDecks(rounds).includes(deck)) return;
    if (this.poker.news().stake) this.askStake(deck);
    else void this.deal(deck, pick[deck]);
  }

  protected home(): void {
    this.sfx.play('back');
    this.untold.set(false);
    this.inRun.set(false);
    this.wanted.set(HEADING.start);
    this.locked.set(true);
    this.isUnseen = true;
    this.pause(NEW_PAUSE_MS);
  }

  /** Try again to get the cards of the open run. The pressed button is gone meanwhile. */
  protected async retry(): Promise<void> {
    const state = this.poker.state();
    if (state) this.wanted.set(this.headingOf(state));
    await this.poker.load();
  }

  protected reload(): void {
    location.reload();
  }

  /* ------------------------------------------------------------- the table */

  /** Choose a card or put it back. */
  protected pick(i: number): void {
    const picked = this.picked();
    if (picked.includes(i)) return this.choose(picked.filter((one) => one !== i));
    const reason = againstMore(this.i18n, picked.length);
    if (reason) return this.refuse(reason);
    this.choose([...picked, i].sort((a, b) => a - b));
  }

  protected choose(at: readonly number[], star = false): void {
    const view = this.view();
    if (!view || this.frozen()) return;
    this.sfx.play(star || at.length > this.picked().length ? 'select' : 'tap');
    this.count.stop();
    this.said.set(null);
    this.choice.set({ seed: view.seed, rev: view.state.rev, at, star });
    clearTimeout(this.rest);
    this.rest = setTimeout(() => {
      const text = this.preview();
      if (text && !this.message()) this.say(this.withHint(text));
    }, REST_MS);
  }

  protected star(): void {
    const best = this.best();
    if (!best || this.frozen()) return;
    this.poker.learn('star');
    this.choose(best.at, true);
  }

  protected play(): void {
    if (this.locked()) return;
    const at = this.picked();
    const reason = againstPlay(this.i18n, at.length);
    if (reason) this.refuse(reason);
    else void this.act({ t: 'play', at });
  }

  protected swap(): void {
    const view = this.view();
    if (!view || this.locked()) return;
    const at = this.picked();
    const reason = againstSwap(this.i18n, view.state, view.seed, at.length);
    if (reason) this.refuse(reason);
    else void this.act({ t: 'swap', at });
  }

  /** Say in sight why a press does nothing now. */
  private refuse(text: string, at?: string): void {
    this.tell({ text, refused: true, ...(at && { at }) });
    // The table shows the reason where the preview was.
    clearTimeout(this.fade);
    const own = this.said();
    if (this.screen() !== 'table' || !this.picked().length) return;
    this.fade = setTimeout(() => {
      if (this.said() === own) this.said.set(null);
    }, REASON_MS);
  }

  private tell(message: Message): void {
    const run = this.poker.run();
    clearTimeout(this.rest);
    if (run) this.said.set({ ...message, seed: run.seed, rev: run.state.rev });
    this.say(message.text);
  }

  /* ------------------------------------------------------------- the shop */

  protected trade(item: ShopItem): void {
    const state = this.poker.state();
    if (!state?.shop || this.locked()) return;
    const reason = againstTrade(this.i18n, state, item, this.poker.traits());
    if (reason) return this.refuse(reason, placeOf(item));
    switch (item.t) {
      case 'card':
        return void this.act({ t: 'card', i: item.i });
      case 'charm':
        if (state.charms.length < MAX_CHARMS) {
          return void this.act({ t: 'charm', i: item.i, over: null });
        }
        return this.dialog.set({ t: 'charm', i: item.i });
      case 'reroll':
        return void this.act({ t: 'reroll' });
      default:
        return this.dialog.set({ t: 'pick', kind: item.t });
    }
  }

  /** The deck was opened from the details, whose button is gone: theirs gets the focus. */
  protected closeDialog(): void {
    const open = this.dialog();
    if (open?.t === 'pick' && open.from) this.wanted.set('[data-key="i"]');
    this.dialog.set(null);
  }

  /** A dialog has brought an action. */
  protected settle(action: PokerAction): void {
    this.dialog.set(null);
    void this.act(action);
  }

  protected next(): void {
    void this.act({ t: 'next' });
  }

  protected async giveUp(): Promise<void> {
    const asked = this.poker.run();
    if (!asked) return;
    const yes = await this.confirm.ask({
      title: 'Give up this run?',
      text: asked.day
        ? 'Your Daily Dex Poker ends here and earns no coins.'
        : 'It ends here. Rounds won still count.',
      confirm: 'Give up',
      danger: true,
    });
    if (!yes || this.poker.run() !== asked) return;
    this.settle({ t: 'quit' });
  }

  /* ------------------------------------------------------------- one action */

  private async act(action: PokerAction): Promise<void> {
    const before = this.poker.run();
    if (!before || this.locked()) return;
    this.untold.set(false);
    const notice = this.poker.notice()?.n;
    clearTimeout(this.timer);
    clearTimeout(this.rest);
    const five = !!this.result()?.counted.some(({ size }) => size === MAX_SIZE);
    this.locked.set(true);
    this.count.stop();
    this.left.set(null);
    this.isCheered = false;
    this.isUnseen = false;
    if (action.t === 'play') this.frozen.set(before);
    // Saved in here, before anything is told.
    await this.poker.dispatch(action);
    const now = this.poker.run();
    const news = this.poker.notice();
    const synced = news?.n !== notice && news?.kind === 'synced';
    if (!now || synced || now.state.rev === before.state.rev) return this.unlock();

    const show = () => {
      this.reveal = null;
      this.frozen.set(null);
      this.sound(action, now.state);
      this.arrive(action, before.state, now);
      const { phase } = now.state;
      this.isUnseen = phase !== 'play' && phase !== before.state.phase;
      this.pause(this.isUnseen ? NEW_PAUSE_MS : action.t === 'sell' ? SOLD_PAUSE_MS : PAUSE_MS);
    };
    const isDecided = now.state.phase !== 'play';
    if ((action.t === 'play' || action.t === 'swap') && !isDecided && !isCalm()) {
      this.left.set({ t: action.t, state: before.state, at: action.at });
    }
    if (action.t !== 'play') return show();
    this.counting.set({ from: before.state.score, points: now.state.last?.points ?? 0, five });
    this.count.run();
    if (isDecided && isCalm()) return show();
    this.sfx.play(five ? 'crit' : 'hit');
    this.struckAt = performance.now();
    if (!isDecided) return show();
    // This hand decides the round: its points are counted before the table goes.
    this.heldSince = performance.now();
    this.reveal = show;
    this.timer = setTimeout(show, HOLD_MS);
  }

  /** What an action sounds like once it is seen. A hand has sounded already when it was played. */
  private sound({ t }: PokerAction, state: PokerState): void {
    if (t === 'play') {
      if (state.phase === 'shop') this.cheer();
      if (state.phase === 'end') this.sfx.play(state.won ? 'levelup' : 'faint');
    } else if (t === 'swap' || t === 'next') {
      this.sfx.play('whoosh');
    } else {
      this.sfx.play(t === 'quit' ? 'back' : 'item');
    }
  }

  private cheer(): void {
    if (this.isCheered) return;
    this.isCheered = true;
    const wait = this.struckAt + CHEER_MS - performance.now();
    if (wait <= 0) return this.sfx.play('super');
    this.cheering = setTimeout(() => this.sfx.play('super'), wait);
  }

  private pause(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.locked.set(false), ms);
  }

  private unlock(): void {
    clearTimeout(this.timer);
    clearTimeout(this.cheering);
    this.reveal = null;
    this.count.stop();
    this.counting.set(null);
    this.left.set(null);
    this.frozen.set(null);
    this.locked.set(false);
  }

  /** Any press ends the count, and does nothing else. One on a screen that has just come is ignored. */
  private readonly guardClick = (event: Event): void => {
    const isSkip = !!this.reveal;
    if (!isSkip && !(this.isUnseen && this.locked())) return;
    event.stopPropagation();
    event.preventDefault();
    if (isSkip) this.skip();
  };

  /** The second half of a double tap is no wish to go on. */
  private skip(): void {
    if (performance.now() - this.heldSince < PAUSE_MS) return;
    this.count.stop();
    this.reveal?.();
  }

  /** Words and focus for what an action brought. */
  private arrive(action: PokerAction, before: PokerState, { seed, state }: Session<PokerState>) {
    this.choice.set(null);
    if (state.phase === 'end') {
      this.wanted.set(HEADING.result);
      const points = action.t === 'play' ? this.words.points(state.last?.points ?? 0) : '';
      const words = [points, this.outcome(state)].filter(Boolean).join(' ');
      return this.say(this.withHint(words));
    }
    switch (action.t) {
      case 'play': {
        const points = state.last?.points ?? 0;
        if (state.phase === 'shop') {
          this.wanted.set(HEADING.shop);
          const paid = this.words.paid(this.poker.paid());
          return this.say(this.withHint(`${this.words.points(points)} ${paid}`));
        }
        this.wanted.set(`[data-card="${action.at[0]! + 1}"]`);
        const words = this.words.played(points, state);
        // The hint needs the lines of the message, which repeats what the round says above it.
        if (this.hint() === 'swap') return this.say(this.withHint(words));
        return this.tell({ text: words, refused: false });
      }
      case 'swap':
        this.poker.learn('swap');
        this.wanted.set(`[data-card="${action.at[0]! + 1}"]`);
        return this.tell({ text: this.words.swapped(action.at.length, state), refused: false });
      case 'next':
        this.wanted.set(HEADING.table);
        return this.say(this.withHint(this.words.standing(state, seed)));
      case 'quit':
        return;
      default: {
        const trade = action as Trade;
        // The first card is the one that fits.
        if (trade.t === 'card' && trade.i === 0) this.poker.learn('buy');
        // The button of a sold charm is gone.
        if (action.t === 'sell') this.wanted.set('#poker-own');
        return this.tell({
          text: this.words.traded(trade, before),
          refused: false,
          at: placeOfTrade(trade),
        });
      }
    }
  }

  /** Where a continued run stands. */
  private standing(): string {
    const run = this.poker.run();
    if (!run) return '';
    const { state, seed } = run;
    if (state.phase === 'end') return this.outcome(state);
    if (state.phase === 'play') return this.words.standing(state, seed);
    return `${this.words.paid(this.poker.paid())} ${this.words.money(state.money)}`;
  }

  /** How a run ended, what it was worth and what it has opened. */
  private outcome(state: PokerState): string {
    const isDaily = this.poker.run()?.day !== undefined;
    return [
      this.words.ending(state),
      this.words.topStake(state),
      isDaily ? this.words.coins(state, this.poker.payout()) : '',
      this.words.opened(this.poker.news(), state.deckId),
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** The hint of the new screen is heard with what is said about it. */
  private withHint(text: string): string {
    const hint = this.hint();
    return hint ? `${text} ${this.i18n.t(HINTS[hint])}` : text;
  }

  /** The same words twice are only read twice when something has changed. */
  private say(text: string): void {
    this.live.update((old) => (old === text ? `${text}\u00a0` : text));
  }

  /* ------------------------------------------------------------- keys */

  private key({ key, repeat, action }: InputPress): boolean {
    if (this.reveal) {
      if (!repeat) this.skip();
      return true;
    }
    const screen = this.screen();
    if (screen !== 'table' && screen !== 'shop') return false;
    if (screen === 'table') {
      if (STEPS[key]) return this.moveInHand(STEPS[key]);
      if (repeat) return false;
      if (action === 'cancel' && key === 'Escape') {
        if (!this.picked().length && !this.message()) return false;
        this.choose([]);
        return true;
      }
      // No button has the focus, or the press would belong to it.
      if (key === 'Enter') return this.press('p');
    }
    if (repeat || !this.shortcuts.enabled()) return false;
    const name = key.toLowerCase();
    if (screen === 'table' && /^[1-8]$/.test(name)) return this.press(name, 'card');
    if (name === 'i' || (screen === 'table' && /^[pbt]$/.test(name))) return this.press(name);
    return false;
  }

  /** Press a button by its key. A dialog gives the focus back to what had it, so it gets it first. */
  private press(name: string, kind: 'key' | 'card' = 'key'): boolean {
    const button = this.host.querySelector<HTMLButtonElement>(`[data-${kind}="${name}"]`);
    if (name === 'i' && this.byPad()) focusByPad(button);
    else if (name === 'i') button?.focus();
    button?.click();
    return !!button;
  }

  /** The arrows walk over the eight cards, once the focus is there or nowhere else. */
  private moveInHand(step: number): boolean {
    const active = document.activeElement;
    const now = Number(active?.closest('[data-card]')?.getAttribute('data-card') ?? 0);
    if (!now && active !== document.body && !active?.matches('pv-poker-table h2')) return false;
    this.stepTo(now, step)?.focus();
    return true;
  }

  /** The card beside the place `now` (from 1; 0 = nowhere yet). Null at the edge of the hand. */
  private stepTo(now: number, step: number): HTMLElement | null {
    const next = now ? now + step : 1;
    const isSameRow = Math.ceil(now / COLUMNS) === Math.ceil(next / COLUMNS);
    if (now && Math.abs(step) === 1 && !isSameRow) return null;
    return this.host.querySelector<HTMLElement>(`[data-card="${next}"]`);
  }

  /* ------------------------------------------------------------- gamepad */

  /** One frame of the pad. The question before giving up and the dialogs come before the screen. */
  private drivePad(state: PadState | null): void {
    const held = state?.held ?? 0;
    const pressed = held & ~this.held;
    this.held = held;
    // Its battery is empty: the buttons have to name the keys again.
    if (!state) return this.byPad.set(false);
    if (!pressed && !state.nav) return;
    this.byPad.set(true);
    // Only a button skips, not a stick that is still held.
    if (this.reveal) return pressed ? this.skip() : undefined;
    if (this.hub.level() === 'overlay') {
      const question = document.querySelector<HTMLElement>('[role="alertdialog"]');
      if (question) return drivePanel(question, state, () => this.confirm.answer(false));
      const dialog = this.host.querySelector<HTMLElement>('[role="dialog"]');
      if (dialog) drivePanel(dialog, state, () => this.closeDialog());
      return;
    }
    const screen = this.screen();
    if (screen === 'book' && (state.nav === 'up' || state.nav === 'down')) {
      // Nothing to press in there but the way back, so the D-pad turns the page.
      const step = BOOK_STEP * innerHeight * (state.nav === 'up' ? -1 : 1);
      document.documentElement.scrollTop += step;
      return;
    }
    if (screen === 'table') return this.drivePadAtTable(state, pressed);
    if (screen !== 'shop') return drivePanel(this.host, state);
    if (pressed & PAD.y) this.press('i');
    else if (state.nav && document.activeElement?.matches(HEADING.shop)) {
      // From the heading straight to the card that fits, or up to the way on at the bottom.
      const isBack = state.nav === 'up' || state.nav === 'left';
      focusByPad(this.host.querySelector<HTMLElement>(isBack ? '.go' : '[data-item="card-0"]'));
    } else drivePanel(this.host, state);
  }

  /** The D-pad walks over the cards, A picks one, and every other button does one thing. */
  private drivePadAtTable({ nav }: PadState, pressed: number): void {
    const active = document.activeElement?.closest<HTMLElement>('pv-poker-table button');
    if (pressed & PAD.start) this.press('p');
    else if (pressed & PAD.x) this.press('t');
    else if (pressed & PAD.y) this.press('i');
    else if (pressed & PAD.lb) this.press('b');
    else if (pressed & PAD.b) {
      if (this.picked().length || this.message()) this.choose([]);
    } else if (pressed & PAD.a && active) active.click();
    else if (nav || pressed & PAD.a) {
      const now = Number(active?.getAttribute('data-card') ?? 0);
      focusByPad(this.stepTo(now, nav ? STEPS[ARROWS[nav]]! : 1));
    }
  }
}
