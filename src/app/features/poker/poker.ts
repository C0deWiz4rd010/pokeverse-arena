/**
 * The Dex Poker page: it owns the screens (start, table, shop, result), the chosen cards, the live
 * region, the focus, the dialogs and the short moments in which presses are ignored. Sound, music
 * and the gamepad come with step E3-3b of docs/poker-contract.md.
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
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { INPUT_HUB, type InputPress } from '../../core/input/input-hub';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { DECKS } from '../../game/modes/poker/decks';
import { handCtx } from '../../game/modes/poker/reduce';
import { bestHand, scoreHand } from '../../game/modes/poker/score';
import { MAX_CHARMS } from '../../game/modes/poker/state';
import { targetOf } from '../../game/modes/poker/targets';
import type { DeckId, PokerAction, PokerState } from '../../game/modes/poker/types';
import type { Session } from '../../game/run/session';
import { CountUp, isCalm } from './count-up';
import { PokerDetailsComponent } from './details';
import { PokerPickCardsComponent, type PickKind } from './pick-cards';
import { PokerPickCharmComponent } from './pick-charm';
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
import { PokerStartComponent } from './start';
import { PokerTableComponent } from './table';

type Screen = 'start' | 'loading' | 'offline' | 'table' | 'shop' | 'result';
type Dialog =
  | { readonly t: 'details' }
  | { readonly t: 'pick'; readonly kind: PickKind }
  | { readonly t: 'charm'; readonly i: number }
  | { readonly t: 'replace'; readonly deck: DeckId };

/** Presses are ignored this long after an action, so that a double tap is only one. */
export const PAUSE_MS = 300;
/**
 * Longer after a sale: the next charm moves under the finger, and a sale cannot be taken back. Even
 * a slow double tap (500 ms on most systems) sells only one.
 */
export const SOLD_PAUSE_MS = 600;
/** How long the hand that decides a round stays in sight; it is saved before. A press ends it. */
export const HOLD_MS = 1000;
/** The preview is read out only once the choice has come to rest. */
export const REST_MS = 400;
/** After this the reason for a refused press makes room for the preview again. */
export const REASON_MS = 6000;

