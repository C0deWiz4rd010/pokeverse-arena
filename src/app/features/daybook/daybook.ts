/**
 * The Daybook page: it owns the view (start, the page, the archive), the live region, the
 * confirmations and the parts every puzzle shares.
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
import { ActivatedRoute } from '@angular/router';
import { SfxService } from '../../core/audio/sfx.service';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { GamepadPoller, type PadState } from '../../core/input/gamepad';
import { INPUT_HUB } from '../../core/input/input-hub';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { ToastService } from '../../core/ui/toast/toast.service';
import { pageScores, stars, statusOf, total } from '../../game/modes/daybook/score';
import { daybookNumber } from '../../game/modes/daybook/seed';
import { buildDaybookShare } from '../../game/modes/daybook/share';
import type { DaybookAction, DaybookState } from '../../game/modes/daybook/types';
// Only pure focus driving; the Adventure's panels stay out of this chunk.
import { driveControls } from '../rpg/ui/pad-navigation';
import { DaybookArchiveComponent } from './archive';
import { DaybookAssets } from './daybook-assets';
import { DaybookService } from './daybook.service';
import { DaybookProgressComponent } from './progress';
import { BridgePuzzleComponent } from './puzzles/bridge';
import { CryPuzzleComponent } from './puzzles/cry';
import { DossierPuzzleComponent } from './puzzles/dossier';
import { LineupPuzzleComponent } from './puzzles/lineup';
import { DaybookResultComponent } from './result';
import { DaybookStartComponent } from './start';

type View = 'start' | 'page' | 'archive';

/** How often the day is looked at again. */
const TICK_MS = 30_000;

@Component({
  selector: 'pv-daybook',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PageHeaderComponent,
    SpinnerComponent,
    IconComponent,
    DaybookStartComponent,
    DaybookProgressComponent,
    DaybookResultComponent,
    DaybookArchiveComponent,
    DossierPuzzleComponent,
    CryPuzzleComponent,
    LineupPuzzleComponent,
    BridgePuzzleComponent,
  ],
  providers: [DaybookAssets, DaybookService],
  templateUrl: './daybook.html',
  styleUrl: './daybook.scss',
})
export class DaybookComponent {
  protected readonly book = inject(DaybookService);
  protected readonly assets = inject(DaybookAssets);
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly confirm = inject(ConfirmService);
  private readonly sfx = inject(SfxService);
  private readonly toasts = inject(ToastService);
  private readonly shortcuts = inject(ShortcutsService);
  private readonly hub = inject(INPUT_HUB);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Set by a step of the player; focus moves once the new screen is there. */
  private readonly wanted = signal<string | null>(null);
  private heldX = false;

  protected readonly view = signal<View>('start');
  protected readonly live = signal('');
  protected readonly blocked = signal(false);

  protected readonly number = computed(() => daybookNumber(this.book.today()));

  /** The data, once it has the texts the page on screen needs. */
  protected readonly data = computed(() => {
    const data = this.assets.data();
    const lang = this.book.state()?.dossier.textLang;
    return data && (!lang || data.flavor[lang]) ? data : null;
  });

  /** What the page views need, while there is a page and its data. */
  protected readonly page = computed(() => {
    const state = this.book.state();
    const data = this.data();
    if (!state || !data) return null;
    const scores = pageScores(state, data.traits);
    return {
      state,
      data,
      scores,
      statuses: [0, 1, 2, 3].map((step) => statusOf(state, step)),
      number: daybookNumber(state.date),
      old: !this.book.practice() && state.date !== this.book.today(),
    };
  });

  protected readonly shareText = computed(() => {
    const page = this.page();
    if (!page || this.book.practice()) return null;
    const { date } = page.state;
    return buildDaybookShare(
      {
        day: date,
        scores: page.scores,
        streak: date === this.book.today() ? this.book.streak() : 0,
      },
      {
        t: (key, params) => this.i18n.t(key, params),
        plural: (count, one, other) => this.i18n.plural(count, one, other),
        date: (key) => (this.i18n.isGerman() ? this.format.date(key) : key),
      },
    );
  });

