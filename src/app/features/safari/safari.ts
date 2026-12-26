/**
 * The Safari page: it owns the screens (travel board, camp, trail, result), the live region, the
 * focus, the questions and the short moments in which presses are ignored.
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
import { MusicService } from '../../core/audio/music.service';
import { SfxService } from '../../core/audio/sfx.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { GamepadPoller, type PadState } from '../../core/input/gamepad';
import { INPUT_HUB } from '../../core/input/input-hub';
import { ConfirmService, type ConfirmOptions } from '../../core/ui/confirm/confirm.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { waysOf } from '../../game/modes/safari/areas';
import { MAX_CHANCE } from '../../game/modes/safari/encounter';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { atCamp, canCamp, odds } from '../../game/modes/safari/reduce';
import { campCost } from '../../game/modes/safari/risk';
import { stars } from '../../game/modes/safari/score';
import type { SafariAction, SafariState, Way } from '../../game/modes/safari/types';
// Only pure focus driving; the Adventure's panels stay out of this chunk.
import { driveControls } from '../rpg/ui/pad-navigation';
import { SafariCampComponent, type PlaceChoice } from './camp';
import { SafariResultComponent } from './result';
import { SafariWords } from './safari-words';
import { SafariService } from './safari.service';
import { keepPlaces } from './scene';
import { SafariStartComponent, type Trip } from './start';
import { SafariTrailComponent, type TrailPress } from './trail';

type Screen = 'start' | 'loading' | 'offline' | 'gone' | 'camp' | 'trail' | 'result';

/** Presses are ignored this long after an action, so that a double tap is only one. */
export const PAUSE_MS = 300;
/** How long a ball wobbles before it tells; the result is saved before. */
export const WOBBLE_MS = 600;
/** Bits of `PadState.held`. */
const PAD_X = 1 << 2;
const PAD_Y = 1 << 3;

const BALL = '[data-key="1"]';
const GO_ON = '[data-key="3"]';
const SET_OFF = 'pv-safari-camp .go';
/** The words of the two screens that have nothing else to start with. */
const NOTICE = '.notice p';
const NOBODY = 'Nobody here. Go on!';

const END: ConfirmOptions = {
  title: 'End the expedition?',
  text: 'You still have steps and balls.',
  confirm: 'End the expedition',
};
const END_HALF: ConfirmOptions = {
  title: 'End the expedition?',
  text: 'Not enough steps for camp: your backpack counts half.',
  confirm: 'End the expedition',
};
const END_BALLS: ConfirmOptions = { ...END, text: 'You still have balls.' };
const REPLACE: ConfirmOptions = {
  title: 'Start a new expedition?',
  text: 'The open one ends without points. What is at camp stays yours.',
  confirm: 'New expedition',
};
const GIVE_UP: ConfirmOptions = {
  title: "Give up today's run?",
  text: "It earns no coins and you can't start it again.",
  confirm: 'Give up',
};
const GIVE_UP_OLD: ConfirmOptions = {
  title: 'Give up your older daily run?',
  text: 'If you finish it first, you still get its coins.',
  confirm: 'Give up',
};

/** What to ask before a run ends early: above all whether the backpack loses half. */
const endQuestion = (state: SafariState): ConfirmOptions => {
  if (state.bag.length && state.steps < campCost(state)) return END_HALF;
  return state.steps ? END : END_BALLS;
};

const isCalm = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A held Enter clicks a button again and again, and the focus moves on meanwhile: from "Go on" to
 * "Ball", or into a question. So only a new press counts; the other keys check this in the hub.
 */
const ignoreHeldEnter = (event: KeyboardEvent): void => {
  if (!event.repeat || event.key !== 'Enter') return;
  if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
};

