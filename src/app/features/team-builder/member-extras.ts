import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { tr } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import type { PokemonType } from '../../core/utils/type-chart';
import { isAbilityId } from '../../game/engine/abilities';
import type { TeamMember } from './team-builder.service';

/** "charizard-mega-x", "groudon-primal"; not "yanmega". */
const FIXED_FORM = /-(mega(-[a-z])?|primal)$/;

/** What is worth knowing about one member below its settings, and the way to the calculator. */
@Component({
  selector: 'pv-member-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent],
  template: `
    @if (idleAbility()) {
      <p>
        <pv-icon name="info" />
        {{ "This ability has no effect in this app's battles." | t }}
      </p>
    }
    @if (fixedForm()) {
      <p>
        <pv-icon name="info" />
        {{ 'Fights in this form for the whole battle. No Mega Stone, no form change.' | t }}
      </p>
    }
    @if (weakTo(); as type) {
      <p class="weak"><pv-icon name="triangle-alert" /> {{ 'Weak to {0}' | t: [name(type)] }}</p>
    }
    <a class="btn ghost" routerLink="/damage-calc" [queryParams]="{ slot: slot() }">
      <pv-icon name="sword" /> {{ 'Calculate damage' | t }}
    </a>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
    }
    p {
      margin: 0;
      font-size: 0.82rem;
      color: var(--text-dim);
    }
    .weak {
      font-weight: 700;
      color: #ffe2a3;
    }
    .btn {
      justify-self: start;
      min-height: var(--tap);
    }
  `,
})
export class MemberExtrasComponent {
  readonly member = input.required<TeamMember>();
  /** Position in the saved roster; the calculator finds the member by it. */
  readonly slot = input.required<number>();
  /** The shared weakness the Squad Doctor is showing, when this member has it. */
  readonly weakTo = input<PokemonType | null>(null);

  protected readonly idleAbility = computed(() => {
    const { ability } = this.member();
    return !!ability && !isAbilityId(ability);
  });
  protected readonly fixedForm = computed(() => FIXED_FORM.test(this.member().name));

  protected name(type: PokemonType) {
    return tr(titleCase(type));
  }
}
