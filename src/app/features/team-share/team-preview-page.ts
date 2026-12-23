import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';

/** Stub: share package. */
@Component({
  selector: 'pv-team-preview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent],
  template: `
    <section class="container">
      <pv-page-header icon="upload" title="Shared team" />
    </section>
  `,
})
export class TeamPreviewPageComponent {
  /** The `:code` of the route; untrusted. */
  readonly code = input('');
}
