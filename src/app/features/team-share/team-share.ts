import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';

/** Stub: share package. */
@Component({
  selector: 'pv-team-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent],
  template: `
    <section class="container">
      <pv-page-header icon="upload" title="Share team" />
    </section>
  `,
})
export class TeamShareComponent {}