const COLUMNS = 4;
const HEADING: Readonly<Record<Screen, string>> = {
  start: '#poker-which',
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
    PokerTableComponent,
    PokerShopComponent,
    PokerResultComponent,
    PokerDetailsComponent,
    PokerPickCardsComponent,
    PokerPickCharmComponent,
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly inRun = signal(false);
  /** The table as it was when the deciding hand was played, until its points are counted. */
  private readonly frozen = signal<Session<PokerState> | null>(null);
  /** Chosen places of one hand; any other hand makes them old. */
  private readonly choice = signal<{ seed: string; rev: number; at: readonly number[] } | null>(
    null,
  );
  /** What the last press brought or why it did nothing; any change makes it old. */
  private readonly said = signal<(Message & { seed: string; rev: number }) | null>(null);
  /** Set by a press of the player; the focus moves once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  /** The screen changed by itself: the focus needs a place only if its own is gone. */
  private readonly rescue = signal(false);
  /** A continued run still has to be told, once its data are there. */
  private readonly untold = signal(false);
  private readonly count = new CountUp();
  /** The points being counted, and those the round had before. */
  private readonly counting = signal<{ from: number; points: number } | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private fade: ReturnType<typeof setTimeout> | undefined;
  /** What a press during the count brings on at once. */
  private reveal: (() => void) | null = null;
  private heldSince = 0;

  protected readonly live = signal('');
  protected readonly locked = signal(false);
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly dealing = signal<DeckId | null>(null);
  protected readonly offline = signal(false);
  protected readonly blocked = signal(false);

  protected readonly view = computed(() => this.frozen() ?? this.poker.run());
  protected readonly screen = computed<Screen>(() => {
    const view = this.view();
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

  constructor() {
    effect(() => {
      const notice = this.poker.notice();
      if (notice) untracked(() => this.heed(notice.kind));
    });
    effect(() => {
      const screen = this.screen();
      if (!this.untold() || ['start', 'loading', 'offline'].includes(screen)) return;
      untracked(() => {
        this.untold.set(false);
        this.say(this.standing());
      });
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

    const offInput = inject(INPUT_HUB).push({ level: 'menu', press: (press) => this.key(press) });
    const onReturn = () => this.poker.refresh();
    document.addEventListener('visibilitychange', onReturn);
    document.addEventListener('keydown', ignoreHeldEnter, true);
    // Any press ends the count, and does nothing else.
    this.host.addEventListener('click', this.skipByClick, true);
    inject(DestroyRef).onDestroy(() => {
      offInput();
      this.count.stop();
      clearTimeout(this.timer);
      clearTimeout(this.rest);
      clearTimeout(this.fade);
      document.removeEventListener('visibilitychange', onReturn);
      document.removeEventListener('keydown', ignoreHeldEnter, true);
      this.host.removeEventListener('click', this.skipByClick, true);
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
    target.focus({ preventScroll: true });
    if (wanted) {
      // A new screen starts at its top; anything else only has to be in sight.
      if (target.matches('h2')) document.documentElement.scrollTop = 0;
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

  /* ------------------------------------------------------------- the start page */

  protected start(deck: DeckId): void {
    if (this.dealing()) return;
    if (this.poker.open()) this.dialog.set({ t: 'replace', deck });
    else void this.deal(deck);
  }

  protected async deal(deck: DeckId): Promise<void> {
    this.dialog.set(null);
    this.offline.set(false);
    this.blocked.set(false);
    this.dealing.set(deck);
    const result = await this.poker.start(deck);
    this.dealing.set(null);
    if (result === 'started') return this.enter();
    this.inRun.set(false);
    if (result === 'offline') {
      this.offline.set(true);
      this.wanted.set(`[data-deck="${deck}"]`);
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
    this.offline.set(false);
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

  protected again(): void {
    const deck = this.poker.state()?.deckId;
    if (deck && !this.dealing()) void this.deal(deck);
  }

  protected home(): void {
    this.untold.set(false);
    this.inRun.set(false);
    this.wanted.set(HEADING.start);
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

  protected choose(at: readonly number[]): void {
    const view = this.view();
    if (!view || this.frozen()) return;
    this.count.stop();
    this.said.set(null);
    this.choice.set({ seed: view.seed, rev: view.state.rev, at });
    clearTimeout(this.rest);
    this.rest = setTimeout(() => {
      const text = this.preview();
      if (text && !this.message()) this.say(text);
    }, REST_MS);
  }

  protected star(): void {
    const hand = this.hand();
    if (hand) this.choose(bestHand(hand.mons, hand.ctx, hand.traits).at);
  }

  protected play(): void {
    const at = this.picked();
    const reason = againstPlay(this.i18n, at.length);
    if (reason) this.refuse(reason);
    else void this.act({ t: 'play', at });
  }

  protected swap(): void {
    const view = this.view();
    if (!view) return;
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
        ? 'Your daily run ends here and earns no coins.'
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
    this.locked.set(true);
    this.count.stop();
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
      this.arrive(action, before.state, now);
      this.pause(action.t === 'sell' ? SOLD_PAUSE_MS : PAUSE_MS);
    };
    if (action.t !== 'play') return show();
    this.counting.set({ from: before.state.score, points: now.state.last?.points ?? 0 });
    this.count.run();
    if (now.state.phase === 'play' || isCalm()) return show();
    // This hand decides the round: its points are counted before the table goes.
    this.heldSince = performance.now();
    this.reveal = show;
    this.timer = setTimeout(show, HOLD_MS);
  }

  private pause(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.locked.set(false), ms);
  }

  private unlock(): void {
    clearTimeout(this.timer);
    this.reveal = null;
    this.count.stop();
    this.counting.set(null);
    this.frozen.set(null);
    this.locked.set(false);
  }

  private readonly skipByClick = (event: Event): void => {
    if (!this.reveal) return;
    event.stopPropagation();
    event.preventDefault();
    this.skip();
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
      return this.say([points, this.words.ending(state)].filter(Boolean).join(' '));
    }
    switch (action.t) {
      case 'play': {
        const points = state.last?.points ?? 0;
        if (state.phase === 'shop') {
          this.wanted.set(HEADING.shop);
          return this.say(`${this.words.points(points)} ${this.words.paid(this.poker.paid())}`);
        }
        this.wanted.set(`[data-card="${action.at[0]! + 1}"]`);
        return this.tell({ text: this.words.played(points, state), refused: false });
      }
      case 'swap':
        this.wanted.set(`[data-card="${action.at[0]! + 1}"]`);
        return this.tell({ text: this.words.swapped(action.at.length, state), refused: false });
      case 'next':
        this.wanted.set(HEADING.table);
        return this.say(this.words.standing(state, seed));
      case 'quit':
        return;
      default: {
        const trade = action as Trade;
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
    if (state.phase === 'end') return this.words.ending(state);
    if (state.phase === 'play') return this.words.standing(state, seed);
    return `${this.words.paid(this.poker.paid())} ${this.words.money(state.money)}`;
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
    if (name === 'i') button?.focus();
    button?.click();
    return !!button;
  }

  /** The arrows walk over the eight cards, once the focus is there or nowhere else. */
  private moveInHand(step: number): boolean {
    const active = document.activeElement;
    const now = Number(active?.closest('[data-card]')?.getAttribute('data-card') ?? 0);
    if (!now && active !== document.body && !active?.matches('pv-poker-table h2')) return false;
    const next = now ? now + step : 1;
    const sameRow = Math.ceil(now / COLUMNS) === Math.ceil(next / COLUMNS);
    if (now && Math.abs(step) === 1 && !sameRow) return true;
    this.host.querySelector<HTMLElement>(`[data-card="${next}"]`)?.focus();
    return true;
  }
}
