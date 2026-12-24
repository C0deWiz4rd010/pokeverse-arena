import { Injectable, inject, signal } from '@angular/core';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  isOwnedKey,
  isPreferenceKey,
  parseBackup,
  type BackupFile,
} from '../../core/storage/backup';
import { SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { downloadBlob } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { cleanName, fileNameOf, type CapsuleMeta } from '../../game/save/capsules';
import { takeReloadMessage } from './after-reload';
import { CapsuleStore, type CopyResult } from './capsule.store';
import { SaveDataService } from './save-data.service';

const KEEP_PROBLEM: Readonly<Record<Exclude<CopyResult, 'ok'>, string>> = {
  nothing: 'There is nothing to keep yet. Play a little first.',
  full: 'All places are full. Delete an old capsule first.',
  'too-big': 'Your game is too big for a capsule. Use "Export save" instead.',
  failed: 'Browser storage is full or blocked.',
};

/** Named copies of the whole save in this browser: keep, bring back, save as a file, delete. */
@Injectable({ providedIn: 'root' })
export class CapsulesService {
  private readonly store = inject(CapsuleStore);
  private readonly data = inject(SaveDataService);
  private readonly save = inject(SaveService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);

  /** Newest first; undefined until read, null when this browser cannot keep capsules. */
  readonly list = signal<readonly CapsuleMeta[] | null | undefined>(undefined);
  /** One thing at a time, import and reset included; the buttons wait meanwhile. */
  readonly busy = this.data.busy;

  async refresh(): Promise<void> {
    this.list.set(await this.store.list());
  }

  /** What to call a capsule: its name, or when it was made. */
  title(c: CapsuleMeta): string {
    return c.name || this.i18n.t('Copy from {0}', [this.format.date(c.createdAt)]);
  }

  when(c: CapsuleMeta): string {
    return this.format.date(c.createdAt, { dateStyle: 'medium', timeStyle: 'short' });
  }

  /** Keep the game as it is now; true when it is stored. */
  async keep(name: string): Promise<boolean> {
    let kept = false;
    await this.once(async () => {
      const complete = await this.data.prepareCopy();
      const result = complete ? await this.store.keepOwn(cleanName(name)) : 'failed';
      if (result === 'ok') {
        kept = true;
        this.save.requestPersistence();
        this.toasts.show({ title: 'Capsule saved', icon: 'check', kind: 'info' });
      } else {
        this.problem('The copy was not saved', KEEP_PROBLEM[result]);
      }
    });
    return kept;
  }

  /** Delete after asking; true when it is gone. */
  async remove(c: CapsuleMeta): Promise<boolean> {
    let removed = false;
    const safety = c.kind === 'auto';
    await this.once(async () => {
      const yes = await this.confirm.ask({
        title: 'Delete this capsule?',
        // Copies without a name look alike: the time and the kind say which one it is.
        text: safety
          ? 'The safety copy from {1} is deleted for good. Your game stays as it is.'
          : '“{0}” ({1}) is deleted for good. Your game stays as it is.',
        params: [this.title(c), this.when(c)],
        confirm: 'Delete copy',
        danger: true,
      });
      if (!yes) return;
      removed = await this.store.remove(c.id);
      if (removed) this.toasts.show({ title: 'Capsule deleted', icon: 'trash-2', kind: 'info' });
      else this.problem('The capsule could not be deleted', 'Browser storage is full or blocked.');
    });
    return removed;
  }

  /** Download a capsule as a backup file, which "Import save" reads like any other. */
  async saveAsFile(c: CapsuleMeta): Promise<void> {
    await this.once(async () => {
      const file = await this.store.read(c.id);
      const progress = progressOf(file);
      if (!progress) {
        this.problem('The file was not saved', 'This capsule is damaged or was deleted.');
        return;
      }
      try {
        const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
        downloadBlob(blob, fileNameOf(c));
      } catch {
        this.problem('The file was not saved', 'Your browser did not allow the download.');
        return;
      }
      this.toasts.show({
        title: 'Capsule saved as a file',
        text: progress.complete
          ? 'It is in your downloads. “Import save” brings it back.'
          : "It is in your downloads. Parts of it can't be read and will be missing.",
        icon: 'download',
        kind: 'info',
      });
    });
  }

  /**
   * Put a capsule in place of the current game, after asking. A safety copy of the current game is
   * on the disk before anything changes; without one nothing changes. Today's settings stay.
   */
  async bringBack(c: CapsuleMeta): Promise<void> {
    await this.once(async () => {
      const progress = progressOf(await this.store.read(c.id));
      if (!progress) {
        this.problem('Your game stays as it is', 'This capsule is damaged or was deleted.');
        return;
      }
      const yes = await this.confirm.ask({
        title: 'Bring back “{0}”?',
        text: progress.complete
          ? 'Your game goes back to {1}. Your settings stay. First we keep a safety copy of your game as it is now.'
          : "Parts of this capsule can't be read. They will be missing from your game. The rest goes back to {1}. Your settings stay. First we keep a safety copy of your game as it is now.",
        params: [this.title(c), this.when(c)],
        confirm: 'Bring back',
        danger: true,
      });
      if (!yes) return;
      // Steps that exist only in memory would be missing from the safety copy. After this nothing is
      // written, so the copy is exactly the game that is replaced.
      const complete = await this.data.beginReplace();
      const safety = complete ? await this.store.keepSafety('restore', c.id) : 'failed';
      if (safety !== 'ok' && safety !== 'nothing') {
        this.data.cancelReplace();
        this.problem(
          'Your game stays as it is',
          safety === 'full'
            ? 'There is no room for the safety copy. Delete an old capsule first.'
            : 'The safety copy could not be saved.',
        );
        return;
      }
      const result = await this.data.replaceSave(progress.entries, 'restore');
      if (result.ok) return;
      this.problem(
        'Bringing it back did not work',
        result.rolledBack
          ? 'Browser storage is full — your previous save was kept unchanged.'
          : safety === 'ok'
            ? 'Your last game is in the newest safety copy. Bring that one back.'
            : 'Browser storage is full or blocked.',
      );
    });
  }

  /** Say once, after the reload, that the save was replaced or reset. */
  announceReplaced(): void {
    const message = takeReloadMessage();
    if (message) this.toasts.show({ ...message, icon: 'check', kind: 'info' });
  }

  private async once(run: () => Promise<void>): Promise<void> {
    await this.data.once(async () => {
      await run();
      await this.refresh();
    });
  }

  private problem(title: string, text: string): void {
    this.toasts.show({ title, text, icon: 'triangle-alert', kind: 'info' });
  }
}

interface Progress {
  readonly entries: Record<string, string>;
  /** False when some of the stored progress is damaged or comes from a newer version of the app. */
  readonly complete: boolean;
}

/**
 * The progress in a stored copy, checked like an imported file; null when nothing of it is usable.
 * Settings are left out, so today's stay.
 */
function progressOf(file: unknown): Progress | null {
  let text: string;
  try {
    text = JSON.stringify(file) ?? '';
  } catch {
    return null;
  }
  const parsed = parseBackup(text);
  if (!parsed.ok) return null;
  const progress = Object.entries(parsed.entries).filter(([key]) => !isPreferenceKey(key));
  // Only settings left: bringing that back would delete the whole game.
  if (!progress.length) return null;
  const stored = Object.keys((file as BackupFile).entries).filter(
    (key) => isOwnedKey(key) && !isPreferenceKey(key),
  );
  return { entries: Object.fromEntries(progress), complete: stored.length === progress.length };
}