  constructor() {
    const run = this.book.run();
    if (inject(ActivatedRoute).snapshot.queryParamMap.get('view') === 'archive') {
      this.view.set('archive');
    } else if (run?.day === this.book.today() && run.state.screen === 'result') {
      this.view.set('page');
    }

    // Fetch the media of a page when it opens, so a later puzzle works offline too.
    effect(() => {
      const page = this.page();
      if (!page) return;
      const { dossier, cry, lineup } = page.state;
      untracked(() => {
        this.assets.cry(cry.answer);
        for (const id of [dossier.answer, cry.answer, ...lineup.ids]) this.assets.art(id);
      });
    });
    effect(() => {
      const notice = this.book.notice();
      if (!notice) return;
      untracked(() => {
        const text =
          notice.kind === 'synced'
            ? 'Updated from another tab.'
            : "Your browser can't save right now.";
        this.live.set(this.i18n.t(text));
        if (notice.kind === 'unsaved') {
          this.toasts.show({ title: text, icon: 'triangle-alert', kind: 'error' });
        }
      });
    });
    // Signals are read so this runs again once the screen it waits for exists.
    afterRenderEffect(() => {
      const selector = this.wanted();
      this.view();
      this.page();
      if (!selector) return;
      const target = this.host.querySelector<HTMLElement>(selector);
      if (!target) return;
      // A new screen is read from its top, not from under the sticky header. A solved puzzle
      // is read from its heading down, so focusing "Next" must not scroll the answer away.
      const heading = target.tagName === 'H2';
      const next = target.classList.contains('next');
      target.focus({ preventScroll: heading || next });
      if (heading) document.documentElement.scrollTop = 0;
      if (next) this.host.querySelector('.page h2')?.scrollIntoView?.({ block: 'start' });
      untracked(() => this.wanted.set(null));
    });

    const offInput = this.hub.push({
      level: 'menu',
      // H = next hint, R = replay; the buttons carry their key.
      press: ({ key, repeat }) =>
        !repeat && this.shortcuts.enabled() && this.clickKey(key.toLowerCase()),
    });
    const pad = new GamepadPoller((state) => this.drivePad(state));
    pad.start();

    const onReturn = () => this.book.refresh();
    document.addEventListener('visibilitychange', onReturn);
    const timer = setInterval(onReturn, TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      offInput();
      pad.stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
    });
  }

  protected act(action: DaybookAction): void {
    const before = this.book.state();
    void this.book.dispatch(action).then(() => this.after(action, before));
  }

  /** Sound and focus for what an action changed. */
  private after(action: DaybookAction, before: DaybookState | null): void {
    const state = this.book.state();
    if (!before || !state || state.rev === before.rev) return;
    if (state.screen === 'result') {
      this.sfx.play(stars(total(this.page()?.scores ?? [0, 0, 0, 0])) === 3 ? 'levelup' : 'catch');
      this.wanted.set('pv-daybook-result h2');
    } else if (action.t === 'next') {
      this.sfx.play('tap');
      this.wanted.set('.page h2');
    } else if (state.screen === 'solved') {
      this.sfx.play(statusOf(state, state.step) === 'solved' ? 'item' : 'error');
      this.wanted.set('.actions .next');
    } else if (action.t === 'hint' || action.t === 'card') {
      this.sfx.play('select');
    } else {
      this.sfx.play(action.t === 'guess' || action.t === 'check' ? 'error' : 'tap');
    }
  }

  protected show(view: View): void {
    this.view.set(view);
    this.wanted.set(view === 'archive' ? 'pv-daybook-archive h2' : 'pv-daybook-start h2');
  }

  private showPage(): void {
    this.view.set('page');
    this.wanted.set(this.book.state()?.screen === 'result' ? 'pv-daybook-result h2' : '.page h2');
  }

  private clickKey(key: string): boolean {
    if (key !== 'h' && key !== 'r') return false;
    const button = this.host.querySelector<HTMLButtonElement>(`[data-key="${key}"]`);
    button?.click();
    return !!button;
  }

  /** D-pad moves the focus, A presses, B goes back, X takes a hint or replays the cry. */
  private drivePad(state: PadState | null): void {
    const x = !!state?.run;
    const pressedX = x && !this.heldX;
    this.heldX = x;
    if (!state) return;
    if (this.hub.level() === 'overlay') {
      const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]');
      if (dialog) driveControls(dialog, state, () => this.confirm.answer(false));
      return;
    }
    if (pressedX && !this.clickKey('h')) this.clickKey('r');
    driveControls(this.host, state);
  }

  protected async start(): Promise<void> {
    if (
      this.book.staleDay() &&
      !(await this.confirm.ask({
        title: "Start today's page?",
        text: "Yesterday's page is closed with the points you have. It earns no coins.",
        confirm: "Start today's page",
      }))
    ) {
      return;
    }
    const result = await this.book.start();
    this.blocked.set(result === 'blocked');
    if (result === 'started') this.showPage();
  }

  protected async resume(): Promise<void> {
    if (await this.book.resume()) this.showPage();
  }

  protected async practise(day?: string): Promise<void> {
    if (await this.book.practise(day)) this.showPage();
  }

  protected async giveUp(): Promise<void> {
    const asked = this.book.state();
    const yes = await this.confirm.ask({
      title: 'Give up this puzzle?',
      text: 'It counts 0 points.',
      confirm: 'Give up',
      danger: true,
    });
    // Another tab may have moved on while the question was open: it was about that puzzle only.
    if (yes && this.book.state() === asked) this.act({ t: 'giveUp' });
  }

  protected home(): void {
    this.book.leavePractice();
    this.sfx.play('back');
    this.show('start');
  }

  protected reload(): void {
    location.reload();
  }
}
