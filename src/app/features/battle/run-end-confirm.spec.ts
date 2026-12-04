import { describe, expect, it, vi } from 'vitest';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { DE } from '../../core/i18n/de';
import { RUN_END_CONFIRMS, confirmRunEnd, type RunEndAction } from './run-end-confirm';

describe('confirmRunEnd', () => {
  it('asks a destructive question with the preset wording and resolves to the answer', async () => {
    const confirm = new ConfirmService();
    const answer = confirmRunEnd(confirm, 'abandon-spire', [7]);
    expect(confirm.current()).toMatchObject({
      title: 'Abandon this climb on floor {0}?',
      params: [7],
      confirm: 'Abandon',
      danger: true,
    });
    confirm.answer(false);
    await expect(answer).resolves.toBe(false);
  });

  it('passes no params when the title has no placeholder', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    await expect(confirmRunEnd({ ask }, 'reset-badges')).resolves.toBe(true);
    expect(ask).toHaveBeenCalledWith({ ...RUN_END_CONFIRMS['reset-badges'], danger: true });
  });

  it('has German for every title, text and button', () => {
    for (const action of Object.keys(RUN_END_CONFIRMS) as RunEndAction[]) {
      const preset = RUN_END_CONFIRMS[action];
      for (const text of [preset.title, preset.text, preset.confirm]) {
        expect(text && DE[text], `${action}: ${text}`).toBeTruthy();
      }
    }
  });
});
