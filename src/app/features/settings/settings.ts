import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CryService } from '../../core/audio/cry.service';
import { MusicService } from '../../core/audio/music.service';
import { SfxService } from '../../core/audio/sfx.service';
import {
  SPEEDS,
  readBattleSpeed,
  writeBattleSpeed,
  type BattleSpeed,
} from '../../core/battle/battle-speed';
import { coachOn, setCoachOn } from '../../core/battle/coach-preference';
import { HapticsService } from '../../core/haptics/haptics.service';
import { I18nService, LOCALES } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SaveService } from '../../core/storage/save.service';
import { ThemeService } from '../../core/theme/theme.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { LESSON_KEY, asLessonState, type LessonState } from '../../game/rpg/tutorial';
import { WhatsNewListComponent } from '../whats-new/whats-new-list';
import { CapsulesComponent } from './capsules';
import { SaveDataComponent } from './save-data';

/** Everything the player can change: language, colours, sound, vibration, keys, battles and the save. */
@Component({
  selector: 'pv-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    IconComponent,
    RadioGroupDirective,
    SaveDataComponent,
    CapsulesComponent,
    WhatsNewListComponent,
  ],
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
  protected readonly cries = inject(CryService);
  /** Single-key page shortcuts (Pokédex `s`, detail ←/→ …) can be switched off (WCAG 2.1.4). */
  protected readonly shortcuts = inject(ShortcutsService);

  protected readonly speeds = SPEEDS;
  protected readonly speed = signal(readBattleSpeed());
  protected readonly coach = signal(coachOn());

  private readonly save = inject(SaveService);
  /** The next Adventure battle is going to be explained. */
  protected readonly explaining = signal(this.wantsLesson());
  private readonly helpButton = viewChild<ElementRef<HTMLButtonElement>>('helpButton');
  private readonly helpLink = viewChild('helpLink', { read: ElementRef<HTMLElement> });

  constructor() {
    this.save.onExternalChange(
      LESSON_KEY,
      () => {
        const wanted = this.wantsLesson();
        // The link goes away with the plan; the focus must not go with it.
        if (!wanted && document.activeElement === this.helpLink()?.nativeElement) {
          this.helpButton()?.nativeElement.focus();
        }
        this.explaining.set(wanted);
      },
      inject(DestroyRef),
    );
  }

  /** Only stores the wish: a battle reads it when it starts, so a running one is left alone. */
  protected toggleLesson(): void {
    // Without a wish the battle decides again by itself, so a newcomer still gets the hints.
    if (this.explaining()) this.save.remove(LESSON_KEY);
    else this.save.write<LessonState>(LESSON_KEY, 'wanted');
    this.explaining.set(this.wantsLesson());
  }

  private wantsLesson(): boolean {
    return this.save.read<LessonState | null>(LESSON_KEY, null, asLessonState) === 'wanted';
  }

  protected setSpeed(speed: BattleSpeed): void {
    writeBattleSpeed(speed);
    this.speed.set(speed);
  }

  protected toggleCoach(): void {
    const on = !this.coach();
    setCoachOn(on);
    this.coach.set(on);
  }
}
