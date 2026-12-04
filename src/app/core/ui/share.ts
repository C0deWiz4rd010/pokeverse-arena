/**
 * Shared share / copy / download helpers, so every "Share" button behaves the same way:
 * a cancelled share sheet is a cancel (not a copy), a blocked share falls back to the
 * clipboard and then to a download, and the result drives one clear toast.
 */

export type ShareOutcome = 'shared' | 'copied' | 'downloaded' | 'cancelled' | 'failed';

export interface ShareRequest {
  readonly title?: string;
  readonly text?: string;
  readonly url?: string;
  /** Files for the native share sheet; the first one is downloaded as the last resort. */
  readonly files?: readonly File[];
}

/** Download a blob as a file. The object URL is revoked later: some browsers abort otherwise. */
export function downloadBlob(blob: Blob, filename: string, revokeAfterMs = 4000): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), revokeAfterMs);
}

/** Copy text to the clipboard; false when the clipboard is missing or blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
}

/**
 * Share natively when possible, else copy the text (with the url), else download the first
 * file. Call it straight from the click handler so the browser still sees the user gesture.
 */
export async function shareOrCopy(req: ShareRequest): Promise<ShareOutcome> {
  const files = req.files?.length ? [...req.files] : undefined;
  const data: ShareData = { title: req.title, text: req.text, url: req.url, files };
  const canShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (!files || (navigator.canShare?.({ files }) ?? false));
  if (canShare) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (err) {
      if (errorName(err) === 'AbortError') return 'cancelled';
      // NotAllowedError (gesture expired) or a broken share target: fall back below.
    }
  }
  const text = [req.text, req.url].filter(Boolean).join(' ');
  if (text && (await copyText(text))) return 'copied';
  const file = files?.[0];
  if (file) {
    downloadBlob(file, file.name);
    return 'downloaded';
  }
  return 'failed';
}
