import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyText, downloadBlob, shareOrCopy } from './share';

type Nav = Navigator & {
  share?: (d: ShareData) => Promise<void>;
  canShare?: (d: ShareData) => boolean;
};

describe('share helpers', () => {
  const nav = navigator as Nav;
  const original = {
    share: Object.getOwnPropertyDescriptor(nav, 'share')?.value as Nav['share'],
    canShare: Object.getOwnPropertyDescriptor(nav, 'canShare')?.value as Nav['canShare'],
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };
  let writeText: ReturnType<typeof vi.fn>;

  let revoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    revoke = vi.fn();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: revoke });
    writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'share', { value: original.share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: original.canShare, configurable: true });
    if (original.clipboard) Object.defineProperty(navigator, 'clipboard', original.clipboard);
  });

  const setShare = (impl: ((d: ShareData) => Promise<void>) | undefined) =>
    Object.defineProperty(navigator, 'share', { value: impl, configurable: true });

  it('shares natively when it can', async () => {
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    expect(await shareOrCopy({ text: 'hi' })).toBe('shared');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('treats a cancelled share sheet as a cancel, not a copy', async () => {
    setShare(() => Promise.reject(new DOMException('no', 'AbortError')));
    expect(await shareOrCopy({ text: 'hi' })).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('falls back to the clipboard when sharing is blocked or missing', async () => {
    setShare(() => Promise.reject(new DOMException('late', 'NotAllowedError')));
    expect(await shareOrCopy({ text: 'hi', url: 'https://x' })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('hi https://x');
    setShare(undefined);
    expect(await shareOrCopy({ text: 'again' })).toBe('copied');
  });

  it('downloads the file when nothing else works', async () => {
    setShare(undefined);
    writeText.mockRejectedValue(new Error('blocked'));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const file = new File(['x'], 'card.png', { type: 'image/png' });
    expect(await shareOrCopy({ files: [file] })).toBe('downloaded');
    expect(click).toHaveBeenCalled();
    expect(await shareOrCopy({})).toBe('failed');
  });

  it('revokes a download url only after a delay', () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadBlob(new Blob(['x']), 'x.json');
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4000);
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('reports a blocked clipboard', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    expect(await copyText('x')).toBe(false);
  });
});
