import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService, type I18nParams, type TranslateParams } from './i18n.service';

/**
 * `{{ 'Battle Log' | t }}` · `{{ 'Lv{0}' | t: [level] }}` · `{{ '{name} wins' | t: { name } }}`.
 * A third argument also translates plain-string params: `{{ '{0} pts to {1}' | t: [pts, next] : [1] }}`
 * (`true` = every string param). Impure on purpose: it reads the locale signal, so views
 * update the moment the language is switched.
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(
    text: string | number | null | undefined,
    params?: I18nParams,
    translate?: TranslateParams,
  ): string {
    if (text === null || text === undefined || text === '') return '';
    return typeof text === 'number' ? String(text) : this.i18n.t(text, params, translate);
  }
}
