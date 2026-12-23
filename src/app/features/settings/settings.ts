import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MusicService } from '../../core/audio/music.service';
import { SfxService } from '../../core/audio/sfx.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import { I18nService, LOCALES } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ThemeService } from '../../core/theme/theme.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';

/** Everything the player can change: language, colours, sound, vibration and keys. */
@Component({
  selector: 'pv-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PageHeaderComponent, IconComponent],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class SettingsComponent {
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18nService);
  protected readonly locales = LOCALES;
  protected readonly haptics = inject(HapticsService);
  protected readonly sfx = inject(SfxService);
  protected readonly music = inject(MusicService);
  /** Single-key page shortcuts (Pokédex `s`, detail ←/→ …) can be switched off (WCAG 2.1.4). */
  protected readonly shortcuts = inject(ShortcutsService);
}
