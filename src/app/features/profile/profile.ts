import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ProfileService } from './profile.service';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { IconComponent } from '../../core/ui/icon/icon';
import { I18nService, LOCALES } from '../../core/i18n/i18n.service';
import { trNum } from '../../core/i18n/i18n-params';
import { ThemeService } from '../../core/theme/theme.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import { SfxService } from '../../core/audio/sfx.service';
import { MusicService } from '../../core/audio/music.service';
import { PokedexService } from '../pokedex/pokedex.service';
import { APP_VERSION } from '../../core/version';
import { dailyFusionPair } from '../../game/fusion/fusion';
import { dailySeed } from '../../core/utils/rng';
import { renderTrainerCard } from './trainer-card';
import {
  MAX_BACKUP_BYTES,
  applyRestore,
  buildBackup,
  parseBackup,
  resetProgress,
} from '../../core/storage/backup';
import { SaveService } from '../../core/storage/save.service';
import { dropLegacyRoster, loadStoredRoster } from '../team-builder/roster-storage';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { CacheService } from '../../core/cache/cache.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { downloadBlob, shareOrCopy } from '../../core/ui/share';
import { ShortcutsService } from '../../core/ui/keyboard';
import { NATIONAL_DEX_MAX } from '../../core/utils/dex';
import { TOTAL_FLOORS } from '../../game/spire';
import { CONTEST_CATEGORIES } from '../../game/contest/contest';

/** The Spire's ascension cap (game/spire/meta.ts caps the tier at 10). */
const MAX_ASCENSION = 10;

