import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LocaleDatePipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { dailyKey } from '../../game/daily/daily';
import { JOURNAL_KEY } from '../../game/progress/journal';
import { STAMPS_KEY, STAMP_NEEDS, settleWeeks } from '../../game/progress/stamps';
import { MODE_CARDS, type ModeCard } from './mode-cards';
import {
  adventureNews,
  localDay,
  type DailyState,
  type Line,
  type ReadContext,
  type Resume,
  type TodayStatus,
} from './mode-status';
import { peek } from './peek';
import { weekPass, weekStamps } from './week-pass';

interface ModeRow extends ModeCard {
  readonly best: Line | null;
}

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
/** Stamps shown at once; older ones are folded away. */
const NEW_STAMPS = 6;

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

/**
 * The hub of all modes: today's counted attempts, unfinished runs, the week's tasks with their
 * stamps and every mode.
 */
@Component({
  selector: 'pv-play',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    LocaleDatePipe,
    NgTemplateOutlet,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
  ],
  templateUrl: './play.html',
  styleUrl: './play.scss',
})
export class PlayComponent {
  protected readonly stateLabel = STATE_LABEL;
  protected readonly stateAction = STATE_ACTION;
  /** Bronze, silver, gold. */
  protected readonly stampNeeds = STAMP_NEEDS.map(([, need]) => need).reverse();

  private readonly save = inject(SaveService);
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
  protected readonly modes = computed<ModeRow[]>(() => {
    const context = this.context();
    return MODE_CARDS.map((mode) => ({ ...mode, best: mode.record?.(context) ?? null }));
  });
  protected readonly doneToday = computed(
    () => this.today().filter((c) => c.status.state === 'done').length,
  );

  protected readonly week = computed(() => weekPass(this.context()));

  private readonly stamps = computed(() => weekStamps(this.context().peek));
  protected readonly newStamps = computed(() => this.stamps().slice(0, NEW_STAMPS));
  protected readonly oldStamps = computed(() => this.stamps().slice(NEW_STAMPS));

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
    settleWeeks(this.save);
    const keys = [JOURNAL_KEY, STAMPS_KEY, ...MODE_CARDS.flatMap((m) => m.keys ?? [])];
    for (const key of new Set(keys))
      this.save.onExternalChange(key, () => this.refresh(), destroyRef);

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
    settleWeeks(this.save);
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
