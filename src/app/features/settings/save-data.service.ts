import { Injectable, inject, signal } from '@angular/core';
import { CacheService } from '../../core/cache/cache.service';
import {
  MAX_BACKUP_BYTES,
  applyRestore,
  buildBackup,
  parseBackup,
  resetProgress,
} from '../../core/storage/backup';
import { SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { downloadBlob } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { APP_VERSION } from '../../core/version';
import { dropLegacyRoster, loadStoredRoster } from '../team-builder/roster-storage';

/** Export, import and reset of everything the player owns, and the refresh of the data cache. */
@Injectable({ providedIn: 'root' })
export class SaveDataService {
  private readonly save = inject(SaveService);
  private readonly cache = inject(CacheService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly reload = inject(PAGE_RELOAD);

  readonly refreshing = signal(false);

  /** Download every save of this app as one JSON file (the start-error screen in main.ts mirrors this). */
  async exportSave(): Promise<void> {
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
  async importSave(file: File): Promise<void> {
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
    this.reload();
  }

  /** Wipe all progress on this device (settings like language and sound stay). */
  async resetAll(): Promise<void> {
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
    this.reload();
  }

  /** Drop the cached PokéAPI responses so the next visits fetch fresh data (saves untouched). */
  async refreshData(): Promise<void> {
    if (this.refreshing()) return;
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
