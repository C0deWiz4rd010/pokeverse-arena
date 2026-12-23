import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { SaveDataService } from './save-data.service';

/** The part of the settings page about the save itself: export, import, data refresh and reset. */
@Component({
  selector: 'pv-save-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './save-data.html',
  styleUrl: './save-data.scss',
})
export class SaveDataComponent {
  protected readonly data = inject(SaveDataService);

  protected async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Cleared so that choosing the same file again fires another change event.
    input.value = '';
    if (file) await this.data.importSave(file);
  }
}
