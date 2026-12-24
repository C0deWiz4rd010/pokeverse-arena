import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { dailyKey } from '../../game/daily/daily';
import { JOURNAL_KEY } from '../../game/progress/journal';
import { MODE_CARDS, type ModeCard } from './mode-cards';
import {
  adventureNews,
  localDay,
  type DailyState,
  type ReadContext,
  type Resume,
  type TodayStatus,
} from './mode-status';
import { peek } from './peek';
import { weekPass } from './week-pass';

interface TodayCard {
  readonly mode: ModeCard;
  readonly status: TodayStatus;
}

interface ContinueRow {
  readonly mode: ModeCard;
  readonly run: Resume;
}

/** How often the countdown moves on. */
const TICK_MS = 15_000;

const STATE_LABEL: Record<DailyState, string> = {
  open: 'Open',
  running: 'Running',
  done: 'Done',
};
const STATE_ACTION: Record<DailyState, string> = {
  open: 'Play now',
  running: 'Back to it',
  done: 'View',
};

/** The hub of all modes: today's counted attempts, the week's tasks, unfinished runs and every mode. */
@Component({
  selector: 'pv-play',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, IconComponent, PageHeaderComponent],
  templateUrl: './play.html',
  styleUrl: './play.scss',
})
export class PlayComponent {
  protected readonly modes = MODE_CARDS;
  protected readonly stateLabel = STATE_LABEL;
  protected readonly stateAction = STATE_ACTION;

  private readonly now = signal(Date.now());
  /** Bumped when the saves may have changed, so they are read again. */
  private readonly revision = signal(0);
  private readonly locks = signal<ReadonlySet<string>>(new Set());

  private readonly day = computed(() => dailyKey(new Date(this.now())));

  private readonly context = computed<ReadContext>(() => {
    this.revision();
    return { peek, day: this.day(), locks: this.locks() };
  });

  protected readonly today = computed<TodayCard[]>(() => {
    const context = this.context();
    return MODE_CARDS.flatMap((mode) =>
      mode.today ? [{ mode, status: mode.today.read(context) }] : [],
    );
  });
  protected readonly doneToday = computed(
    () => this.today().filter((c) => c.status.state === 'done').length,
  );

  protected readonly week = computed(() => weekPass(this.context()));

  protected readonly runs = computed<ContinueRow[]>(() => {
    const context = this.context();
    return MODE_CARDS.flatMap((mode) =>
      (mode.resume?.(context) ?? []).map((run) => ({ mode, run })),
    );
  });

  private readonly local = computed(() => localDay(new Date(this.now())));
  protected readonly news = computed(() => {
    this.revision();
    return adventureNews(peek, this.local());
  });

  /** Time until the next UTC midnight, when the daily modes reset. */
  protected readonly left = computed(() => {
    const next = new Date(this.now());
    next.setUTCHours(24, 0, 0, 0);
    const minutes = Math.ceil((next.getTime() - this.now()) / 60_000);
    return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const save = inject(SaveService);
    for (const key of new Set([JOURNAL_KEY, ...MODE_CARDS.flatMap((m) => m.keys ?? [])]))
      save.onExternalChange(key, () => this.refresh(), destroyRef);

    const onReturn = () => this.refresh();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    const timer = setInterval(() => this.now.set(Date.now()), TICK_MS);
    destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    });
    void this.readLocks();
  }

  private refresh(): void {
    this.now.set(Date.now());
    this.revision.update((r) => r + 1);
    void this.readLocks();
  }

  /** Which attempts are being played right now (a query takes no lock). */
  private async readLocks(): Promise<void> {
    try {
      const snapshot = await navigator.locks?.query();
      this.locks.set(new Set(snapshot?.held?.map((lock) => lock.name ?? '') ?? []));
    } catch {
      /* without the answer nothing counts as running */
    }
  }
}