@Component({
  selector: 'pv-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PageHeaderComponent, IconComponent],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class ProfileComponent {
  protected readonly svc = inject(ProfileService);
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18nService);
  protected readonly locales = LOCALES;
  protected readonly haptics = inject(HapticsService);
  protected readonly sfx = inject(SfxService);
  protected readonly music = inject(MusicService);
  private readonly confirm = inject(ConfirmService);
  private readonly cache = inject(CacheService);
  private readonly save = inject(SaveService);
  /** Single-key page shortcuts (Pokédex `s`, detail ←/→ …) can be switched off (WCAG 2.1.4). */
  protected readonly shortcuts = inject(ShortcutsService);
  protected readonly refreshing = signal(false);

  protected readonly editing = signal(false);
  protected readonly nameDraft = signal('');
  protected readonly titleDraft = signal('');

  constructor() {
    this.svc.refresh();
  }

  protected readonly records = computed(() => {
    const s = this.svc.state();
    return [
      { icon: 'shield' as const, label: 'Gym badges', value: `${s.badges} / ${s.totalBadges}` },
      { icon: 'crown' as const, label: 'Arena Champion', value: s.arenaChampion ? 'Yes' : '—' },
      { icon: 'trophy' as const, label: 'Tournament wins', value: `${s.tournamentWins}` },
      { icon: 'mountain' as const, label: 'Best spire depth', value: `${s.bestDepth}` },
      { icon: 'mountain-snow' as const, label: 'Spire clears', value: `${s.spireClears}` },
      { icon: 'star' as const, label: 'Ascension tier', value: `${s.ascension}` },
      {
        icon: 'gem' as const,
        label: 'Coins banked',
        value: this.i18n.t('{0} coins', [trNum(s.coins)]),
      },
      { icon: 'clipboard-list' as const, label: 'Tournament runs', value: `${s.tournamentRuns}` },
      { icon: 'map' as const, label: 'Adventure badges', value: `${s.adventureBadges}` },
      { icon: 'map-pin' as const, label: 'Adventure catches', value: `${s.adventureCaught}` },
      { icon: 'book' as const, label: 'World dex', value: `${s.worldCaught}` },
      { icon: 'sparkles' as const, label: 'Shiny catches', value: `${s.shinyCaught}` },
      {
        icon: 'wand-sparkles' as const,
        label: 'Contest ribbons',
        value: `${s.contestRibbons} / ${CONTEST_CATEGORIES.length}`,
      },
      {
        icon: 'flame' as const,
        label: 'Daily streak',
        value: `${s.dailyStreak} (best ${s.dailyBest})`,
      },
      { icon: 'map-pin' as const, label: 'Odyssey wave', value: `${s.odysseyBestWave}` },
      { icon: 'egg' as const, label: 'Odyssey starters', value: `${s.odysseyUnlocked}` },
      { icon: 'zap' as const, label: 'Rivalry (W–L)', value: `${s.rivalWins}–${s.rivalLosses}` },
      { icon: 'dices' as const, label: 'Crystal-ball hits', value: `${s.pickemHits}` },
      {
        icon: 'flask-conical' as const,
        label: 'Fusions registered',
        value: `${s.fusionsRegistered}`,
      },
      { icon: 'skull' as const, label: 'Nuzlocke badges', value: `${s.nuzlockeBadges}` },
      { icon: 'flask-conical' as const, label: 'Chimeras slain', value: `${s.chimeraWins}` },
      { icon: 'heart' as const, label: 'Pokédex favourites', value: `${s.favorites}` },
      { icon: 'wrench' as const, label: 'Team Builder roster', value: `${s.teamSize} / 6` },
      { icon: 'dices' as const, label: 'Stat Showdown best', value: `${s.showdownBest}` },
      { icon: 'search' as const, label: 'Who’s That best', value: `${s.whosThatBest}` },
    ];
  });

  /** Per-system mastery bars (value / max → percentage). */
  protected readonly mastery = computed(() => {
    const s = this.svc.state();
    const winRate = s.tournamentRuns ? Math.round((s.tournamentWins / s.tournamentRuns) * 100) : 0;
    return [
      {
        icon: 'shield' as const,
        label: 'Gym badges',
        text: `${s.badges}/${s.totalBadges}`,
        pct: s.totalBadges ? Math.round((s.badges / s.totalBadges) * 100) : 0,
      },
      {
        icon: 'mountain' as const,
        label: 'Spire depth',
        text: `floor ${s.bestDepth}`,
        pct: Math.min(100, Math.round((s.bestDepth / TOTAL_FLOORS) * 100)),
      },
      {
        icon: 'star' as const,
        label: 'Ascension',
        text: `tier ${s.ascension}`,
        pct: Math.min(100, Math.round((s.ascension / MAX_ASCENSION) * 100)),
      },
      {
        icon: 'trophy' as const,
        label: 'Cup win rate',
        text: s.tournamentRuns ? `${winRate}%` : '—',
        pct: winRate,
      },
      {
        icon: 'book' as const,
        label: 'World dex',
        text: `${s.worldCaught}/${NATIONAL_DEX_MAX}`,
        pct: Math.min(100, Math.round((s.worldCaught / NATIONAL_DEX_MAX) * 100)),
      },
      {
        icon: 'wand-sparkles' as const,
        label: 'Contest ribbons',
        text: `${s.contestRibbons}/${CONTEST_CATEGORIES.length}`,
        pct: Math.min(100, Math.round((s.contestRibbons / CONTEST_CATEGORIES.length) * 100)),
      },
    ];
  });

  /** Achievements with unlocked ones first. */
  protected readonly sortedAchievements = computed(() =>
    [...this.svc.achievements()].sort((a, b) => Number(b.unlocked) - Number(a.unlocked)),
  );

  protected startEdit(): void {
    this.nameDraft.set(this.svc.identity().name);
    this.titleDraft.set(this.svc.identity().title);
    this.editing.set(true);
  }

  protected setName(e: Event): void {
    this.nameDraft.set((e.target as HTMLInputElement).value);
  }

  protected setTitle(e: Event): void {
    this.titleDraft.set((e.target as HTMLInputElement).value);
  }

  protected saveEdit(): void {
    this.svc.setIdentity(this.nameDraft(), this.titleDraft());
    this.editing.set(false);
  }

  /* ------------------------------------------------------- trainer card */

  private readonly toasts = inject(ToastService);
  private readonly dex = inject(PokedexService);
  protected readonly rendering = signal(false);

  /** Render the shareable Trainer Card PNG, then share it (or download it). */
  protected async shareCard(): Promise<void> {
    if (this.rendering()) return;
    this.rendering.set(true);
    try {
      const s = this.svc.state();
      const t = this.theme.current();
      const special = dailyFusionPair(dailySeed('fusion'));
      const blob = await renderTrainerCard({
        name: this.svc.identity().name,
        title: this.i18n.t(this.svc.identity().title),
        rank: this.i18n.t(this.svc.rank()),
        t: (text, params) => this.i18n.t(text, params),
        completion: this.svc.completion(),
        stats: [
          { label: this.i18n.t('Badges'), value: `${s.badges}/${s.totalBadges}` },
          { label: this.i18n.t('Cups won'), value: `${s.tournamentWins}` },
          { label: this.i18n.t('Best streak'), value: `${s.dailyBest}` },
          { label: this.i18n.t('World dex'), value: `${s.worldCaught}` },
          { label: this.i18n.t('Spire clears'), value: `${s.spireClears}` },
          { label: this.i18n.t('Fusions'), value: `${s.fusionsRegistered}` },
        ],
        favoriteIds: [...this.dex.favorites()].slice(0, 3),
        specialIds: [special.head, special.body],
        accent: t.accent,
        accent2: t.accent2,
        accent3: t.accent3,
        version: APP_VERSION,
      });
      if (!blob) throw new Error('canvas unavailable');

      const file = new File([blob], 'trainer-card.png', { type: 'image/png' });
      // Shared helper: a dismissed sheet stays quiet; an expired user gesture
      // (NotAllowedError after the render) falls back to a download.
      const outcome = await shareOrCopy({ title: 'My PokéVerse Trainer Card', files: [file] });
      if (outcome === 'downloaded') {
        this.toasts.show({
          title: 'Trainer Card saved',
          text: 'trainer-card.png is in your downloads.',
          icon: 'download',
          kind: 'info',
        });
      } else if (outcome === 'failed') {
        throw new Error('nothing could share or save the card');
      }
    } catch {
      this.toasts.show({
        title: 'Could not create the card',
        text: 'Please try again.',
        icon: 'triangle-alert',
        kind: 'info',
      });
    } finally {
      this.rendering.set(false);
    }
  }

  /* ------------------------------------------------------ backup / restore */

  /** Download every save of this app as one JSON file (the start-error screen in main.ts mirrors this). */
  protected async exportSave(): Promise<void> {
    await this.migrateRoster();
    try {
      const backup = buildBackup(localStorage, APP_VERSION);
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      downloadBlob(blob, `pokeverse-save-${new Date().toISOString().slice(0, 10)}.json`);
      this.toasts.show({
        title: 'Save exported',
        text: `${Object.keys(backup.entries).length} entries in your downloads.`,
        icon: 'download',
        kind: 'info',
      });
    } catch {
      this.toasts.show({
        title: 'Export failed',
        text: 'Browser storage is not readable.',
        icon: 'triangle-alert',
        kind: 'info',
      });
    }
  }

  /** Restore a previously exported file: replaces this device's progress, then reloads. */
  protected async importSave(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      this.importFailed('The backup is too large.');
      return;
    }
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      this.importFailed(parsed.error);
      return;
    }
    const count = Object.keys(parsed.entries).length;
    const yes = await this.confirm.ask({
      title: 'Restore this backup?',
      text: 'It holds {0} saved entries and replaces all progress on this device. Export your current save first if you want to keep it.',
      params: [count],
      confirm: 'Restore',
      danger: true,
    });
    if (!yes) return;
    await this.migrateRoster();
    // Nothing may write the old state back between here and the reload.
    this.save.seal();
    const result = applyRestore(localStorage, parsed.entries);
    if (!result.ok) {
      this.save.unseal();
      this.importFailed(
        result.rolledBack
          ? 'Browser storage is full — your previous save was kept unchanged.'
          : 'Browser storage is full or blocked.',
      );
      return;
    }
    await this.forgetLegacyRoster();
    location.reload();
  }

  /** Wipe all progress on this device (settings like language and sound stay). */
  protected async resetAll(): Promise<void> {
    const yes = await this.confirm.ask({
      title: 'Reset all progress?',
      text: 'Badges, runs, records, your team and every collection on this device are deleted. Settings stay. This cannot be undone — export a backup first if you might want it back.',
      confirm: 'Reset everything',
      danger: true,
    });
    if (!yes) return;
    await this.migrateRoster();
    this.save.seal();
    try {
      resetProgress(localStorage);
    } catch {
      this.save.unseal();
      this.importFailed('Browser storage is not readable.');
      return;
    }
    await this.forgetLegacyRoster();
    location.reload();
  }

  /** Drop the cached PokéAPI responses so the next visits fetch fresh data (saves untouched). */
  protected async refreshData(): Promise<void> {
    // Offline the cached data is all there is: clearing it would leave an empty Pokédex.
    if (navigator.onLine === false) {
      this.toasts.show({
        title: 'You are offline',
        text: 'Pokémon data can only be refreshed with an internet connection.',
        icon: 'triangle-alert',
        kind: 'info',
      });
      return;
    }
    this.refreshing.set(true);
    try {
      await this.cache.clearApiCache();
      this.toasts.show({
        title: 'Pokémon data refreshed',
        text: 'Fresh data loads as you browse.',
        icon: 'refresh-cw',
        kind: 'info',
      });
    } finally {
      this.refreshing.set(false);
    }
  }

  /** Move a roster still in IndexedDB into the save, so the backup functions see it. */
  private async migrateRoster(): Promise<void> {
    try {
      await loadStoredRoster(this.save, this.cache);
    } catch {
      /* IndexedDB unavailable: carry on without it */
    }
  }

  private async forgetLegacyRoster(): Promise<void> {
    try {
      await dropLegacyRoster(this.cache);
    } catch {
      /* best effort */
    }
  }

  private importFailed(text: string): void {
    this.toasts.show({ title: 'Import failed', text, icon: 'triangle-alert', kind: 'info' });
  }
}
