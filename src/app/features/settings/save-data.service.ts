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
import { appStore } from '../../core/storage/envelope-store';
import { SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { downloadBlob } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { APP_VERSION } from '../../core/version';
import type { AutoReason } from '../../game/save/capsules';
import { ROSTER_KEY, dropLegacyRoster, loadStoredRoster } from '../team-builder/roster-storage';
import { sayAfterReload, type Replaced } from './after-reload';
import { CapsuleStore } from './capsule.store';

/** Export, import and reset of everything the player owns, and the refresh of the data cache. */
@Injectable({ providedIn: 'root' })
export class SaveDataService {
  private readonly save = inject(SaveService);
  private readonly cache = inject(CacheService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly reload = inject(PAGE_RELOAD);
  private readonly capsules = inject(CapsuleStore);

  readonly refreshing = signal(false);
  /** The save or a capsule is being copied or replaced; two of these must never overlap. */
  readonly busy = signal(false);

  /** Run `job` unless another one of {@link busy} is still going on. */
  async once(job: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await job();
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Download every save of this app as one JSON file (the start-error screen in main.ts mirrors
   * this). It also holds what the full storage could not take: the export is the way out then.
   */
  async exportSave(): Promise<void> {
    const written = await this.prepareCopy();
    try {
      const unwritten = appStore.unwritten();
      const complete = written || Object.keys(unwritten).length > 0;
      const backup = buildBackup(localStorage, APP_VERSION, new Date(), unwritten);
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      downloadBlob(blob, `pokeverse-save-${new Date().toISOString().slice(0, 10)}.json`);
      this.toasts.show({
        title: 'Save exported',
        text: complete
          ? `${Object.keys(backup.entries).length} entries in your downloads.`
          : 'It is in your downloads, but your last steps are missing. They could not be saved.',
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
  importSave(file: File): Promise<void> {
    return this.once(() => this.runImport(file));
  }

  private async runImport(file: File): Promise<void> {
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
      text: 'It holds {0} saved entries and replaces all progress on this device. First we keep a safety copy of your game under “Save capsules”.',
      params: [count],
      confirm: 'Restore',
      danger: true,
    });
    if (!yes) return;
    const start = await this.beginSafely('import');
    if (start === 'stop') return;
    const result = await this.replaceSave(
      parsed.entries,
      start === 'copied' ? 'import+copy' : 'import',
    );
    if (result.ok) return;
    this.importFailed(
      result.rolledBack
        ? 'Browser storage is full — your previous save was kept unchanged.'
        : start === 'copied'
          ? 'Your last game is in the newest safety copy. Bring that one back.'
          : 'Browser storage is full or blocked.',
    );
  }

  /**
   * {@link beginReplace} with a safety copy of the current game, so that import and reset can be
   * undone. Where a complete one cannot be made the player decides: `stop` leaves the save alone.
   */
  private async beginSafely(reason: AutoReason): Promise<'copied' | 'uncopied' | 'stop'> {
    const complete = await this.beginReplace();
    const copy = complete ? await this.capsules.keepSafety(reason) : 'failed';
    if (copy === 'ok') return 'copied';
    if (copy === 'nothing') return 'uncopied';
    // The question may stay open for long; the other tabs hold still only for a short time.
    this.cancelReplace();
    const full = copy === 'full';
    const yes = await this.confirm.ask({
      title: 'Go on without a safety copy?',
      text: full
        ? 'There is no room for the safety copy. If you go on, your game is gone for good. To keep it, stop here and delete an old capsule first.'
        : 'The safety copy could not be saved. If you go on, your game is gone for good. To keep it, stop here and use “Export save” first.',
      confirm: 'Go on anyway',
      cancel: 'Stop',
      danger: true,
    });
    if (!yes) return 'stop';
    await this.beginReplace();
    // What did not fit into the storage may well fit into the copy.
    return (await this.capsules.keepSafety(reason)) === 'ok' ? 'copied' : 'uncopied';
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
  async replaceSave(
    entries: Readonly<Record<string, string>>,
    done: Replaced,
  ): Promise<RestoreResult> {
    let result: RestoreResult;
    try {
      result = applyRestore(localStorage, entries);
    } catch {
      result = { ok: false, rolledBack: false }; // not even readable
    }
    if (result.ok) await this.restart(done);
    else this.cancelReplace();
    return result;
  }

  /** Wipe all progress on this device (settings like language and sound stay). */
  resetAll(): Promise<void> {
    return this.once(() => this.runReset());
  }

  private async runReset(): Promise<void> {
    const yes = await this.confirm.ask({
      title: 'Reset all progress?',
      text: 'Badges, runs, records, your team, every collection, your coins and everything you bought with them are deleted on this device. Settings like language and sound stay, and so do your save capsules. First we keep a safety copy there.',
      confirm: 'Reset everything',
      danger: true,
    });
    if (!yes) return;
    const start = await this.beginSafely('reset');
    if (start === 'stop') return;
    try {
      resetProgress(localStorage);
    } catch {
      this.cancelReplace();
      this.toasts.show({
        title: 'The reset did not work',
        text: 'Browser storage is not readable.',
        icon: 'triangle-alert',
        kind: 'info',
      });
      return;
    }
    await this.restart(start === 'copied' ? 'reset+copy' : 'reset');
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
  private async restart(done: Replaced): Promise<void> {
    sayAfterReload(done);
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
