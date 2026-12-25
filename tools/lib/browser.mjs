/**
 * One way to open the test browser for all tools: Playwright's Chromium, or an installed one with
 * PW_CHANNEL=chrome.
 *
 * It draws without the graphics card (WebGL then runs in software), like on CI. A graphics driver
 * crashed a computer when test browsers were closed, and pictures come out the same everywhere.
 * Speed measurements need the card: PW_GPU=1.
 */
import { chromium } from 'playwright';

export const usesGpu = process.env.PW_GPU === '1';

export function openBrowser() {
  return chromium.launch({
    channel: process.env.PW_CHANNEL || undefined,
    args: usesGpu ? [] : ['--disable-gpu'],
  });
}