@Component({
  selector: 'pv-safari',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    SpinnerComponent,
    SafariStartComponent,
    SafariCampComponent,
    SafariTrailComponent,
    SafariResultComponent,
  ],
  providers: [SafariService, SafariWords],
  templateUrl: './safari.html',
  styleUrl: './safari.scss',
})
export class SafariComponent {
  protected readonly safari = inject(SafariService);
  private readonly words = inject(SafariWords);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly sfx = inject(SfxService);
  private readonly music = inject(MusicService);
  private readonly toasts = inject(ToastService);
  private readonly shortcuts = inject(ShortcutsService);
  private readonly hub = inject(INPUT_HUB);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly inRun = signal(false);
  /** At camp the player looks at the areas; else the trail, also before the first step. */
  private readonly camping = signal(true);
  /** What was on screen when the ball was thrown, until it has stopped wobbling. */
  private readonly frozen = signal<SafariState | null>(null);
  /** Set by a press of the player; the focus moves once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  /** A continued run still has to be told, once its data are there. */
  private readonly untold = signal(false);
  /** Why the last press did nothing, and the state it was about: any change makes it old. */
  private readonly refused = signal<{ at: SafariState; text: string } | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private asking = false;
  private banner: string | null = null;
  private held = 0;

  protected readonly live = signal('');
  protected readonly locked = signal(false);
  protected readonly packing = signal<Trip | null>(null);
  protected readonly lost = signal<Trip | null>(null);
  protected readonly blocked = signal(false);

  protected readonly state = computed(() => this.frozen() ?? this.safari.state());
  protected readonly wobble = computed(() => this.frozen() !== null);
  protected readonly area = computed(() => {
    const state = this.state();
    return (state && this.safari.areas()?.[state.at]) ?? null;
  });
  protected readonly screen = computed<Screen>(() => {
    const state = this.state();
    if (!this.inRun() || !state) return 'start';
    const status = this.safari.status();
    // The result needs the names, but not the file of the region.
    if (state.phase === 'end' && this.safari.traits().length) return 'result';
    if (status !== 'ready') return status;
    if (!this.safari.areas()) return 'gone';
    return atCamp(state) && this.camping() ? 'camp' : 'trail';
  });
  protected readonly refusal = computed(() => {
    const refused = this.refused();
    return refused && refused.at === this.state() ? refused.text : null;
  });
  private readonly track = computed(() => {
    const screen = this.screen();
    if (screen !== 'camp' && screen !== 'trail') return null;
    return this.area()?.place === 'cave' ? 'cave' : 'route';
  });

  constructor() {
    effect(() => {
      const track = this.track();
      untracked(() => this.music.play(track));
    });
    effect(() => {
      const notice = this.safari.notice();
      if (!notice) return;
      untracked(() => {
        if (notice.kind === 'synced') {
          // The question was about an older state.
          if (this.asking) this.confirm.answer(false);
          this.say(this.i18n.t('Updated from another tab.'));
          return;
        }
        const text = "Your browser can't save right now.";
        this.say(this.i18n.t(text));
        this.toasts.show({ title: text, icon: 'triangle-alert', kind: 'error' });
      });
    });
    effect(() => {
      const screen = this.screen();
      if (!this.untold() || (screen !== 'trail' && screen !== 'result')) return;
      untracked(() => {
        this.untold.set(false);
        this.say(this.standing(this.safari.state()!));
      });
    });
    // Signals are read so this runs again once the screen it waits for exists.
    afterRenderEffect(() => {
      const wanted = this.wanted();
      const screen = this.screen();
      this.state();
      if (!wanted) return;
      // The run cannot be shown now, so what was wanted of it will not come.
      const selector = screen === 'gone' || screen === 'offline' ? NOTICE : wanted;
      const target = this.host.querySelector<HTMLElement>(selector);
      if (!target) return;
      target.focus({ preventScroll: true });
      // Every screen starts at its top, and the trail fits on one screen as a whole.
      document.documentElement.scrollTop = 0;
      // Only the travel board can be long enough to hide it below.
      if (screen === 'start' && target.getBoundingClientRect().bottom > innerHeight * 0.75) {
        target.scrollIntoView({ block: 'center' });
      }
      untracked(() => this.wanted.set(null));
    });

    const offInput = this.hub.push({
      level: 'menu',
      press: ({ key, repeat }) =>
        !repeat && this.shortcuts.enabled() && this.pressKey(key.toLowerCase()),
    });
    const pad = new GamepadPoller((state) => this.drivePad(state));
    pad.start();
    const onReturn = () => this.safari.refresh();
    document.addEventListener('visibilitychange', onReturn);
    document.addEventListener('keydown', ignoreHeldEnter, true);
    inject(DestroyRef).onDestroy(() => {
      offInput();
      pad.stop();
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', onReturn);
      document.removeEventListener('keydown', ignoreHeldEnter, true);
      this.music.play(null);
    });
  }

