import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { IconComponent } from '../icon/icon';
import { SaveService } from '../../storage/save.service';
import { asBoolean } from '../../storage/guards';
import { HapticsService } from '../../haptics/haptics.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Add-to-home-screen banner. On Chromium it defers the native
 * `beforeinstallprompt` and offers a one-tap install; on iOS Safari (which has
 * no such event) it shows the manual "Share → Add to Home Screen" hint. Either
 * way it appears at most once until the user installs or dismisses it, and never
 * when already running as an installed PWA.
 */
@Component({
  selector: 'pv-install-prompt',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  host: {
    '(window:beforeinstallprompt)': 'onBeforeInstall($event)',
    '(window:appinstalled)': 'onInstalled()',
  },
  template: `
    @if (visible()) {
      <div
        class="install glass"
        role="region"
        data-dock-phone
        [attr.aria-label]="'Install app' | t"
      >
        <span class="ic"><pv-icon name="download" /></span>
        <span class="msg">
          <strong>{{ 'Install PokéVerse Arena' | t }}</strong>
          @if (ios()) {
            <span>{{ 'Tap Share, then “Add to Home Screen”.' | t }}</span>
          } @else {
            <span>{{ 'Play fullscreen, offline-ready, one tap away.' | t }}</span>
          }
        </span>
        @if (!ios()) {
          <button class="btn btn-primary go" type="button" (click)="install()">
            {{ 'Install' | t }}
          </button>
        }
        <button class="x" type="button" [attr.aria-label]="'Dismiss' | t" (click)="dismiss()">
          <pv-icon name="x" />
        </button>
      </div>
    }
  `,
  styleUrl: './install-prompt.scss',
})
export class InstallPromptComponent {
  private readonly save = inject(SaveService);
  private readonly haptics = inject(HapticsService);
  private deferred: BeforeInstallPromptEvent | null = null;

  protected readonly visible = signal(false);
  protected readonly ios = signal(false);

  constructor() {
    if (this.dismissed() || this.isStandalone()) return;
    // iOS never fires beforeinstallprompt, so surface the manual hint there.
    if (this.isIos()) {
      this.ios.set(true);
      setTimeout(() => this.visible.set(true), 2600);
    }
  }

  protected onBeforeInstall(e: Event): void {
    e.preventDefault();
    if (this.dismissed() || this.isStandalone()) return;
    this.deferred = e as BeforeInstallPromptEvent;
    this.ios.set(false);
    this.visible.set(true);
  }

  protected onInstalled(): void {
    this.visible.set(false);
    this.remember();
  }

  protected async install(): Promise<void> {
    this.haptics.fire('select');
    const ev = this.deferred;
    if (!ev) return;
    this.visible.set(false);
    await ev.prompt();
    await ev.userChoice.catch(() => undefined);
    this.deferred = null;
    this.remember();
  }

  protected dismiss(): void {
    this.haptics.fire('tap');
    this.visible.set(false);
    this.remember();
  }

  private remember(): void {
    this.save.write('install-dismissed', true);
  }
  private dismissed(): boolean {
    return this.save.read('install-dismissed', false, asBoolean);
  }
  private isStandalone(): boolean {
    return (
      (typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches) ||
      (typeof navigator !== 'undefined' &&
        (navigator as { standalone?: boolean }).standalone === true)
    );
  }
  private isIos(): boolean {
    if (typeof navigator === 'undefined') return false;
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) return true;
    // iPadOS 13+ reports a desktop Mac user agent; only the touch points give it away.
    return /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  }
}
