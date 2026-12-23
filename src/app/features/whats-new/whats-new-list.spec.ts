import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { NOTES } from './notes';
import { WhatsNewListComponent } from './whats-new-list';

describe('WhatsNewListComponent', () => {
  let fixture: ComponentFixture<WhatsNewListComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const box = () => root().querySelector('details')!;

  async function mount(fragment: string | null): Promise<void> {
    TestBed.configureTestingModule({
      providers: [{ provide: ActivatedRoute, useValue: { snapshot: { fragment } } }],
    });
    fixture = TestBed.createComponent(WhatsNewListComponent);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('is folded and lists every note', async () => {
    await mount(null);
    expect(box().open).toBe(false);
    expect(root().querySelectorAll('article')).toHaveLength(NOTES.length);
    expect(root().textContent).toContain(NOTES[0]!.en[0]);
  });

  it('opens when the home card asked for it', async () => {
    await mount('whats-new');
    expect(box().open).toBe(true);
  });

  it('follows the language', async () => {
    await mount(null);
    await TestBed.inject(I18nService).set('de');
    await fixture.whenStable();
    expect(root().textContent).toContain(NOTES[0]!.de[0]);
  });
});