  /* ------------------------------------------------------------- the travel board */

  protected async start(trip: Trip): Promise<void> {
    if (this.packing()) return;
    if (this.safari.open() && !(await this.ask(this.replaceQuestion()))) return;
    this.lost.set(null);
    this.blocked.set(false);
    this.packing.set(trip);
    const result = await (trip === 'daily' ? this.safari.startDaily() : this.safari.start(trip));
    this.packing.set(null);
    if (result === 'offline') {
      // What was pressed shows it, so it is in sight.
      this.lost.set(trip);
      const text = this.i18n.t('This region needs the internet once.');
      const region = trip === 'daily' ? this.safari.daily().region : trip;
      this.say(`${this.words.region(region)}: ${text}`);
    }
    if (result === 'blocked') {
      this.blocked.set(true);
      this.wanted.set('.note p');
    }
    if (result !== 'started') return;
    this.sfx.play('select');
    this.enter();
  }

  /** What is lost when the open run makes room for a new one. */
  private replaceQuestion(): ConfirmOptions {
    if (this.safari.overdue()) return GIVE_UP_OLD;
    return this.safari.daily().state === 'running' ? GIVE_UP : REPLACE;
  }

  /** Not while a region is being packed: that start would soon replace the continued run. */
  protected async resume(): Promise<void> {
    if (this.packing()) return;
    this.lost.set(null);
    this.blocked.set(false);
    if (await this.safari.resume()) this.enter();
  }

  /** Show the stored run where it stands. */
  private enter(): void {
    const state = this.safari.state();
    if (!state) return;
    this.unlock();
    this.banner = null;
    keepPlaces();
    this.camping.set(true);
    this.inRun.set(true);
    // The camp tells it by itself, right behind the heading that gets the focus.
    this.untold.set(!atCamp(state));
    this.arrive(state);
  }

  /** Where the focus belongs in a run that has just come on screen. */
  private arrive(state: SafariState): void {
    this.wanted.set(
      state.phase === 'end'
        ? 'pv-safari-result h2'
        : atCamp(state)
          ? 'pv-safari-camp h2'
          : state.meet
            ? BALL
            : GO_ON,
    );
  }

  protected again(): void {
    const region = this.safari.state()?.region;
    if (region) void this.start(region).then(() => this.backIfRefused());
  }

  /** The travel board says why a start did not work. */
  private backIfRefused(): void {
    const lost = this.lost();
    if (!lost && !this.blocked()) return;
    this.leave();
    if (lost) this.wanted.set(`[data-region="${lost}"]`);
  }

  protected home(): void {
    this.leave();
    this.wanted.set('#safari-where');
  }

  private leave(): void {
    this.sfx.play('back');
    this.untold.set(false);
    this.inRun.set(false);
  }

  /** Try again to get the region of the open run. The pressed button is gone meanwhile. */
  protected async retry(): Promise<void> {
    const state = this.safari.state();
    if (state) this.arrive(state);
    await this.safari.load();
  }

  protected reload(): void {
    location.reload();
  }

  /* ------------------------------------------------------------- camp */

  protected async choose({ i, way }: PlaceChoice): Promise<void> {
    this.sfx.play('tap');
    if (i !== this.safari.state()?.at) await this.safari.dispatch({ t: 'area', i });
    if (way) await this.safari.dispatch({ t: 'way', way });
  }

  protected setOff(): void {
    this.refused.set(null);
    this.sfx.play('step');
    this.camping.set(false);
    this.wanted.set(GO_ON);
  }

  /** End the run at camp, or where the area is gone. */
  protected async finish(sure = false): Promise<void> {
    const asked = this.safari.state();
    if (!asked) return;
    if (!sure && asked.balls && !(await this.ask(endQuestion(asked)))) return;
    if (this.safari.state() === asked) await this.act({ t: 'end' });
  }

