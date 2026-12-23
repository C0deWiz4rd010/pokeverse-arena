import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import shipped from '../../../../public/data/forms.json';
import { FORM_INDEX_LOADER, parseForms } from '../../core/api/form-index';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { FormsLabComponent } from './forms';

const forms = parseForms(shipped);

async function render(inputs: Record<string, string> = {}, loader = async () => forms) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: FORM_INDEX_LOADER, useValue: loader },
      { provide: TeamBuilderService, useValue: { full: () => false, add: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(FormsLabComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('FormsLabComponent', () => {
  it('shows the form named in the URL next to the default', async () => {
    const { el } = await render({ s: 'charizard', f: 'charizard-mega-y' });
    expect([...el.querySelectorAll('figcaption')].map((c) => c.textContent!.trim())).toEqual([
      'Base',
      'Mega Charizard Y',
    ]);
    expect(el.querySelector('.stats tfoot')!.textContent).toContain('▲ +100');
  });

  it('ignores values it does not know', async () => {
    const { el } = await render({ s: '../../x', kind: 'nope', type: 'cheese', gen: '99' });
    expect(el.querySelector('figure')).toBeNull();
    expect(el.querySelectorAll('.species li')).toHaveLength(48);
  });

  it('writes the chosen species to the URL', async () => {
    const { el } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    el.querySelector<HTMLButtonElement>('[data-species="charizard"]')!.click();
    expect(navigate.mock.calls[0]![1]!.queryParams).toEqual({ s: 'charizard', f: null });
  });

  it('goes back to the entry in the list, also one beyond the first page', async () => {
    const { fixture, el } = await render({ s: 'ogerpon' });
    document.body.append(el);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(() => {
      fixture.componentRef.setInput('s', undefined);
      return Promise.resolve(true);
    });
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('All forms'))!.click();
    await fixture.whenStable();
    // The router's own scrolling comes after the focus and would undo it.
    expect(navigate.mock.calls[0]![1]).toMatchObject({ scroll: 'manual' });
    expect((document.activeElement as HTMLElement).dataset['species']).toBe('ogerpon');
    el.remove();
  });

  it('offers a retry when the index does not load', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(forms);
    const { fixture, el } = await render({}, loader);
    el.querySelector<HTMLButtonElement>('pv-state button')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('.species li').length).toBeGreaterThan(0);
  });
});
