import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nService } from './i18n.service';
import {
  LocaleDatePipe,
  LocaleNumberPipe,
  LocalePercentPipe,
  PluralPipe,
  TranslatePartsPipe,
} from './i18n.pipes';

@Component({
  imports: [PluralPipe, LocaleNumberPipe, LocalePercentPipe, LocaleDatePipe, TranslatePartsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="plural">{{ count() | tn: '{0} result' : '{0} results' }}</p>
    <p class="num">{{ 1234.5 | pvNumber }}</p>
    <p class="pct">{{ 0.25 | pvPercent }}</p>
    <p class="date">{{ '2026-12-04' | pvDate }}</p>
    <p class="parts">
      @for (p of '{0} lifts the trophy' | tParts: [name()]; track $index) {
        @if (p.slot) {
          <strong>{{ p.text }}</strong>
        } @else {
          <span>{{ p.text }}</span>
        }
      }
    </p>
  `,
})
class HostComponent {
  readonly count = signal(1);
  readonly name = signal('Ash');
}

describe('i18n pipes', () => {
  let i18n: I18nService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    i18n = TestBed.inject(I18nService);
  });

  const render = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const text = (sel: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(sel)!.textContent!.trim();
    return { fixture, text };
  };

  it('are impure so they follow the locale signal', () => {
    for (const p of [
      PluralPipe,
      LocaleNumberPipe,
      LocalePercentPipe,
      LocaleDatePipe,
      TranslatePartsPipe,
    ]) {
      expect((p as unknown as { ɵpipe: { pure: boolean } }).ɵpipe.pure).toBe(false);
    }
  });

  it('render English, then re-render in German after a switch', async () => {
    const { fixture, text } = render();
    expect(text('.plural')).toBe('1 result');
    expect(text('.num')).toBe('1,234.5');
    expect(text('.pct')).toBe('25%');
    expect(text('.date')).toBe('4 Dec 2026');
    expect(text('.parts strong')).toBe('Ash');

    await i18n.set('de');
    fixture.detectChanges();
    expect(text('.plural')).toBe('1 Ergebnis');
    expect(text('.num')).toBe('1.234,5');
    expect(text('.pct')).toBe('25 %');
    expect(text('.date')).toBe('04.12.2026');
    expect(text('.parts')).toContain('stemmt den Pokal');
    expect(text('.parts strong')).toBe('Ash');

    fixture.componentInstance.count.set(3);
    fixture.detectChanges();
    expect(text('.plural')).toBe('3 Ergebnisse');
  });

  it('blank nullish input', () => {
    const tn = TestBed.runInInjectionContext(() => new PluralPipe());
    const num = TestBed.runInInjectionContext(() => new LocaleNumberPipe());
    const date = TestBed.runInInjectionContext(() => new LocaleDatePipe());
    const parts = TestBed.runInInjectionContext(() => new TranslatePartsPipe());
    expect(tn.transform(null, 'a', 'b')).toBe('');
    expect(num.transform(undefined)).toBe('');
    expect(num.transform(Number.NaN)).toBe('');
    expect(date.transform('')).toBe('');
    expect(parts.transform(null)).toEqual([]);
  });

  it('memoise per locale and argument', async () => {
    const parts = TestBed.runInInjectionContext(() => new TranslatePartsPipe());
    const params = ['Ash'];
    const first = parts.transform('{0} lifts the trophy', params);
    expect(parts.transform('{0} lifts the trophy', params)).toBe(first);
    await i18n.set('de');
    expect(parts.transform('{0} lifts the trophy', params)).not.toBe(first);
  });
});