  /* ------------------------------------------------------------- the trail */

  protected async press(kind: TrailPress): Promise<void> {
    const state = this.state();
    if (!state || this.locked()) return;
    if (kind === 'camp') return this.toCamp(state);
    const reason = this.reasonAgainst(kind, state);
    if (!reason) return this.act({ t: kind });
    const text = this.i18n.t(reason);
    this.refused.set({ at: state, text });
    this.say(text);
  }

  /** Why a button does nothing now; it keeps the focus and says so. */
  private reasonAgainst(kind: 'ball' | 'bait' | 'walk', state: SafariState): string | null {
    if (kind === 'walk') {
      if (!state.steps) return 'You have no steps left.';
      return state.balls ? null : 'You have no balls left.';
    }
    if (!state.meet) return state.balls ? NOBODY : 'You have no balls left.';
    if (kind === 'ball') return null;
    if (state.meet.baited) return 'It has your bait already.';
    if (!state.bait) return 'You have no bait left.';
    const now = odds(state, this.safari.traits());
    return now && now.chance >= MAX_CHANCE ? 'It cannot get any easier to catch.' : null;
  }

  private async toCamp(state: SafariState): Promise<void> {
    if (atCamp(state)) {
      // Not a step away from it yet.
      this.camping.set(true);
      this.wanted.set('pv-safari-camp h2');
      return;
    }
    if (!state.balls) return this.act({ t: 'end' });
    if (canCamp(state)) return this.act({ t: 'camp' });
    if (!(await this.ask(endQuestion(state)))) return;
    if (this.safari.state() === state) await this.act({ t: 'end' });
  }

  protected async pickWay(way: Way): Promise<void> {
    if (this.locked() || way === this.state()?.way) return;
    this.sfx.play('tap');
    await this.safari.dispatch({ t: 'way', way });
    this.say(this.i18n.t('Your way: {0}', [SAFARI_NAMES.way[way]], true));
  }

  private async act(action: SafariAction): Promise<void> {
    const before = this.safari.state();
    if (!before || this.locked()) return;
    this.untold.set(false);
    const notice = this.safari.notice()?.n;
    const wobbles = action.t === 'ball' && !isCalm();
    this.locked.set(true);
    if (wobbles) {
      this.frozen.set(before);
      this.sfx.play('whoosh');
    }
    // Saved in here, before the ball has told anything.
    await this.safari.dispatch(action);
    const state = this.safari.state();
    const news = this.safari.notice();
    const synced = news?.n !== notice && news?.kind === 'synced';
    if (!state || synced || state.rev === before.rev) return this.unlock();
    if (!wobbles) this.reveal(action, state);
    this.timer = setTimeout(
      () => {
        this.unlock();
        // Another tab may have played on meanwhile, and that has been said already.
        if (wobbles && this.safari.state() === state) this.reveal(action, state);
      },
      wobbles ? WOBBLE_MS : PAUSE_MS,
    );
  }

  private unlock(): void {
    clearTimeout(this.timer);
    this.locked.set(false);
    this.frozen.set(null);
  }

  /** Sound, words and focus for what an action brought. */
  private reveal(action: SafariAction, state: SafariState): void {
    const over = state.phase === 'end';
    const last = state.last?.t;
    if (over) {
      this.sfx.play(last === 'scare' ? 'down' : stars(state.banked) === 3 ? 'levelup' : 'heal');
      this.wanted.set('pv-safari-result h2');
    } else if (last === 'scare' || action.t === 'camp') {
      this.sfx.play(last === 'scare' ? 'down' : 'heal');
      this.camping.set(true);
      this.wanted.set('pv-safari-camp h2');
    } else if (action.t === 'walk') {
      this.sfx.play('encounter');
      this.wanted.set(BALL);
    } else if (action.t === 'bait') {
      this.sfx.play('item');
      this.wanted.set(BALL);
    } else if (action.t === 'ball') {
      this.sfx.play(last === 'caught' ? 'catch' : 'error');
      // Pressed by its key, the focus may be nowhere.
      if (document.activeElement === document.body) this.wanted.set(BALL);
    }
    this.say(this.sentence(action, state));
  }

