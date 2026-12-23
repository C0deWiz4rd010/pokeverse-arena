import { Injectable, inject, signal } from '@angular/core';
import { CacheService } from '../../core/cache/cache.service';
import {
  MAX_BACKUP_BYTES,
  applyRestore,
  buildBackup,
  parseBackup,
  resetProgress,
  type RestoreResult,
} from '../../core/storage/backup';
import { SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { downloadBlob } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { APP_VERSION } from '../../core/version';
import { ROSTER_KEY, dropLegacyRoster, loadStoredRoster } from '../team-builder/roster-storage';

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
    await this.prepareCopy();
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
    await this.beginReplace();
    const result = await this.replaceSave(parsed.entries);
    if (!result.ok)
      this.importFailed(
        result.rolledBack
          ? 'Browser storage is full — your previous save was kept unchanged.'
          : 'Browser storage is full or blocked.',
      );
  }

  /**
   * From here to the reload no tab writes anything, so nothing old can land on top of the new save.
   * Before that every tab writes its last steps; false when some of them could not be stored. End it
   * with {@link replaceSave} or {@link cancelReplace}.
   */
  async beginReplace(): Promise<boolean> {
    await this.save.holdOthers();
    const complete = await this.prepareCopy();
    this.save.seal();
    return complete;
  }

  /** The save stays as it is: every tab goes on saving. */
  cancelReplace(): void {
    this.save.unseal();
    this.save.releaseOthers();
  }

  /**
   * After {@link beginReplace}: put `entries` in place of the progress and reload; if that fails the
   * app goes on as before.
   */
  async replaceSave(entries: Readonly<Record<string, string>>): Promise<RestoreResult> {
    let result: RestoreResult;
    try {
      result = applyRestore(localStorage, entries);
    } catch {
      result = { ok: false, rolledBack: false }; // not even readable
    }
    if (result.ok) await this.restart();
    else this.cancelReplace();
    return result;
  }

  /** Wipe all progress on this device (settings like language and sound stay). */
  async resetAll(): Promise<void> {
    const yes = await this.confirm.ask({
      title: 'Reset all progress?',
      text: 'Badges, runs, records, your team, every collection, your coins and the colours you bought are deleted on this device. Settings like language and sound stay. This cannot be undone — export a backup first if you might want it back.',
      confirm: 'Reset everything',
      danger: true,
    });
    if (!yes) return;
    await this.beginReplace();
    try {
      resetProgress(localStorage);
    } catch {
      this.cancelReplace();
      this.importFailed('Browser storage is not readable.');
      return;
    }
    await this.restart();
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

  /**
   * Bring everything into `localStorage` that a copy of the save must hold: the last steps of an
   * open Adventure, and a roster still in IndexedDB. False when there was no room for some of it.
   */
  async prepareCopy(): Promise<boolean> {
    const written = this.save.writeUnsaved();
    try {
      const roster = await loadStoredRoster(this.save, this.cache);
      return written && (!roster || this.save.read<unknown>(ROSTER_KEY, null) !== null);
    } catch {
      return written; // IndexedDB unavailable: carry on without it
    }
  }

  /** The save was replaced: every tab starts again from what is stored now. */
  private async restart(): Promise<void> {
    this.save.announceReplaced();
    try {
      await dropLegacyRoster(this.cache);
    } catch {
      /* best effort */
    }
    this.reload();
  }

  private importFailed(text: string): void {
    this.toasts.show({ title: 'Import failed', text, icon: 'triangle-alert', kind: 'info' });
  }
}
