import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { I18nService } from '../../i18n/i18n.service';
import type { Payout } from '../../modes/run-course';
import { PayoutLineComponent } from './payout-line';

describe('PayoutLineComponent', () => {
  const render = (payout: Payout | null) => {
    const fixture = TestBed.createComponent(PayoutLineComponent);
    fixture.componentRef.setInput('payout', payout);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { host, lines: [...host.querySelectorAll('p')].map((p) => p.textContent) };
  };
  const paid = (granted: number, due: number): Payout => ({ day: '2026-12-23', granted, due });

  it('shows the coins, and the limit only when it cut them', () => {
    expect(render(paid(70, 70)).lines).toEqual(['+70 coins']);
    expect(render(paid(20, 70)).lines).toEqual(['+20 coins', 'Daily coin limit reached.']);
    expect(render(paid(1, 70)).lines).toEqual(['+1 coin', 'Daily coin limit reached.']);
    expect(render(paid(0, 70)).lines).toEqual(['Daily coin limit reached.']);
  });

  it('says that the browser refused to save them, and not that the limit is reached', () => {
    const lines = ["Your browser can't save right now.", 'You get your coins once it works again.'];
    expect(render({ ...paid(0, 70), unsaved: true }).lines).toEqual(lines);
    expect(render({ ...paid(0, 0), unsaved: true }).lines).toEqual(lines.slice(0, 1));
  });

  it('takes no room when there is nothing to say', () => {
    // `:host:empty` hides it, so not even a space may be left.
    for (const payout of [null, paid(0, 0)])
      expect(render(payout).host.matches(':empty')).toBe(true);
  });

  it('speaks German', async () => {
    await TestBed.inject(I18nService).set('de');
    expect(render(paid(20, 70)).lines).toEqual(['+20 Münzen', 'Tageslimit für Münzen erreicht.']);
  });
});