  /** Where a continued run stands. */
  private standing(state: SafariState): string {
    if (state.phase === 'end') return this.ending(state);
    return this.withBanner(state, [this.words.thrown(state), this.words.meeting(state)]);
  }

  /** The end of a run; one that ended by itself first tells what the last press brought. */
  private ending(state: SafariState): string {
    const last = state.last?.t === 'camp' ? null : this.words.last(state);
    const total = this.i18n.t('Expedition over: {0} points, {1} of 3 stars.', [
      state.banked,
      stars(state.banked),
    ]);
    const unpaid = this.safari.run()?.day && !state.banked;
    const coins = unpaid ? this.i18n.t('No points, no coins this time.') : this.coins();
    return [last, total, coins].filter(Boolean).join(' ');
  }

  /** The words of the payout line, for whoever hears the result. */
  private coins(): string {
    const { granted, due } = this.safari.payout() ?? { granted: 0, due: 0 };
    return [
      granted ? `${this.i18n.plural(granted, '+{0} coin', '+{0} coins')}.` : '',
      granted < due ? this.i18n.t('Daily coin limit reached.') : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  private sentence(action: SafariAction, state: SafariState): string {
    if (state.phase === 'end') return this.ending(state);
    const main =
      action.t === 'bait'
        ? this.i18n.t('The bait is out. Catch chance {0} percent, risk {1} percent.', [
            odds(state, this.safari.traits())?.chance ?? 0,
            this.words.percent(state.unrest),
          ])
        : action.t === 'walk'
          ? (this.words.meeting(state) ?? this.words.last(state))
          : this.words.last(state);
    return this.withBanner(state, [main]);
  }

  /** The banner speaks when it changes, not after every press. */
  private withBanner(state: SafariState, parts: readonly (string | null)[]): string {
    const banner = [this.words.stretch(state), this.words.advice(state)].filter(Boolean).join(' ');
    const fresh = banner !== this.banner;
    this.banner = banner;
    return [...parts, fresh ? banner : ''].filter(Boolean).join(' ');
  }

  /** The same words twice are only read twice when something has changed. */
  private say(text: string): void {
    this.live.update((old) => (old === text ? `${text}\u00a0` : text));
  }

  private async ask(question: ConfirmOptions): Promise<boolean> {
    this.asking = true;
    const yes = await this.confirm.ask(question);
    this.asking = false;
    return yes;
  }

  /* ------------------------------------------------------------- keys and gamepad */

  private pressKey(key: string): boolean {
    if (this.screen() !== 'trail') return false;
    if (key === '4') {
      const area = this.area();
      const state = this.state();
      if (!area || !state) return false;
      const ways = waysOf(area);
      void this.pickWay(ways[(ways.indexOf(state.way) + 1) % ways.length]!);
      return true;
    }
    if (!/^[123l]$/.test(key)) return false;
    this.host.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)?.click();
    return true;
  }

  /** D-pad moves the focus, A presses, B walks on, X puts out bait, Y goes to camp and off again. */
  private drivePad(state: PadState | null): void {
    const held = state?.held ?? 0;
    const pressed = held & ~this.held;
    this.held = held;
    if (!state) return;
    if (this.hub.level() === 'overlay') {
      const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]');
      if (dialog) driveControls(dialog, state, () => this.confirm.answer(false));
      return;
    }
    if (pressed & PAD_X) this.pressKey('2');
    if (this.screen() === 'camp') return this.drivePadAtCamp(state, pressed);
    if (pressed & PAD_Y) this.pressKey('l');
    driveControls(this.host, state);
  }

  /**
   * Three areas with their ways lie before "Set off", so it is reached at once: with Y, or with the
   * first push of the D-pad. A alone never does it, or a quick thumb would skip what happened.
   */
  private drivePadAtCamp(state: PadState, pressed: number): void {
    const setOff = this.host.querySelector<HTMLElement>(SET_OFF);
    if (setOff && pressed & PAD_Y) {
      if (!this.locked()) setOff.click();
    } else if (setOff && state.nav && document.activeElement?.matches('pv-safari-camp h2')) {
      setOff.focus({ focusVisible: true });
    } else {
      driveControls(this.host, state);
    }
  }
}
